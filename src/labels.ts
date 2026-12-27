import type { Group } from './engine/groups.ts'

/** What each group is called on screen and why its lines are, or are not, in the sales figures. */
export const GROUP_TEXT: Record<Group, { name: string; why: string }> = {
  sale: { name: 'Sales of goods', why: 'Products sold, at the price on the line.' },
  cancellation: { name: 'Cancelled goods', why: 'Invoices that start with C take goods back, so they lower net sales.' },
  overlap: { name: 'Second copies', why: 'The workbook has 1 to 9 December 2010 in both of its sheets. The copy in the second sheet is left out.' },
  postage: { name: 'Postage and carriage', why: 'Charged to customers, but not goods.' },
  fees: { name: 'Amazon, bank and charity fees', why: 'Costs of the shop that were booked as invoice lines.' },
  manual: { name: 'Manual entries', why: 'Discounts, samples and corrections typed in by hand, with no product behind them.' },
  bad_debt: { name: 'Bad debt', why: 'Bookkeeping entries. Their invoice number starts with A.' },
  voucher: { name: 'Gift vouchers', why: 'Money taken now for goods sold later.' },
  test: { name: 'Test lines', why: 'Made with the products TEST001 and TEST002.' },
  stock: { name: 'Stock written off', why: 'Damaged, lost or recounted stock at price 0. It changes no money.' },
  free: { name: 'Given away', why: 'Goods sent at price 0. They change no money.' },
}

/** Sales first, then what is taken off, then everything that is not counted. */
export const GROUP_ORDER: Group[] = ['sale', 'cancellation', 'postage', 'voucher', 'manual', 'fees', 'bad_debt', 'overlap', 'test', 'free', 'stock']

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
export const dayText = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`))
export const monthText = (iso: string) => month.format(new Date(`${iso}-01T00:00:00Z`))
export const periodText = (from: string, to: string) => (from === to ? dayText(from) : `${dayText(from)} to ${dayText(to)}`)

const whole = new Intl.NumberFormat('en-GB')
export const count = (n: number) => whole.format(n)
export const lineCount = (n: number) => `${count(n)} ${n === 1 ? 'line' : 'lines'}`
export const percent = (tenths: number | null) => (tenths === null ? '–' : `${(tenths / 10).toFixed(1)}%`)
