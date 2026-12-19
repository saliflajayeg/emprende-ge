import type { Unit, Transaction, RentFreq } from '../cloud/localdb'
import { monthLabel } from './format'

// Lógica común de cobros de alquiler: la usan la pantalla de Alquileres, el
// informe del mes y el informe personalizado, para que los tres digan lo mismo.

// Meses que cubre cada frecuencia de pago (trimestral = 3 meses seguidos).
export const SPAN: Record<RentFreq, number> = { monthly: 1, bimonthly: 2, quarterly: 3, fourmonthly: 4, semiannual: 6, annual: 12 }
export const mIdx = (ym: string) => { const [y, m] = ym.split('-').map(Number); return y * 12 + (m - 1) }
export const ymFromIdx = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`

// Mes desde el que cuenta un pago: el guardado en `period` (YYYY-MM); en pagos
// antiguos, el de la fecha del pago.
export const payStart = (t: Transaction) => (t.period && /^\d{4}-\d{2}$/.test(t.period) ? t.period : t.date.slice(0, 7))

// ¿Este pago cubre el mes `ym`? Un pago cubre SPAN meses seguidos desde su inicio.
export const covers = (u: Unit, t: Transaction, ym: string) => {
  const start = mIdx(payStart(t))
  const i = mIdx(ym)
  return i >= start && i < start + SPAN[u.frequency ?? 'monthly']
}

/** Pago de alquiler que cubre el mes `ym` para esa unidad (si lo hay). */
export const paymentFor = (u: Unit, txs: Transaction[], ym: string) =>
  txs.find((t) => t.unitId === u.id && t.kind === 'income' && covers(u, t, ym))

export type RentState = 'paid' | 'covered' | 'pending'
export interface RentStatus {
  unit: Unit
  ym: string
  state: RentState
  payment?: Transaction // el pago del mes (pagado) o el anterior que lo cubre (cubierto)
}

/**
 * ¿Le toca pagar a esta unidad en el mes `ym`? Mensual: todos los meses. Trimestral,
 * anual…: cada SPAN meses contando desde su último pago (si nunca ha pagado, desde
 * su fecha de pago o, si no la tiene, desde el mes en que se dio de alta). Así un
 * trimestral pagado en octubre vuelve a deber en enero, no en noviembre ni diciembre.
 * Si la fecha de pago es posterior al último pago, el calendario sigue esa fecha
 * (salvo que caiga dentro de lo ya pagado). Un mensual con pagos nunca se salta un
 * mes por cambiar la fecha: así no se esconde una deuda.
 */
export function isDueMonth(u: Unit, txs: Transaction[], ym: string): boolean {
  const span = SPAN[u.frequency ?? 'monthly']
  const i = mIdx(ym)
  const starts = txs
    .filter((t) => t.unitId === u.id && t.kind === 'income')
    .map((t) => mIdx(payStart(t)))
    .filter((s) => s <= i)
  const first = u.dueDate ? mIdx(u.dueDate.slice(0, 7)) : null
  let anchor: number
  if (!starts.length) {
    // Sin pagos: no se debe nada antes de la fecha de pago o del alta.
    anchor = first ?? mIdx((u.createdAt || ym).slice(0, 7))
  } else {
    const last = Math.max(...starts)
    anchor = first === null || span === 1 || last >= first ? last : Math.max(first, last + span)
  }
  return i >= anchor && (i - anchor) % span === 0
}

/**
 * Estado del alquiler de cada unidad en cada mes de `fromYm`..`toYm`, SOLO en los
 * meses en que le toca pagar:
 * - paid: el pago de ese periodo se ha recibido
 * - pending: le toca pagar ese mes y aún no se ha recibido el pago
 * Los meses ya cubiertos por un pago anterior (2.º y 3.er mes de un trimestral…)
 * no aparecen, y tampoco las unidades vacías sin pagos.
 */
export function rentStatuses(units: Unit[], txs: Transaction[], fromYm: string, toYm: string): RentStatus[] {
  const out: RentStatus[] = []
  for (let i = mIdx(fromYm); i <= mIdx(toYm); i++) {
    const ym = ymFromIdx(i)
    for (const u of units) {
      const pay = paymentFor(u, txs, ym)
      if (pay) {
        if (mIdx(payStart(pay)) === i) out.push({ unit: u, ym, state: 'paid', payment: pay })
        // cubierto por un pago anterior: no se lista
      } else if (u.status === 'occupied' && isDueMonth(u, txs, ym)) {
        out.push({ unit: u, ym, state: 'pending' })
      }
    }
  }
  return out
}

/** Día exacto en que vence el pago del mes `ym` (el 31 pasa a 30 o 28 si hace falta). */
export function dueDateIn(u: Unit, ym: string): string | null {
  if (!u.dueDate) return null
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${ym}-${String(Math.min(Number(u.dueDate.slice(8, 10)), lastDay)).padStart(2, '0')}`
}

