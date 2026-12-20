import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { keysToCamel } from './api'
import { useBusiness } from './business'
import { money, formatDate, currentMonthKey, monthLabel, todayISO } from '../lib/format'
import { Card, StatCard, Input, Select, EmptyState } from '../components/ui'
import { BUSINESS_TYPES } from '../modules'
import { ShieldCheck, ChartBar } from '@phosphor-icons/react'

interface BizRow {
  id: string
  name: string
  sector: string
  businessType: string
  ownerName: string
  currency: string
  createdAt: string
}
// Totales por negocio y mes que da la función admin_business_stats() de la base de
// datos. El admin NO puede leer movimientos, clientes, facturas ni fichas.
interface StatRow { businessId: string; month: string; income: number; expense: number; pendingIn: number; movements: number; invoices: number; lastActivity: string | null }
// Medias anónimas por sector (solo grupos de 5 negocios o más)
interface SectorRow { sector: string; month: string; businesses: number; avgIncome: number; avgExpense: number; avgNet: number; pctLosing: number; totalIncome: number }
interface MemRow { businessId: string; role: 'owner' | 'employee' }

interface Metrics {
  income: number
  expense: number
  net: number
  txCount: number
  monthIncome: number
  monthExpense: number
  pendingIn: number
  lastActivity: string
  members: number
  daysIdle: number | null
}

function insights(m: Metrics): { text: string; tone: 'bad' | 'warn' | 'good' }[] {
  const out: { text: string; tone: 'bad' | 'warn' | 'good' }[] = []
  if (m.txCount === 0) {
    out.push({ text: 'Aún no registra movimientos', tone: 'warn' })
    return out
  }
  if (m.monthExpense > m.monthIncome) out.push({ text: 'Este mes gasta más de lo que ingresa', tone: 'bad' })
  else if (m.monthIncome > 0) out.push({ text: 'Este mes va en positivo', tone: 'good' })
  if (m.pendingIn > 0) out.push({ text: `Cobros pendientes: ${money(m.pendingIn)}`, tone: 'warn' })
  if (m.daysIdle !== null && m.daysIdle >= 14) out.push({ text: `Sin actividad hace ${m.daysIdle} días`, tone: 'warn' })
  return out
}

const TONE: Record<'bad' | 'warn' | 'good', string> = {
  bad: 'bg-red-50 text-red-700',
  warn: 'bg-amber-50 text-amber-700',
  good: 'bg-teal-50 text-teal-700',
}

function daysBetween(iso: string): number | null {
  if (!iso) return null
  const then = new Date(iso + 'T00:00:00')
  const now = new Date(todayISO() + 'T00:00:00')
  return Math.round((now.getTime() - then.getTime()) / 86400000)
}

