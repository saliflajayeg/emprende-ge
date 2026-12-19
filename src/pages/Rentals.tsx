import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ldb, removeRow, type Unit, type UnitType, type UnitStatus, type RentFreq, type Transaction, type Category } from '../cloud/localdb'
import { useBusiness } from '../cloud/business'
import { usePerms } from '../cloud/perms'
import { money, formatDate, todayISO, currentMonthKey, monthLabel } from '../lib/format'
import { Button, Card, Modal, Field, Input, Select, Textarea, EmptyState, IconButton } from '../components/ui'
import { PencilSimple, Trash, ClockCounterClockwise, FilePdf, WhatsappLogo, SlidersHorizontal } from '@phosphor-icons/react'
import RentalReportBuilder from '../components/RentalReportBuilder'
import RentReminders, { dueText } from '../components/RentReminders'
import { intlDigits } from '../lib/phoneContacts'
import { rentalsReportPDF, type PdfBusiness, type RentalsReport } from '../lib/pdf'
import { shareRentalsReport } from '../lib/share'
import { SPAN, mIdx, ymFromIdx, payStart, paymentFor as paymentForMonth, isDueMonth, nextDue, dueDateIn, rentStatuses, statusRowsForReport } from '../lib/rentStatus'

const TYPE_LABEL: Record<UnitType, string> = { apartment: 'Apartamento', room: 'Habitación', commercial: 'Local', other: 'Otro' }

const FREQ_LABEL: Record<RentFreq, string> = { monthly: 'Mensual', bimonthly: 'Bimensual', quarterly: 'Trimestral', fourmonthly: 'Cuatrimestral', semiannual: 'Semestral', annual: 'Anual' }
const FREQ_UNIT: Record<RentFreq, string> = { monthly: 'mes', bimonthly: 'bimestre', quarterly: 'trimestre', fourmonthly: 'cuatrimestre', semiannual: 'semestre', annual: 'año' }

// Desplaza un mes 'YYYY-MM' n meses (aritmética en UTC)
function shiftMonth(period: string, n: number): string {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}


const ORD = ['', '1.º', '2.º', '3.er', '4.º', '5.º', '6.º']

// Etiqueta legible de una clave de periodo (para el historial y las tarjetas).
function labelPeriodKey(key: string): string {
  let mt
  if ((mt = key.match(/^(\d{4})-(\d{2})$/))) return monthLabel(key)
  if ((mt = key.match(/^(\d{4})-B(\d)$/))) return `${ORD[+mt[2]]} bimestre ${mt[1]}`
  if ((mt = key.match(/^(\d{4})-Q(\d)$/))) return `${ORD[+mt[2]]} trimestre ${mt[1]}`
  if ((mt = key.match(/^(\d{4})-S(\d)$/))) return `${ORD[+mt[2]]} semestre ${mt[1]}`
  if ((mt = key.match(/^(\d{4})$/))) return `Año ${mt[1]}`
  return key
}