export interface RentDue {
  unit: Unit
  ym: string // mes que hay que cobrar
  date: string // día en que vence (YYYY-MM-DD)
  days: number // días que faltan (negativo = vencido)
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/** Cobros sin recibir de una unidad desde su fecha de pago hasta el mes `toYm`. */
function unpaidDues(u: Unit, txs: Transaction[], today: string, toYm: string): RentDue[] {
  if (u.status !== 'occupied' || !u.dueDate) return []
  const out: RentDue[] = []
  for (let i = mIdx(u.dueDate.slice(0, 7)); i <= mIdx(toYm); i++) {
    const ym = ymFromIdx(i)
    if (paymentFor(u, txs, ym) || !isDueMonth(u, txs, ym)) continue
    const date = dueDateIn(u, ym)!
    out.push({ unit: u, ym, date, days: daysBetween(today, date) })
  }
  return out
}

/** Próximo cobro de la unidad: el más antiguo sin pagar o, si está al día, el siguiente. */
export function nextDue(u: Unit, txs: Transaction[], today: string): RentDue | null {
  if (!u.dueDate) return null
  // 24 meses por delante bastan aunque haya pagado un año o más por adelantado.
  const from = Math.max(mIdx(u.dueDate.slice(0, 7)), mIdx(today.slice(0, 7)))
  return unpaidDues(u, txs, today, ymFromIdx(from + 24))[0] ?? null
}

/** A quién hay que cobrar: pagos vencidos y los que vencen en los próximos `ahead` días. */
export function rentReminders(units: Unit[], txs: Transaction[], today: string, ahead: number): RentDue[] {
  const limit = new Date(Date.parse(today) + ahead * 86_400_000).toISOString().slice(0, 7)
  return units
    .flatMap((u) => unpaidDues(u, txs, today, limit))
    .filter((d) => d.days <= ahead)
    .sort((a, b) => a.date.localeCompare(b.date) || a.unit.name.localeCompare(b.unit.name))
}

/** Filas listas para el PDF: primero lo pendiente, luego lo pagado y lo cubierto. */
export function statusRowsForReport(list: RentStatus[]) {
  const order: Record<RentState, number> = { pending: 0, paid: 1, covered: 2 }
  return [...list]
    .sort((a, b) => order[a.state] - order[b.state] || a.ym.localeCompare(b.ym) || a.unit.name.localeCompare(b.unit.name))
    .map((s) => ({
      unit: s.unit.name,
      tenant: s.unit.tenantName ?? '',
      month: cap(monthLabel(s.ym)),
      rent: s.unit.rent || 0,
      state: s.state,
      paidDate: s.state === 'paid' ? s.payment?.date : undefined,
      paidAmount: s.state === 'paid' ? s.payment?.amount : undefined,
      coveredFrom: s.state === 'covered' && s.payment ? cap(monthLabel(payStart(s.payment))) : undefined,
    }))
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
