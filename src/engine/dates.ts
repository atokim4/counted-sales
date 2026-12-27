/** Days are counted from 2009-12-01, the shop's own calendar. UTC is only used as arithmetic: no time zone is ever applied. */
const DAY_MS = 86_400_000
const EPOCH = Date.UTC(2009, 11, 1)

export const FIRST_DAY = 0
export const LAST_DAY = dayOf('2011-12-09')!

/** Day number of a `YYYY-MM-DD` text, or null when that is not a real date. */
export function dayOf(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const ms = new Date(0).setUTCFullYear(+m[1]!, +m[2]! - 1, +m[3]!) // Date.UTC would read year 1 as 1901
  return new Date(ms).toISOString().slice(0, 10) === iso ? (ms - EPOCH) / DAY_MS : null
}

export const isoOf = (day: number) => new Date(EPOCH + day * DAY_MS).toISOString().slice(0, 10)

/** Months are counted from 2009-12 = 0. */
export function monthOf(day: number): number {
  const d = new Date(EPOCH + day * DAY_MS)
  return (d.getUTCFullYear() - 2009) * 12 + d.getUTCMonth() - 11
}

export const firstDayOfMonth = (month: number) => (Date.UTC(2009, 11 + month, 1) - EPOCH) / DAY_MS
export const monthName = (month: number) => isoOf(firstDayOfMonth(month)).slice(0, 7)

export function timeText(minute: number): string {
  const m = minute % 1440
  return `${isoOf((minute - m) / 1440)} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
