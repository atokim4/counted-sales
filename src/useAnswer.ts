import { useEffect, useRef, useState } from 'react'

const PATIENCE = 250 // ms

/**
 * Keeps the answer to the newest question. While the worker counts, newer questions replace each other, so quick changes
 * don't queue up and an old answer never lands on top of a new one. A question that takes long (it may be waiting for a
 * file) is left behind as soon as there is a newer one.
 */
export function useAnswer<Q, A>(question: Q | null, ask: (q: Q) => Promise<A>) {
  const key = question === null ? null : JSON.stringify(question)
  const [state, setState] = useState<{ key: string; question: Q; answer: A } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  const wanted = useRef<string | null>(null)
  const running = useRef(false)
  const askNow = useRef(ask)
  useEffect(() => { askNow.current = ask })

  useEffect(() => {
    wanted.current = key
    const start = (now: string) => {
      running.current = true
      let left = false
      const next = () => {
        if (left) return
        left = true
        clearInterval(watch)
        running.current = false
        if (wanted.current !== null && wanted.current !== now) start(wanted.current)
      }
      const since = performance.now()
      const watch = setInterval(() => { if (wanted.current !== now && performance.now() - since > PATIENCE) next() }, 50)
      const q = JSON.parse(now) as Q
      askNow.current(q)
        .then((answer) => { if (wanted.current === now) setState({ key: now, question: q, answer }) })
        .catch((e: unknown) => { if (wanted.current === now) setError({ key: now, message: e instanceof Error ? e.message : String(e) }) })
        .finally(next)
    }
    if (!running.current && key !== null) start(key)
  }, [key])

  return {
    /** The last answer there is; `fresh` says whether it belongs to the current question. */
    shown: key === null ? null : state,
    fresh: state !== null && state.key === key,
    error: error !== null && error.key === key ? error.message : null,
  }
}
