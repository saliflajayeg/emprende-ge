import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { BellRinging, Phone, WhatsappLogo, CaretRight, CalendarPlus } from '@phosphor-icons/react'
import { ldb, type Unit, type Transaction } from '../cloud/localdb'
import { money, formatDate, todayISO } from '../lib/format'
import { nextDue, rentReminders, type RentDue } from '../lib/rentStatus'
import { intlDigits } from '../lib/phoneContacts'
import { Button, Card, Select } from './ui'

// Avisos de cobro de alquileres: quién tiene el pago vencido o a punto de vencer.
// Se calcula con los datos del teléfono, así que funciona sin internet.

// Con cuántos días de antelación avisar (preferencia de este dispositivo).
const AHEAD_KEY = 'gemprende-rent-ahead'
const AHEAD_OPTIONS = [3, 7, 15, 30]
function readAhead(): number {
  try {
    const n = Number(localStorage.getItem(AHEAD_KEY))
    return AHEAD_OPTIONS.includes(n) ? n : 7
  } catch { return 7 }
}

export function dueText(days: number): string {
  if (days === 0) return 'Vence hoy'
  if (days === 1) return 'Vence mañana'
  if (days > 1) return `Faltan ${days} días`
  return days === -1 ? 'Venció ayer' : `Vencido hace ${-days} días`
}
const chipCls = (days: number) => (days < 0 ? 'bg-red-50 text-red-700' : days <= 1 ? 'bg-amber-100 text-amber-900' : 'bg-amber-50 text-amber-800')

function DueInfo({ d }: { d: RentDue }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="truncate text-sm font-bold text-slate-900">{d.unit.tenantName || 'Sin nombre'}</div>
        <div className="truncate text-xs text-slate-500">{d.unit.name} · {formatDate(d.date)}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className="ge-nums text-sm font-extrabold text-slate-900">{money(d.unit.rent)}</div>
        <span className={`mt-0.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold ${chipCls(d.days)}`}>{dueText(d.days)}</span>
      </div>
    </div>
  )
}

/** Lista completa, con acciones (pantalla de Alquileres). */
export default function RentReminders({ units, txs, onPay, onRemind, onSetDate }: {
  units: Unit[]
  txs: Transaction[]
  onPay: (u: Unit, ym: string) => void
  onRemind: (u: Unit, ym: string, date: string) => void
  onSetDate: (u: Unit) => void
}) {
  const [ahead, setAhead] = useState(readAhead)
  const today = todayISO()
  const list = rentReminders(units, txs, today, ahead)
  const occupied = units.filter((u) => u.status === 'occupied')
  const noDate = occupied.filter((u) => !u.dueDate)
  if (occupied.length === 0) return null

  const next = occupied
    .map((u) => nextDue(u, txs, today))
    .filter((d): d is RentDue => !!d)
    .sort((a, b) => a.date.localeCompare(b.date))[0]

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <BellRinging size={20} weight="duotone" className="text-amber-600" /> Próximos cobros
        </h2>
        <label className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-500">
          Avisar
          <span className="w-24">
            <Select
              aria-label="Días de antelación del aviso"
              value={ahead}
              onChange={(e) => {
                const n = Number(e.target.value)
                setAhead(n)
                try { localStorage.setItem(AHEAD_KEY, String(n)) } catch { /* */ }
              }}
            >
              {AHEAD_OPTIONS.map((n) => <option key={n} value={n}>{n} días</option>)}
            </Select>
          </span>
        </label>
      </div>

      {list.length > 0 ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {list.map((d) => {
            const phone = intlDigits(d.unit.tenantPhone)
            return (
              <li key={`${d.unit.id}-${d.ym}`} className="space-y-2.5 py-3">
                <DueInfo d={d} />
                <div className="flex gap-2">
                  {phone && (
                    <a href={`tel:+${phone}`} className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 active:scale-[0.98]">
                      <Phone size={18} weight="fill" /> Llamar
                    </a>
                  )}
                  <button onClick={() => onRemind(d.unit, d.ym, d.date)} aria-label="Recordar el pago por WhatsApp" title="Recordar el pago por WhatsApp" className="grid min-h-11 w-12 shrink-0 place-items-center rounded-xl bg-[#1DA851] text-white active:scale-95">
                    <WhatsappLogo size={20} weight="fill" />
                  </button>
                  <Button onClick={() => onPay(d.unit, d.ym)} className="flex-1">Cobrado</Button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : next ? (
        <p className="mt-2 text-sm text-slate-600">
          Nada que cobrar en los próximos {ahead} días. El siguiente es <b>{next.unit.tenantName || next.unit.name}</b>, el {formatDate(next.date)}.
        </p>
      ) : (
        <p className="mt-2 text-sm text-slate-600">Pon la fecha de pago de cada inquilino y aquí verás a quién llamar antes de que venza.</p>
      )}

      {noDate.length > 0 && (
        <button onClick={() => onSetDate(noDate[0])} className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-slate-50 px-3 text-left text-sm font-semibold text-teal-800 active:scale-[0.99]">
          <CalendarPlus size={20} weight="duotone" className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            {noDate.length === 1 ? `Poner fecha de pago a ${noDate[0].name}` : `${noDate.length} unidades sin fecha de pago`}
          </span>
          <CaretRight size={16} weight="bold" className="shrink-0 text-slate-400" />
        </button>
      )}
    </Card>
  )
}

/** Aviso resumido para el Panel: solo aparece si hay alguien a quien cobrar. */
export function RentAlert({ bid }: { bid: string }) {
  const navigate = useNavigate()
  const units = useLiveQuery(() => (bid ? ldb.units.where('businessId').equals(bid).toArray() : []), [bid])
  const txs = useLiveQuery(() => (bid ? ldb.transactions.where('businessId').equals(bid).filter((t) => !!t.unitId).toArray() : []), [bid])
  if (!units || !txs) return null
  const list = rentReminders(units, txs, todayISO(), readAhead())
  if (list.length === 0) return null
  const late = list.filter((d) => d.days < 0).length

  return (
    <button onClick={() => navigate('/alquileres')} className="block w-full rounded-2xl bg-white p-4 text-left shadow-[0_8px_24px_-14px_rgba(43,39,34,0.2)] ring-1 ring-amber-200 transition-transform active:scale-[0.99]">
      <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <BellRinging size={20} weight="duotone" className="shrink-0 text-amber-600" />
        <span className="flex-1">
          {list.length === 1 ? '1 alquiler por cobrar' : `${list.length} alquileres por cobrar`}
          {late > 0 && <span className="text-red-600"> · {late} vencido{late === 1 ? '' : 's'}</span>}
        </span>
        <CaretRight size={16} weight="bold" className="shrink-0 text-slate-400" />
      </span>
      <span className="mt-2 block divide-y divide-slate-100">
        {list.slice(0, 3).map((d) => <span key={`${d.unit.id}-${d.ym}`} className="block py-2"><DueInfo d={d} /></span>)}
      </span>
      {list.length > 3 && <span className="block text-xs font-semibold text-teal-700">Ver los {list.length}</span>}
    </button>
  )
}
