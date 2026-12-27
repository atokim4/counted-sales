# Counted: a million sales lines, with figures you can trace to their rows

A React dashboard over **1,067,371 real invoice lines** of a UK gift wholesaler. Press any underlined number and a panel shows what is counted, what is left out and how much that is worth, and the biggest lines behind it with their sheet and row in the original workbook. One more press opens those exact lines in the table.

It is a personal project with public data, not client work. There is no server and no login: the page loads 2.4 MB of packed columns (`core.bin`, plus 1.7 MB of compressed descriptions behind it) and a Web Worker does all filtering, sorting, counting and CSV export in the browser.

![The dashboard](docs/dashboard.png)
![Where does this number come from](docs/where-from.png)

## Why the numbers need explaining

Add up `quantity * price` across every row in this workbook and you get £19,287,250.57 (`19,287,250,568` thousandths of a pound). Net sales of goods are £18,981,261.52. The difference sits in rows a quick dashboard lumps together:

| Kind of line | Lines | Amount |
|---|---:|---:|
| Sales of goods | 1,015,088 | £19,700,954.46 |
| Cancelled goods | 17,974 | -£719,692.94 |
| **Net sales** | **1,033,062** | **£18,981,261.52** |
| 1 to 9 December 2010, present in both sheets | 22,523 | £377,488.45 |
| Postage and carriage | 3,771 | £433,410.51 |
| Amazon, bank and charity fees | 152 | -£264,936.18 |
| Bad debt entries | 6 | -£147,614.08 |
| Manual entries, discounts, samples | 1,741 | -£94,249.76 |
| Gift vouchers | 78 | £1,686.61 |
| Test products | 17 | £203.50 |
| Price 0: written off or given away | 6,021 | £0.00 |
| **Every line in the file** | **1,067,371** | **£19,287,250.57** |

Every source line lands in one of those eleven groups. Across the whole file, 11,731 sale lines worth £159,517.87 repeat an earlier line of the same sheet in all eight cells; they stay counted because the workbook has no line ID that could prove a typing error and customer invoice totals include them, and a filter lets you inspect them on their own.

## Run it

Node 22.18 or newer.

```bash
npm ci
npm run build
npm test
npm run preview     # http://localhost:4173
```

