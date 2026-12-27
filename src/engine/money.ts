/** Money is a whole number of mills (1/1000 pound). Sums stay far below 2^53, so number arithmetic on them is exact. */

/** n / d to the nearest whole number, halves away from zero. d must be above 0. */
export function divideRounded(n: number, d: number): number {
  const a = Math.abs(n)
  const rest = a % d
  const whole = (a - rest) / d + (rest * 2 >= d ? 1 : 0)
  return n < 0 && whole !== 0 ? -whole : whole
}

/** Mills as plain pounds with three decimals, for files: `-12.500`. */
export function millsText(mills: number): string {
  const a = Math.abs(mills)
  return `${mills < 0 ? '-' : ''}${Math.floor(a / 1000)}.${String(a % 1000).padStart(3, '0')}`
}

/** Pence for reading: `-£1,234.50`. */
export function pounds(pence: number): string {
  const a = Math.abs(pence)
  const whole = Math.floor(a / 100).toString().replace(/\B(?=(\d{3})+$)/g, ',')
  return `${pence < 0 ? '-' : ''}£${whole}.${String(a % 100).padStart(2, '0')}`
}

/** Like millsAsPounds, but shows the third decimal of the few amounts that have one instead of rounding it away. */
export const exactPounds = (mills: number) =>
  mills % 10 === 0 ? millsAsPounds(mills) : `${mills < 0 ? '-' : ''}${pounds(Math.floor(Math.abs(mills) / 10))}${Math.abs(mills) % 10}`

export const millsAsPounds = (mills: number) => pounds(divideRounded(mills, 10))
