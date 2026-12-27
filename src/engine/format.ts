/**
 * The packed data file: columns of whole numbers, each split into byte planes (all lowest bytes first, then the
 * next ones), which is what makes them small under gzip. The manifest says where each column starts.
 */
export interface Column { name: string; bytes: 1 | 2 | 4; count: number; offset: number }

export interface Manifest {
  version: 1
  source: { name: string; sha256: string; sheets: { name: string; lines: number }[] }
  lines: number
  /** Whole-file totals per group; the page adds the lines up again when it loads and refuses to show figures if they differ. */
  groups: { key: string; lines: number; sum: number }[]
  files: { core: PackedFile; text: PackedFile; descriptions: { sha256: string } }
  countries: string[]
  /** Sorted by code, so a product's number is also its place from A to Z. */
  products: { code: string; name: string }[]
}

/** `sha256` is of the file as it is served. */
export interface PackedFile { path: string; size: number; packed: number; sha256: string; columns: Column[] }

export function pack(columns: { name: string; bytes: 1 | 2 | 4; values: ArrayLike<number> }[]): { bytes: Uint8Array; columns: Column[] } {
  const size = columns.reduce((n, c) => n + c.bytes * c.values.length, 0)
  const out = new Uint8Array(size)
  const index: Column[] = []
  let at = 0
  for (const c of columns) {
    index.push({ name: c.name, bytes: c.bytes, count: c.values.length, offset: at })
    for (let plane = 0; plane < c.bytes; plane++) {
      for (let i = 0; i < c.values.length; i++) out[at++] = (c.values[i]! >>> (plane * 8)) & 0xff
    }
  }
  return { bytes: out, columns: index }
}

export function column(bytes: Uint8Array, columns: Column[], name: string): Uint8Array | Uint16Array | Int32Array {
  const c = columns.find((x) => x.name === name)
  if (!c || c.offset + c.count * c.bytes > bytes.length) throw new Error(`The data file has no complete column "${name}".`)
  const n = c.count
  const o = c.offset
  if (c.bytes === 1) return bytes.subarray(o, o + n)
  if (c.bytes === 2) {
    const v = new Uint16Array(n)
    for (let i = 0; i < n; i++) v[i] = bytes[o + i]! | (bytes[o + n + i]! << 8)
    return v
  }
  const v = new Int32Array(n)
  for (let i = 0; i < n; i++) v[i] = bytes[o + i]! | (bytes[o + n + i]! << 8) | (bytes[o + 2 * n + i]! << 16) | (bytes[o + 3 * n + i]! << 24)
  return v
}

/** Small negative and positive numbers become small positive ones, so their upper byte planes are all zero. */
export const zigzag = (n: number) => (n << 1) ^ (n >> 31)
export const unzigzag = (n: number) => (n >>> 1) ^ -(n & 1)
