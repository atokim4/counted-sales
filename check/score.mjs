// score.mjs DIST CASES EXPECTED OUT [TZ] [PAGES]: opens every case in Chrome by its address, reads the figures on screen, exports, compares.
import { readFileSync, writeFileSync } from 'node:fs'
import { launch, serve } from './browser.mjs'
const [dist, casesFile, expFile, out, tz = 'America/Los_Angeles', pages = '2'] = process.argv.slice(2)
const cases = JSON.parse(readFileSync(casesFile)), exp = JSON.parse(readFileSync(expFile))

// own formatting, not the app's: BigInt, halves away from zero
const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const pence = (p) => { p = BigInt(p); const a = p < 0n ? -p : p; return `${p < 0n ? '-' : ''}£${group(String(a / 100n))}.${String(a % 100n).padStart(2, '0')}` }
const gbp = (m) => { m = BigInt(m); const a = ((m < 0n ? -m : m) + 5n) / 10n; return pence(m < 0n ? -a : a) }
const n = (x) => (x < 0 ? '-' : '') + group(String(Math.abs(x)))
const pct = (t) => t === null ? '–' : `${t < 0 ? '-' : ''}${Math.floor(Math.abs(t) / 10)}.${Math.abs(t) % 10}%`
const avg = (p) => p === null ? '–' : pence(p)
function want(e, c) {
  const p = e.previous
  const lines = (x) => `${n(x)} ${x === 1 ? 'line' : 'lines'}`
  const figs = { net: gbp(e.net), gross: gbp(e.gross), orders: n(e.orders), averageOrder: avg(e.averageOrder), cancelledShare: pct(e.cancelledShare), units: n(e.units), buyers: n(e.buyers),
    change: e.change === null ? undefined : (e.change > 0 ? '+' : '') + pct(e.change), 'prev-net': p ? gbp(p.net) : undefined, 'prev-orders': p ? n(p.orders) : undefined, 'prev-averageOrder': p ? avg(p.averageOrder) : undefined, 'prev-cancelledShare': p ? pct(p.cancelledShare) : undefined,
    'prev-period': p ? `${p.from} ${p.to}` : undefined, 'repeats-lines': e.repeats.lines ? lines(e.repeats.lines) : undefined, 'repeats-sum': e.repeats.lines ? gbp(e.repeats.sum) : undefined,
    'noCustomer-lines': e.noCustomer.lines ? lines(e.noCustomer.lines) : undefined, 'noCustomer-net': e.noCustomer.lines ? gbp(e.noCustomer.net) : undefined }
  return {
    figs: Object.fromEntries(Object.entries(figs).filter(([, v]) => v !== undefined).sort(([a], [b]) => a < b ? -1 : 1)),
    groups: Object.entries(e.groups).map(([k, g]) => [k, n(g.lines), gbp(g.sum)]).sort(),
    whole: [n(e.lines.count), gbp(e.lines.sum)],
    months: e.months.map((m) => [m.month, gbp(m.net), n(m.orders), m.partial ? 'not whole' : '']),
    products: e.products.map((x) => [x.code, gbp(x.net), n(x.units)]),
    countries: e.countries.map((x) => [x.country, gbp(x.net), n(x.orders)]),
    customers: e.customers.map((x) => [String(x.customer), gbp(x.net), n(x.orders)]),
    panels: 'same',
    export: [e.lines.count, e.lines.sum, e.lines.keySum, e.lines.keyXor],
  }
}
const address = (c) => { const p = new URLSearchParams({ from: c.from, to: c.to }); for (const [k, v] of [['country', c.countries], ['customer', c.customers], ['product', c.products], ['group', c.groups]]) v.forEach((x) => p.append(k, x)); if (c.q) p.set('q', c.q); return '?' + p }
const read = async (search) => {   // runs in the page
  const want = JSON.parse(search.key)
  history.pushState(null, '', search.address); dispatchEvent(new PopStateEvent('popstate'))
  const until = performance.now() + 30000
  for (;;) {
    const m = document.querySelector('main')
    if (document.querySelector('[role=alert]')) return { error: document.querySelector('[role=alert]').textContent }
    const f = m?.dataset.for && JSON.parse(m.dataset.for)
    if (f && m.dataset.busy === 'false' && ['from', 'to', 'countries', 'customers', 'products', 'groups', 'q'].every((k) => JSON.stringify(f[k]) === JSON.stringify(want[k]))) break
    if (performance.now() > until) return { error: 'timeout' }
    await new Promise((r) => setTimeout(r, 5))
  }
  const rows = (id) => [...document.querySelectorAll(`#${id} tbody tr[data-key]`)]
  const table = (id, from = 1) => rows(id).map((r) => [r.dataset.key, ...[...r.cells].slice(from).map((c) => c.textContent)])
  const figs = Object.fromEntries([...document.querySelectorAll('[data-fig]')].map((e) => [e.dataset.fig, e.dataset.from ? `${e.dataset.from} ${e.dataset.to}` : e.textContent]).sort(([a], [b]) => a < b ? -1 : 1))
  const got = { figs, groups: table('groups').sort(), whole: ['lines', 'sum'].map((k) => document.querySelector(`[data-total=${k}]`).textContent), months: table('months'), products: table('products'), countries: table('countries'), customers: table('customers') }
  // press three different figures; each panel adds its lines up again and must show the same number
  const all = [...document.querySelectorAll('main button.figure')], start = want.id ? parseInt(want.id.slice(1)) : 0
  got.panels = 'same'
  for (let i = 0; i < Math.min(3, all.length); i++) {
    const b = all[(start * 7 + i * 11) % all.length]; b.click()
    let v; for (const t = performance.now(); !(v = document.querySelector('[data-evidence=value]')) && performance.now() - t < 8000;) await new Promise((r) => setTimeout(r, 5))
    if (v?.textContent !== b.textContent) got.panels = `${b.getAttribute('aria-label')} / panel: ${v?.textContent}`
    const d = document.querySelector('dialog')
    const cell = (t) => t.replaceAll(',', ''); const foot = d?.querySelector('tfoot tr')
    if (foot) { const sum = [...d.querySelectorAll('.counted tbody tr, .left tbody tr')].reduce((n, r) => n + +cell(r.cells[1].textContent), 0); if (sum !== +cell(foot.cells[1].textContent)) got.panels = `lines do not add up in ${b.getAttribute('aria-label')}` }
    d?.close(); await new Promise((r) => setTimeout(r, 0)); while (document.querySelector('dialog')) await new Promise((r) => setTimeout(r, 5))
  }
  if (document.querySelector('[data-export]').disabled) return { ...got, export: [0, 0, 0, 0] } // only right when no line is expected
  const blob = await new Promise((ok) => { const real = URL.createObjectURL; URL.createObjectURL = (b) => { URL.createObjectURL = real; ok(b); return real.call(URL, b) }; document.querySelector('[data-export]').click() })
  let c = 0, sum = 0, ks = 0, kx = 0, bad = 0, rest = '', first = true
  const line = (l) => {
    if (first) { first = false; if (!l.includes('sheet,row')) bad++; return }
    const m = /^([12]),(\d+),.*,(-?)(\d+)\.(\d{3}),\d*,"?[A-Za-z ]+"?$/.exec(l)
    if (!m) { bad++; return }
    const k = (m[1] - 1) * 1e6 + +m[2]; c++; ks += k; kx ^= k; sum += (m[3] ? -1 : 1) * (+m[4] * 1000 + +m[5])
  }
  for await (const t of blob.stream().pipeThrough(new TextDecoderStream())) { const p = (rest + t).split('\r\n'); rest = p.pop(); p.forEach(line) }
  if (rest) bad++
  return { ...got, export: bad ? [`${bad} unreadable lines`] : [c, sum, ks, kx] }
}
const { url, close } = await serve(dist); const browser = await launch(tz)
const results = {}; const queue = [...cases]; const t0 = Date.now(); const pageErrors = []
await Promise.all(Array.from({ length: +pages }, async () => {
  const page = await browser.newPage(); page.on('pageerror', (e) => pageErrors.push(e.message))
  await page.goto(url)
  await page.evaluate(() => { HTMLAnchorElement.prototype.click = () => {} }) // keep the disk free: the file is read from memory
  for (let c; (c = queue.shift());) {
    if (process.env.TRACE) console.error(c.id, ((Date.now() - t0) / 1000).toFixed(1))
    const got = await page.evaluate(read, { address: address(c), key: JSON.stringify(c) }), w = want(exp[c.id])
    const wrong = got.error ? [got.error] : Object.keys(w).filter((k) => JSON.stringify(w[k]) !== JSON.stringify(got[k]))
    results[c.id] = { ok: !wrong.length, wrong, ...(wrong.length ? { got: Object.fromEntries(wrong.map((k) => [k, got[k]])), want: Object.fromEntries(wrong.map((k) => [k, w[k]])) } : {}) }
    if (got.error) { await page.reload(); await page.evaluate(() => { HTMLAnchorElement.prototype.click = () => {} }) }
  }
}))
const zone = await (await browser.newPage()).evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
await browser.close(); close()
const bad = Object.entries(results).filter(([, r]) => !r.ok)
writeFileSync(out, JSON.stringify({ cases: cases.length, right: cases.length - bad.length, zone, seconds: (Date.now() - t0) / 1000, pageErrors, results }, null, 1))
const kinds = {}; bad.forEach(([, r]) => r.wrong.forEach((w) => (kinds[w] = (kinds[w] ?? 0) + 1)))
console.log(`${cases.length - bad.length} of ${cases.length} right, ${zone}, ${(Date.now() - t0) / 1000} s`, bad.slice(0, 3).map(([id]) => id).join(' '), kinds, pageErrors.slice(0, 2))
process.exit(bad.length ? 1 : 0)
