import { describe, expect, it } from 'vitest'
import { dayOf, isoOf, LAST_DAY, monthName, monthOf, timeText } from '../src/engine/dates.ts'
import { DEFAULT_FILTER, filterFromSearch, previousPeriod, searchFromFilter } from '../src/engine/filter.ts'
import { column, pack, unzigzag, zigzag } from '../src/engine/format.ts'
import { divideRounded, exactPounds, millsAsPounds, millsText, pounds } from '../src/engine/money.ts'
import { csvCell } from '../src/engine/rows.ts'
import type { Dataset } from '../src/engine/dataset.ts'
import { GROUPS } from '../src/engine/groups.ts'
import { sortLines, type SortColumn } from '../src/engine/sort.ts'

describe('money', () => {
  it('rounds halves away from zero', () => {
    expect([[5, 10], [-5, 10], [4, 10], [-4, 10], [15, 10], [-15, 10]].map(([n, d]) => divideRounded(n!, d!))).toEqual([1, -1, 0, -0, 2, -2].map((n) => n + 0))
  })
  it('writes pounds', () => {
    expect([pounds(123456789), pounds(-5), millsAsPounds(-994), millsAsPounds(5), millsText(-12), millsText(1050)]).toEqual(['£1,234,567.89', '-£0.05', '-£0.99', '£0.01', '-0.012', '1.050'])
  })
  it('keeps the third decimal of a single line', () => {
    expect([1, -1, 1050, 12345, -12345].map(exactPounds)).toEqual(['£0.001', '-£0.001', '£1.05', '£12.345', '-£12.345'])
  })
})

describe('dates', () => {
  it('knows the calendar without a clock', () => {
    expect([dayOf('2009-12-01'), LAST_DAY, dayOf('2011-02-29'), dayOf('2011-2-1'), isoOf(738)]).toEqual([0, 738, null, null, '2011-12-09'])
    expect(dayOf('0001-01-01')).toBeLessThan(dayOf('1901-01-01')!)
    expect([monthOf(0), monthOf(30), monthOf(31), monthName(24), timeText(465)]).toEqual([0, 0, 1, '2011-12', '2009-12-01 07:45'])
  })
})

it('sorts blanks last in both directions and groups by the name on the screen', () => {
  const g = (name: (typeof GROUPS)[number]) => GROUPS.indexOf(name)
  const d = {
    invoice: [0, 1, 2], invoiceCustomer: [0, 12346, 18287], group: [g('sale'), g('postage'), g('cancellation')],
    text: { index: [0, 1, 2], list: ['', 'A', 'B'] },
  } as unknown as Dataset
  const order = (by: SortColumn, down: boolean) => Array.from(sortLines(d, Uint32Array.of(0, 1, 2), { by, down }))
  for (const by of ['customer', 'description'] as const) expect([order(by, false), order(by, true)]).toEqual([[1, 2, 0], [2, 1, 0]])
  // Cancelled goods, Postage and carriage, Sales of goods
  expect([order('group', false), order('group', true)]).toEqual([[2, 1, 0], [0, 1, 2]])
})

describe('filters in the address', () => {
  it('survive a round trip', () => {
    const f = { ...DEFAULT_FILTER, from: '2010-01-05', countries: ['EIRE', 'Channel Islands'], customers: ['none', '12346'], products: ['BANK CHARGES'], groups: ['sale'], q: ' £20 & "x" ', repeats: true }
    expect(filterFromSearch(searchFromFilter(f))).toEqual({ filter: f, problems: [] })
    expect(searchFromFilter(DEFAULT_FILTER)).toBe('')
  })
  it('say so when the address makes no sense', () => {
    const { filter, problems } = filterFromSearch('?from=2011-02-30&group=nope&group=sale')
    expect(filter).toMatchObject({ from: DEFAULT_FILTER.from, groups: ['sale'] })
    expect(problems).toHaveLength(2)
  })
  it('compare with the same number of days before', () => {
    expect(previousPeriod(DEFAULT_FILTER)).toEqual({ from: '2009-12-01', to: '2010-11-30' })
    expect(previousPeriod({ ...DEFAULT_FILTER, from: '2010-11-30' })).toBeNull()
    expect(previousPeriod({ ...DEFAULT_FILTER, from: '2011-05-02', to: '2011-05-01' })).toBeNull()
  })
})

it('packs and unpacks columns, and notices a short file', () => {
  const values = [0, -1, 80995, -80995, 38970000, -53594360]
  const { bytes, columns } = pack([{ name: 'a', bytes: 1, values: [1, 255] }, { name: 'b', bytes: 4, values: values.map(zigzag) }])
  expect(Array.from(column(bytes, columns, 'b'), unzigzag)).toEqual(values)
  expect(() => column(bytes.subarray(0, 20), columns, 'b')).toThrow(/no complete column/)
})

it('never exports a cell a spreadsheet would run', () => {
  expect(['=1+1', '@SUM', '-2', ' +3', 'a,"b"', 'ok'].map(csvCell)).toEqual(["'=1+1", "'@SUM", "'-2", "' +3", '"a,""b"""', 'ok'])
})
