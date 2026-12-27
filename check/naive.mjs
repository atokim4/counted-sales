// naive.mjs [OUT.json]: builds and measures an intentional naive React shortcut (1,067,371 row objects in React useState on the main thread + plain <table>) on the same machine.
import { spawn, execFileSync } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import http, { createServer } from 'node:http'
import { cpus, loadavg } from 'node:os'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGzip, gunzipSync, gzipSync } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

const HERE = dirname(fileURLToPath(import.meta.url))
const PROJECT = existsSync(join(HERE, '..', 'package.json')) ? resolve(HERE, '..') : resolve(HERE, '..', 'project')
const outPath = process.argv[2] ?? join(PROJECT, '.cache', 'naive.json')
const WORK = join(PROJECT, '.cache', 'naive')
const DIST = join(WORK, 'dist')
mkdirSync(join(WORK, 'src'), { recursive: true })
mkdirSync(join(DIST, 'data'), { recursive: true })

const { CHROME, chromium, serve } = await import(join(PROJECT, 'check', 'browser.mjs'))
const { buildDataset, addText, rowOf, sheetOf } = await import(join(PROJECT, 'src', 'engine', 'dataset.ts'))
const { GROUPS } = await import(join(PROJECT, 'src', 'engine', 'groups.ts'))
const { isoOf, timeText } = await import(join(PROJECT, 'src', 'engine', 'dates.ts'))

const DATA = join(PROJECT, 'public', 'data')
const manifest = JSON.parse(readFileSync(join(DATA, 'manifest.json'), 'utf8'))
const rowsGz = join(DIST, 'data', 'rows.json.gz')

const ds = buildDataset(manifest, new Uint8Array(gunzipSync(readFileSync(join(DATA, 'core.bin')))))
addText(ds, new Uint8Array(gunzipSync(readFileSync(join(DATA, 'text.bin')))), JSON.parse(readFileSync(join(DATA, 'descriptions.json'), 'utf8')))

if (!existsSync(rowsGz)) {
  async function* jsonChunks() {
    yield '[\n'
    let buf = ''
    for (let i = 0; i < ds.count; i++) {
      const run = ds.invoice[i]
      const cust = ds.invoiceCustomer[run]
      const rec = {
        s: sheetOf(ds, i),
        r: rowOf(ds, i),
        g: GROUPS[ds.group[i]],
        inv: ds.invoiceName[run],
        d: isoOf(ds.day[i]),
        t: timeText(ds.minute[i]),
        c: ds.manifest.products[ds.product[i]].code,
        desc: ds.text.list[ds.text.index[i]],
        q: ds.quantity[i],
        p: ds.price[i] / 1000,
        cust: cust ? String(cust) : '',
        ctry: ds.manifest.countries[ds.invoiceCountry[run]],
      }
      buf += (i ? ',\n' : '') + JSON.stringify(rec)
      if (buf.length >= 262_144) { yield buf; buf = '' }
    }
    if (buf) yield buf
    yield '\n]\n'
  }
  await pipeline(Readable.from(jsonChunks()), createGzip({ level: 6 }), createWriteStream(rowsGz))
}

function fallbackCases() {
  const mk = (id, from = '2009-12-01', to = '2011-12-09', over = {}) => ({
    id, from, to, countries: [], customers: [], products: [], groups: [], q: '', ...over,
  })
  const list = [
    mk('c001'), mk('c002', '2011-12-09', '2011-12-09'), mk('c003', '2009-12-01', '2009-12-01'),
    mk('c004', '2010-12-01', '2011-11-30'), mk('c005', '2010-12-01', '2010-12-09'),
    mk('c006', '2009-12-01', '2011-12-09', { groups: ['cancellation'] }),
    mk('c007', '2009-12-01', '2011-12-09', { groups: ['sale'] }),
    mk('c008', '2009-12-01', '2011-12-09', { customers: ['none'] }),
    mk('c009', '2009-12-01', '2011-12-09', { countries: ['EIRE'] }),
    mk('c010', '2009-12-01', '2011-12-09', { q: 'heart' }),
    mk('c011', '2009-12-01', '2011-12-09', { q: 'zzzz' }),
    mk('c012', '2009-12-01', '2011-12-09', { products: ['85123A'] }),
  ]
  let seed = 123456789
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  while (list.length < 50) {
    const idx = Math.floor(rnd() * ds.count)
    const d0 = ds.day[idx]
    const span = [0, 7, 30, 90, 365, 738][Math.floor(rnd() * 6)]
    const a = Math.max(0, d0 - Math.floor(rnd() * (span + 1)))
    const b = Math.min(738, a + span)
    const over = {}
    if (rnd() < 0.35) over.countries = [ds.manifest.countries[ds.invoiceCountry[ds.invoice[idx]]]]
    if (rnd() < 0.25) over.products = [ds.manifest.products[ds.product[idx]].code]
    if (rnd() < 0.25) over.groups = [GROUPS[ds.group[idx]]]
    if (rnd() < 0.3) over.q = ds.manifest.products[ds.product[idx]].code.slice(0, 3)
    list.push(mk(`c${String(list.length + 1).padStart(3, '0')}`, isoOf(a), isoOf(b), over))
  }
  return list
}

