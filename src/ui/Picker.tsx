import { useEffect, useId, useRef, useState } from 'react'
import { count } from '../labels.ts'

export interface Option { value: string; label: string; hint?: string }
const SHOWN = 80

/** A filter with many values: a button that opens a searchable list of tick boxes. */
export function Picker({ label, options, chosen, onChange }: { label: string; options: Option[]; chosen: string[]; onChange: (values: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  const q = text.trim().toLowerCase()
  // A value from the address that is not in the file still has to be there to untick.
  const known = new Set(options.map((o) => o.value))
  const everything = [...chosen.filter((v) => !known.has(v)).map((v) => ({ value: v, label: v, hint: 'not in the file' }) as Option), ...options]
  const found = open ? everything.filter((o) => !q || o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)) : []
  // Ticked values stay on top, so they can be taken off without searching for them again.
  const list = q ? found : [...found.filter((o) => chosen.includes(o.value)), ...found.filter((o) => !chosen.includes(o.value))]
  const name = chosen.length === 0 ? `All` : chosen.length === 1 ? (options.find((o) => o.value === chosen[0])?.label ?? chosen[0]!) : `${chosen.length} chosen`

  return (
    <div className="picker" ref={box} onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return
      e.stopPropagation()
      setOpen(false)
      button.current?.focus()
    }}>
      <span className="field-label" id={`${id}-label`}>{label}</span>
      <button ref={button} type="button" className="control" id={`${id}-button`} aria-labelledby={`${id}-label ${id}-button`} aria-expanded={open} aria-controls={`${id}-list`} data-on={chosen.length > 0} onClick={() => setOpen(!open)}>
        <span className="control-text">{name}</span>
      </button>
      {open && (
        <div className="picker-list" id={`${id}-list`}>
          <input ref={search} type="search" placeholder={options.length ? `Find in ${count(options.length)}` : 'Loading'} aria-label={`Find in ${label.toLowerCase()}`} value={text} onChange={(e) => setText(e.target.value)} />
          <fieldset>
            <legend className="hidden">{label}</legend>
            {list.slice(0, SHOWN).map((o) => (
              <label key={o.value} className="option">
                <input type="checkbox" checked={chosen.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...chosen, o.value] : chosen.filter((v) => v !== o.value))} />
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </label>
            ))}
            {list.length === 0 && <p>{options.length ? `Nothing matches “${text}”.` : 'Still loading.'}</p>}
            {list.length > SHOWN && <p>{count(list.length - SHOWN)} more. Type to narrow the list.</p>}
          </fieldset>
        </div>
      )}
    </div>
  )
}
