import type { Dataset } from './dataset.ts'
import { daysInData, previousPeriod, type Filter } from './filter.ts'
import { dayOf, firstDayOfMonth, FIRST_DAY, LAST_DAY, monthName, monthOf } from './dates.ts'
import { CANCELLATION, GROUPS, SALE, type Group } from './groups.ts'
import { addLines, tally, type Added, type Tally } from './loops.ts'
import { divideRounded } from './money.ts'
import { selectLines } from './select.ts'

export interface Sum { lines: number; sum: number }
export interface Previous { from: string; to: string; net: number; orders: number; averageOrder: number | null; cancelledShare: number | null }

/** All money is in mills except `averageOrder` (pence); shares and changes are tenths of a percent. See "Counting rules" in README.md. */
export interface Figures {
  lines: { count: number; sum: number }
  groups: Record<Group, Sum>
  gross: number
  cancelled: number
  net: number
  orders: number
  averageOrder: number | null
  cancelledShare: number | null
  units: number
  buyers: number
  repeats: Sum
  previous: Previous | null
  change: number | null
  months: { month: string; net: number; orders: number; partial: boolean }[]
  products: { code: string; net: number; units: number }[]
  countries: { country: string; net: number; orders: number }[]
  customers: { customer: string; net: number; orders: number }[]
  noCustomer: { lines: number; net: number }
}

const TOP = 10

export function computeFigures(d: Dataset, f: Filter, lines: Uint32Array): Figures {
  const { groups, products, invoices, repeats } = added(d, lines)
  const country = places(d.manifest.countries.length)
  const customer = places(65_536)
  const month = places(32)
  // The import refuses a file in which one invoice has two customers, countries or months.
  const orders = eachInvoice(d, invoices, (run, order) => {
    addTo(country, d.invoiceCountry[run]!, invoices, run, order)
    addTo(customer, d.invoiceCustomer[run]!, invoices, run, order)
    addTo(month, d.invoiceMonth[run]!, invoices, run, order)
  })
  const gross = groups.net[SALE]!
  const cancelled = groups.net[CANCELLATION]!
  let buyers = 0
  for (let c = 1; c < customer.orders.length; c++) if (customer.orders[c]) buyers++
  const previous = previousFigures(d, f)
  const net = gross + cancelled
  // Without a sale every amount is below zero, and the biggest cancellations are what someone looks for.
  const up = groups.lines[SALE] === 0
  const numbered = ranked(customer, up).filter((c) => c !== 0)
  return {
    lines: { count: lines.length, sum: total(groups.net) },
    groups: Object.fromEntries(GROUPS.map((g, i) => [g, { lines: groups.lines[i]!, sum: groups.net[i]! }])) as Record<Group, Sum>,
    gross, cancelled, net, orders,
    averageOrder: average(gross, orders),
    cancelledShare: share(cancelled, gross),
    units: total(products.units), buyers,
    repeats: { lines: repeats.lines[1]!, sum: repeats.net[1]! },
    previous,
    change: previous && previous.net > 0 ? divideRounded((net - previous.net) * 1000, previous.net) : null,
    months: monthsOf(f).map((m) => ({ month: monthName(m.month), net: month.net[m.month]!, orders: month.orders[m.month]!, partial: m.partial })),
    products: ranked(products, up).slice(0, TOP).map((p) => ({ code: d.manifest.products[p]!.code, net: products.net[p]!, units: products.units[p]! })),
    countries: ranked(country, up).map((c) => ({ country: d.manifest.countries[c]!, net: country.net[c]!, orders: country.orders[c]! })),
    customers: numbered.slice(0, TOP).map((c) => ({ customer: String(c), net: customer.net[c]!, orders: customer.orders[c]! })),
    noCustomer: { lines: customer.lines[0]!, net: customer.net[0]! },
  }
}

function added(d: Dataset, lines: Uint32Array): Added {
  const to = { groups: tally(GROUPS.length), products: tally(d.manifest.products.length), invoices: tally(d.invoiceName.length), repeats: tally(2) }
  addLines(d, lines, to)
  return to
}

/** Visits every invoice run with goods in it; `order` is 1 on the first run that has a sale line. Returns the number of orders. */
function eachInvoice(d: Dataset, invoices: Tally, visit: (run: number, order: 0 | 1) => void): number {
  const seen = new Uint8Array(d.invoiceName.length)
  let orders = 0
  for (let run = 0; run < seen.length; run++) {
    if (!invoices.lines[run]) continue
    const id = d.invoiceId[run]!
    const order = invoices.sales[run]! > 0 && !seen[id] ? 1 : 0
    if (order) seen[id] = 1
    orders += order
    visit(run, order)
  }
  return orders
}

interface Places { net: Float64Array; lines: Uint32Array; orders: Uint32Array }
const places = (n: number): Places => ({ net: new Float64Array(n), lines: new Uint32Array(n), orders: new Uint32Array(n) })

function addTo(to: Places, at: number, invoices: Tally, run: number, order: number) {
  to.net[at]! += invoices.net[run]!
  to.lines[at]! += invoices.lines[run]!
  to.orders[at]! += order
}

const total = (v: Float64Array) => v.reduce((a, b) => a + b, 0)

/** Everything with at least one line, highest net first (`up`: lowest first); ties keep their own order, which is A to Z or smallest number first. */
function ranked(t: Pick<Tally, 'lines' | 'net'>, up: boolean): number[] {
  const list: number[] = []
  t.lines.forEach((n, i) => { if (n) list.push(i) })
  return list.sort((a, b) => (up ? t.net[a]! - t.net[b]! : t.net[b]! - t.net[a]!) || a - b)
}

/** Mills over orders, in whole pence. */
const average = (gross: number, orders: number) => (orders ? divideRounded(gross, orders * 10) : null)
const share = (cancelled: number, gross: number) => (gross ? divideRounded(-cancelled * 1000, gross) : null)

function previousFigures(d: Dataset, f: Filter): Previous | null {
  const period = previousPeriod(f)
  if (!period) return null
  const { groups, invoices } = added(d, selectLines(d, f, period))
  const orders = eachInvoice(d, invoices, () => {})
  const gross = groups.net[SALE]!
  const cancelled = groups.net[CANCELLATION]!
  return { ...period, net: gross + cancelled, orders, averageOrder: average(gross, orders), cancelledShare: share(cancelled, gross) }
}

function monthsOf(f: Filter): { month: number; partial: boolean }[] {
  const days = daysInData(f.from, f.to)
  if (!days) return []
  const start = Math.max(dayOf(f.from)!, FIRST_DAY)
  const end = Math.min(dayOf(f.to)!, LAST_DAY)
  const first = monthOf(days[0])
  return Array.from({ length: monthOf(days[1]) - first + 1 }, (_, i) => ({
    month: first + i,
    partial: firstDayOfMonth(first + i) < start || firstDayOfMonth(first + i + 1) - 1 > end,
  }))
}