export default function AdminPanel() {
  const { isAdmin } = useBusiness()
  const [biz, setBiz] = useState<BizRow[]>([])
  const [stats, setStats] = useState<StatRow[]>([])
  const [sectors, setSectors] = useState<SectorRow[]>([])
  const [statsError, setStatsError] = useState('')
  const [mems, setMems] = useState<MemRow[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'activity' | 'income' | 'net'>('activity')

  useEffect(() => {
    if (!isAdmin) { setLoading(false); return }
    ;(async () => {
      const [{ data: b }, st, sec, { data: m }] = await Promise.all([
        supabase.from('businesses').select('id,name,sector,business_type,owner_name,currency,created_at').order('created_at'),
        supabase.rpc('admin_business_stats'),
        supabase.rpc('admin_sector_stats', { p_min: 5 }),
        supabase.from('members').select('business_id,role'),
      ])
      setBiz((b ?? []).map((r) => keysToCamel<BizRow>(r)))
      if (st.error) {
        // Base de datos aún sin migracion_privacidad.sql: se calculan los mismos
        // totales leyendo los movimientos, como antes.
        setStatsError('Falta ejecutar supabase/migracion_privacidad.sql en Supabase.')
        const { data: t } = await supabase.from('transactions').select('business_id,kind,amount,date,status')
        const agg = new Map<string, StatRow>()
        for (const r of (t ?? []) as any[]) {
          const month = String(r.date).slice(0, 7)
          const k = `${r.business_id}|${month}`
          const s = agg.get(k) ?? { businessId: r.business_id, month, income: 0, expense: 0, pendingIn: 0, movements: 0, invoices: 0, lastActivity: null }
          const amt = +r.amount || 0
          if (r.kind === 'income') { s.income += amt; if (r.status === 'pending') s.pendingIn += amt } else s.expense += amt
          s.movements++
          if (!s.lastActivity || r.date > s.lastActivity) s.lastActivity = r.date
          agg.set(k, s)
        }
        setStats([...agg.values()])
      } else {
        // Postgres devuelve numeric como texto: se convierte a número.
        setStats(((st.data ?? []) as any[]).map((r) => ({
          businessId: r.business_id, month: r.month, lastActivity: r.last_activity,
          income: +r.income, expense: +r.expense, pendingIn: +r.pending_in, movements: +r.movements, invoices: +r.invoices,
        })))
      }
      setSectors(((sec.data ?? []) as any[]).map((r) => ({
        sector: r.sector, month: r.month, businesses: +r.businesses, avgIncome: +r.avg_income, avgExpense: +r.avg_expense,
        avgNet: +r.avg_net, pctLosing: +r.pct_losing, totalIncome: +r.total_income,
      })))
      setMems((m ?? []).map((r) => keysToCamel<MemRow>(r)))
      setLoading(false)
    })()
  }, [isAdmin])

  const byBiz = useMemo(() => {
    const cm = currentMonthKey()
    const map = new Map<string, Metrics>()
    for (const b of biz) {
      map.set(b.id, { income: 0, expense: 0, net: 0, txCount: 0, monthIncome: 0, monthExpense: 0, pendingIn: 0, lastActivity: '', members: 0, daysIdle: null })
    }
    for (const r of stats) {
      const mx = map.get(r.businessId)
      if (!mx) continue
      mx.txCount += r.movements
      mx.income += r.income
      mx.expense += r.expense
      mx.pendingIn += r.pendingIn
      if (r.month === cm) { mx.monthIncome += r.income; mx.monthExpense += r.expense }
      if (r.lastActivity && r.lastActivity > mx.lastActivity) mx.lastActivity = r.lastActivity
    }
    for (const mm of mems) {
      const mx = map.get(mm.businessId)
      if (mx) mx.members++
    }
    for (const mx of map.values()) {
      mx.net = mx.income - mx.expense
      mx.daysIdle = daysBetween(mx.lastActivity)
    }
    return map
  }, [biz, stats, mems])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = biz
      .filter((b) => !q || `${b.name} ${b.ownerName} ${b.sector}`.toLowerCase().includes(q))
      .map((b) => ({ b, m: byBiz.get(b.id)! }))
    list.sort((a, b) => {
      if (sort === 'income') return b.m.income - a.m.income
      if (sort === 'net') return b.m.net - a.m.net
      // activity: menos días ocioso primero (nulls al final)
      const da = a.m.daysIdle ?? 9999
      const db = b.m.daysIdle ?? 9999
      return da - db
    })
    return list
  }, [biz, byBiz, query, sort])

  if (!isAdmin) return <EmptyState title="Sin acceso" hint="Esta sección es solo para administradores." />
  if (loading) return <div className="text-slate-400">Cargando panel…</div>

  const totalNegocios = biz.length
  const totalMov = stats.reduce((n, r) => n + r.movements, 0)
  // Estadísticas del país: el último mes con algún sector publicable (≥ 5 negocios)
  const sectorMonths = [...new Set(sectors.map((r) => r.month))].sort().reverse()
  const secMonth = sectorMonths[0]
  const secRows = sectors.filter((r) => r.month === secMonth).sort((a, b) => b.businesses - a.businesses)
  const typeLabel = (t: string) => BUSINESS_TYPES.find((x) => x.id === t)?.label ?? 'Otros'
  const activos30 = rows.filter((r) => r.m.daysIdle !== null && r.m.daysIdle <= 30).length

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[1.7rem] font-bold leading-tight text-slate-900">Panel de administración</h1>
        <p className="text-sm text-slate-500">Cómo les va a los negocios, para poder ayudarles.</p>
      </div>

      <div className="flex items-start gap-3 rounded-2xl bg-teal-50 p-4 text-sm text-teal-900 ring-1 ring-teal-100">
        <ShieldCheck size={22} weight="duotone" className="mt-0.5 shrink-0 text-teal-700" />
        <p>
          <b>Privacidad:</b> aquí solo ves <b>totales por mes</b> (ventas, gastos, cobros pendientes y nº de movimientos).
          No puedes ver clientes, descripciones, facturas ni fichas: la base de datos no lo permite.
          Las estadísticas por sector son anónimas y solo aparecen con 5 negocios o más.
        </p>
      </div>
      {statsError && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">{statsError}</p>}

      <Card>
        <h2 className="mb-1 flex items-center gap-2 font-bold text-slate-900"><ChartBar size={20} weight="duotone" className="text-teal-700" /> Cómo les va a los emprendedores</h2>
        <p className="mb-3 text-xs text-slate-500">Medias anónimas por tipo de negocio{secMonth ? ` · ${monthLabel(secMonth)}` : ''}. Solo sectores con 5 negocios o más.</p>
        {secRows.length === 0 ? (
          <p className="text-sm text-slate-400">Aún no hay ningún sector con 5 negocios activos en el mismo mes.</p>
        ) : (
          <div className="space-y-2.5">
            {secRows.map((r) => (
              <div key={r.sector} className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold text-slate-800">{typeLabel(r.sector)}</span>
                  <span className="shrink-0 text-xs text-slate-500">{r.businesses} negocios</span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div><div className="ge-nums text-sm font-bold text-slate-800">{money(r.avgIncome)}</div><div className="text-[11px] text-slate-500">ventas medias</div></div>
                  <div><div className="ge-nums text-sm font-bold text-slate-800">{money(r.avgExpense)}</div><div className="text-[11px] text-slate-500">gastos medios</div></div>
                  <div><div className={`ge-nums text-sm font-bold ${r.avgNet >= 0 ? 'text-teal-700' : 'text-red-600'}`}>{money(r.avgNet)}</div><div className="text-[11px] text-slate-500">ganancia media</div></div>
                </div>
                <div className={`mt-2 inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${r.pctLosing >= 40 ? 'bg-red-50 text-red-700' : 'bg-white text-slate-600'}`}>
                  {r.pctLosing.toLocaleString('es-ES')} % de estos negocios gastó más de lo que vendió
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Negocios" value={String(totalNegocios)} />
        <StatCard label="Activos (30 días)" value={String(activos30)} tone={activos30 ? 'good' : undefined} />
        <StatCard label="Movimientos totales" value={String(totalMov)} />
      </div>

      <Card className="flex flex-wrap items-center gap-3">
        <div className="min-w-[160px] flex-1">
          <Input placeholder="Buscar negocio, dueño o sector…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="w-48">
          <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="activity">Ordenar: más activos</option>
            <option value="income">Ordenar: más ingresos</option>
            <option value="net">Ordenar: mejor beneficio</option>
          </Select>
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState title="Sin negocios" hint="Todavía no hay negocios registrados." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map(({ b, m }) => (
            <Card key={b.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-800">{b.name || 'Sin nombre'}</div>
                  <div className="text-xs text-slate-400">
                    {[b.sector || b.businessType, b.ownerName].filter(Boolean).join(' · ')}
                    {m.members > 1 && ` · ${m.members} personas`}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-sm font-bold ${m.net >= 0 ? 'text-teal-700' : 'text-red-600'}`}>{money(m.net, b.currency)}</div>
                  <div className="text-xs text-slate-400">neto</div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="font-semibold text-teal-700">{money(m.monthIncome, b.currency)}</div>
                  <div className="text-xs text-slate-400">ingresos (mes)</div>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="font-semibold text-red-600">{money(m.monthExpense, b.currency)}</div>
                  <div className="text-xs text-slate-400">gastos (mes)</div>
                </div>
                <div className="rounded-lg bg-slate-50 py-2">
                  <div className="font-semibold text-slate-700">{m.txCount}</div>
                  <div className="text-xs text-slate-400">movimientos</div>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {insights(m).map((ins, i) => (
                  <span key={i} className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[ins.tone]}`}>{ins.text}</span>
                ))}
                <span className="ml-auto text-xs text-slate-400">
                  {m.lastActivity ? `Últ. mov.: ${formatDate(m.lastActivity)}` : 'Sin movimientos'}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
