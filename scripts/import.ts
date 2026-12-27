/** Reads the workbook and writes the packed files the page loads: `npm run import -- path/to/online_retail_II.xlsx` (or the UCI zip). */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { unzipSync } from 'fflate'
import { monthOf } from '../src/engine/dates.ts'
import { pack, zigzag, type Manifest, type PackedFile } from '../src/engine/format.ts'
import { GROUPS, REPEAT_BIT } from '../src/engine/groups.ts'
import { classify, type Line } from './import/classify.ts'
import { readWorkbook } from './import/xlsx.ts'

const OUT = process.env.OUT_DIR ?? new URL('../public/data', import.meta.url).pathname

const path = process.argv[2]
if (!path) throw new Error('Usage: npm run import -- path/to/online_retail_II.xlsx')
let bytes: Uint8Array = readFileSync(path)
if (path.endsWith('.zip')) {
  const inner = Object.entries(unzipSync(bytes)).find(([name]) => name.endsWith('.xlsx'))
  if (!inner) throw new Error('The zip has no .xlsx in it')
  bytes = inner[1]
}
const sha256 = createHash('sha256').update(bytes).digest('hex')
const { sheets, lines: raw } = readWorkbook(bytes)
const lines = classify(raw)

const sortedIndex = (values: Iterable<string>) => {
  const list = [...new Set(values)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return { list, at: new Map(list.map((v, i) => [v, i])) }
}
const products = sortedIndex(lines.map((l) => l.code))
const countries = sortedIndex(lines.map((l) => l.country))
const descriptions = sortedIndex(lines.map((l) => l.description))

/** Lines of one invoice sit together in the workbook, so invoice, customer and country are stored once per run of lines. */
const runs: { number: number; letter: number; customer: number; country: number }[] = []
const step = new Uint8Array(lines.length)
let last: Line | undefined
lines.forEach((l, i) => {
  if (last && last.invoice === l.invoice && raw[i]!.sheet === raw[i - 1]!.sheet) {
    // The page adds up per invoice first and then per country, customer and month, so these must not differ inside one.
    if (last.customer !== l.customer || last.country !== l.country) throw new Error(`Invoice ${l.invoice} has two customers or countries`)
    if (monthOf(Math.floor(last.minute / 1440)) !== monthOf(Math.floor(l.minute / 1440))) throw new Error(`Invoice ${l.invoice} is in two months`)
  } else {
    const m = /^([AC]?)(\d+)$/.exec(l.invoice)
    if (!m) throw new Error(`Unreadable invoice number ${l.invoice}`)
    runs.push({ number: +m[2]!, letter: m[1] ? m[1].charCodeAt(0) : 0, customer: Number(l.customer || 0), country: countries.at.get(l.country)! })
    step[i] = 1
  }
  last = l
})
if (runs.length > 65_535) throw new Error('Too many invoice runs for two bytes')

/** A product has few prices, so a line stores the place in its product's own list (most used first) instead of the price. */
const priceCounts = products.list.map(() => new Map<number, number>())
for (const l of lines) {
  const m = priceCounts[products.at.get(l.code)!]!
  m.set(l.price, (m.get(l.price) ?? 0) + 1)
}
const priceLists = priceCounts.map((m) => [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([price]) => price))
const pricePlace = priceLists.map((list) => new Map(list.map((price, i) => [price, i])))

const delta = (v: number[]) => v.map((x, i) => zigzag(x - (v[i - 1] ?? 0)))
const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const save = (name: string, columns: Parameters<typeof pack>[0]): PackedFile => {
  const p = pack(columns)
  const gz = gzipSync(p.bytes, { level: 9 })
  writeFileSync(`${OUT}/${name}`, gz)
  return { path: name, size: p.bytes.length, packed: gz.length, sha256: hash(gz), columns: p.columns }
}
mkdirSync(OUT, { recursive: true })
const core = save('core.bin', [
  { name: 'step', bytes: 1, values: step },
  { name: 'runNumber', bytes: 4, values: delta(runs.map((r) => r.number)) },
  { name: 'runLetter', bytes: 1, values: runs.map((r) => r.letter) },
  { name: 'runCustomer', bytes: 2, values: runs.map((r) => r.customer) },
  { name: 'runCountry', bytes: 1, values: runs.map((r) => r.country) },
  { name: 'minute', bytes: 4, values: delta(lines.map((l) => l.minute)) },
  { name: 'product', bytes: 2, values: lines.map((l) => products.at.get(l.code)!) },
  { name: 'quantity', bytes: 4, values: lines.map((l) => zigzag(l.quantity)) },
  { name: 'pricePlace', bytes: 2, values: lines.map((l) => pricePlace[products.at.get(l.code)!]!.get(l.price)!) },
  { name: 'pricesOfProduct', bytes: 2, values: priceLists.map((list) => list.length) },
  { name: 'priceList', bytes: 4, values: priceLists.flat().map(zigzag) },
  { name: 'group', bytes: 1, values: lines.map((l) => GROUPS.indexOf(l.group) | (l.repeat ? REPEAT_BIT : 0)) },
])
const text = save('text.bin', [
  { name: 'description', bytes: 2, values: lines.map((l) => descriptions.at.get(l.description)!) },
])
const descriptionText = JSON.stringify(descriptions.list)
writeFileSync(`${OUT}/descriptions.json`, descriptionText)

/** A product is called by the description most of its sale lines carry. */
const names = new Map<string, Map<string, number>>()
for (const l of lines) {
  if (l.group !== 'sale' || !l.description) continue
  const m = names.get(l.code) ?? new Map<string, number>()
  m.set(l.description, (m.get(l.description) ?? 0) + 1)
  names.set(l.code, m)
}
const nameOf = (code: string) =>
  [...(names.get(code) ?? [])].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? ''

const manifest: Manifest = {
  version: 1,
  source: { name: 'online_retail_II.xlsx', sha256, sheets },
  lines: lines.length,
  groups: GROUPS.map((key) => {
    const own = lines.filter((l) => l.group === key)
    return { key, lines: own.length, sum: own.reduce((n, l) => n + l.quantity * l.price, 0) }
  }),
  files: { core, text, descriptions: { sha256: hash(descriptionText) } },
  countries: countries.list,
  products: products.list.map((code) => ({ code, name: nameOf(code) })),
}
const manifestText = JSON.stringify(manifest)
writeFileSync(`${OUT}/manifest.json`, manifestText)
// The page's own code carries the manifest's checksum, and the manifest carries those of the other files.
writeFileSync(new URL('../src/manifest-sha256.ts', import.meta.url), `/** Written by scripts/import.ts. */\nexport const MANIFEST_SHA256 = '${hash(manifestText)}'\n`)

const plain = lines.reduce((n, l) => n + l.quantity * l.price, 0)
const grouped = manifest.groups.reduce((n, g) => n + g.sum, 0)
if (plain !== grouped || manifest.groups.reduce((n, g) => n + g.lines, 0) !== lines.length) throw new Error('The groups do not add up to the file')
console.table(manifest.groups)
console.log({ lines: lines.length, plainSumMills: plain, runs: runs.length, coreKB: core.packed >> 10, textKB: text.packed >> 10 })
