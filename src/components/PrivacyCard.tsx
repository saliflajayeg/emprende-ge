import { useState } from 'react'
import { ShieldCheck, DownloadSimple, Trash, ArrowSquareOut } from '@phosphor-icons/react'
import { supabase } from '../lib/supabase'
import { ldb, SYNC_TABLES } from '../cloud/localdb'
import { useBusiness } from '../cloud/business'
import { todayISO } from '../lib/format'
import { Button, Card, Input, Modal } from './ui'

// Ajustes → «Privacidad y tus datos»: qué ve GEmprende, descargar los datos y
// borrar la cuenta (derechos de la Ley 1/2016).
export default function PrivacyCard() {
  const { current, businesses } = useBusiness()
  const [confirm, setConfirm] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Descarga TODO lo de los negocios de esta cuenta que hay en el teléfono.
  async function download() {
    const out: Record<string, unknown> = { exportado: new Date().toISOString(), negocios: [] as unknown[] }
    for (const b of businesses) {
      const data: Record<string, unknown[]> = {}
      for (const t of SYNC_TABLES) {
        const rows = await (ldb as any)[t].where('businessId').equals(b.id).toArray()
        data[t] = rows.map(({ dirty: _d, ...r }: any) => r)
      }
      ;(out.negocios as unknown[]).push({ negocio: b, datos: data })
    }
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `gemprende-mis-datos-${todayISO()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  async function deleteAccount() {
    setBusy(true)
    setError('')
    const { error: e } = await supabase.rpc('delete_my_account')
    if (e) {
      setError(/fetch|network|Failed/i.test(e.message) ? 'Necesitas internet para borrar la cuenta. Inténtalo con conexión.' : 'No se pudo borrar la cuenta. Inténtalo de nuevo.')
      setBusy(false)
      return
    }
    // Limpia también todo lo guardado en este teléfono.
    try { await ldb.delete() } catch { /* */ }
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('gemprende') || k.startsWith('sb-')).forEach((k) => localStorage.removeItem(k))
    } catch { /* */ }
    window.location.replace('/')
  }

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><ShieldCheck size={20} weight="duotone" className="text-teal-700" /> Privacidad y tus datos</h2>
      <p className="text-sm text-slate-600">
        Solo tú y quien invites veis tu negocio. El equipo de GEmprende solo ve <b>totales del mes</b> (ventas, gastos,
        lo que te deben) para ayudarte y hacer estadísticas anónimas. <b>No puede ver</b> tus clientes, tus facturas ni tus fichas.
      </p>
      <a href="#/privacidad" className="mt-2 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-teal-700">Leer la política de privacidad <ArrowSquareOut size={14} /></a>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" onClick={download}><DownloadSimple size={18} /> Descargar mis datos</Button>
        <Button variant="outline" onClick={() => { setConfirm(true); setTyped(''); setError('') }} className="!text-red-600"><Trash size={18} /> Borrar mi cuenta</Button>
      </div>

      <Modal open={confirm} onClose={() => !busy && setConfirm(false)} title="Borrar mi cuenta">
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Se borrarán <b>para siempre</b> tu cuenta y {businesses.length === 1 ? `tu negocio «${current?.name}»` : `tus ${businesses.length} negocios`}{' '}
            con todas sus ventas, facturas, clientes y fichas, en la nube y en este teléfono. Si eres empleado en otro
            negocio, dejarás de tener acceso. <b>No se puede deshacer.</b>
          </p>
          <p className="text-sm text-slate-600">Antes, si quieres, pulsa «Descargar mis datos» para guardar una copia.</p>
          <label className="block text-sm font-semibold text-slate-700">
            Escribe <b>BORRAR</b> para confirmar
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1.5" autoComplete="off" />
          </label>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={busy} className="flex-1">Cancelar</Button>
            <Button onClick={deleteAccount} disabled={busy || typed.trim().toUpperCase() !== 'BORRAR'} className="flex-1 !bg-red-600 hover:!bg-red-700">
              {busy ? 'Borrando…' : 'Borrar para siempre'}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  )
}
