import { useState } from 'react'
import { millsAsPounds } from '../engine/money.ts'
import { count } from '../labels.ts'
import type { Trace } from '../trace.ts'
import { Figure } from './Figure.tsx'

interface Item { key: string; name: string; hint?: string; net: number; second: number }

/** A ranking is its own table: the bar is drawn behind the name, the number is the figure. */
export function Ranking({ id, title, second, items, kind, onTrace, note }: {
  id: string; title: string; second: string; items: Item[]; kind: 'product' | 'country' | 'customer'; onTrace: (t: Trace) => void; note?: React.ReactNode
}) {
  const [all, setAll] = useState(false)
  const most = Math.max(...items.map((i) => Math.abs(i.net)), 1)
  return (
    <section className="ranking">
      <h2>{title}</h2>
      {items.length === 0 ? <p className="none">No sales in this view.</p> : (
        <table id={id}>
          <thead><tr><th>{{ product: 'Name and code', country: 'Country', customer: 'Customer number' }[kind]}</th><th>Net sales</th><th>{second}</th></tr></thead>
          <tbody>{items.map((i, n) => (
            <tr key={i.key} data-key={i.key} hidden={!all && n >= 10}>
              <td><span className="name" title={i.name}>{i.name}</span>{i.hint && <small>{i.hint}</small>}<i className="meter" data-below={i.net < 0} style={{ width: `${(Math.abs(i.net) / most) * 100}%` }} /></td>
              <td><Figure trace={{ kind, value: i.key }} onTrace={onTrace} label={i.name}>{millsAsPounds(i.net)}</Figure></td>
              <td>{count(i.second)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {items.length > 10 && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Show the first 10' : `Show all ${items.length}`}</button>}
      {note}
    </section>
  )
}
