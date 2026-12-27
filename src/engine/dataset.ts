import { column, unzigzag, type Manifest } from './format.ts'
import { GROUPS, REPEAT_BIT } from './groups.ts'
import { LAST_DAY, monthOf } from './dates.ts'
import { addLines, tally, type LineColumns } from './loops.ts'

/** All lines as columns. `invoice` is a run of lines in the workbook; the 1,088 invoices that are in both sheets have two. */
export interface Dataset extends LineColumns {
  manifest: Manifest
  count: number
  sheet1: number
  /** Minutes since 2009-12-01 00:00; `amount` is quantity x price, both in mills. */
  minute: Int32Array
  price: Int32Array
  /** First line of every day, for each sheet, with one place more for the end. */
  dayStart: [Uint32Array, Uint32Array]
  /** Room for the positions of all lines, used again by every selection. */
  scratch: Uint32Array
  /** Per invoice run. `invoiceId` is the same number for the two runs of one invoice. */
  invoiceName: string[]
  invoiceId: Uint16Array
  invoiceCustomer: Uint16Array
  invoiceCountry: Uint8Array
  invoiceMonth: Uint8Array
  text: { index: Uint16Array; list: string[] } | null
}

export function buildDataset(manifest: Manifest, bytes: Uint8Array): Dataset {
  if (bytes.length !== manifest.files.core.size) throw new Error('The data file is not complete.')
  const col = (name: string) => column(bytes, manifest.files.core.columns, name)
  const count = manifest.lines

  const step = col('step')
  const invoice = new Uint16Array(count)
  for (let i = 0, run = -1; i < count; i++) invoice[i] = run += step[i]!

  const minute = col('minute') as Int32Array
  const day = new Uint16Array(count)
  for (let i = 0, m = 0; i < count; i++) {
    m += unzigzag(minute[i]!)
    minute[i] = m
    day[i] = (m / 1440) | 0
  }
  const quantity = col('quantity') as Int32Array
  const product = col('product') as Uint16Array
  const priceList = col('priceList') as Int32Array
  const firstPrice = new Uint32Array(manifest.products.length)
  col('pricesOfProduct').forEach((n, p) => { if (p + 1 < firstPrice.length) firstPrice[p + 1] = firstPrice[p]! + n })
  const place = col('pricePlace')
  const price = new Int32Array(count)
  const amount = new Float64Array(count)
  const stored = col('group')
  const group = new Uint8Array(count)
  const repeat = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    quantity[i] = unzigzag(quantity[i]!)
    price[i] = unzigzag(priceList[firstPrice[product[i]!]! + place[i]!]!)
    amount[i] = quantity[i]! * price[i]!
    group[i] = stored[i]! & ~REPEAT_BIT
    repeat[i] = stored[i]! >> 7
  }

  const number = col('runNumber')
  const letter = col('runLetter')
  const ids = new Map<string, number>()
  const invoiceName: string[] = []
  const invoiceId = new Uint16Array(number.length)
  for (let r = 0, n = 0; r < number.length; r++) {
    n += unzigzag(number[r]!)
    const name = (letter[r] ? String.fromCharCode(letter[r]!) : '') + n
    invoiceName.push(name)
    if (!ids.has(name)) ids.set(name, ids.size)
    invoiceId[r] = ids.get(name)!
  }
  const sheet1 = manifest.source.sheets[0]!.lines
  const months = Uint8Array.from({ length: 800 }, (_, i) => monthOf(i))
  const invoiceMonth = new Uint8Array(number.length)
  for (let i = count - 1; i >= 0; i--) invoiceMonth[invoice[i]!] = months[day[i]!]!

  const d: Dataset = {
    manifest, count, sheet1, scratch: new Uint32Array(count),
    dayStart: [dayStarts(day, 0, sheet1), dayStarts(day, sheet1, count)],
    invoice, minute, day, product, quantity, price, amount, group, repeat,
    invoiceName, invoiceId, invoiceCustomer: col('runCustomer') as Uint16Array, invoiceCountry: col('runCountry') as Uint8Array, invoiceMonth,
    text: null,
  }
  checkTotals(d)
  return d
}

function dayStarts(day: Uint16Array, start: number, end: number): Uint32Array {
  const starts = new Uint32Array(LAST_DAY + 2).fill(end)
  for (let i = end - 1, after = LAST_DAY; i >= start; i--) {
    if (day[i]! > after) throw new Error('The lines in the data file are not in order of time.')
    after = day[i]!
    starts[after] = i
  }
  for (let t = LAST_DAY; t >= 0; t--) starts[t] = Math.min(starts[t]!, starts[t + 1]!)
  return starts
}

export const firstLineOfDay = (d: Dataset, sheet: 0 | 1, day: number) => d.dayStart[sheet][day]!

/** Adds every line up again and compares with what the import wrote down. A damaged file must never show figures. */
function checkTotals(d: Dataset) {
  const groups = tally(GROUPS.length)
  addLines(d, allLines(d.count), {
    groups, products: tally(d.manifest.products.length), invoices: tally(d.invoiceName.length), repeats: tally(2),
  })
  d.manifest.groups.forEach((g, i) => {
    if (g.key !== GROUPS[i] || g.lines !== groups.lines[i] || g.sum !== groups.net[i]) {
      throw new Error(`The data file does not add up: group "${g.key}" should be ${g.lines} lines.`)
    }
  })
}

function allLines(count: number): Uint32Array {
  const all = new Uint32Array(count)
  for (let i = 0; i < count; i++) all[i] = i
  return all
}

export function addText(d: Dataset, bytes: Uint8Array, list: string[]) {
  const index = column(bytes, d.manifest.files.text.columns, 'description')
  if (index.length !== d.count) throw new Error('The description file is not complete.')
  d.text = { index: index as Uint16Array, list }
}

export const sheetOf = (d: Dataset, i: number) => (i < d.sheet1 ? 1 : 2)
/** Excel's own row number: row 1 is the header. */
export const rowOf = (d: Dataset, i: number) => (i < d.sheet1 ? i : i - d.sheet1) + 2