writeFileSync(join(WORK, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Naive shortcut</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`)
writeFileSync(join(WORK, 'vite.config.ts'), `import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\nexport default defineConfig({ root: ${JSON.stringify(WORK)}, plugins: [react()], build: { outDir: ${JSON.stringify(DIST)}, emptyOutDir: false } })\n`)
writeFileSync(join(WORK, 'src', 'main.tsx'), `
import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'

interface NaiveRow {
  s: number; r: number; g: string; inv: string; d: string; t: string
  c: string; desc: string; q: number; p: number; cust: string; ctry: string
}

function parseUrl() {
  const u = new URLSearchParams(location.search)
  return {
    from: u.get('from') ?? '2010-12-01',
    to: u.get('to') ?? '2011-11-30',
    countries: u.getAll('country'),
    customers: u.getAll('customer'),
    products: u.getAll('product'),
    groups: u.getAll('group'),
    q: u.get('q') ?? '',
    tableCap: u.get('table') === 'all' ? Infinity : Number(u.get('table') ?? '200'),
  }
}

function NaiveApp() {
  const [rows, setRows] = useState<NaiveRow[] | null>(null)
  const [filter, setFilter] = useState(parseUrl)

  useEffect(() => {
    const onPop = () => setFilter(parseUrl())
    window.addEventListener('popstate', onPop)
    fetch('/data/rows.json').then((r) => r.json()).then((data: NaiveRow[]) => setRows(data))
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const computed = useMemo(() => {
    if (!rows) return null
    const t0 = performance.now()
    const ctry = filter.countries.length ? new Set(filter.countries) : null
    const cust = filter.customers.length ? new Set(filter.customers.map((x) => (x === 'none' ? '' : x))) : null
    const prod = filter.products.length ? new Set(filter.products) : null
    const grp = filter.groups.length ? new Set(filter.groups) : null
    const needle = filter.q.trim().toLowerCase()

    // Typical shortcut: filter the object array in React on the main thread and add qty * price in JS floats.
    const matched = rows.filter((r) => {
      if (r.d < filter.from || r.d > filter.to) return false
      if (ctry && !ctry.has(r.ctry)) return false
      if (cust && !cust.has(r.cust)) return false
      if (prod && !prod.has(r.c)) return false
      if (grp && !grp.has(r.g)) return false
      if (needle && !r.c.toLowerCase().includes(needle) && !r.desc.toLowerCase().includes(needle) && !r.inv.toLowerCase().includes(needle)) return false
      return true
    })

    let naivePlainSum = 0
    let netGoodsFloat = 0
    const orders = new Set<string>()
    for (const r of matched) {
      const amt = r.q * r.p
      naivePlainSum += amt
      if (r.g === 'sale' || r.g === 'cancellation') {
        netGoodsFloat += amt
        if (r.g === 'sale') orders.add(r.inv)
      }
    }
    return { matched, naivePlainSum, netGoodsFloat, orders: orders.size, ms: performance.now() - t0 }
  }, [rows, filter])

  useEffect(() => {
    if (computed && !performance.getEntriesByName('first-figures').length) performance.mark('first-figures')
  }, [computed])

  if (!computed) return <p>Loading rows into React state…</p>
  const shown = Number.isFinite(filter.tableCap) ? computed.matched.slice(0, filter.tableCap) : computed.matched
  return (
    <main data-for={JSON.stringify({ from: filter.from, to: filter.to, countries: filter.countries, customers: filter.customers, products: filter.products, groups: filter.groups, q: filter.q })} data-ms={computed.ms.toFixed(1)} data-matched={computed.matched.length} data-dom-rows={shown.length} data-plain-sum={computed.naivePlainSum.toFixed(6)} data-net-float={computed.netGoodsFloat.toFixed(6)}>
      <div data-fig="net">£{computed.netGoodsFloat.toFixed(2)}</div>
      <div data-fig="plain">£{computed.naivePlainSum.toFixed(2)}</div>
      <div data-fig="orders">{computed.orders}</div>
      <table>
        <thead><tr><th>Sheet, row</th><th>Time</th><th>Invoice</th><th>Code</th><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th><th>Customer</th><th>Country</th></tr></thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i}><td>{r.s}, {r.r}</td><td>{r.t}</td><td>{r.inv}</td><td>{r.c}</td><td>{r.desc}</td><td>{r.q}</td><td>{r.p}</td><td>{(r.q * r.p).toFixed(2)}</td><td>{r.cust}</td><td>{r.ctry}</td></tr>
          ))}
        </tbody>
      </table>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<NaiveApp />)
`)

execFileSync(join(PROJECT, 'node_modules', '.bin', 'vite'), ['build', '--config', join(WORK, 'vite.config.ts')], { cwd: PROJECT, stdio: 'ignore' })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' }
function serveNaive() {
  const cache = new Map()
  const server = createServer((q, s) => {
    let p = normalize(new URL(q.url, 'http://x').pathname)
    if (p === '/') p = '/index.html'
    if (p === '/data/rows.json') {
      const gz = readFileSync(rowsGz)
      s.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': gz.length })
      return s.end(gz)
    }
    const file = join(DIST, p)
    if (!existsSync(file)) { s.writeHead(404); return s.end() }
    if (!cache.has(p)) cache.set(p, gzipSync(readFileSync(file)))
    const body = cache.get(p)
    s.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'content-encoding': 'gzip', 'content-length': body.length })
    s.end(body)
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })))
}

const web = await serveNaive()
const RATE = 1_012_500
let free = 0
const slowNet = createServer((q, s) => {
  s.on('error', () => {})
  http.get(web.url + q.url.slice(1), (up) => {
    const parts = []
    up.on('data', (c) => parts.push(c))
    up.on('end', async () => {
      const body = Buffer.concat(parts)
      await new Promise((ok) => setTimeout(ok, 165))
      s.writeHead(up.statusCode, up.headers)
      for (let at = 0; at < body.length && !s.destroyed; at += 8192) {
        const c = body.subarray(at, at + 8192), now = performance.now()
        free = Math.max(free, now) + (c.length / RATE) * 1000
        if (free > now) await new Promise((ok) => setTimeout(ok, free - now))
        s.write(c)
      }
      s.end()
    })
  })
})
await new Promise((ok) => slowNet.listen(0, '127.0.0.1', ok))
const slowUrl = `http://127.0.0.1:${slowNet.address().port}/`

const server = await chromium.launchServer({ executablePath: CHROME, args: ['--no-sandbox', '--enable-precise-memory-info'] })
const browser = await chromium.connect(server.wsEndpoint())

// Measure Counted's own page JS heap on the same Chrome binary if dist exists
let countedPageHeapMB = null
if (existsSync(join(PROJECT, 'dist', 'index.html'))) {
  const realWeb = await serve(join(PROJECT, 'dist'))
  const ctx = await browser.newContext()
  const cp = await ctx.newPage()
  await cp.goto(realWeb.url + '?from=2009-12-01&to=2011-12-09')
  await cp.waitForSelector('main[data-busy=false]')
  await cp.waitForSelector('[data-row]')
  countedPageHeapMB = await cp.evaluate(() => Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576))
  await ctx.close()
  realWeb.close()
}

