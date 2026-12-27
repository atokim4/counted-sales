import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { filterFromSearch, searchFromFilter, type Filter } from './engine/filter.ts'

/** With a function it starts from the filter that is in the address now, not the one from when the function was made. */
export type SetFilter = (next: Filter | ((now: Filter) => Filter), how?: 'replace') => void

const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  window.addEventListener('popstate', f)
  return () => {
    listeners.delete(f)
    window.removeEventListener('popstate', f)
  }
}

/** The address is the only place the filter lives, so Back, reload and a shared link all give the same view. */
export function useFilter() {
  const search = useSyncExternalStore(subscribe, () => window.location.search)
  const { filter, problems } = useMemo(() => filterFromSearch(search), [search])
  const setFilter = useCallback<SetFilter>((next, how) => {
    const f = typeof next === 'function' ? next(filterFromSearch(window.location.search).filter) : next
    window.history[how === 'replace' ? 'replaceState' : 'pushState'](null, '', window.location.pathname + searchFromFilter(f))
    listeners.forEach((l) => l())
  }, [])
  return { filter, problems, setFilter }
}
