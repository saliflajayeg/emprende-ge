import { useMemo, useState, type ReactNode } from 'react'
import { CheckSquare, Square, FilePdf, WhatsappLogo, MagnifyingGlass } from '@phosphor-icons/react'
import type { Unit, Transaction, Category } from '../cloud/localdb'
import type { Business } from '../cloud/business'
import { money, formatDate, monthLabel, currentMonthKey, todayISO } from '../lib/format'
import { rentalsReportPDF, type PdfBusiness, type RentalsReport } from '../lib/pdf'
import { shareRentalsReport } from '../lib/share'
import { rentStatuses, statusRowsForReport, type RentStatus } from '../lib/rentStatus'
import { Button, Input, Textarea } from './ui'

// Informe de alquileres A MEDIDA: el usuario elige el periodo, qué unidades
// (casa, apartamento, local…) y qué gastos entran, y lo descarga o lo envía en PDF.

const ymOf = (iso: string) => iso.slice(0, 7)
const firstDay = (ym: string) => `${ym}-01`
function lastDay(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}
function shiftYm(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

// "Octubre 2026", "Septiembre 2026 – Noviembre 2026" o "05/10/2026 – 20/10/2026"
function periodText(from: string, to: string): string {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  const wholeMonths = from === firstDay(ymOf(from)) && to === lastDay(ymOf(to))
  if (wholeMonths && ymOf(from) === ymOf(to)) return cap(monthLabel(ymOf(from)))
  if (wholeMonths) return `${cap(monthLabel(ymOf(from)))} – ${cap(monthLabel(ymOf(to)))}`
  return `${formatDate(from)} – ${formatDate(to)}`
}

function Step({ n, title, right }: { n: number; title: string; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{n}</span>
        <span className="font-display text-base font-bold text-slate-900">{title}</span>
      </div>
      {right}
    </div>
  )
}

function AllNone({ onAll, onNone }: { onAll: () => void; onNone: () => void }) {
  return (
    <div className="flex gap-1 text-xs font-semibold">
      <button onClick={onAll} className="min-h-8 rounded-full bg-slate-100 px-3 text-slate-700 active:scale-95">Todos</button>
      <button onClick={onNone} className="min-h-8 rounded-full px-3 text-slate-500 active:scale-95">Ninguno</button>
    </div>
  )
}

function Row({ on, onClick, title, sub, amount, amountCls }: { on: boolean; onClick: () => void; title: string; sub: string; amount: string; amountCls: string }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ring-1 transition-[background-color] active:scale-[0.99] ${on ? 'bg-teal-50 ring-teal-300' : 'bg-white ring-slate-200'}`}>
      {on ? <CheckSquare size={22} weight="fill" className="shrink-0 text-teal-700" /> : <Square size={22} className="shrink-0 text-slate-400" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900">{title}</span>
        <span className="block truncate text-xs text-slate-500">{sub}</span>
      </span>
      <span className={`ge-nums shrink-0 text-sm font-bold ${amountCls}`}>{amount}</span>
    </button>
  )
}

export default function RentalReportBuilder({ units, txs, categories, business, initialMonth }: {
  units: Unit[]
  txs: Transaction[]
  categories: Category[]
  business: Business | null
  initialMonth?: string
}) {
  const startYm = initialMonth ?? currentMonthKey()
  const [from, setFrom] = useState(firstDay(startYm))
  const [to, setTo] = useState(lastDay(startYm))
  const [title, setTitle] = useState('Informe de alquileres')
  const [note, setNote] = useState('')
  const [unitIds, setUnitIds] = useState<Set<string>>(new Set())
  const [expenseIds, setExpenseIds] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)

  const inRange = (d: string) => d >= from && d <= to
  const catName = (id?: string) => categories.find((c) => c.id === id)?.name

  // Estado de cada alquiler en cada mes del periodo en que le toca pagar: pagado o
  // pendiente. Los meses futuros no cuentan (no se puede deber lo que aún no ha
  // llegado), salvo que se elija a propósito un periodo que empiece en el futuro.
  const fromYm = ymOf(from)
  const toYm = [ymOf(to), currentMonthKey() < fromYm ? fromYm : currentMonthKey()].sort()[0]
  const statuses = useMemo(() => rentStatuses(units, txs, fromYm, toYm), [units, txs, fromYm, toYm])
  const byUnit = useMemo(() => {
    const m = new Map<string, RentStatus[]>()
    for (const st of statuses) m.set(st.unit.id, [...(m.get(st.unit.id) ?? []), st])
    return m
  }, [statuses])
  const paidOf = (u: Unit) => (byUnit.get(u.id) ?? []).filter((x) => x.state === 'paid').reduce((s, x) => s + (x.payment?.amount ?? 0), 0)
  const pendingOf = (u: Unit) => (byUnit.get(u.id) ?? []).filter((x) => x.state === 'pending').reduce((s) => s + (u.rent || 0), 0)

  const sortedUnits = useMemo(() => [...units].sort((a, b) => a.name.localeCompare(b.name)), [units])
  const expenses = useMemo(
    () => txs.filter((t) => t.kind === 'expense' && inRange(t.date)).sort((a, b) => b.date.localeCompare(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [txs, from, to],
  )
  const expLabel = (t: Transaction) => t.description || catName(t.categoryId) || 'Gasto'
  const q = query.trim().toLowerCase()
  const shownExpenses = q ? expenses.filter((t) => `${expLabel(t)} ${catName(t.categoryId) ?? ''}`.toLowerCase().includes(q)) : expenses

  // Al cambiar el periodo, los gastos marcados que ya no caen dentro se ignoran
  const chosenExpenses = expenses.filter((t) => expenseIds.has(t.id))
  const chosenUnits = sortedUnits.filter((u) => unitIds.has(u.id))
  const totalCollected = chosenUnits.reduce((s, u) => s + paidOf(u), 0)
  const totalPending = chosenUnits.reduce((s, u) => s + pendingOf(u), 0)
  const totalExpense = chosenExpenses.reduce((s, t) => s + t.amount, 0)
  const net = totalCollected - totalExpense
  const empty = chosenUnits.length === 0 && chosenExpenses.length === 0

  const toggle = (set: Set<string>, id: string, apply: (s: Set<string>) => void) => {
    const next = new Set(set)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    apply(next)
  }

  const quick: [string, () => void][] = [
    ['Este mes', () => { const ym = currentMonthKey(); setFrom(firstDay(ym)); setTo(lastDay(ym)) }],
    ['Mes anterior', () => { const ym = shiftYm(currentMonthKey(), -1); setFrom(firstDay(ym)); setTo(lastDay(ym)) }],
    ['Últimos 3 meses', () => { const ym = currentMonthKey(); setFrom(firstDay(shiftYm(ym, -2))); setTo(lastDay(ym)) }],
    ['Este año', () => { const y = todayISO().slice(0, 4); setFrom(`${y}-01-01`); setTo(`${y}-12-31`) }],
  ]

  function build(): { report: RentalsReport; biz: PdfBusiness } {
    const chosen = new Set(chosenUnits.map((u) => u.id))
    const report: RentalsReport = {
      title: title.trim() || 'Informe de alquileres',
      periodLabel: periodText(from, to),
      rows: statusRowsForReport(statuses.filter((x) => chosen.has(x.unit.id))),
      showMonth: fromYm !== toYm,
      expenses: [...chosenExpenses].sort((a, b) => a.date.localeCompare(b.date)).map((t) => ({ concept: expLabel(t), date: t.date, amount: t.amount })),
      totalCollected,
      totalPending,
      totalExpense,
      note,
    }
    const biz: PdfBusiness = {
      businessName: business?.name ?? 'Mi negocio',
      sector: business?.sector,
      address: business?.address,
      phone: business?.phone,
      currency: business?.currency ?? 'XAF',
      logo: business?.logo ?? null,
    }
    return { report, biz }
  }

  async function send() {
    setBusy(true)
    try { const { report, biz } = build(); await shareRentalsReport(report, biz) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      {/* 1) Periodo */}
      <section>
        <Step n={1} title="Periodo" />
        <div className="mb-2.5 flex flex-wrap gap-2">
          {quick.map(([label, fn]) => (
            <button key={label} onClick={fn} className="min-h-9 rounded-full bg-white px-3.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 active:scale-95">{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="text-xs font-semibold text-slate-500">Desde<Input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="mt-1" /></label>
          <label className="text-xs font-semibold text-slate-500">Hasta<Input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className="mt-1" /></label>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">Informe de: <b className="text-slate-700">{periodText(from, to)}</b></p>
      </section>

      {/* 2) Alquileres */}
      <section>
        <Step n={2} title="¿Qué alquileres?" right={units.length > 1 && <AllNone onAll={() => setUnitIds(new Set(units.map((u) => u.id)))} onNone={() => setUnitIds(new Set())} />} />
        {sortedUnits.length === 0 ? (
          <p className="text-sm text-slate-400">Aún no tienes unidades.</p>
        ) : (
          <div className="space-y-2">
            {sortedUnits.map((u) => {
              const got = paidOf(u)
              const owes = pendingOf(u)
              return (
                <Row key={u.id} on={unitIds.has(u.id)} onClick={() => toggle(unitIds, u.id, setUnitIds)}
                  title={u.name} sub={`${u.tenantName ? u.tenantName : 'Sin inquilino'}${owes ? ` · debe ${money(owes)}` : ''}`}
                  amount={owes && !got ? 'Pendiente' : got ? `+${money(got)}` : 'Nada que cobrar'}
                  amountCls={owes && !got ? 'text-xs font-bold text-red-600' : got ? 'text-teal-700' : 'text-xs font-semibold text-slate-400'} />
              )
            })}
          </div>
        )}
      </section>

      {/* 3) Gastos */}
      <section>
        <Step n={3} title="¿Qué gastos?" right={expenses.length > 1 && <AllNone onAll={() => setExpenseIds(new Set(expenses.map((t) => t.id)))} onNone={() => setExpenseIds(new Set())} />} />
        {expenses.length === 0 ? (
          <p className="text-sm text-slate-400">No hay gastos apuntados en este periodo.</p>
        ) : (
          <div className="space-y-2">
            {expenses.length > 6 && (
              <div className="relative">
                <MagnifyingGlass size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar gasto…" className="pl-10" />
              </div>
            )}
            {shownExpenses.map((t) => (
              <Row key={t.id} on={expenseIds.has(t.id)} onClick={() => toggle(expenseIds, t.id, setExpenseIds)}
                title={expLabel(t)} sub={`${formatDate(t.date)}${catName(t.categoryId) && t.description ? ` · ${catName(t.categoryId)}` : ''}`}
                amount={`−${money(t.amount)}`} amountCls="text-red-600" />
            ))}
          </div>
        )}
      </section>

      {/* 4) Título y nota */}
      <section>
        <Step n={4} title="Título y nota" />
        <div className="space-y-2.5">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Informe para el propietario" />
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota opcional (aparece al final del PDF)" />
        </div>
      </section>

      {/* Resumen y acciones, siempre a mano */}
      <div className="sticky bottom-0 -mx-5 -mb-[calc(1.25rem+env(safe-area-inset-bottom))] border-t border-slate-100 bg-white/95 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
          <span className="text-slate-500">
            {chosenUnits.length} alquiler{chosenUnits.length === 1 ? '' : 'es'} · {chosenExpenses.length} gasto{chosenExpenses.length === 1 ? '' : 's'}
            {totalPending > 0 && <span className="block text-xs font-semibold text-red-600">Pendiente de cobro: {money(totalPending)}</span>}
          </span>
          <span className={`ge-nums font-display text-xl font-extrabold ${net >= 0 ? 'text-teal-700' : 'text-red-600'}`}>{money(net)}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={empty} onClick={() => { const { report, biz } = build(); rentalsReportPDF(report, biz) }}><FilePdf size={18} /> Descargar PDF</Button>
          <Button disabled={empty || busy} onClick={send} className="!bg-[#1DA851] hover:!bg-[#178f45]"><WhatsappLogo size={18} weight="fill" /> Enviar</Button>
        </div>
        {empty && <p className="mt-1.5 text-center text-xs text-slate-500">Elige al menos un alquiler o un gasto.</p>}
      </div>
    </div>
  )
}
