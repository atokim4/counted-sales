import { firstLineOfDay, type Dataset } from './dataset.ts'
import { daysInData, NO_CUSTOMER, type Filter } from './filter.ts'
import { GROUPS } from './groups.ts'
import { keepMarked, pickLines } from './loops.ts'

/** The positions of all lines a filter picks, in workbook order. */
export function selectLines(d: Dataset, f: Filter, period: { from: string; to: string } = f): Uint32Array {
  const days = daysInData(period.from, period.to)
  if (!days) return new Uint32Array(0)

  // Everything that is the same for a whole group, invoice or product is decided once here, not once per line.
  const products = new Set(f.products)
  const wantGroup = Uint8Array.from(GROUPS, (g) => (f.groups.length === 0 || f.groups.includes(g) ? 1 : 0))
  const wantProduct = Uint8Array.from(d.manifest.products, (p) => (products.size === 0 || products.has(p.code) ? 1 : 0))
  const wantInvoice = invoicesWanted(d, f)

  // Each sheet is in order of time (checked on load), so a period is one stretch of lines in each.
  let n = 0
  for (const sheet of [0, 1] as const) {
    const start = firstLineOfDay(d, sheet, days[0])
    const end = firstLineOfDay(d, sheet, days[1] + 1)
    n += pickLines(d, start, end, wantGroup, wantInvoice, wantProduct, d.scratch.subarray(n))
  }
  const q = f.q.trim().toLowerCase()
  if (q) n = withText(d, d.scratch.subarray(0, n), q)
  const found = d.scratch.slice(0, n)
  return f.repeats ? found.filter((i) => d.repeat[i] === 1) : found
}

/** Keeps the lines whose own product code, description or invoice number contains the text; returns how many. */
function withText(d: Dataset, lines: Uint32Array, q: string): number {
  if (!d.text) throw new Error('Text search needs the descriptions, which are not loaded yet.')
  const has = (s: string) => (s.toLowerCase().includes(q) ? 1 : 0)
  const inCode = Uint8Array.from(d.manifest.products, (p) => has(p.code))
  return keepMarked(d, lines, d.text.index, Uint8Array.from(d.text.list, has), inCode, Uint8Array.from(d.invoiceName, has))
}

function invoicesWanted(d: Dataset, f: Filter): Uint8Array {
  const want = new Uint8Array(d.invoiceName.length).fill(1)
  if (f.countries.length) {
    const names = new Set(f.countries)
    const ok = d.manifest.countries.map((c) => names.has(c))
    for (let r = 0; r < want.length; r++) if (!ok[d.invoiceCountry[r]!]) want[r] = 0
  }
  if (f.customers.length) {
    const ids = new Set(f.customers.map((c) => (c === NO_CUSTOMER ? 0 : /^[1-9]\d*$/.test(c) ? Number(c) : -1)))
    for (let r = 0; r < want.length; r++) if (!ids.has(d.invoiceCustomer[r]!)) want[r] = 0
  }
  return want
}