// Nombre del mes en un idioma concreto (para el recordatorio multilingüe)
function monthIn(period: string, locale: string): string {
  const [y, m] = period.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function UnitForm({ existing, onDone }: { existing?: Unit; onDone: () => void }) {
  const [form, setForm] = useState({
    name: existing?.name ?? '',
    type: (existing?.type ?? 'apartment') as UnitType,
    rent: existing?.rent ? String(existing.rent) : '',
    tenantName: existing?.tenantName ?? '',
    tenantPhone: existing?.tenantPhone ?? '',
    deposit: existing?.deposit ? String(existing.deposit) : '',
    status: (existing?.status ?? 'occupied') as UnitStatus,
    frequency: (existing?.frequency ?? 'monthly') as RentFreq,
    dueDate: existing?.dueDate ?? '',
    notes: existing?.notes ?? '',
  })
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    if (!form.name.trim()) return
    const rec = {
      name: form.name.trim(),
      type: form.type,
      rent: Number(form.rent) || 0,
      tenantName: form.tenantName.trim(),
      tenantPhone: form.tenantPhone.trim(),
      deposit: form.deposit ? Number(form.deposit) : undefined,
      status: form.status,
      frequency: form.frequency,
      dueDate: form.dueDate || null,
      notes: form.notes.trim(),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    }
    if (existing?.id) await ldb.units.update(existing.id, rec)
    else await ldb.units.add(rec as Unit)
    onDone()
  }

  // Vista previa de las tres próximas fechas, según la frecuencia elegida
  const nextDates = form.dueDate
    ? [0, 1, 2].map((k) => dueDateIn(form as unknown as Unit, shiftMonth(form.dueDate.slice(0, 7), k * SPAN[form.frequency]))!)
    : []

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre / número *"><Input value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus placeholder="Apto 2B, Habitación 3, Local calle X" /></Field>
        <Field label="Tipo">
          <Select value={form.type} onChange={(e) => set('type', e.target.value)}>
            <option value="apartment">Apartamento</option>
            <option value="room">Habitación</option>
            <option value="commercial">Local</option>
            <option value="other">Otro</option>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Renta por ${FREQ_UNIT[form.frequency]}`}><Input type="number" value={form.rent} onChange={(e) => set('rent', e.target.value)} placeholder="0" /></Field>
        <Field label="Frecuencia de pago">
          <Select value={form.frequency} onChange={(e) => set('frequency', e.target.value)}>
            <option value="monthly">Mensual</option>
            <option value="bimonthly">Bimensual (cada 2 meses)</option>
            <option value="quarterly">Trimestral (cada 3 meses)</option>
            <option value="fourmonthly">Cuatrimestral (cada 4 meses)</option>
            <option value="semiannual">Semestral (cada 6 meses)</option>
            <option value="annual">Anual</option>
          </Select>
        </Field>
      </div>
      <div>
        <Field label="Próxima fecha de pago"><Input type="date" value={form.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field>
        <p className="mt-1.5 text-xs text-slate-500">
          {form.dueDate
            ? <>Te avisaremos antes de cada pago: <b className="text-slate-700">{nextDates.map(formatDate).join(', ')}…</b></>
            : 'Ponla una vez y se repite sola. Si debe un pago anterior, pon la fecha de ese pago.'}
        </p>
      </div>
      <Field label="Estado">
        <Select value={form.status} onChange={(e) => set('status', e.target.value)}>
          <option value="occupied">Ocupado</option>
          <option value="vacant">Vacío</option>
        </Select>
      </Field>
      <Field label="Inquilino"><Input value={form.tenantName} onChange={(e) => set('tenantName', e.target.value)} placeholder="Nombre del inquilino" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Teléfono del inquilino"><Input value={form.tenantPhone} onChange={(e) => set('tenantPhone', e.target.value)} placeholder="+240 …" /></Field>
        <Field label="Fianza / depósito"><Input type="number" value={form.deposit} onChange={(e) => set('deposit', e.target.value)} placeholder="0" /></Field>
      </div>
      <Field label="Notas"><Textarea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      <div className="flex gap-2 pt-2">
        <Button variant="outline" onClick={onDone} className="flex-1">Cancelar</Button>
        <Button onClick={save} className="flex-1" disabled={!form.name.trim()}>{existing ? 'Guardar' : 'Añadir'}</Button>
      </div>
    </div>
  )
}

function History({ unit, onClose }: { unit: Unit; onClose: () => void }) {
  const bid = useBusiness().current?.id ?? ''
  const { canDelete } = usePerms()
  const pays = useLiveQuery(
    () => (bid ? ldb.transactions.where('businessId').equals(bid).filter((t) => t.unitId === unit.id).toArray() : []),
    [bid, unit.id],
  )
  const list = useMemo(() => [...(pays ?? [])].sort((a, b) => (b.period || '').localeCompare(a.period || '')), [pays])

  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        <div className="font-semibold text-slate-800">{unit.name}</div>
        <div className="text-slate-500">{unit.tenantName || 'Sin inquilino'} · Renta {money(unit.rent)}</div>
      </div>
      <div className="text-sm font-semibold text-slate-700">Historial de pagos</div>
      {list.length === 0 ? (
        <p className="text-sm text-slate-400">Todavía no hay pagos registrados.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2 text-sm">
              <div>
                <div className="font-medium text-slate-800">{p.period ? labelPeriodKey(p.period) : '—'}</div>
                <div className="text-xs text-slate-400">Pagado el {formatDate(p.date)}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-teal-700">{money(p.amount)}</span>
                {canDelete && (
                  <button onClick={() => removeRow('transactions', p.id)} className="text-slate-300 hover:text-red-500" title="Anular pago">✕</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" onClick={onClose} className="w-full">Cerrar</Button>
    </div>
  )
}

export default function Rentals() {
  const { current } = useBusiness()
  const bid = current?.id ?? ''
  const units = useLiveQuery(() => (bid ? ldb.units.where('businessId').equals(bid).toArray() : []), [bid])
  const txs = useLiveQuery(() => (bid ? ldb.transactions.where('businessId').equals(bid).toArray() : []), [bid])
  const categories = useLiveQuery(() => (bid ? ldb.categories.where('businessId').equals(bid).toArray() : []), [bid])
  const { canDelete } = usePerms()
  const [period, setPeriod] = useState(currentMonthKey())
  const [modal, setModal] = useState<null | { unit?: Unit }>(null)
  const [history, setHistory] = useState<Unit | null>(null)
  const [custom, setCustom] = useState(false)

  if (!units || !txs) return <div className="text-slate-400">Cargando…</div>

  const sorted = [...units].sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'occupied' ? -1 : 1))

  // --- Cobertura por fecha (lógica común en lib/rentStatus) ---
  // Un pago cubre SPAN meses seguidos a partir del mes en que se pagó. Si un
  // trimestral paga en octubre, oct/nov/dic salen "pagado" automáticamente y no
  // se vuelve a cobrar hasta enero.
  const paymentFor = (u: Unit) => paymentForMonth(u, txs, period)

  // Totales del mes con las mismas filas que el informe: solo cuenta a quien le toca
  // pagar este mes, y un pago adelantado cuenta en el mes que paga.
  const monthRows = rentStatuses(units, txs, period, period)
  const collected = monthRows.reduce((s, x) => s + (x.payment?.amount ?? 0), 0)
  const pending = monthRows.filter((x) => x.state === 'pending').reduce((s, x) => s + (x.unit.rent || 0), 0)
  const expected = collected + pending

  async function ensureRentCategory(): Promise<string | undefined> {
    const found = (categories ?? []).find((c) => c.kind === 'income' && /alquiler/i.test(c.name))
    if (found) return found.id
    return (await ldb.categories.add({ kind: 'income', name: 'Alquileres', color: '#0ea5e9' } as Category)) as string
  }

  // Mes que se cobra al pulsar «Marcar pagado» en la tarjeta: el que se está viendo.
  // Si es el mes actual y a la unidad no le toca pagar ahora, se apunta a su cobro
  // atrasado o, si no debe nada, al siguiente (pago adelantado).
  function monthToPay(u: Unit): string {
    if (period !== currentMonthKey() || isDueMonth(u, txs ?? [], period)) return period
    return nextDue(u, txs ?? [], todayISO())?.ym ?? period
  }

  // `ym` = mes que se paga; cubre desde ahí los SPAN meses de su frecuencia.
  // `payDate` = día en que se recibió el dinero.
  async function markPaid(unit: Unit, ym: string, payDate: string) {
    const catId = await ensureRentCategory()
    await ldb.transactions.add({
      kind: 'income',
      date: payDate,
      amount: unit.rent || 0,
      description: `Renta · ${unit.name}${unit.tenantName ? ` (${unit.tenantName})` : ''}`,
      categoryId: catId,
      unitId: unit.id,
      period: ym, // mes de inicio de cobertura (YYYY-MM)
      status: 'paid',
      paymentMethod: 'Efectivo',
      createdAt: new Date().toISOString(),
    } as Transaction)
  }

  async function unmark(unit: Unit) {
    const pay = paymentFor(unit)
    if (pay) await removeRow('transactions', pay.id)
  }

  // Recordatorio de pago por WhatsApp, con el mensaje escrito en ES / FR / EN
  function remind(unit: Unit, ym: string, date?: string | null) {
    const rent = money(unit.rent)
    const name = unit.tenantName || ''
    const biz = current?.name || ''
    const span = SPAN[unit.frequency ?? 'monthly']
    const perLabel = (locale: string) =>
      (span > 1 ? `${monthIn(ym, locale)} – ${monthIn(ymFromIdx(mIdx(ym) + span - 1), locale)}` : monthIn(ym, locale)) +
      (date ? ` (${formatDate(date)})` : '')
    const es = perLabel('es-ES'), fr = perLabel('fr-FR'), en = perLabel('en-US')
    const msg =
      `Hola ${name}, le recordamos amablemente el pago del alquiler de "${unit.name}" correspondiente a ${es}: ${rent}. Gracias.\n\n` +
      `Bonjour ${name}, nous vous rappelons aimablement le paiement du loyer de « ${unit.name} » pour ${fr} : ${rent}. Merci.\n\n` +
      `Hello ${name}, this is a friendly reminder for the rent payment of "${unit.name}" for ${en}: ${rent}. Thank you.` +
      (biz ? `\n\n— ${biz}` : '')
    window.open(`https://wa.me/${intlDigits(unit.tenantPhone)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
  }

  async function removeUnit(u: Unit) {
    if (confirm(`¿Eliminar "${u.name}"? Su historial de pagos quedará sin unidad asignada.`)) await removeRow('units', u.id)
  }

  // Informe mensual: TODOS los alquileres que tocan este mes (pagados y pendientes;
  // un trimestral ya cubierto por un pago anterior no aparece), gastos y diferencia.
  function buildReport(): { report: RentalsReport; biz: PdfBusiness } {
    const catName = (id?: string) => (categories ?? []).find((c) => c.id === id)?.name
    const rows = statusRowsForReport(rentStatuses(units ?? [], txs ?? [], period, period))
    const expenseRows = (txs ?? [])
      .filter((t) => t.kind === 'expense' && t.date.slice(0, 7) === period)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => ({ concept: t.description || catName(t.categoryId) || 'Gasto', date: t.date, amount: t.amount }))
    const report: RentalsReport = {
      periodLabel: monthLabel(period).replace(/^./, (c) => c.toUpperCase()),
      rows,
      expenses: expenseRows,
      totalCollected: rows.reduce((s, x) => s + (x.paidAmount ?? 0), 0),
      totalPending: rows.filter((x) => x.state === 'pending').reduce((s, x) => s + x.rent, 0),
      totalExpense: expenseRows.reduce((s, x) => s + x.amount, 0),
    }
    const biz: PdfBusiness = {
      businessName: current?.name ?? 'Mi negocio',
      sector: current?.sector,
      address: current?.address,
      phone: current?.phone,
      currency: current?.currency ?? 'XAF',
      logo: current?.logo ?? null,
    }
    return { report, biz }
  }

  function downloadReport() {
    const { report, biz } = buildReport()
    rentalsReportPDF(report, biz)
  }
  async function sendReport() {
    const { report, biz } = buildReport()
    await shareRentalsReport(report, biz)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">Alquileres</h1>
        <Button onClick={() => setModal({})}>+ Nueva unidad</Button>
      </div>

      <RentReminders
        units={units}
        txs={txs}
        onPay={(u, ym) => markPaid(u, ym, todayISO())}
        onRemind={remind}
        onSetDate={(u) => setModal({ unit: u })}
      />

      {/* Selector de mes */}
      <Card className="flex items-center justify-between">
        <button onClick={() => setPeriod(shiftMonth(period, -1))} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">‹</button>
        <div className="text-center">
          <div className="font-bold text-slate-800">{monthLabel(period)}</div>
          {period !== currentMonthKey() && (
            <button onClick={() => setPeriod(currentMonthKey())} className="text-xs text-teal-600 hover:underline">Mes actual</button>
          )}
        </div>
        <button onClick={() => setPeriod(shiftMonth(period, 1))} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">›</button>
      </Card>

      <Card className="grid grid-cols-3 gap-2 text-center">
        <div className="min-w-0">
          <div className="truncate text-xs uppercase tracking-wide text-slate-400">Cobrado</div>
          <div className="break-words text-sm font-bold leading-tight text-teal-600 sm:text-lg">{money(collected)}</div>
        </div>
        <div className="min-w-0 border-x border-slate-100">
          <div className="truncate text-xs uppercase tracking-wide text-slate-400">Pendiente</div>
          <div className={`break-words text-sm font-bold leading-tight sm:text-lg ${pending > 0 ? 'text-red-600' : 'text-teal-600'}`}>{money(pending)}</div>
        </div>
        <div className="min-w-0">
          <div className="truncate text-xs uppercase tracking-wide text-slate-400">Esperado</div>
          <div className="break-words text-sm font-bold leading-tight text-slate-700 sm:text-lg">{money(expected)}</div>
        </div>
      </Card>
      <p className="-mt-2 text-xs text-slate-400">Un pago cubre toda su frecuencia: un trimestral pagado una vez sale como «pagado» esos 3 meses y no se vuelve a cobrar hasta el siguiente periodo.</p>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={downloadReport}><FilePdf size={18} /> Informe del mes</Button>
        <Button onClick={sendReport} className="!bg-[#1DA851] hover:!bg-[#178f45]"><WhatsappLogo size={18} weight="fill" /> Enviar</Button>
        <Button variant="outline" onClick={() => setCustom(true)} className="col-span-2"><SlidersHorizontal size={18} /> Informe personalizado: elige alquileres y gastos</Button>
      </div>

      <Modal open={custom} onClose={() => setCustom(false)} title="Informe personalizado">
        {custom && <RentalReportBuilder units={units} txs={txs} categories={categories ?? []} business={current} initialMonth={period} />}
      </Modal>

      {units.length === 0 ? (
        <EmptyState title="Sin unidades" hint="Añade tu primer apartamento, habitación o local." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((u) => {
            const pay = paymentFor(u)
            const vacant = u.status === 'vacant'
            const freq = u.frequency ?? 'monthly'
            const due = vacant ? null : nextDue(u, txs, todayISO())
            const payYm = monthToPay(u)
            const coverEndYm = pay ? ymFromIdx(mIdx(payStart(pay)) + SPAN[freq] - 1) : null
            return (
              // min-w-0: sin esto un nombre largo ensancha la tarjeta más que la pantalla
              <Card key={u.id} className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-800">{u.name}</div>
                    <div className="text-xs text-slate-400">{TYPE_LABEL[u.type]}{vacant ? ' · Vacío' : u.tenantName ? ` · ${u.tenantName}` : ''}</div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <IconButton onClick={() => setHistory(u)} title="Historial"><ClockCounterClockwise size={20} /></IconButton>
                    <IconButton onClick={() => setModal({ unit: u })} title="Editar"><PencilSimple size={20} /></IconButton>
                    {canDelete && <IconButton onClick={() => removeUnit(u)} title="Eliminar" className="text-slate-400 hover:text-red-600"><Trash size={20} /></IconButton>}
                  </div>
                </div>

                <div className="mt-2 text-lg font-bold text-slate-700">{money(u.rent)}<span className="text-xs font-normal text-slate-400"> / {FREQ_UNIT[freq]}</span></div>
                {!vacant && (
                  <div className="text-xs text-slate-500">
                    {FREQ_LABEL[freq]}
                    {due && <> · <span className={due.days < 0 ? 'font-semibold text-red-600' : ''}>{due.days < 0 ? dueText(due.days) : `próximo pago ${formatDate(due.date)}`}</span></>}
                  </div>
                )}

                {vacant ? (
                  <div className="mt-3 rounded-lg bg-slate-50 py-2 text-center text-sm text-slate-400">Sin inquilino</div>
                ) : pay ? (
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-teal-50 px-3 py-2">
                    <span className="text-sm font-medium text-teal-700">
                      Pagado{freq !== 'monthly' && coverEndYm ? ` · cubre hasta ${monthLabel(coverEndYm)}` : ` · ${formatDate(pay.date)}`}
                    </span>
                    {canDelete && <button onClick={() => unmark(u)} className="text-xs text-teal-600 hover:underline">Anular</button>}
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <Button onClick={() => markPaid(u, payYm, period === currentMonthKey() ? todayISO() : `${period}-01`)} className="flex-1">Marcar pagado</Button>
                    {u.tenantPhone && (
                      <button
                        onClick={() => remind(u, payYm, dueDateIn(u, payYm))}
                        className="grid w-11 shrink-0 place-items-center rounded-lg bg-[#25D366] text-white hover:bg-[#1ebe5b]"
                        title="Recordar el pago por WhatsApp"
                        aria-label="Recordar el pago por WhatsApp"
                      >
                        <WhatsappLogo size={20} weight="fill" />
                      </button>
                    )}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal?.unit ? 'Editar unidad' : 'Nueva unidad'}>
        {modal && <UnitForm existing={modal.unit} onDone={() => setModal(null)} />}
      </Modal>
      <Modal open={history !== null} onClose={() => setHistory(null)} title="Historial de pagos">
        {history && <History unit={history} onClose={() => setHistory(null)} />}
      </Modal>
    </div>
  )
}
