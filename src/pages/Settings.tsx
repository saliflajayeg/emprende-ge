import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ldb, removeRow, type Kind, type Category } from '../cloud/localdb'
import { useBusiness } from '../cloud/business'
import { useAuth } from '../cloud/auth'
import { legacySummary, importLegacy, type LegacySummary } from '../cloud/importLegacy'
import { fileToDataURL } from '../lib/image'
import { BUSINESS_TYPES, MODULES, TOGGLEABLE, MODULE_DEPS, modulesFor, withDeps, type ModuleId } from '../modules'
import { Card, Button, Field, Input, Select } from '../components/ui'
import PrivacyCard from '../components/PrivacyCard'
import { Storefront, Camera, BellRinging, UsersThree, DownloadSimple, LinkSimple, CloudCheck, UserPlus, X, Trash, WarningOctagon } from '@phosphor-icons/react'
import { pushState, isSubscribed, enablePush, disablePush, type PushState } from '../lib/push'

const TABLE_LABEL: Record<string, string> = {
  transactions: 'movimientos', contacts: 'contactos', items: 'catálogo', invoices: 'facturas',
  appointments: 'citas', jobs: 'trabajos', employees: 'empleados', records: 'fichas', recordEntries: 'seguimientos',
}

const PALETTE = ['#0d9488', '#0ea5e9', '#8b5cf6', '#ef4444', '#f97316', '#eab308', '#84cc16', '#ec4899', '#6366f1']

// Editor de categorías (a nivel de módulo para que el input NO pierda el foco al
// escribir; si estuviera definido dentro de Settings se recrearía en cada tecla).
function CatList({
  title, cats, value, onChange, onAdd, onDelete,
}: {
  title: string
  cats: Category[]
  value: string
  onChange: (v: string) => void
  onAdd: () => void
  onDelete: (id?: string) => void
}) {
  return (
    <div>
      <div className="mb-2 text-sm font-semibold text-slate-600">{title}</div>
      <div className="mb-2 flex flex-wrap gap-2">
        {cats.map((c) => (
          <span
            key={c.id}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-sm"
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
            {c.name}
            <button onClick={() => onDelete(c.id)} aria-label="Quitar" className="text-slate-300 hover:text-red-500"><X size={14} weight="bold" /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          placeholder="Nueva categoría…"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onAdd()}
        />
        <Button variant="outline" onClick={onAdd}>Añadir</Button>
      </div>
    </div>
  )
}

// Tarjeta de avisos push (a nivel de módulo: estado propio, no afecta al resto).
function PushCard({ businessId }: { businessId: string }) {
  const [state, setState] = useState<PushState>('default')
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    setState(pushState())
    isSubscribed().then(setSubscribed)
  }, [])

  async function enable() {
    setBusy(true); setMsg('')
    const r = await enablePush(businessId)
    if (r.ok) { setSubscribed(true); setState('granted'); setMsg('✓ Avisos activados en este dispositivo.') }
    else if (r.reason === 'denied') setMsg('Has bloqueado los avisos. Permítelos en los ajustes del navegador para este sitio.')
    else if (r.reason === 'unsupported') setMsg('Este navegador no soporta avisos. En iPhone, instala la app en la pantalla de inicio.')
    else setMsg('No se pudo activar. Inténtalo de nuevo.' + (r.reason ? ` (${r.reason})` : ''))
    setBusy(false)
  }
  async function disable() {
    setBusy(true); await disablePush(); setSubscribed(false); setMsg('Avisos desactivados en este dispositivo.'); setBusy(false)
  }

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><BellRinging size={20} weight="duotone" className="text-teal-700" /> Avisos de nuevas solicitudes</h2>
      <p className="mb-3 text-sm text-slate-500">
        Recibe una notificación cuando un cliente te pida una <b>cita</b> o haga un <b>pedido</b> desde tu enlace,
        aunque no tengas la app abierta.
      </p>
      {state === 'unsupported' ? (
        <p className="text-sm text-amber-600">
          Tu navegador no soporta avisos. En iPhone, añade la app a la pantalla de inicio y ábrela desde ahí.
        </p>
      ) : subscribed ? (
        <Button variant="outline" onClick={disable} disabled={busy}>{busy ? 'Un momento…' : 'Desactivar avisos'}</Button>
      ) : (
        <Button onClick={enable} disabled={busy}>{busy ? 'Activando…' : <><BellRinging size={18} weight="fill" /> Activar avisos</>}</Button>
      )}
      {msg && <p className="mt-2 text-xs text-slate-500">{msg}</p>}
      <p className="mt-2 text-xs text-slate-400">Debes activarlo en cada dispositivo donde quieras recibir los avisos.</p>
    </Card>
  )
}

