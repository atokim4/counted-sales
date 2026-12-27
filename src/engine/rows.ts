import type { Dataset } from './dataset.ts'
import { rowOf, sheetOf } from './dataset.ts'
import { timeText } from './dates.ts'
import { GROUPS } from './groups.ts'
import { millsText } from './money.ts'

/** One line as it is shown and exported, with its place in the original workbook. */
export interface Row {
  sheet: number; row: number; group: string; invoice: string; time: string; code: string; description: string
  quantity: number; price: number; amount: number; customer: string; country: string
}

export function rowAt(d: Dataset, i: number): Row {
  const run = d.invoice[i]!
  const customer = d.invoiceCustomer[run]!
  return {
    sheet: sheetOf(d, i), row: rowOf(d, i), group: GROUPS[d.group[i]!]!, invoice: d.invoiceName[run]!, time: timeText(d.minute[i]!),
    code: d.manifest.products[d.product[i]!]!.code, description: d.text ? d.text.list[d.text.index[i]!]! : '',
    quantity: d.quantity[i]!, price: d.price[i]!, amount: d.amount[i]!,
    customer: customer ? String(customer) : '', country: d.manifest.countries[d.invoiceCountry[run]!]!,
  }
}

const HEADER = 'sheet,row,group,invoice,time,code,description,quantity,price,amount,customer,country'

/** Quotes a text cell, and puts an apostrophe before anything a spreadsheet would run as a formula. */
export function csvCell(s: string): string {
  const safe = /^[\s]*[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/**
 * The lines as CSV in small encoded pieces. Encoding each piece at once matters: a million lines kept as joined
 * strings hold several times their size in fragments, and the third such export in one tab crashed Chrome.
 */
export function* csvChunks(d: Dataset, lines: Uint32Array, size = 2_000): Generator<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder()
  yield encoder.encode(`\uFEFF${HEADER}\r\n`)
  for (let at = 0; at < lines.length; at += size) {
    let out = ''
    for (let k = at; k < Math.min(at + size, lines.length); k++) {
      const r = rowAt(d, lines[k]!)
      out += `${r.sheet},${r.row},${r.group},${r.invoice},${r.time},${csvCell(r.code)},${csvCell(r.description)},${r.quantity},${millsText(r.price)},${millsText(r.amount)},${r.customer},${csvCell(r.country)}\r\n`
    }
    yield encoder.encode(out)
  }
}
