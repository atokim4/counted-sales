import { unzipSync, strFromU8 } from 'fflate'

/** One line of the workbook: the eight cells as the text Excel stored, plus where it is. */
export interface RawLine {
  sheet: 1 | 2
  row: number
  invoice: string; code: string; description: string; quantity: string
  date: string; price: string; customer: string; country: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescapeXml = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : (ENTITIES[name] ?? all))

const HEADER = ['Invoice', 'StockCode', 'Description', 'Quantity', 'InvoiceDate', 'Price', 'Customer ID', 'Country']

export function readWorkbook(bytes: Uint8Array): { sheets: { name: string; lines: number }[]; lines: RawLine[] } {
  const files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook|sharedStrings|worksheets\/sheet[12])\.xml$/.test(f.name) })
  const text = (name: string) => {
    const f = files[name]
    if (!f) throw new Error(`The workbook has no ${name}`)
    return strFromU8(f)
  }
  const names = [...text('xl/workbook.xml').matchAll(/<sheet name="([^"]+)"/g)].map((m) => unescapeXml(m[1]!))
  if (names.length !== 2) throw new Error(`Expected 2 sheets, found ${names.length}`)
  const strings = [...text('xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map((m) =>
    unescapeXml([...m[1]!.matchAll(/<t[^>]*>(.*?)<\/t>/gs)].map((t) => t[1]).join('')))

  const lines: RawLine[] = []
  const sheets = names.map((name, i) => {
    const before = lines.length
    readSheet(text(`xl/worksheets/sheet${i + 1}.xml`), strings, (i + 1) as 1 | 2, lines)
    return { name, lines: lines.length - before }
  })
  return { sheets, lines }
}

function readSheet(xml: string, strings: string[], sheet: 1 | 2, out: RawLine[]) {
  let expected = 1
  for (const r of xml.matchAll(/<row r="(\d+)"[^>]*>(.*?)<\/row>/gs)) {
    const row = +r[1]!
    // The page works out the Excel row from a line's position, so a gap here must stop the import.
    if (row !== expected++) throw new Error(`Sheet ${sheet}: row ${expected - 1} is missing`)
    const cells = ['', '', '', '', '', '', '', '']
    for (const c of r[2]!.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const v = /<v>(.*?)<\/v>/s.exec(c[3] ?? '')
      const at = c[1]!.charCodeAt(0) - 65
      if (!v || c[1]!.length > 1 || at > 7) continue
      cells[at] = /t="s"/.test(c[2]!) ? strings[+v[1]!]! : unescapeXml(v[1]!)
    }
    if (row === 1) {
      if (cells.join() !== HEADER.join()) throw new Error(`Sheet ${sheet}: unexpected header ${cells.join()}`)
      continue
    }
    const [invoice, code, description, quantity, date, price, customer, country] = cells as [string, string, string, string, string, string, string, string]
    out.push({ sheet, row, invoice, code, description, quantity, date, price, customer, country })
  }
}
