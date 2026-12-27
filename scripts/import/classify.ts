import type { Group } from '../../src/engine/groups.ts'
import type { RawLine } from './xlsx.ts'

export interface Line {
  invoice: string; code: string; description: string; customer: string; country: string
  quantity: number
  /** Minutes since 2009-12-01 00:00, the shop's own clock. */
  minute: number
  /** Mills: thousandths of a pound. */
  price: number
  group: Group
  repeat: boolean
}

const FIRST_SERIAL = 40148

const POSTAGE = new Set(['POST', 'DOT', 'C2', 'C3'])
const FEES = new Set(['AMAZONFEE', 'BANK CHARGES', 'CRUK'])
const MANUAL = new Set(['M', 'D', 'S', 'ADJUST', 'ADJUST2', 'B'])
const TEST = new Set(['TEST001', 'TEST002'])

/** Rules 2 to 11 of "Counting rules" (README.md); rule 1 (overlap) needs the other sheet and is applied in `classify`. */
export function groupOf(l: Pick<Line, 'invoice' | 'code' | 'price' | 'quantity'>): Group {
  if (l.invoice.startsWith('A')) return 'bad_debt'
  if (TEST.has(l.code)) return 'test'
  if (l.price === 0) return l.quantity < 0 ? 'stock' : 'free'
  if (POSTAGE.has(l.code)) return 'postage'
  if (FEES.has(l.code)) return 'fees'
  if (MANUAL.has(l.code)) return 'manual'
  if (l.code.startsWith('GIFT_')) return 'voucher'
  if (l.invoice.startsWith('C')) return 'cancellation'
  return 'sale'
}

export function classify(raw: RawLine[]): Line[] {
  const inSheet1 = new Map<string, number>()
  const seen: [Set<string>, Set<string>] = [new Set(), new Set()]
  return raw.map((r) => {
    const key = [r.invoice, r.code, r.description, r.quantity, r.date, r.price, r.customer, r.country].join('\u0000')
    const own = seen[r.sheet - 1]!
    const repeat = own.has(key)
    own.add(key)

    let overlap = false
    if (r.sheet === 1) inSheet1.set(key, (inSheet1.get(key) ?? 0) + 1)
    else {
      const left = inSheet1.get(key) ?? 0
      if (left > 0) {
        overlap = true
        inSheet1.set(key, left - 1)
      }
    }
    const line = {
      invoice: r.invoice, code: r.code.trim().toUpperCase(), description: r.description.trim(), customer: r.customer, country: r.country,
      quantity: Number(r.quantity),
      minute: Math.round(Number(r.date) * 1440) - FIRST_SERIAL * 1440,
      price: Math.round(Number(r.price) * 1000) || 0,
    }
    if (!Number.isInteger(line.quantity) || !Number.isInteger(line.minute) || !Number.isInteger(line.price)) {
      throw new Error(`Sheet ${r.sheet} row ${r.row}: quantity, date or price is not a number`)
    }
    if (Math.abs(Number(r.price) * 1000 - line.price) > 1e-6) throw new Error(`Sheet ${r.sheet} row ${r.row}: price ${r.price} has more than three decimals`)
    return { ...line, group: overlap ? 'overlap' : groupOf(line), repeat }
  })
}
