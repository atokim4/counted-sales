import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Engine } from '../client.ts'
import type { Filter } from '../engine/filter.ts'
import { exactPounds } from '../engine/money.ts'
import type { Row } from '../engine/rows.ts'
import type { Group } from '../engine/groups.ts'
import type { Sort, SortColumn } from '../engine/sort.ts'
import { count, GROUP_TEXT, lineCount } from '../labels.ts'

const COLUMNS: { by: SortColumn; name: string; number?: true }[] = [
  { by: 'time', name: 'Time' }, { by: 'invoice', name: 'Invoice' }, { by: 'code', name: 'Code' }, { by: 'description', name: 'Description' },
  { by: 'quantity', name: 'Quantity', number: true }, { by: 'price', name: 'Price', number: true }, { by: 'amount', name: 'Amount', number: true },
  { by: 'customer', name: 'Customer' }, { by: 'country', name: 'Country' }, { by: 'group', name: 'Kind of line' },
]
const BLOCK = 100
/** Browsers cannot make an element taller than about 17 to 33 million pixels, so a long table scrolls through a shorter one. */
const TALLEST = 6_000_000
/** At both ends the two move together, so that no row near them can be jumped over. */
const EDGE = 200_000

const cards = window.matchMedia('(max-width: 1080px)')
const onPhone = (f: () => void) => {
  cards.addEventListener('change', f)
  return () => cards.removeEventListener('change', f)
}

