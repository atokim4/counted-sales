import { useCallback, useEffect, useMemo, useState } from 'react'
import { Engine } from './client.ts'
import { doubtsAbout, type Filter } from './engine/filter.ts'
import { millsAsPounds, pounds } from './engine/money.ts'
import type { Catalogue } from './engine/protocol.ts'
import { count, lineCount, percent, periodText } from './labels.ts'
import { loadData } from './loading.ts'
import type { Trace } from './trace.ts'
import { Evidence } from './ui/Evidence.tsx'
import { Figure } from './ui/Figure.tsx'
import { Filters } from './ui/Filters.tsx'
import { Ledger } from './ui/Ledger.tsx'
import { Lines } from './ui/Lines.tsx'
import { Months } from './ui/Months.tsx'
import { Ranking } from './ui/Ranking.tsx'
import { Theme } from './ui/Theme.tsx'
import { useAnswer } from './useAnswer.ts'
import { useFilter } from './useFilter.ts'

const engine = new Engine()
let progress = 0
const watchers = new Set<(share: number) => void>()
const ready: Promise<Catalogue> = loadData(engine, `${import.meta.env.BASE_URL}data/`, (share) => {
  progress = share
  watchers.forEach((w) => w(share))
})
ready.catch(() => {}) // shown by whoever asks for figures

export function App() {
  const { filter, problems, setFilter } = useFilter()
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null)
  const [asked, setAsked] = useState<{ trace: Trace; filter: Filter } | null>(null)
  const [failure, setFailure] = useState('')
  useEffect(() => { ready.then(setCatalogue, () => {}) }, [])
  const key = JSON.stringify(filter)
  // Going back while an explanation is open closes it: it belongs to the view it was asked in.
  useEffect(() => { setFailure(''); setAsked(null) }, [key])

  const { shown, fresh, error } = useAnswer(filter, async (f) => {
    await ready
    return engine.ask('figures', { filter: f })
  })
  const names = useMemo(() => new Map(catalogue?.products.map((p) => [p.code, p.name])), [catalogue])
  const productName = useCallback((code: string) => names.get(code) ?? '', [names])
  const openLines = (f: Filter) => {
    setFilter(f)
    requestAnimationFrame(() => {
      document.getElementById('lines')?.scrollIntoView()
      document.getElementById('lines-title')?.focus({ preventScroll: true })
    })
  }
  const doubts = useMemo(() => doubtsAbout(filter, catalogue), [filter, catalogue])
  const message = error ?? failure

  return (
    <>
      <div className="band">
        <header className="top">
          <h1>Counted</h1>
          <p>Two years of a real UK gift wholesaler, {count(catalogue?.lines ?? 1_067_371)} invoice lines. Press any underlined number to see where it comes from.</p>
          <Theme />
        </header>
        <Filters filter={filter} setFilter={setFilter} catalogue={catalogue} />
      </div>
      <main data-for={shown?.key} data-busy={!fresh} data-ms={shown?.answer.ms}>
        {[...problems, ...doubts].map((p) => <p key={p} className="notice" data-problem>{p}</p>)}
        {filter.repeats && <div className="notice calm"><p>Only lines that repeat an earlier line are shown.</p><button type="button" onClick={() => setFilter({ ...filter, repeats: false })}>Show the others too</button></div>}
        {message && <div className="notice" role="alert"><p>{message}</p><button type="button" onClick={() => location.reload()}>Load the page again</button></div>}
        {!shown && !message && <Loading />}
        {shown && !error && <Figures shown={shown} stale={!fresh} productName={productName} onTrace={(trace) => setAsked({ trace, filter: shown.question })} />}
        {shown && !error && <Lines engine={engine} filter={shown.question} total={shown.answer.figures.lines.count} fresh={fresh} onError={setFailure} />}
      </main>
      <footer>
        <p>Data: Daqing Chen, <a href="https://doi.org/10.24432/C5CG6D">Online Retail II</a>, UCI Machine Learning Repository, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Sorted into groups here; amounts are unchanged.</p>
        <p>A personal project. All counting happens in your browser, nothing is sent anywhere.</p>
      </footer>
      {asked && <Evidence engine={engine} {...asked} productName={productName} onClose={() => setAsked(null)} onOpenLines={openLines} />}
    </>
  )
}

function Loading() {
  const [share, setShare] = useState(progress)
  useEffect(() => {
    watchers.add(setShare)
    return () => { watchers.delete(setShare) }
  }, [])
  return (
    <div className="loading" role="status">
      <p>{share < 1 ? 'Fetching a million lines (2.4 MB)' : 'Adding them up'}</p>
      <progress value={share} max={1} aria-label="Loading" />
    </div>
  )
}

type Shown = NonNullable<ReturnType<typeof useAnswer<Filter, { figures: import('./engine/figures.ts').Figures; ms: number }>>['shown']>

