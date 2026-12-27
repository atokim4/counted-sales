import type { Engine } from './client.ts'
import type { Manifest } from './engine/format.ts'
import { fetchChecked, parse } from './fetching.ts'
import { MANIFEST_SHA256 } from './manifest-sha256.ts'

/**
 * The page asks for the two files the figures need, because index.html preloads them: they arrive beside the scripts
 * instead of after them. The packed bytes are handed over, not copied, and only the worker unpacks them.
 */
export async function loadData(engine: Engine, base: string, onProgress: (share: number) => void) {
  const manifest = fetchChecked(`${base}manifest.json`, MANIFEST_SHA256).then(parse<Manifest>)
  // The packed file is asked for at once; its checksum is only known when the manifest is there.
  const coreSum = manifest.then((x) => x.files.core.sha256)
  coreSum.catch(() => {}) // a manifest that fails is reported once, by the line below
  const [m, core] = await Promise.all([manifest, fetchChecked(`${base}core.bin`, coreSum, onProgress)])
  return engine.ask('load', { base: new URL(base, location.href).href, manifest: m, core }, [core])
}
