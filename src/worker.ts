import { addText, buildDataset, type Dataset } from './engine/dataset.ts'
import { computeFigures } from './engine/figures.ts'
import type { Filter } from './engine/filter.ts'
import type { Answer, Ask, Requests } from './engine/protocol.ts'
import { fetchChecked, parse } from './fetching.ts'
import { csvChunks, rowAt } from './engine/rows.ts'
import { selectLines } from './engine/select.ts'
import { sortLines, type Sort } from './engine/sort.ts'

let data: Promise<Dataset> | undefined
/** Descriptions come after the figures are up; whoever needs them waits for this. */
let text: Promise<void> | undefined

async function unpack(packed: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

function load({ base, manifest, core }: Requests['load']['ask']): Promise<Dataset> {
  const figures = unpack(core).then((bytes) => buildDataset(manifest, bytes))
  text = figures.then(async (d) => {
    const { files } = manifest
    const [packed, list] = await Promise.all([fetchChecked(`${base}text.bin`, files.text.sha256), fetchChecked(`${base}descriptions.json`, files.descriptions.sha256).then(parse<string[]>)])
    addText(d, await unpack(packed), list)
  })
  text.catch(() => {}) // reported to whoever waits for it
  return figures
}

/** The last few answers, newest at the end: the page, the open explanation and the table ask about different sets in turn. */
const kept = new Map<string, Uint32Array>()
function linesFor(d: Dataset, filter: Filter, sort: Sort = null): Uint32Array {
  const key = JSON.stringify([filter, sort])
  const lines = kept.get(key) ?? (sort ? sortLines(d, linesFor(d, filter), sort) : selectLines(d, filter))
  kept.delete(key)
  kept.set(key, lines)
  if (kept.size > 4) kept.delete(kept.keys().next().value!)
  return lines
}

async function answer(a: Ask): Promise<Requests[Ask['kind']]['answer']> {
  if (a.kind === 'load') {
    data = load(a)
    data.catch(() => {})
    const d = await data
    const { countries, products, source, lines } = d.manifest
    const customers = [...new Set(d.invoiceCustomer)].filter(Boolean).sort((x, y) => x - y).map(String)
    return { countries, products, source, lines, customers }
  }
  if (!data) throw new Error('Nothing is loaded yet.')
  const d = await data
  if (a.filter.q.trim() || a.kind !== 'figures') await text
  const t = performance.now()
  if (a.kind === 'figures') return { figures: computeFigures(d, a.filter, linesFor(d, a.filter)), ms: performance.now() - t }
  const lines = linesFor(d, a.filter, a.sort)
  if (a.kind === 'rows') return Array.from(lines.subarray(a.offset, a.offset + a.limit), (i) => rowAt(d, i))
  return new Blob([...csvChunks(d, lines)], { type: 'text/csv;charset=utf-8' })
}

self.onmessage = async (e: MessageEvent<Ask>) => {
  let reply: Answer
  try {
    reply = { id: e.data.id, ok: true, value: await answer(e.data) }
  } catch (error) {
    reply = { id: e.data.id, ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  self.postMessage(reply)
}
