/**
 * The loops that run up to a million rounds per question. They live alone, take only typed arrays and keep every
 * counter in a typed array: mixed with other code, V8 kept throwing their compiled form away, and one filter change in
 * fifty took three to ten times as long.
 */
import { CANCELLATION, GROUPS, SALE } from './groups.ts'

export interface LineColumns {
  day: Uint16Array; group: Uint8Array; invoice: Uint16Array; product: Uint16Array
  quantity: Int32Array; amount: Float64Array; repeat: Uint8Array
}

/** Keeps the lines, in place, whose description, product code or invoice has a mark; returns how many are left. */
export function keepMarked(c: LineColumns, lines: Uint32Array, description: Uint16Array, inText: Uint8Array, inCode: Uint8Array, inInvoice: Uint8Array): number {
  const { invoice, product } = c
  let n = 0
  for (let k = 0; k < lines.length; k++) {
    const i = lines[k]!
    lines[n] = i
    n += inText[description[i]!]! | inCode[product[i]!]! | inInvoice[invoice[i]!]!
  }
  return n
}

/** Per place (group, product, invoice run…): lines, sale lines, money and quantity. */
export interface Tally { lines: Uint32Array; sales: Uint32Array; net: Float64Array; units: Float64Array }
export const tally = (n: number): Tally => ({
  lines: new Uint32Array(n), sales: new Uint32Array(n), net: new Float64Array(n), units: new Float64Array(n),
})

/** Writes the positions of the wanted lines of [start, end) into `out` and returns how many there are. */
export function pickLines(c: LineColumns, start: number, end: number, groups: Uint8Array, invoices: Uint8Array, products: Uint8Array, out: Uint32Array): number {
  const { group, invoice, product } = c
  let n = 0
  for (let i = start; i < end; i++) {
    out[n] = i
    n += groups[group[i]!]! & invoices[invoice[i]!]! & products[product[i]!]!
  }
  return n
}

export interface Added { groups: Tally; products: Tally; invoices: Tally; repeats: Tally }

/** Adds the lines at these positions. Products, invoices and repeats only take goods: sales and cancellations. */
export function addLines(c: LineColumns, lines: Uint32Array, to: Added): void {
  const { group, invoice, product, quantity, amount, repeat } = c
  const { lines: groupLines, net: groupNet } = to.groups
  const { lines: productLines, net: productNet, units: productUnits } = to.products
  const { lines: invoiceLines, net: invoiceNet, sales: invoiceSales } = to.invoices
  const { lines: repeatLines, net: repeatNet } = to.repeats
  for (let k = 0; k < lines.length; k++) {
    const i = lines[k]!
    const g = group[i]!
    const a = amount[i]!
    groupLines[g]!++
    groupNet[g]! += a
    if (g < CANCELLATION) continue
    const run = invoice[i]!
    const p = product[i]!
    const sale = g - CANCELLATION
    invoiceLines[run]!++
    invoiceNet[run]! += a
    invoiceSales[run]! += sale
    productLines[p]!++
    productNet[p]! += a
    productUnits[p]! += quantity[i]!
    // Place 1 collects repeated sale lines, place 0 all others.
    const r = repeat[i]! & sale
    repeatLines[r]!++
    repeatNet[r]! += a
  }
}

if (CANCELLATION !== GROUPS.length - 2 || SALE !== GROUPS.length - 1) throw new Error('addLines needs cancellation and sale to be the last two groups')
