import { useEffect, useRef } from 'react'
import type { Engine } from '../client.ts'
import type { Filter } from '../engine/filter.ts'
import type { Figures } from '../engine/figures.ts'
import type { Group } from '../engine/groups.ts'
import { exactPounds, millsAsPounds } from '../engine/money.ts'
import type { Row } from '../engine/rows.ts'
import { count, GROUP_ORDER, GROUP_TEXT, lineCount, periodText } from '../labels.ts'
import { groupsOf, linesBehind, placeOf, sentenceOf, titleOf, valueOf, type Trace } from '../trace.ts'
import { useAnswer } from '../useAnswer.ts'

/** No line has this date, so a figure whose groups are all filtered out is worked out over nothing. */
const NOTHING = { from: '1900-01-01', to: '1900-01-01' }

/**
 * "Where does this number come from?" The panel asks the worker for the lines themselves and adds them up again,
 * so the figure here is a second calculation over fewer lines, not a copy of the one that was clicked.
 */
export function Evidence({ engine, filter, trace, productName, onClose, onOpenLines }: {
  engine: Engine; filter: Filter; trace: Trace; productName: (code: string) => string; onClose: () => void; onOpenLines: (f: Filter) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  const behind = linesBehind(filter, trace)
  const place = placeOf(filter, trace)
  const own = useAnswer({ ...place, ...(behind ?? NOTHING) }, async (f) => (await engine.ask('figures', { filter: f })).figures)
  const all = useAnswer({ ...place, groups: [] }, async (f) => (await engine.ask('figures', { filter: f })).figures)
  const sum = own.shown?.answer.lines.sum
  // The rows need the descriptions, which may still be on their way, so the figures don't wait for them.
  const rows = useAnswer(behind && sum !== undefined ? { filter: behind, down: sum >= 0 } : null, (q) =>
    engine.ask('rows', { filter: q.filter, sort: { by: 'amount', down: q.down }, offset: 0, limit: 5 }))
  const error = own.error ?? all.error
  const title = titleOf(trace, productName)
  return (
    <dialog ref={dialog} className="evidence" aria-labelledby="evidence-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close() }}>
      <div className="sheet">
        <header>
          <p>Where does this number come from?</p>
          <button type="button" className="close" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
          <h2 id="evidence-title">{title}</h2>
          <p className="period">{periodText(place.from, place.to)}</p>
        </header>
        {error ? <p role="alert">{error}</p> : !own.shown || !all.shown ? <p role="status">Adding up the lines…</p>
          : <Proof own={own.shown.answer} all={all.shown.answer} rows={rows.shown?.answer ?? (rows.error ? [] : null)} trace={trace} counted={behind?.groups as Group[] ?? []} onOpen={behind ? () => { dialog.current?.close(); onOpenLines(behind) } : null} />}
      </div>
    </dialog>
  )
}

function Proof({ own, all, rows, trace, counted, onOpen }: { own: Figures; all: Figures; rows: Row[] | null; trace: Trace; counted: Group[]; onOpen: (() => void) | null }) {
  // A figure can also count only some lines of a group, such as the repeated sales.
  const left = GROUP_ORDER.map((g) => ({
    g, part: counted.includes(g), lines: all.groups[g].lines - own.groups[g].lines, sum: all.groups[g].sum - own.groups[g].sum,
  })).filter((x) => x.lines > 0)
  const byChoice = groupsOf(trace).filter((g) => !counted.includes(g))
  return (
    <>
      <output className="value" data-evidence="value">{valueOf(trace, own)}</output>
      <p>{sentenceOf(trace, own)}</p>
      {byChoice.length > 0 && <p className="warn">Your filter takes out {byChoice.map((g) => GROUP_TEXT[g].name.toLowerCase()).join(' and ')}, which this figure would normally count.</p>}
      <table className="counted">
        <caption>Counted</caption>
        <tbody>
          {counted.map((g) => <tr key={g}><td>{GROUP_TEXT[g].name}</td><td>{count(own.groups[g].lines)}</td><td>{millsAsPounds(own.groups[g].sum)}</td></tr>)}
          {counted.length === 0 && <tr><td>No lines</td><td>0</td><td>{millsAsPounds(0)}</td></tr>}
        </tbody>
      </table>
      {own.repeats.lines > 0 && trace.kind !== 'repeats' && counted.includes('sale') && (
        <p className="aside">{lineCount(own.repeats.lines)} worth {millsAsPounds(own.repeats.sum)} repeat an earlier line exactly. They are counted, because nothing in the file proves a mistake.</p>
      )}
      <table className="left">
        <caption>Left out of the same period and filters</caption>
        <tbody>
          {left.map((x) => <tr key={x.g}><td>{x.part ? `The other ${GROUP_TEXT[x.g].name.toLowerCase()}` : GROUP_TEXT[x.g].name}{!x.part && <small>{GROUP_TEXT[x.g].why}</small>}</td><td>{count(x.lines)}</td><td>{millsAsPounds(x.sum)}</td></tr>)}
          {left.length === 0 && <tr><td>Nothing</td><td>0</td><td>{millsAsPounds(0)}</td></tr>}
        </tbody>
        <tfoot><tr><td>Counted and left out together</td><td>{count(own.lines.count + left.reduce((n, x) => n + x.lines, 0))}</td><td>{millsAsPounds(own.lines.sum + left.reduce((n, x) => n + x.sum, 0))}</td></tr></tfoot>
      </table>
      {rows === null && own.lines.count > 0 && <p role="status">Fetching the descriptions…</p>}
      {rows !== null && rows.length > 0 && (
        <>
          <h3>{own.lines.sum >= 0 ? 'The biggest lines' : counted.join() === 'cancellation' ? 'The biggest cancellations' : 'The biggest amounts below zero'}</h3>
          <ul className="samples">
            {rows.map((r) => (
              <li key={`${r.sheet}-${r.row}`}><span>{r.description || r.code}</span><b>{exactPounds(r.amount)}</b>
                <small>{count(r.quantity)} × {exactPounds(r.price)}, invoice {r.invoice}. Workbook sheet {r.sheet}, row {count(r.row)}</small></li>
            ))}
          </ul>
        </>
      )}
      {onOpen && own.lines.count > 0 && <button type="button" className="primary" onClick={onOpen}>See {own.lines.count === 1 ? 'this line' : `all ${lineCount(own.lines.count)}`} in the table</button>}
    </>
  )
}