function Figures({ shown, stale, productName, onTrace }: { shown: Shown; stale: boolean; productName: (code: string) => string; onTrace: (t: Trace) => void }) {
  const f = shown.answer.figures
  const p = f.previous
  const before = (value: string, name: string) => p && <small>before: <span data-fig={name}>{value}</span></small>
  const average = (pence: number | null) => (pence === null ? '–' : pounds(pence))
  return (
    <div className="figures" data-stale={stale}>
      <section className="headline" aria-label="Main figures">
        <div className="net">
          <h2>Net sales</h2>
          <Figure name="net" label="Net sales" trace={{ kind: 'net' }} onTrace={onTrace}>{millsAsPounds(f.net)}</Figure>
          <p>{periodText(shown.question.from, shown.question.to)}</p>
          {p ? (
            <p>{f.change !== null && <b data-fig="change">{`${f.change > 0 ? '+' : ''}${percent(f.change)}`}</b>} against <span data-fig="prev-net">{millsAsPounds(p.net)}</span> {daysBefore(days(p.from, p.to))} <span data-fig="prev-period" data-from={p.from} data-to={p.to}>{periodText(p.from, p.to)}</span></p>
          ) : <p>The file has no earlier period of the same length to compare with.</p>}
        </div>
        <dl>
          <div><dt>Orders</dt><dd><Figure name="orders" label="Orders" trace={{ kind: 'orders' }} onTrace={onTrace}>{count(f.orders)}</Figure>{before(count(p?.orders ?? 0), 'prev-orders')}</dd></div>
          <div><dt>Average order</dt><dd><Figure name="averageOrder" label="Average order" trace={{ kind: 'averageOrder' }} onTrace={onTrace}>{average(f.averageOrder)}</Figure>{before(average(p?.averageOrder ?? null), 'prev-averageOrder')}</dd></div>
          <div><dt>Cancelled share</dt><dd><Figure name="cancelledShare" label="Cancelled share" trace={{ kind: 'cancelledShare' }} onTrace={onTrace}>{percent(f.cancelledShare)}</Figure>{before(percent(p?.cancelledShare ?? null), 'prev-cancelledShare')}</dd></div>
          <div><dt>Sold before cancellations</dt><dd><Figure name="gross" label="Sold before cancellations" trace={{ kind: 'gross' }} onTrace={onTrace}>{millsAsPounds(f.gross)}</Figure></dd></div>
          <div><dt>Items</dt><dd><Figure name="units" label="Items" trace={{ kind: 'units' }} onTrace={onTrace}>{count(f.units)}</Figure></dd></div>
          <div><dt>Customers who bought</dt><dd><Figure name="buyers" label="Customers who bought" trace={{ kind: 'buyers' }} onTrace={onTrace}>{count(f.buyers)}</Figure></dd></div>
        </dl>
      </section>
      <div className="middle">
        {f.months.length > 0 ? <Months months={f.months} onTrace={onTrace} /> : <section className="months"><h2>Net sales by month</h2><p className="none">No month to show. The file runs from 1 Dec 2009 to 9 Dec 2011.</p></section>}
        <Ledger figures={f} onTrace={onTrace} />
      </div>
      <div className="rankings">
        <Ranking id="products" title="Products" second="Items" kind="product" onTrace={onTrace} items={f.products.map((x) => ({ key: x.code, name: productName(x.code) || x.code, hint: x.code, net: x.net, second: x.units }))} />
        <Ranking id="countries" title="Countries" second="Orders" kind="country" onTrace={onTrace} items={f.countries.map((x) => ({ key: x.country, name: x.country, net: x.net, second: x.orders }))} />
        <Ranking id="customers" title="Customers" second="Orders" kind="customer" onTrace={onTrace} items={f.customers.map((x) => ({ key: x.customer, name: x.customer, net: x.net, second: x.orders }))}
          note={f.noCustomer.lines > 0 && <p className="aside"><span data-fig="noCustomer-lines">{lineCount(f.noCustomer.lines)}</span> have no customer number: <Figure name="noCustomer-net" label="Without a customer number" trace={{ kind: 'customer', value: 'none' }} onTrace={onTrace}>{millsAsPounds(f.noCustomer.net)}</Figure></p>} />
      </div>
      {f.repeats.lines > 0 && <p className="aside repeats"><span data-fig="repeats-lines">{lineCount(f.repeats.lines)}</span> of the sales repeat an earlier line exactly, worth <Figure name="repeats-sum" label="Repeated sale lines" trace={{ kind: 'repeats' }} onTrace={onTrace}>{millsAsPounds(f.repeats.sum)}</Figure>. They are counted.</p>}
    </div>
  )
}

const daysBefore = (n: number) => (n === 1 ? 'the day before,' : `in the ${count(n)} days before,`)
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
