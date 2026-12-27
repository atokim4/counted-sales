import { useState } from 'react'

const saved = () => {
  try { return localStorage.getItem('theme') } catch { return null } // storage can be switched off
}
const start = saved()
if (start === 'light' || start === 'dark') document.documentElement.dataset.theme = start

export function Theme() {
  const [dark, setDark] = useState(start ? start === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches)
  return (
    <button type="button" className="theme" aria-pressed={dark} onClick={() => {
      const next = dark ? 'light' : 'dark'
      setDark(!dark)
      document.documentElement.dataset.theme = next
      try { localStorage.setItem('theme', next) } catch { /* it still works until the page closes */ }
    }}>Dark</button>
  )
}
