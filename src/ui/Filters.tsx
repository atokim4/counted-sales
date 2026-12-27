import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_FILTER, NO_CUSTOMER, type Filter } from '../engine/filter.ts'
import type { Catalogue } from '../engine/protocol.ts'
import { GROUP_ORDER, GROUP_TEXT } from '../labels.ts'
import type { SetFilter } from '../useFilter.ts'
import { Picker } from './Picker.tsx'

const PERIODS: [string, string, string][] = [
  ['Last 12 whole months', DEFAULT_FILTER.from, DEFAULT_FILTER.to],
  ['Whole file', '2009-12-01', '2011-12-09'],
  ['November 2011', '2011-11-01', '2011-11-30'],
  ['Christmas season 2011', '2011-09-01', '2011-12-09'],
  ['Christmas season 2010', '2010-09-01', '2010-12-31'],
]

export function Filters({ filter, setFilter, catalogue }: { filter: Filter; setFilter: SetFilter; catalogue: Catalogue | null }) {
  const [shut, setShut] = useState(true)
  /** Goes up when text that is still being typed has to be dropped: Clear all, Back and Forward. */
  const [dropped, setDropped] = useState(0)
  useEffect(() => {
    const drop = () => setDropped((n) => n + 1)
    window.addEventListener('popstate', drop)
    return () => window.removeEventListener('popstate', drop)
  }, [])
  const options = useMemo(() => ({
    countries: (catalogue?.countries ?? []).map((c) => ({ value: c, label: c })),
    products: (catalogue?.products ?? []).map((p) => ({ value: p.code, label: p.name || p.code, hint: p.code })),
    customers: [{ value: NO_CUSTOMER, label: 'No customer number' }, ...(catalogue?.customers ?? []).map((c) => ({ value: c, label: c }))],
    groups: GROUP_ORDER.map((g) => ({ value: g, label: GROUP_TEXT[g].name })),
  }), [catalogue])
  const period = PERIODS.findIndex(([, from, to]) => from === filter.from && to === filter.to)
  const active = (['countries', 'products', 'customers', 'groups'] as const).filter((k) => filter[k].length).length + (filter.q ? 1 : 0) + (filter.repeats ? 1 : 0)
  const changed = active > 0 || period !== 0

  return (
    <form className="filters" role="search" aria-label="Filters" data-shut={shut} onSubmit={(e) => e.preventDefault()}>
      <label className="field"><span className="field-label">Period</span>
        <select className="control" value={period} onChange={(e) => { const p = PERIODS[+e.target.value]; if (p) setFilter({ ...filter, from: p[1], to: p[2] }) }}>
          {period < 0 && <option value={-1}>Own dates</option>}
          {PERIODS.map(([name], i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
      <button type="button" className="more" aria-expanded={!shut} onClick={() => setShut(!shut)}>{shut ? 'More filters' : 'Fewer filters'}{active > 0 && ` (${active} on)`}</button>
      <div className="rest">
        <DateField label="From" value={filter.from} onChange={(from) => setFilter({ ...filter, from })} />
        <DateField label="To" value={filter.to} onChange={(to) => setFilter({ ...filter, to })} />
        {(['countries', 'products', 'customers', 'groups'] as const).map((k) => (
          <Picker key={k} label={{ countries: 'Country', products: 'Product', customers: 'Customer', groups: 'Kind of line' }[k]} options={options[k]} chosen={filter[k]} onChange={(v) => setFilter({ ...filter, [k]: v })} />
        ))}
        <SearchField value={filter.q} dropped={dropped} onChange={(q, first) => setFilter((now) => ({ ...now, q }), first ? undefined : 'replace')} />
        <button type="button" className="clear" disabled={!changed} onClick={() => { setDropped((n) => n + 1); setFilter(DEFAULT_FILTER) }}>Clear all</button>
      </div>
    </form>
  )
}

/** Browsers report half-typed dates as empty or as the year 0002; only a whole date inside sensible years goes on. */
function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <label className="field"><span className="field-label">{label}</span>
      <input className="control" type="date" min="2009-12-01" max="2011-12-09" value={draft} onBlur={() => setDraft(value)} onChange={(e) => {
        setDraft(e.target.value)
        if (e.target.value >= '2000-01-01') onChange(e.target.value)
      }} />
    </label>
  )
}

/** Waits for a pause in the typing, and makes one step in the browser history per search, not one per letter. */
function SearchField({ value, dropped, onChange }: { value: string; dropped: number; onChange: (q: string, first: boolean) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value, dropped])
  useEffect(() => {
    if (draft === value) return
    const t = setTimeout(() => onChange(draft, value === ''), 250)
    return () => clearTimeout(t)
  }, [draft])
  return (
    <label className="field wide"><span className="field-label">Text in the line</span>
      <input className="control" type="search" placeholder="Product or invoice" value={draft} onChange={(e) => setDraft(e.target.value)} />
    </label>
  )
}
