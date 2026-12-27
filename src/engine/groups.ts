/** The eleven groups in "Counting rules" (README.md), in the order the rules are tried. The position is the number stored in the data file. */
export const GROUPS = [
  'overlap', 'bad_debt', 'test', 'stock', 'free', 'postage', 'fees', 'manual', 'voucher', 'cancellation', 'sale',
] as const

export type Group = (typeof GROUPS)[number]

export const SALE = GROUPS.indexOf('sale')
export const CANCELLATION = GROUPS.indexOf('cancellation')
/** Added to the stored group number when the line repeats an earlier line of the same sheet. */
export const REPEAT_BIT = 0x80
