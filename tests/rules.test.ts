import { describe, expect, it } from 'vitest'
import { classify, groupOf } from '../scripts/import/classify.ts'
import type { RawLine } from '../scripts/import/xlsx.ts'

const raw = (over: Partial<RawLine>): RawLine => ({
  sheet: 1, row: 2, invoice: '489434', code: '85048', description: 'LIGHTS', quantity: '12', date: '40148.322916666664', price: '6.95', customer: '13085', country: 'United Kingdom', ...over,
})

describe('groups', () => {
  it.each([
    ['A506401', 'B', -53594360, 1, 'bad_debt'],
    ['500000', 'TEST001', 4500, 1, 'test'],
    ['500000', '22222', 0, -5, 'stock'],
    ['500000', 'POST', 0, 1, 'free'],
    ['C500000', 'POST', 18000, -1, 'postage'],
    ['500000', 'BANK CHARGES', 15000, 1, 'fees'],
    ['C496350', 'M', 373570, 1, 'manual'],
    ['500000', 'GIFT_0001_20', 17020, 1, 'voucher'],
    ['C500000', '22222', 1250, -3, 'cancellation'],
    ['500000', 'PADS', 1, 1, 'sale'],
  ])('%s %s at %i mills x %i is %s', (invoice, code, price, quantity, group) => {
    expect(groupOf({ invoice, code, price, quantity })).toBe(group)
  })
})

describe('classify', () => {
  it('reads money and time exactly from what Excel stores', () => {
    const [l] = classify([raw({ price: '2.5499999999999998', code: '85123a ' })])
    expect(l).toMatchObject({ price: 2550, minute: 465, code: '85123A' })
    expect(classify([raw({ price: '1E-3' })])[0]!.price).toBe(1)
  })
  it('takes only as many overlap lines out of sheet 2 as sheet 1 has, and keeps repeats', () => {
    const lines = classify([raw({}), raw({ row: 3 }), raw({ sheet: 2 }), raw({ sheet: 2, row: 3 }), raw({ sheet: 2, row: 4 })])
    expect(lines.map((l) => [l.group, l.repeat])).toEqual([['sale', false], ['sale', true], ['overlap', false], ['overlap', true], ['sale', true]])
  })
  it('refuses a price it would have to round', () => {
    expect(() => classify([raw({ price: '1.2345' })])).toThrow(/three decimals/)
  })
})