// Zona peligrosa: eliminar el negocio entero (solo el dueño ve Ajustes).
// Para evitar accidentes hay que escribir el nombre del negocio antes de confirmar.
function DeleteBusinessCard({ id, name }: { id: string; name: string }) {
  const { deleteBusiness } = useBusiness()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const target = name.trim() || 'ELIMINAR'
  const matches = typed.trim().toLowerCase() === target.toLowerCase()

  async function run() {
    if (!matches || busy) return
    setBusy(true); setError('')
    try {
      await deleteBusiness(id)
      navigate('/', { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Card className="border-red-200 bg-red-50/40">
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-red-700"><WarningOctagon size={20} weight="duotone" /> Eliminar el negocio</h2>
      <p className="text-sm text-slate-600">
        Borra <b>para siempre</b> este negocio y todos sus datos: ingresos, gastos, facturas, contactos, catálogo,
        citas y el acceso de tu empleado. Se borra de la nube y de todos los teléfonos. <b>No se puede deshacer.</b>
      </p>
      {!open ? (
        <Button variant="outline" onClick={() => setOpen(true)} className="mt-3 !text-red-600 !ring-red-200">
          <Trash size={18} /> Eliminar este negocio…
        </Button>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-slate-600">
            Consejo: antes, descarga tus informes desde <b>Informes</b> si quieres guardar una copia.
          </p>
          <Field label={`Para confirmar, escribe el nombre del negocio: «${target}»`}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={target} autoComplete="off" />
          </Field>
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setOpen(false); setTyped(''); setError('') }} disabled={busy}>Cancelar</Button>
            <Button variant="danger" onClick={run} disabled={!matches || busy}>
              {busy ? 'Eliminando…' : <><Trash size={18} weight="bold" /> Eliminar para siempre</>}
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

export default function Settings() {
  const { current, updateBusiness, members, createInvite, removeMember } = useBusiness()
  const { user } = useAuth()
  const bid = current?.id ?? ''
  const categories = useLiveQuery(() => (bid ? ldb.categories.where('businessId').equals(bid).toArray() : []), [bid])
  const [msg, setMsg] = useState('')
  const [newCat, setNewCat] = useState<{ income: string; expense: string }>({ income: '', expense: '' })
  const [invite, setInvite] = useState<string | null>(null)
  const [inviteBusy, setInviteBusy] = useState(false)
  const [legacy, setLegacy] = useState<LegacySummary | null>(null)
  const [importBusy, setImportBusy] = useState(false)

  useEffect(() => {
    if (bid) legacySummary(bid).then(setLegacy).catch(() => setLegacy(null))
  }, [bid])

  if (!current || !categories) return <div className="text-slate-400">Cargando…</div>

  const flash = (t: string) => {
    setMsg(t)
    setTimeout(() => setMsg(''), 2500)
  }

  async function saveBiz(patch: Record<string, any>) {
    await updateBusiness(patch)
    flash('Guardado ✓')
  }

  async function onLogo(file?: File) {
    if (!file) return
    try {
      const dataUrl = await fileToDataURL(file, 256, 0.9, 'image/png')
      await updateBusiness({ logo: dataUrl })
      flash('Logo actualizado ✓')
    } catch (e) {
      flash('Error: ' + (e as Error).message)
    }
  }

  const enabled = (current.enabledModules as ModuleId[] | undefined) ?? modulesFor(current.businessType)

  async function changeType(type: string) {
    if (!confirm('Esto ajustará los módulos visibles del menú a los de ese tipo de negocio. ¿Continuar?')) return
    await updateBusiness({
      businessType: type,
      enabledModules: withDeps(modulesFor(type)),
      sector: BUSINESS_TYPES.find((b) => b.id === type)?.label ?? '',
    })
    flash('Módulos actualizados ✓')
  }

  async function toggleModule(id: ModuleId) {
    const s = new Set(enabled)
    if (s.has(id)) {
      s.delete(id)
    } else {
      // Al activar un módulo se activan también sus dependencias
      // (servicios→citas, productos/ingredientes→stock).
      s.add(id)
      for (const dep of MODULE_DEPS[id] ?? []) s.add(dep)
    }
    await updateBusiness({ enabledModules: [...s] })
  }

  async function addCategory(kind: Kind) {
    const name = newCat[kind].trim()
    if (!name) return
    await ldb.categories.add({ kind, name, color: PALETTE[Math.floor(Math.random() * PALETTE.length)] } as Category)
    setNewCat((s) => ({ ...s, [kind]: '' }))
  }

  async function delCategory(id?: string) {
    if (!id) return
    if (confirm('¿Eliminar la categoría? Los movimientos existentes quedarán sin categoría.'))
      await removeRow('categories', id)
  }

  async function genInvite() {
    setInviteBusy(true)
    try {
      setInvite(await createInvite())
    } catch (e) {
      flash('Error: ' + (e as Error).message)
    }
    setInviteBusy(false)
  }

  async function kickMember(userId: string, name: string) {
    if (!confirm(`¿Quitar a "${name}" del negocio? Perderá el acceso a estos datos.`)) return
    try {
      await removeMember(userId)
      flash('Empleado quitado ✓')
    } catch (e) {
      flash('Error: ' + (e as Error).message)
    }
  }

  async function runImport() {
    if (!bid) return
    if (!confirm('Se copiarán tus datos anteriores de este dispositivo a este negocio en la nube. ¿Continuar?')) return
    setImportBusy(true)
    try {
      const done = await importLegacy(bid)
      const total = Object.values(done).reduce((s, n) => s + n, 0)
      flash(`Importados ${total} registros ✓`)
      setLegacy(await legacySummary(bid))
    } catch (e) {
      flash('Error: ' + (e as Error).message)
    }
    setImportBusy(false)
  }

  const employee = members.find((m) => m.role === 'employee')
  const bookingUrl = `https://emprendege.mercadosemu.com/#/reservar/${bid}`

  async function copyBooking() {
    try { await navigator.clipboard.writeText(bookingUrl); flash('Enlace copiado ✓') } catch { flash('Copia el enlace manualmente') }
  }
  function shareBooking() {
    const text = `Pide tu cita en ${current!.name}: ${bookingUrl}`
    const nav = navigator as any
    if (nav.share) { nav.share({ title: current!.name, text, url: bookingUrl }).catch(() => {}) }
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Ajustes</h1>
        {msg && <span className="text-sm font-medium text-teal-600">{msg}</span>}
      </div>

      <Card>
        <h2 className="mb-4 font-semibold text-slate-800">Datos del negocio</h2>

        <div className="mb-4 flex items-center gap-4">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-400">
            {current.logo ? <img src={current.logo} alt="Logo" className="h-full w-full object-contain" /> : <Storefront size={32} weight="duotone" />}
          </div>
          <div className="space-y-1">
            <div className="text-sm font-medium text-slate-700">Logo del negocio</div>
            <p className="text-xs text-slate-400">Aparecerá en tus facturas y recibos. PNG o JPG.</p>
            <div className="flex gap-2 pt-1">
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <Camera size={18} /> {current.logo ? 'Cambiar logo' : 'Subir logo'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0] || undefined)} />
              </label>
              {current.logo && (
                <button onClick={() => saveBiz({ logo: null })} className="text-sm text-red-500 hover:underline">Quitar</button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre del negocio">
            <Input defaultValue={current.name} onBlur={(e) => saveBiz({ name: e.target.value })} />
          </Field>
          <Field label="Propietario/a">
            <Input defaultValue={current.ownerName} onBlur={(e) => saveBiz({ ownerName: e.target.value })} />
          </Field>
          <Field label="Tipo de negocio">
            <Select value={current.businessType ?? 'other'} onChange={(e) => changeType(e.target.value)}>
              {BUSINESS_TYPES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </Select>
          </Field>
          <Field label="Moneda">
            <Select defaultValue={current.currency} onChange={(e) => saveBiz({ currency: e.target.value })}>
              <option value="XAF">XAF (Franco CFA)</option>
              <option value="EUR">EUR (Euro)</option>
              <option value="USD">USD (Dólar)</option>
            </Select>
          </Field>
          <Field label="Teléfono">
            <Input defaultValue={current.phone} onBlur={(e) => saveBiz({ phone: e.target.value })} />
          </Field>
          <Field label="Dirección">
            <Input defaultValue={current.address} onBlur={(e) => saveBiz({ address: e.target.value })} />
          </Field>
          <Field label="Nombre del módulo de fichas" className="sm:col-span-2">
            <Input
              defaultValue={current.recordsLabel}
              placeholder="Fichas, Clientes, Expedientes, Pacientes…"
              onBlur={(e) => saveBiz({ recordsLabel: e.target.value || 'Fichas' })}
            />
          </Field>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Los cambios se guardan al salir de cada campo. «Nombre del módulo de fichas» cambia cómo se
          llama la sección de expedientes en el menú (p. ej. «Clientes» para una peluquería, «Niños» para una acogida).
        </p>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold text-slate-800">Módulos visibles en el menú</h2>
        <p className="mb-4 text-sm text-slate-500">
          Activa o desactiva los módulos que quieres ver. El tipo de negocio elige unos por defecto,
          pero puedes personalizarlo.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TOGGLEABLE.map((id) => {
            const on = enabled.includes(id)
            const m = MODULES[id]
            return (
              <button
                key={id}
                onClick={() => toggleModule(id)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                  on ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-400 hover:border-slate-300'
                }`}
              >
                <span>{m.icon}</span>
                <span className="flex-1 truncate">{id === 'records' ? current.recordsLabel || m.label : m.label}</span>
                <span className={`text-xs ${on ? 'text-teal-600' : 'text-slate-300'}`}>{on ? '●' : '○'}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Panel, Informes y Ajustes siempre están visibles. Al activar <b>Servicios</b> se añaden las <b>Citas</b>,
          y al activar <b>Productos</b> o <b>Ingredientes</b> se añade el <b>Stock</b>.
        </p>
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold text-slate-800">Categorías</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          <CatList
            title="Ingresos"
            cats={categories.filter((c) => c.kind === 'income')}
            value={newCat.income}
            onChange={(v) => setNewCat((s) => ({ ...s, income: v }))}
            onAdd={() => addCategory('income')}
            onDelete={delCategory}
          />
          <CatList
            title="Gastos"
            cats={categories.filter((c) => c.kind === 'expense')}
            value={newCat.expense}
            onChange={(v) => setNewCat((s) => ({ ...s, expense: v }))}
            onAdd={() => addCategory('expense')}
            onDelete={delCategory}
          />
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><UsersThree size={20} weight="duotone" className="text-teal-700" /> Equipo (acceso compartido)</h2>
        <p className="mb-3 text-sm text-slate-500">
          Da acceso a <b>una</b> persona más (un empleado). Comparte con ella los mismos datos, en tiempo real y
          también sin conexión. El empleado puede registrar y editar, pero no borra, ni ve Informes ni Ajustes.
        </p>

        <div className="space-y-2">
          {members.map((m) => (
            <div key={m.userId} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-slate-800">
                  {m.name || (m.role === 'owner' ? 'Dueño/a' : 'Empleado')}
                  {m.userId === user?.id && <span className="ml-1 text-xs text-slate-400">(tú)</span>}
                </div>
                <div className="text-xs text-slate-400">{m.role === 'owner' ? 'Dueño/a' : 'Empleado'}</div>
              </div>
              {m.role === 'employee' && (
                <button onClick={() => kickMember(m.userId, m.name)} className="text-sm text-red-500 hover:underline">
                  Quitar
                </button>
              )}
            </div>
          ))}
        </div>

        {!employee && (
          <div className="mt-3">
            {invite ? (
              <div className="rounded-lg bg-teal-50 p-4 text-center">
                <div className="text-xs uppercase text-teal-700">Código de invitación</div>
                <div className="my-1 font-mono text-3xl font-bold tracking-widest text-teal-800">{invite}</div>
                <p className="text-xs text-slate-500">
                  Dáselo a tu empleado. En su móvil: abre GEmprende → crea su cuenta → «Trabajo para un negocio» → escribe este código.
                </p>
              </div>
            ) : (
              <Button onClick={genInvite} disabled={inviteBusy}>
                {inviteBusy ? 'Generando…' : <><UserPlus size={18} weight="bold" /> Invitar a un empleado</>}
              </Button>
            )}
          </div>
        )}
      </Card>

      {legacy?.found && (
        <Card className="border-teal-200 bg-teal-50/40">
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><DownloadSimple size={20} weight="duotone" className="text-teal-700" /> Importar datos anteriores</h2>
          {legacy.imported ? (
            <p className="text-sm text-slate-500">
              Ya importaste los datos de este dispositivo a este negocio. Si necesitas volver a hacerlo,
              recarga la página con conexión.
            </p>
          ) : (
            <>
              <p className="mb-2 text-sm text-slate-600">
                Hemos encontrado datos de la versión anterior guardados en <b>este dispositivo</b>. Puedes
                copiarlos a tu negocio en la nube (se suman a lo que ya tengas; no se borra nada).
              </p>
              <div className="mb-3 flex flex-wrap gap-2 text-xs">
                {Object.entries(legacy.counts)
                  .filter(([k, n]) => k !== 'categories' && n > 0)
                  .map(([k, n]) => (
                    <span key={k} className="rounded-full bg-white px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                      {n} {TABLE_LABEL[k] ?? k}
                    </span>
                  ))}
              </div>
              <Button onClick={runImport} disabled={importBusy}>
                {importBusy ? 'Importando…' : <><DownloadSimple size={18} weight="bold" /> Importar mis datos anteriores</>}
              </Button>
              <p className="mt-2 text-xs text-slate-400">
                Hazlo en el móvil donde usabas la app antes. Los datos antiguos no se borran de tu dispositivo.
              </p>
            </>
          )}
        </Card>
      )}

      {current?.id && <PushCard businessId={current.id} />}

      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><LinkSimple size={20} weight="duotone" className="text-teal-700" /> Enlace de reservas</h2>
        <p className="mb-3 text-sm text-slate-500">
          Comparte este enlace en tus redes sociales o WhatsApp. Tus clientes podrán <b>pedir cita</b> eligiendo
          servicio y día; te llegará como <b>solicitud por aprobar</b> en la sección de Citas.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            readOnly
            value={bookingUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600"
          />
          <Button variant="outline" onClick={copyBooking}>Copiar</Button>
          <Button onClick={shareBooking}>Compartir</Button>
        </div>
        <p className="mt-2 text-xs text-slate-400">Consejo: activa el módulo <b>Servicios</b> para que aparezcan tus servicios en el enlace.</p>
      </Card>

      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800"><CloudCheck size={20} weight="duotone" className="text-teal-700" /> Tus datos en la nube</h2>
        <p className="text-sm text-slate-500">
          Tus datos se guardan en este dispositivo y se sincronizan automáticamente a la nube cuando hay conexión.
          Puedes trabajar sin red: todo se subirá solo al reconectar. Al iniciar sesión en otro dispositivo (o al
          añadir a un empleado) verás la misma información.
        </p>
      </Card>

      <PrivacyCard />

      <DeleteBusinessCard id={current.id} name={current.name} />
    </div>
  )
}
