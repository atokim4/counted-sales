/** Fetching with a check: a file that is not byte for byte the one the import wrote is refused. */
export async function fetchChecked(url: string, sha256: string | Promise<string>, onProgress?: (share: number) => void): Promise<ArrayBuffer> {
  const name = url.split('/').pop()
  let bytes: ArrayBuffer
  try {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`status ${r.status}`)
    bytes = onProgress ? await read(r, onProgress) : await r.arrayBuffer()
  } catch (e) {
    throw new Error(`Could not load ${name} (${e instanceof Error ? e.message : e}). Check the connection and load the page again.`)
  }
  if (!globalThis.crypto?.subtle) throw new Error('This page checks its data before it counts, and browsers only allow that over https or on localhost.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') !== await sha256) {
    throw new Error(`${name} arrived damaged or is another version, so no figures are shown from it. Load the page again.`)
  }
  return bytes
}

export const parse = <T>(bytes: ArrayBuffer) => JSON.parse(new TextDecoder().decode(bytes)) as T

async function read(r: Response, onProgress: (share: number) => void): Promise<ArrayBuffer> {
  const size = Number(r.headers.get('content-length'))
  if (!r.body || !size) return r.arrayBuffer()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let done = 0
  for (const reader = r.body.getReader(); ; ) {
    const { value, done: end } = await reader.read()
    if (end) return new Blob(parts).arrayBuffer()
    parts.push(value)
    done += value.length
    onProgress(Math.min(1, done / size))
  }
}
