// Shared: a static server that compresses like a host does, and Chrome.
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright-core'
import { extname, join, normalize } from 'node:path'
export { chromium }
// CHROME=/path/to/chrome if it is not in the usual place
export const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.bin': 'application/octet-stream' }
export function serve(dir) {
  const cache = new Map()
  const server = createServer((q, s) => {
    let p = normalize(new URL(q.url, 'http://x').pathname); if (p === '/') p = '/index.html'
    const file = join(dir, p)
    if (!existsSync(file)) { s.writeHead(404); return s.end() }
    if (!cache.has(p)) { const b = readFileSync(file), z = extname(p) !== '.bin'; cache.set(p, [z ? gzipSync(b) : b, z]) }
    const [body, z] = cache.get(p)
    s.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'content-length': body.length, ...(z ? { 'content-encoding': 'gzip' } : {}) }); s.end(body)
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })))
}
export const launch = (tz) => chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'], env: { ...process.env, TZ: tz } })
