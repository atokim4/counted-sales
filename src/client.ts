import type { Answer, Kind, Requests } from './engine/protocol.ts'

/** Talks to the worker: every question gets its own promise. */
export class Engine {
  #worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  #open = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>()
  #next = 1
  #dead: Error | null = null

  constructor() {
    this.#worker.onmessage = (e: MessageEvent<Answer>) => {
      const waiting = this.#open.get(e.data.id)
      this.#open.delete(e.data.id)
      if (e.data.ok) waiting?.resolve(e.data.value as never)
      else waiting?.reject(new Error(e.data.error))
    }
    this.#worker.onerror = () => {
      this.#dead = new Error('The part of the page that counts did not start or has stopped. Load the page again.')
      for (const w of this.#open.values()) w.reject(this.#dead)
      this.#open.clear()
    }
  }

  ask<K extends Kind>(kind: K, body: Requests[K]['ask'], handOver: Transferable[] = []): Promise<Requests[K]['answer']> {
    if (this.#dead) return Promise.reject(this.#dead)
    const id = this.#next++
    return new Promise((resolve, reject) => {
      this.#open.set(id, { resolve: resolve as (v: never) => void, reject })
      this.#worker.postMessage({ id, kind, ...body }, handOver)
    })
  }
}
