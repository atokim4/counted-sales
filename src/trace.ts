import { NO_CUSTOMER, type Filter } from './engine/filter.ts'
import type { Figures } from './engine/figures.ts'
import type { Group } from './engine/groups.ts'
import { millsAsPounds, pounds } from './engine/money.ts'
import { count, GROUP_TEXT, monthText, percent } from './labels.ts'

/** Which figure is being explained. */
export type Trace =
  | { kind: 'net' | 'gross' | 'cancelled' | 'orders' | 'averageOrder' | 'cancelledShare' | 'units' | 'buyers' | 'repeats' }
  | { kind: 'group'; value: Group }
  | { kind: 'month' | 'product' | 'country' | 'customer'; value: string }

const GOODS: Group[] = ['sale', 'cancellation']

/** The groups a figure counts. */
export function groupsOf(t: Trace): Group[] {
  switch (t.kind) {
    case 'gross': case 'orders': case 'averageOrder': case 'buyers': case 'repeats': return ['sale']
    case 'cancelled': return ['cancellation']
    case 'group': return [t.value]
    default: return GOODS
  }
}

/** The view's filter, narrowed to the month, product, country or customer the figure is about. Groups are left open. */
export function placeOf(f: Filter, t: Trace): Filter {
  switch (t.kind) {
    case 'month': {
      const last = new Date(Date.UTC(+t.value.slice(0, 4), +t.value.slice(5), 0)).toISOString().slice(0, 10)
      const first = `${t.value}-01`
      return { ...f, from: first > f.from ? first : f.from, to: last < f.to ? last : f.to }
    }
    case 'product': return { ...f, products: [t.value] }
    case 'country': return { ...f, countries: [t.value] }
    case 'customer': return { ...f, customers: [t.value] }
    default: return f
  }
}

/** Exactly the lines a figure counts, or null when the view's own group filter leaves none of them. */
export function linesBehind(f: Filter, t: Trace): Filter | null {
  const groups = groupsOf(t).filter((g) => f.groups.length === 0 || f.groups.includes(g))
  return groups.length ? { ...placeOf(f, t), groups, repeats: f.repeats || t.kind === 'repeats' } : null
}

export function titleOf(t: Trace, productName: (code: string) => string): string {
  switch (t.kind) {
    case 'net': return 'Net sales'
    case 'gross': return 'Sales before cancellations'
    case 'cancelled': return 'Cancelled goods'
    case 'orders': return 'Orders'
    case 'averageOrder': return 'Average order'
    case 'cancelledShare': return 'Cancelled share'
    case 'units': return 'Items sold'
    case 'buyers': return 'Customers who bought'
    case 'repeats': return 'Repeated sale lines'
    case 'group': return GROUP_TEXT[t.value].name
    case 'month': return `Net sales, ${monthText(t.value)}`
    case 'product': return `Net sales, ${productName(t.value) || t.value}`
    case 'country': return `Net sales, ${t.value}`
    case 'customer': return t.value === NO_CUSTOMER ? 'Net sales without a customer number' : `Net sales, customer ${t.value}`
  }
}

/** The figure itself, worked out from the answer about the lines behind it. */
export function valueOf(t: Trace, f: Figures): string {
  switch (t.kind) {
    case 'gross': return millsAsPounds(f.gross)
    case 'cancelled': return millsAsPounds(f.cancelled)
    case 'orders': return count(f.orders)
    case 'averageOrder': return f.averageOrder === null ? '–' : pounds(f.averageOrder)
    case 'cancelledShare': return percent(f.cancelledShare)
    case 'units': return count(f.units)
    case 'buyers': return count(f.buyers)
    case 'repeats': return millsAsPounds(f.repeats.sum)
    case 'group': return millsAsPounds(f.lines.sum)
    default: return millsAsPounds(f.net)
  }
}

export function sentenceOf(t: Trace, f: Figures): string {
  switch (t.kind) {
    case 'gross': return 'Quantity times price of every line that sold goods. Cancellations are not taken off yet.'
    case 'cancelled': return 'Quantity times price of every line on an invoice that starts with C. The quantity is below zero, so the amount is too.'
    case 'orders': return `The ${count(f.groups.sale.lines)} sale lines carry ${count(f.orders)} different invoice numbers. A cancellation is not an order and does not take one away.`
    case 'averageOrder': return `${millsAsPounds(f.gross)} of goods sold, divided by ${count(f.orders)} orders. Cancellations are not taken off, because the file doesn't say which order they belong to.`
    case 'cancelledShare': return `${millsAsPounds(-f.cancelled)} cancelled, divided by ${millsAsPounds(f.gross)} sold. Goods bought before this period and cancelled in it are included.`
    case 'units': return 'The quantities of all sale lines, minus the quantities cancelled.'
    case 'buyers': return `Different customer numbers with at least one sale line. ${count(f.noCustomer.lines)} of these lines have no customer number, so those buyers can't be counted.`
    case 'repeats': return 'Sale lines that are the same as an earlier line in every cell. The file has no line number that could prove a mistake, and the customer\'s invoice includes them, so they stay in.'
    case 'group': return GROUP_TEXT[t.value].why
    default: return `${millsAsPounds(f.gross)} of goods sold, minus ${millsAsPounds(-f.cancelled)} cancelled.`
  }
}
