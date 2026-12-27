import { GROUP_TEXT } from '../labels.ts'
import type { Dataset } from './dataset.ts'
import { GROUPS } from './groups.ts'

export const SORT_COLUMNS = ['time', 'invoice', 'code', 'description', 'quantity', 'price', 'amount', 'customer', 'country', 'group'] as const
export type SortColumn = (typeof SORT_COLUMNS)[number]
/** Null is workbook order. */
export type Sort = { by: SortColumn; down: boolean } | null

const PLACES = 2 ** 21 // more than there are lines

/**
 * Sorts positions by a column. Key and position are joined in one number (keys stay below 2^29, so it is exact), because
 * a typed array sorts plain numbers without calling back into JavaScript: a million lines take about a tenth of a second.
 * Lines with the same key keep workbook order in both directions.
 */
export function sortLines(d: Dataset, lines: Uint32Array, sort: Sort): Uint32Array {
  if (!sort) return lines
  const key = keyOf(d, sort.by, sort.down)
  const sign = sort.down ? -1 : 1
  const joined = new Float64Array(lines.length)
  for (let k = 0; k < joined.length; k++) joined[k] = sign * key(lines[k]!) * PLACES + lines[k]!
  joined.sort()
  const out = new Uint32Array(lines.length)
  for (let k = 0; k < out.length; k++) out[k] = joined[k]! - Math.floor(joined[k]! / PLACES) * PLACES
  return out
}

/** Cells with nothing in them come last in both directions. */
function keyOf(d: Dataset, by: SortColumn, down: boolean): (i: number) => number {
  switch (by) {
    case 'time': return (i) => d.minute[i]!
    case 'quantity': return (i) => d.quantity[i]!
    case 'price': return (i) => d.price[i]!
    case 'amount': return (i) => d.amount[i]!
    case 'group': {
      const names = GROUPS.map((g) => GROUP_TEXT[g].name)
      const place = names.map((n) => names.filter((other) => other < n).length)
      return (i) => place[d.group[i]!]!
    }
    // Codes, countries and descriptions are numbered from A to Z in the data file.
    case 'code': return (i) => d.product[i]!
    case 'country': return (i) => d.invoiceCountry[d.invoice[i]!]!
    case 'customer': return (i) => d.invoiceCustomer[d.invoice[i]!]! || (down ? -1 : 65_536)
    case 'description': {
      if (!d.text) throw new Error('The descriptions are not loaded yet.')
      const { index, list } = d.text
      return (i) => (list[index[i]!] ? index[i]! : down ? -1 : list.length)
    }
    case 'invoice': {
      const order = Array.from(d.invoiceName, (_, run) => run).sort((a, b) => (d.invoiceName[a]! < d.invoiceName[b]! ? -1 : 1))
      const place = new Uint32Array(order.length)
      // The two runs of one invoice share a place, so its lines stay in workbook order.
      order.forEach((run, at) => { place[run] = at && d.invoiceName[order[at - 1]!] === d.invoiceName[run] ? place[order[at - 1]!]! : at })
      return (i) => place[d.invoice[i]!]!
    }
  }
}
