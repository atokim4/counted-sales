import type { Figures } from '../engine/figures.ts'
import { millsAsPounds } from '../engine/money.ts'
import { count, monthText } from '../labels.ts'
import type { Trace } from '../trace.ts'
import { Figure } from './Figure.tsx'

/** Round steps that give three to five lines between the lowest and the highest value. */
export function ticks(low: number, high: number): number[] {
  const span = high - low || 1
  const size = 10 ** Math.floor(Math.log10(span / 4))
  const step = size * ([1, 2, 2.5, 5, 10].find((m) => span / (size * m) <= 5) ?? 10)
  const first = Math.floor(low / step)
  const last = Math.ceil(high / step)
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step)
}

const short = (mills: number) => {
  const p = Math.abs(mills) / 1000
  const t = p >= 1e6 ? `${+(p / 1e6).toFixed(2)}M` : p >= 10_000 ? `${+(p / 1000).toFixed(1)}K` : `${+p.toFixed(2)}`
  return `${mills < 0 ? '-' : ''}£${t}`
}

/** Hand-made columns: one button each, so the chart works with keyboard and touch like every other figure. */
export function Months({ months, onTrace }: { months: Figures['months']; onTrace: (t: Trace) => void }) {
  const lines = ticks(Math.min(0, ...months.map((m) => m.net)), Math.max(0, ...months.map((m) => m.net)))
  const low = lines[0]!
  const span = lines.at(-1)! - low || 1
  const at = (v: number) => ((v - low) / span) * 100
  // With many columns the year under a first December would run into the one under January.
  const yearAt = (i: number) => months[i]!.month.endsWith('-01') || (i === 0 && !(months.length > 14 && months[1]!.month.endsWith('-01')))
  const partial = months.some((m) => m.partial)
  return (
    <section className="months" aria-labelledby="months-title">
      <header>
        <h2 id="months-title">Net sales by month</h2>
        {partial && <p className="key"><i className="hatch" /> Not a whole month</p>}
      </header>
      <div className="plot" style={{ '--columns': months.length } as React.CSSProperties}>
        {lines.map((v) => <div key={v} className="rule" data-zero={v === 0} style={{ bottom: `${at(v)}%` }}><span>{short(v)}</span></div>)}
        <div className="columns">
          {months.map((m, i) => (
            <button key={m.month} type="button" className="column" onClick={() => onTrace({ kind: 'month', value: m.month })} aria-haspopup="dialog"
              aria-label={`${monthText(m.month)}${m.partial ? ', not a whole month' : ''}: ${millsAsPounds(m.net)}, ${count(m.orders)} orders. Show the lines behind it`}>
              <i className="bar" data-partial={m.partial} data-below={m.net < 0} style={{ bottom: `${at(Math.min(0, m.net))}%`, height: `${(Math.abs(m.net) / span) * 100}%` }} />
              <span className="month" aria-hidden data-year={yearAt(i)}>{monthText(m.month).split(' ')[0]}{' '}<b>{m.month.slice(0, 4)}</b></span>
              <span className="tip" aria-hidden data-side={i > months.length / 2 ? 'left' : 'right'}><b>{millsAsPounds(m.net)}</b>{monthText(m.month)}{m.partial && ', not whole'}<br />{count(m.orders)} orders</span>
            </button>
          ))}
        </div>
      </div>
      <details>
        <summary>Show as a table</summary>
        <table id="months">
          <thead><tr><th>Month</th><th>Net sales</th><th>Orders</th><th>Note</th></tr></thead>
          <tbody>{months.map((m) => (
            <tr key={m.month} data-key={m.month}><td>{monthText(m.month)}</td><td><Figure trace={{ kind: 'month', value: m.month }} onTrace={onTrace} label={monthText(m.month)}>{millsAsPounds(m.net)}</Figure></td><td>{count(m.orders)}</td><td>{m.partial ? 'not whole' : ''}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </section>
  )
}