export function Lines({ engine, filter, total, fresh, onError }: { engine: Engine; filter: Filter; total: number; fresh: boolean; onError: (message: string) => void }) {
  const [sort, setSort] = useState<Sort>(null)
  const [saving, setSaving] = useState(false)
  const narrow = useSyncExternalStore(onPhone, () => cards.matches)
  const height = narrow ? 76 : 32

  async function save() {
    setSaving(true)
    try {
      const url = URL.createObjectURL(await engine.ask('export', { filter, sort }))
      Object.assign(document.createElement('a'), { href: url, download: `sales-lines-${filter.from}-to-${filter.to}.csv` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      onError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const next = (by: SortColumn, number?: boolean): Sort => {
    if (sort?.by !== by) return { by, down: !!number }
    return sort.down === !!number ? { by, down: !number } : null
  }

  return (
    <section className="lines" id="lines" aria-labelledby="lines-title">
      <header>
        <h2 id="lines-title" tabIndex={-1}>{lineCount(total)}</h2>
        <label className="phone-sort">Sort by <select value={sort ? `${sort.by} ${sort.down}` : ''} onChange={(e) => { const [by, down] = e.target.value.split(' '); setSort(by ? { by: by as SortColumn, down: down === 'true' } : null) }}>
          <option value="">Workbook order</option>
          <option value="amount true">Highest amount</option><option value="amount false">Lowest amount</option>
          <option value="time true">Newest first</option><option value="description false">Description, A to Z</option>
        </select></label>
        <button type="button" className="primary" data-export onClick={save} disabled={saving || !fresh || total === 0}>{saving ? 'Writing the file…' : 'Export as CSV'}</button>
      </header>
      {total === 0 ? <p className="none">No line fits these filters. Try a longer period or take one of them off.</p> : (
        <div role="table" aria-label="Lines" aria-rowcount={total + 1} aria-colcount={COLUMNS.length + 1} data-narrow={narrow}>
          {!narrow && <div role="rowgroup" className="head">
            <div role="row" className="line" aria-rowindex={1}>
              {COLUMNS.map((c) => (
                <div role="columnheader" key={c.by} data-number={c.number} aria-sort={sort?.by !== c.by ? 'none' : sort.down ? 'descending' : 'ascending'}>
                  <button type="button" onClick={() => setSort(next(c.by, c.number))}>{c.name}</button>
                </div>
              ))}
              <div role="columnheader" title="Sheet and row in the original workbook">Sheet, row</div>
            </div>
          </div>}
          <Scroller key={`${JSON.stringify(filter)}${JSON.stringify(sort)}${height}`} engine={engine} filter={filter} sort={sort} total={total} height={height} fresh={fresh} onError={onError} />
        </div>
      )}
    </section>
  )
}

/**
 * Draws only the rows in sight. `top` is the real distance scrolled in rows' own pixels. Small movements move it by the
 * same amount, so wheel and keys feel normal even when the scroll area is shorter than the list; big jumps (dragging
 * the bar, End) set it in proportion.
 */
function Scroller({ engine, filter, sort, total, height, fresh, onError }: { engine: Engine; filter: Filter; sort: Sort; total: number; height: number; fresh: boolean; onError: (message: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const blocks = useRef(new Map<number, Row[] | 'asked'>())
  const last = useRef(0)
  const now = useRef(0)
  const [, redraw] = useState(0)
  const [view, setView] = useState({ top: 0, scroll: 0, room: 480 })
  const real = total * height
  const area = Math.min(real, TALLEST)

  useLayoutEffect(() => {
    const el = box.current!
    const measure = new ResizeObserver(() => setView((v) => ({ ...v, room: el.clientHeight })))
    measure.observe(el)
    return () => measure.disconnect()
  }, [])

  const { toTop, toScroll } = useMemo(() => {
    const a = Math.max(0, area - view.room)
    const r = Math.max(0, real - view.room)
    if (a === r) return { toTop: (scroll: number) => scroll, toScroll: (top: number) => top }
    const slope = (r - 2 * EDGE) / (a - 2 * EDGE)
    return {
      toTop: (s: number) => (s <= EDGE ? s : s >= a - EDGE ? r - (a - s) : EDGE + (s - EDGE) * slope),
      toScroll: (t: number) => (t <= EDGE ? t : t >= r - EDGE ? a - (r - t) : EDGE + (t - EDGE) / slope),
    }
  }, [area, real, view.room])

  const put = useCallback((top: number) => {
    const scroll = Math.round(toScroll(top))
    last.current = scroll
    box.current!.scrollTop = scroll
    setView((v) => ({ ...v, top, scroll }))
  }, [toScroll])

  const onScroll = useCallback(() => {
    const el = box.current!
    const most = area - el.clientHeight
    const scroll = Math.max(0, Math.min(el.scrollTop, most))
    const moved = scroll - last.current
    if (moved === 0) return
    last.current = scroll
    const end = Math.max(0, real - el.clientHeight)
    const small = area < real && Math.abs(moved) < el.clientHeight * 2
    const top = Math.max(0, Math.min(end, small ? now.current + moved : toTop(scroll)))
    now.current = top
    // The bar hit its end before the list did: move the bar back at once, so there is room to go on.
    if ((scroll === 0 && top > 0) || (scroll >= most && top < end)) put(top)
    else setView((v) => ({ ...v, scroll, top }))
  }, [area, real, toTop, put])

  // When the movement stops, the bar is put back where it belongs for this row.
  useEffect(() => {
    if (area === real) return
    const t = setTimeout(() => { if (Math.abs(toScroll(now.current) - last.current) >= 2) put(now.current) }, 160)
    return () => clearTimeout(t)
  }, [view.top, area, real, toScroll, put])

  const first = Math.max(0, Math.floor(view.top / height) - 4)
  const end = Math.min(total, Math.ceil((view.top + view.room) / height) + 4)
  const from = Math.floor(first / BLOCK)
  const to = Math.floor(Math.max(first, end - 1) / BLOCK)

  useEffect(() => {
    if (!fresh) return
    let current = true
    // A short wait, so that dragging the bar past half a million rows does not ask for all of them.
    const t = setTimeout(() => {
      for (let b = from; b <= to; b++) {
        if (blocks.current.has(b)) continue
        blocks.current.set(b, 'asked')
        engine.ask('rows', { filter, sort, offset: b * BLOCK, limit: BLOCK })
          .then((rows) => { blocks.current.set(b, rows); redraw((n) => n + 1) })
          .catch((e: Error) => { blocks.current.delete(b); if (current) onError(e.message) })
      }
    }, blocks.current.size ? 40 : 0)
    return () => { current = false; clearTimeout(t) }
  }, [from, to, fresh])

  return (
    <div className="scroller" role="rowgroup" tabIndex={0} ref={box} onScroll={onScroll} aria-label="Lines, scroll for more">
      <div role="presentation" style={{ height: area }}>
        {Array.from({ length: end - first }, (_, k) => {
          const i = first + k
          const block = blocks.current.get(Math.floor(i / BLOCK))
          return <Line key={i} at={i} row={Array.isArray(block) ? block[i % BLOCK] : undefined} style={{ height, transform: `translateY(${view.scroll + i * height - view.top}px)` }} />
        })}
      </div>
    </div>
  )
}

function Line({ row, at, style }: { row: Row | undefined; at: number; style: React.CSSProperties }) {
  if (!row) return <div role="row" className="line waiting" aria-rowindex={at + 2} style={style}><div role="cell">…</div></div>
  return (
    <div role="row" className="line" aria-rowindex={at + 2} style={style} data-below={row.amount < 0} data-row={`${row.sheet}-${row.row}`}>
      <div role="cell">{row.time}</div><div role="cell">{row.invoice}</div><div role="cell">{row.code}</div><div role="cell" title={row.description}>{row.description || '–'}</div>
      <div role="cell" data-number>{count(row.quantity)}</div><div role="cell" data-number>{exactPounds(row.price)}</div><div role="cell" data-number>{exactPounds(row.amount)}</div>
      <div role="cell">{row.customer || '–'}</div><div role="cell">{row.country}</div><div role="cell">{GROUP_TEXT[row.group as Group].name}</div><div role="cell">{row.sheet}, {count(row.row)}</div>
    </div>
  )
}