// 1. Fast 4G first figures (with table sliced to 200 rows so download + parse + state load is isolated cleanly)
const firsts = []
for (let i = 0; i < 3; i++) {
  free = 0
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  await p.goto(slowUrl + '?table=200', { waitUntil: 'commit' })
  await p.waitForSelector('[data-fig=net]', { timeout: 120_000 })
  const ms = await p.evaluate(() => Math.round(performance.getEntriesByName('first-figures')[0]?.startTime ?? performance.now()))
  firsts.push(ms)
  await ctx.close()
}

// 2. Uncapped plain <table> (rendering all matching rows as <tr>s without virtualisation)
async function tryPlainTable(label, query, timeoutMs = 15_000) {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  let crashed = false
  p.on('crash', () => { crashed = true })
  await p.goto(web.url + '?table=200')
  await p.waitForSelector('[data-fig=net]', { timeout: 60_000 })
  try {
    const res = await Promise.race([
      p.evaluate(async (q) => {
        const t = performance.now()
        history.pushState(null, '', q)
        dispatchEvent(new PopStateEvent('popstate'))
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        return {
          status: 'rendered',
          ms: Math.round(performance.now() - t),
          domRows: Number(document.querySelector('main').getAttribute('data-dom-rows')),
          domNodes: document.getElementsByTagName('*').length,
          heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576),
        }
      }, query),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`froze >${timeoutMs}ms`)), timeoutMs)),
    ])
    await ctx.close()
    return { label, ...res }
  } catch (e) {
    await ctx.close().catch(() => {})
    return { label, status: crashed ? 'crashed' : 'timed_out', detail: e.message }
  }
}

const plainNov2011 = await tryPlainTable('November 2011 (84,711 rows in plain <table>)', '?from=2011-11-01&to=2011-11-30&table=all', 20_000)
const plain12Months = await tryPlainTable('Default 12 months (538,907 rows in plain <table>)', '?from=2010-12-01&to=2011-11-30&table=all', 15_000)

