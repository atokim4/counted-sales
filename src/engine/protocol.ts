import type { Figures } from './figures.ts'
import type { Filter } from './filter.ts'
import type { Manifest } from './format.ts'
import type { Row } from './rows.ts'
import type { Sort } from './sort.ts'

/** What the filters can offer. */
export type Catalogue = Pick<Manifest, 'countries' | 'products' | 'source' | 'lines'> & { customers: string[] }

export interface Requests {
  load: { ask: { base: string; core: ArrayBuffer; manifest: Manifest }; answer: Catalogue }
  figures: { ask: { filter: Filter }; answer: { figures: Figures; ms: number } }
  rows: { ask: { filter: Filter; sort: Sort; offset: number; limit: number }; answer: Row[] }
  export: { ask: { filter: Filter; sort: Sort }; answer: Blob }
}
export type Kind = keyof Requests
export type Ask = { [K in Kind]: { id: number; kind: K } & Requests[K]['ask'] }[Kind]
export type Answer = { id: number; ok: true; value: Requests[Kind]['answer'] } | { id: number; ok: false; error: string }