The packed data is committed in `public/data/`. To rebuild it from the original workbook, download [Online Retail II](https://doi.org/10.24432/C5CG6D) (`.xlsx` or the `.zip` archive) and run:

```bash
npm run import -- path/to/online_retail_II.xlsx
```

## How the numbers are checked

`check/expected.py` is a second calculator in Python. A separate AI agent wrote it from the written counting rules below, without seeing the TypeScript code. `check/run.sh` generates 200 filter combinations from a seed (single day, last day, empty ranges, one customer, missing customer, cancellations only, sheet overlap, odd search strings), opens each address in headless Chrome with a non-UK clock, reads every figure and table off the page, opens three explanation panels per view, exports the filtered CSV, and compares every number and row-key fingerprint (`keySum` and `keyXor`) to the penny against Python.

```bash
npm run build && check/run.sh path/to/online_retail_II.xlsx 12345
```

On the final frozen run (seed `1090380568`, browser clock `Australia/Sydney`, headless Chrome 159), **200 of 200** filter views matched Python across every figure, month bar, ranking table, explanation panel and exported CSV in 27.6 s. Earlier fresh-seed runs in `Pacific/Auckland`, `America/St_Johns`, `Asia/Kolkata` and `America/Los_Angeles` also matched 200 of 200.

`python3 check/faults.py path/to/online_retail_II.xlsx` tests the checker itself after a `check/run.sh` run: it plants six faults one at a time (the sheet overlap counted twice, cancellations ignored, the last day cut off, months shifted by the visitor's local clock, fees counted as products, and CSV export ignoring the country filter). All six fail while the healthy build passes 200 of 200.

The Python scripts need `numpy`. Set `CHROME=/path/to/chrome` if Chrome is not at `/usr/bin/google-chrome`.

What this does not prove: that these rules match the shop's own internal accounts. Nobody from the shop was asked.

## Speed and a naive React baseline

Measured on a 4-core AMD EPYC 9354P Linux machine with headless Chrome 159 (`node check/speed.mjs dist .cache/speed.json`):

- **First figures on Fast 4G** (`1,012,500 bytes/s` shared across all requests, `165 ms` latency): **3.51 to 3.55 s**.
- **50 filter changes**: p95 **50 ms** at normal speed; with all of Chrome (both main page and Web Worker) slowed 4 to 5x via `check/slow.py`, median **77 ms** and p95 **169 ms**.

DevTools' built-in 4x CPU throttle is not used here because it did not throttle Web Workers: with 4x enabled in DevTools, a tight loop inside the worker still ran at full speed. `check/slow.py` pauses all Chrome processes instead.

To compare against the obvious React shortcut on the same machine (`node check/naive.mjs .cache/naive.json`), we built an intentionally naive version: all 1,067,371 rows fetched as gzipped JSON into React `useState` on the main thread, filtered with `Array.filter` and summed with JavaScript floats inside `useMemo`, and rendered in a plain `<table>`:

| Check on the same 4-core EPYC 9354P machine | Naive React shortcut | Counted |
|---|---:|---:|
| Data over the wire (gzipped) | 21.1 MiB (`rows.json.gz`) | 2.36 MiB (`core.bin`; 3.97 MiB with descriptions) |
| First figures on Fast 4G | 24.8 to 24.9 s | 3.51 to 3.55 s |
| Main-page JS heap after load | 440 MB | 9 MB (columns live in the worker) |
| Plain `<table>` of all matching rows | Crashes the tab on 1 month (84,711 rows) and 12 months (538,907 rows) | Virtualised over all 1,067,371 rows |
| 50 filter changes (even with naive `<table>` capped at 200 rows) | p95 211 ms normal; ~1.2 s slowed (freezes main thread) | p95 50 ms normal; 169 ms at 4 to 5x slowdown |
| Whole-file sum without the 11-group rules | `19,287,250.567992` (£305,989.05 above net goods sales) | £18,981,261.52 exact (integer mills) |

The naive page is our own baseline shortcut, not someone else's app.

## How it is built

- `scripts/import.ts` reads the workbook, classifies every line into one of eleven groups, verifies that the groups sum back to all 1,067,371 lines and to the plain sum in integer mills, and writes SHA-256 checksums into `manifest.json` and `src/manifest-sha256.ts`. Money is stored in whole thousandths of a pound (18 lines in the workbook have three decimal places, such as £0.001 cushion pads), never floats.
- `src/engine` is plain TypeScript over typed arrays. `loops.ts` keeps the two full-scan loops in small standalone functions so V8 keeps their compiled form stable.
- On startup, the worker verifies SHA-256 checksums on every fetched file and recomputes all group totals against the manifest. A truncated or mismatched file raises an alert instead of showing numbers.
- `src/ui` is React 19 with hand-made charts and no component or chart library: each bar in the monthly chart is a native `<button>` that opens its explanation panel by mouse, touch or keyboard, with a full `<table>` underneath. All 12 light, dark, dialog, picker, empty and 320 to 1440 px mobile/desktop states pass `axe-core` with 0 violations.
- Filters live in the URL query string (`?from=...&country=...`), so views can be bookmarked or shared and browser Back/Forward works cleanly.
- CSV export streams in 2,000-row `TextEncoder` chunks so exporting all 1,067,371 lines does not blow up string memory, and prefixes cells starting with `=`, `+`, `-`, `@`, tab or CR with `'` so spreadsheets do not execute them as formulas.
- Dates use the shop's own wall clock and never touch the visitor's time zone.

## Counting rules

These rules decide every figure on the dashboard and are the specification `check/expected.py` was written from. Source: UCI *Online Retail II* (Daqing Chen, DOI `10.24432/C5CG6D`, CC BY 4.0), one workbook, two sheets (`Year 2009-2010` is sheet 1, `Year 2010-2011` is sheet 2), one header row each.

### 1. Reading a line
- Source order: all of sheet 1 from row 2 down, then all of sheet 2 from row 2 down. A line is identified by its sheet (1 or 2) and its Excel row number.
- **Money** is a whole number of *mills* (`1 mill = £0.001`). Excel stores `2.55` as `2.5499999999999998`, so `price = round(cell * 1000)`. `amount = quantity * price` in mills, exact.
- **Time** is the shop's own wall clock; no time zone is ever applied. `round(excel_serial * 1440)` in whole minutes, where serial `40148` is `2009-12-01 00:00`. The day is the whole-day part after that rounding.
- **Product code** = the cell trimmed and converted to upper case (`85123a` and `85123A` are one product).
- **Description** = the cell trimmed; may be empty. **Customer** = the customer ID as text, or empty. **Country** and **invoice** stay as stored.

### 2. Every line gets one group: the first rule that matches
| # | Key | Rule |
|---|---|---|
| 1 | `overlap` | A sheet 2 line also present in sheet 1 (all eight raw cells equal). If a line occurs `n` times in sheet 1, the first `n` equal lines of sheet 2 are `overlap`. |
| 2 | `bad_debt` | Invoice starts with `A`. |
| 3 | `test` | Product code is `TEST001` or `TEST002`. |
| 4 | `stock` | Price is `0` and quantity is below `0` (write-offs, damages, stock counts). |
| 5 | `free` | Price is `0` and quantity is above `0`. |
| 6 | `postage` | Product code is `POST`, `DOT`, `C2` or `C3`. |
| 7 | `fees` | Product code is `AMAZONFEE`, `BANK CHARGES` or `CRUK`. |
| 8 | `manual` | Product code is `M`, `D`, `S`, `ADJUST`, `ADJUST2` or `B`. |
| 9 | `voucher` | Product code starts with `GIFT_`. |
| 10 | `cancellation` | Invoice starts with `C`. |
| 11 | `sale` | Everything else. |

**Repeated lines are kept.** Some lines match an earlier line of the *same sheet* in all eight cells. Because the file has no line number proving a duplicate entry and invoice totals include them, they remain in their group while their count and value are reported separately (`repeats`).

### 3. Filters
A filter picks a set of lines `L`. Every active part must match; an empty part puts no limit on that field.
- `from`, `to`: first and last day, both inclusive (`YYYY-MM-DD`).
- `countries`: one of these country names.
- `customers`: one of these customer numbers; `none` means lines with no customer number.
- `products`: one of these product codes.
- `groups`: one of these group keys.
- `repeats`: when true, only lines that repeat an earlier line of the same sheet.
- `q`: plain text (no wildcards), trimmed and lower-cased; must appear inside the lower-cased product code, description or invoice number of the line itself.

### 4. Figures over `L` (money in mills unless noted as pence)
- `lines`: `count`, `sum` of amounts, and two fingerprints of *which* lines matched using `key = (sheet - 1) * 1,000,000 + excel_row`: `keySum` (sum of keys) and `keyXor` (XOR of keys). An empty `L` gives `0` for all four.
- `groups`: for each of the 11 group keys `{lines, sum}`, zeros included.
- `gross` = sum of `sale`; `cancelled` = sum of `cancellation` (negative or 0); `net = gross + cancelled`.
- `orders` = distinct invoice numbers with at least one `sale` line in `L`.
- `averageOrder` = `gross / orders` in whole **pence**; `null` when `orders` is 0.
- `cancelledShare` = `-cancelled / gross` in **tenths of a percent**, whole number; `null` when `gross` is 0.
- `units` = sum of quantities across `sale` and `cancellation` lines in `L`.
- `buyers` = distinct non-empty customer numbers with at least one `sale` line in `L`.
- `repeats`: `{lines, sum}` over `sale` lines in `L` that repeat an earlier line of the same sheet.
- `previous`: the equal-length day range immediately before `from` with all other filters unchanged (`{from, to, net, orders, averageOrder, cancelledShare}`); `null` if that range starts before `2009-12-01`.
- `change` = `(net - previous.net) / previous.net` in **tenths of a percent**; `null` if there is no previous period or `previous.net <= 0`.
- `months`: every calendar month touched by `from..to` clipped to the dataset span (`2009-12-01` to `2011-12-09`), in chronological order, empty months included: `{month: "YYYY-MM", net, orders, partial}`. `partial` is `true` if any day of that calendar month lies outside `from..to` or outside `2009-12-01..2011-12-09`.
- `products`: top 10 product codes by `net` (`{code, net, units}`), considering only codes with at least one `sale` or `cancellation` line in `L` (ties broken `A` to `Z`).
- `countries`: all countries with at least one `sale` or `cancellation` line in `L`, highest `net` first, ties `A` to `Z` (`{country, net, orders}`).
- `customers`: top 10 customer numbers by `net` (`{customer, net, orders}`), same line rule, ties broken by smaller customer number first. Lines without a customer number are reported in `noCustomer` (`{lines, net}` over `sale` and `cancellation` lines).
- If `L` has zero `sale` lines, `products`, `countries` and `customers` sort **lowest** `net` first instead of highest, so a cancellation-only view surfaces the largest cancellations first (tie-breakers unchanged).
- Rounding on every division: nearest whole integer, halves away from zero.
- If `from > to` or the range misses the data, `L` is empty; if `from > to`, `previous` is `null` and `months` is empty.

## Data and licence

Data: Daqing Chen, *Online Retail II*, UCI Machine Learning Repository, 2019, [doi.org/10.24432/C5CG6D](https://doi.org/10.24432/C5CG6D), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes made here: packed into binary columns, each line classified into one of eleven groups, product codes upper-cased, product display names chosen from the most frequent sale description. Code: MIT. Font: Archivo, OFL 1.1. Built with AI assistance.
