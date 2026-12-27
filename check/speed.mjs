// speed.mjs DIST OUT: first figures on a Fast 4G line, and 50 filter changes with ALL of Chrome (page and worker) slowed about 4x.
import { spawn } from 'node:child_process'
import http, { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus, loadavg } from 'node:os'
import { CHROME, chromium, serve } from './browser.mjs'
const [dist, out] = process.argv.slice(2)
const cases = JSON.parse(readFileSync(new URL('../.cache/cases.json', import.meta.url)))
const web = await serve(dist)
// DevTools "Fast 4G": 1,012,500 bytes/s shared by all requests, 165 ms before each answer. Done in the server so the worker's own downloads obey it too.
const RATE = 1_012_500; let free = 0
const slowNet = createServer(async (q, s) => {
  s.on('error', () => {})
  http.get(web.url + q.url.slice(1), (up) => { const parts = []; up.on('data', (c) => parts.push(c)); up.on('end', async () => {
    const body = Buffer.concat(parts); await new Promise((ok) => setTimeout(ok, 165)); s.writeHead(up.statusCode, up.headers)
    for (let at = 0; at < body.length && !s.destroyed; at += 8192) { const c = body.subarray(at, at + 8192), now = performance.now(); free = Math.max(free, now) + c.length / RATE * 1000; if (free > now) await new Promise((ok) => setTimeout(ok, free - now)); s.write(c) }
    s.end() }) })
})
await new Promise((ok) => slowNet.listen(0, '127.0.0.1', ok)); const slowUrl = `http://127.0.0.1:${slowNet.address().port}/`
const server = await chromium.launchServer({ executablePath: CHROME, args: ['--no-sandbox'] }); const b = await chromium.connect(server.wsEndpoint())
const first = async (url) => { const c = await b.newContext(), p = await c.newPage(); await p.goto(url, { waitUntil: 'commit' }); await p.waitForSelector('[data-fig=net]', { timeout: 60000 }); const ms = await p.evaluate(() => performance.getEntriesByName('first-figures')[0]?.startTime ?? performance.now()); await c.close(); return Math.round(ms) }
const firsts = []; for (let i = 0; i < 5; i++) { free = 0; firsts.push(await first(slowUrl)) }
const page = await b.newPage(); await page.goto(web.url); await page.waitForSelector('[data-fig=net]')
await page.evaluate(() => { window.w = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>postMessage(eval(e.data))']))) })
const busy = `(()=>{const t=performance.now();let x=0;for(let i=0;i<1e8;i++)x=(x*31+i)|0;return performance.now()-t})()`
const burn = async () => [await page.evaluate(busy), await page.evaluate((s) => new Promise((ok) => { w.onmessage = (e) => ok(e.data); w.postMessage(s) }), busy)]
const changes = (list) => page.evaluate(async (list) => {
  const res = []
  for (const c of list) {
    const p = new URLSearchParams({ from: c.from, to: c.to }); for (const [k, v] of [['country', c.countries], ['customer', c.customers], ['product', c.products], ['group', c.groups]]) v.forEach((x) => p.append(k, x)); if (c.q) p.set('q', c.q)
    await new Promise((r) => setTimeout(r, 60)); const t = performance.now()
    history.pushState(null, '', '?' + p); dispatchEvent(new PopStateEvent('popstate'))
    for (;;) { await new Promise((r) => requestAnimationFrame(r)); const f = JSON.parse(document.querySelector('main').dataset.for); if (document.querySelector('main').dataset.busy === 'true') continue; if (f.from === c.from && f.to === c.to && f.q === c.q && JSON.stringify([f.countries, f.customers, f.products, f.groups]) === JSON.stringify([c.countries, c.customers, c.products, c.groups])) break }
    res.push([c.id, Math.round(performance.now() - t), +(+document.querySelector('main').dataset.ms).toFixed(1)])
  }
  return res
}, list)
const list = cases.slice(0, 50), p95 = (r) => r.map((x) => x[1]).sort((a, b) => a - b)[Math.ceil(r.length * .95) - 1]
await changes(list.slice(0, 10)); const plain = await burn(), normal = await changes(list)
const slow = spawn('python3', ['-I', new URL('slow.py', import.meta.url).pathname, server.process().pid, '2', process.env.OFF_MS ?? '7.6']); await new Promise((r) => setTimeout(r, 300))
const slowed = await burn(), four = await changes(list), after = await burn(); slow.kill()
await new Promise((r) => setTimeout(r, 200)); await b.close(); await server.close(); web.close(); slowNet.close()
const r = { machine: `${cpus()[0].model.trim()}, ${cpus().length} cores`, load: loadavg()[0], firstFiguresFast4G: firsts, slowdown: { page: +(slowed[0] / plain[0]).toFixed(1), worker: +(slowed[1] / plain[1]).toFixed(1), endPage: +(after[0] / plain[0]).toFixed(1), endWorker: +(after[1] / plain[1]).toFixed(1) }, p95: p95(normal), p95slowed: p95(four), maxSlowed: Math.max(...four.map((x) => x[1])), medianSlowed: four.map((x) => x[1]).sort((a, b) => a - b)[25] }
console.log(r, 'slowest', four.sort((a, b) => b[1] - a[1]).slice(0, 6)); writeFileSync(out, JSON.stringify({ ...r, normal, four }, null, 1)); process.exit()