// 3. Same 50 filter changes (with plain <table> capped at 200 rows so all 50 complete), normal and ~4x slowed
const casesFile = join(PROJECT, '.cache', 'cases.json')
const cases = existsSync(casesFile) ? JSON.parse(readFileSync(casesFile, 'utf8')).slice(0, 50) : fallbackCases()
const page = await browser.newPage()
await page.goto(web.url + '?from=2009-12-01&to=2011-12-09&table=200')
await page.waitForSelector('[data-fig=net]', { timeout: 60_000 })

const wholeInfo = await page.evaluate(() => {
  const m = document.querySelector('main')
  return {
    heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576),
    plainSumAllRows: Number(m.getAttribute('data-plain-sum')),
    netGoodsFloatAllRows: Number(m.getAttribute('data-net-float')),
  }
})

const busy = `(()=>{const t=performance.now();let x=0;for(let i=0;i<1e8;i++)x=(x*31+i)|0;return performance.now()-t})()`
const changes = (list) => page.evaluate(async (list) => {
  const res = []
  for (const c of list) {
    const p = new URLSearchParams({ from: c.from, to: c.to, table: '200' })
    for (const [k, v] of [['country', c.countries], ['customer', c.customers], ['product', c.products], ['group', c.groups]]) v.forEach((x) => p.append(k, x))
    if (c.q) p.set('q', c.q)
    await new Promise((r) => setTimeout(r, 40))
    const t = performance.now()
    history.pushState(null, '', '?' + p)
    dispatchEvent(new PopStateEvent('popstate'))
    for (;;) {
      await new Promise((r) => requestAnimationFrame(r))
      const f = JSON.parse(document.querySelector('main').dataset.for)
      if (f.from === c.from && f.to === c.to && f.q === c.q && JSON.stringify([f.countries, f.customers, f.products, f.groups]) === JSON.stringify([c.countries, c.customers, c.products, c.groups])) break
    }
    res.push([c.id, Math.round(performance.now() - t), +(+document.querySelector('main').dataset.ms).toFixed(1)])
  }
  return res
}, list)

const p95 = (r) => r.map((x) => x[1]).sort((a, b) => a - b)[Math.ceil(r.length * 0.95) - 1]
await changes(cases.slice(0, 5))
const plainBurn = await page.evaluate(busy)
const normal = await changes(cases)

const slow = spawn('python3', ['-I', join(PROJECT, 'check', 'slow.py'), String(server.process().pid), '2', process.env.OFF_MS ?? '7.6'])
await new Promise((r) => setTimeout(r, 300))
const slowedBurn = await page.evaluate(busy)
const four = await changes(cases)
slow.kill()

await new Promise((r) => setTimeout(r, 200))
await browser.close()
await server.close()
web.close()
slowNet.close()

const packedDataBytes =
  statSync(join(DATA, 'core.bin')).size +
  statSync(join(DATA, 'text.bin')).size +
  gzipSync(readFileSync(join(DATA, 'descriptions.json'))).length +
  gzipSync(readFileSync(join(DATA, 'manifest.json'))).length

const result = {
  note: 'Intentional naive React shortcut built as a baseline on the same machine: 1,067,371 row objects in React useState on the main thread, Array.filter + float reduce in useMemo, plain HTML <table>.',
  machine: `${cpus()[0].model.trim()}, ${cpus().length} cores`,
  load: +loadavg()[0].toFixed(2),
  wireBytes: {
    naiveRowsJsonGz: statSync(rowsGz).size,
    countedCoreBinOnly: statSync(join(DATA, 'core.bin')).size,
    countedAllDataGz: packedDataBytes,
  },
  heapMB: {
    naivePage: wholeInfo.heapMB,
    countedPage: countedPageHeapMB,
  },
  totalsWholeFile: {
    naivePlainSumFloat: wholeInfo.plainSumAllRows,
    countedNetSalesExact: 18981261.52,
    differenceFromMissingRules: +(wholeInfo.plainSumAllRows - 18981261.52).toFixed(2),
  },
  firstFiguresFast4G_ms: firsts,
  plainTableUncapped: [plainNov2011, plain12Months],
  filterChanges50_table200: {
    slowdownPage: +(slowedBurn / plainBurn).toFixed(1),
    p95_ms: p95(normal),
    median_ms: normal.map((x) => x[1]).sort((a, b) => a - b)[25],
    p95slowed_ms: p95(four),
    medianSlowed_ms: four.map((x) => x[1]).sort((a, b) => a - b)[25],
    maxSlowed_ms: Math.max(...four.map((x) => x[1])),
  },
}
console.log(JSON.stringify(result, null, 2))
writeFileSync(outPath, JSON.stringify({ ...result, normal, four }, null, 2))
process.exit(0)
