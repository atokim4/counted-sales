import type { Figures } from '../engine/figures.ts'
import type { Group } from '../engine/groups.ts'
import { millsAsPounds } from '../engine/money.ts'
import { count, GROUP_ORDER, GROUP_TEXT } from '../labels.ts'
import type { Trace } from '../trace.ts'
import { Figure } from './Figure.tsx'

/** Every line of the view in exactly one group, so what is not in net sales is on the page too, with its amount. */
export function Ledger({ figures, onTrace }: { figures: Figures; onTrace: (t: Trace) => void }) {
  const row = (g: Group) => {
    const { lines, sum } = figures.groups[g]
    return (
      <tr key={g} data-key={g} data-empty={lines === 0} title={GROUP_TEXT[g].why}>
        <td>{GROUP_TEXT[g].name}</td><td>{count(lines)}</td>
        <td><Figure trace={{ kind: 'group', value: g }} onTrace={onTrace} label={GROUP_TEXT[g].name}>{millsAsPounds(sum)}</Figure></td>
      </tr>
    )
  }
  return (
    <section className="ledger" aria-labelledby="ledger-title">
      <h2 id="ledger-title">What counts and what doesn’t</h2>
      <table id="groups">
        <thead><tr><th>Kind of line</th><th>Lines</th><th>Amount</th></tr></thead>
        <tbody>
          {GROUP_ORDER.slice(0, 2).map(row)}
          <tr className="sum"><td>Net sales</td><td>{count(figures.groups.sale.lines + figures.groups.cancellation.lines)}</td><td>{millsAsPounds(figures.net)}</td></tr>
          {GROUP_ORDER.slice(2).map(row)}
          <tr className="sum"><td>Everything in this view</td><td data-total="lines">{count(figures.lines.count)}</td><td data-total="sum">{millsAsPounds(figures.lines.sum)}</td></tr>
        </tbody>
      </table>
    </section>
  )
}
