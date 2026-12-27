import type { ReactNode } from 'react'
import type { Trace } from '../trace.ts'

/** A number that can be asked where it comes from. Every figure on the page is one of these. */
export function Figure({ trace, onTrace, label, children, name }: {
  trace: Trace; onTrace: (t: Trace) => void; label: string; children: ReactNode; name?: string
}) {
  return (
    <button type="button" className="figure" onClick={() => onTrace(trace)} aria-label={`${label}: ${String(children)}. Show the lines behind it`} aria-haspopup="dialog" data-fig={name}>
      {children}
    </button>
  )
}
