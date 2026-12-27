import { dayOf, FIRST_DAY, isoOf, LAST_DAY } from './dates.ts'
import { GROUPS } from './groups.ts'

export interface Filter {
  from: string
  to: string
  countries: string[]
  customers: string[]
  products: string[]
  groups: string[]
  q: string
  /** Only lines that repeat an earlier line of the same sheet. */
  repeats: boolean
}

/** The customer filter value for lines without a customer number. */
export const NO_CUSTOMER = 'none'

/** The last twelve whole months, so that the period before them is also inside the data. */
export const DEFAULT_FILTER: Filter = {
  from: '2010-12-01', to: '2011-11-30', countries: [], customers: [], products: [], groups: [], q: '', repeats: false,
}

const LISTS = { countries: 'country', customers: 'customer', products: 'product', groups: 'group' } as const

/** Reads a filter from an address. Unreadable dates fall back to the default and are reported, never silently used. */
export function filterFromSearch(search: string): { filter: Filter; problems: string[] } {
  const p = new URLSearchParams(search)
  const problems: string[] = []
  const date = (key: 'from' | 'to') => {
    const v = p.get(key)
    if (v === null) return DEFAULT_FILTER[key]
    if (dayOf(v) !== null) return v
    problems.push(`"${v}" is not a date, so ${key} is ${DEFAULT_FILTER[key]}.`)
    return DEFAULT_FILTER[key]
  }
  const list = (key: string) => [...new Set(p.getAll(key).filter(Boolean))]
  const groups = list(LISTS.groups).filter((g) => {
    if ((GROUPS as readonly string[]).includes(g)) return true
    problems.push(`There is no group "${g}".`)
    return false
  })
  return {
    filter: {
      from: date('from'), to: date('to'),
      countries: list(LISTS.countries), customers: list(LISTS.customers), products: list(LISTS.products), groups,
      q: p.get('q') ?? '',
      repeats: p.get('repeats') === 'only',
    },
    problems,
  }
}

/** Things in a filter that can only find nothing, in words for the page. */
export function doubtsAbout(f: Filter, known: { countries: string[]; customers: string[]; products: { code: string }[] } | null): string[] {
  const doubts: string[] = []
  if (f.from > f.to) doubts.push(`The period starts after it ends, so it holds no lines. Change From or To.`)
  if (!known) return doubts
  const unknown = (chosen: string[], list: Iterable<string>, name: string) => {
    const all = new Set(list)
    for (const v of chosen) if (!all.has(v)) doubts.push(`The file has no ${name} "${v}".`)
  }
  unknown(f.countries, known.countries, 'country')
  unknown(f.customers, [NO_CUSTOMER, ...known.customers], 'customer')
  unknown(f.products, known.products.map((p) => p.code), 'product code')
  return doubts.slice(0, 5)
}

export function searchFromFilter(f: Filter): string {
  const p = new URLSearchParams()
  if (f.from !== DEFAULT_FILTER.from) p.set('from', f.from)
  if (f.to !== DEFAULT_FILTER.to) p.set('to', f.to)
  for (const [key, name] of Object.entries(LISTS)) for (const v of f[key as keyof typeof LISTS]) p.append(name, v)
  if (f.q) p.set('q', f.q)
  if (f.repeats) p.set('repeats', 'only')
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** The same number of days directly before the period, or null when that starts before the data does. */
export function previousPeriod(f: Filter): { from: string; to: string } | null {
  const from = dayOf(f.from)
  const to = dayOf(f.to)
  if (from === null || to === null || from > to) return null
  const start = from - (to - from + 1)
  return start < FIRST_DAY ? null : { from: isoOf(start), to: isoOf(from - 1) }
}

/** The part of the period that lies inside the data, as day numbers, or null. */
export function daysInData(from: string, to: string): [number, number] | null {
  const a = Math.max(dayOf(from) ?? Infinity, FIRST_DAY)
  const b = Math.min(dayOf(to) ?? -Infinity, LAST_DAY)
  return a <= b ? [a, b] : null
}
