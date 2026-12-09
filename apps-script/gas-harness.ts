/**
 * Simulador mínimo do Google Apps Script + Google Sheets para testar o
 * Code.gs em Node (Vitest). Reproduz os comportamentos que importam:
 *   • células vazias = '' · datas como Date · números · booleanos
 *   • conversão automática de texto em células SEM formato texto ("1/3" vira data!)
 *   • formato '@' (texto puro) preserva strings
 *   • apóstrofo inicial força texto · fórmulas começam com "="
 *   • getLastRow/getLastColumn ignoram células vazias
 */
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

type Cell = string | number | boolean | Date

const key = (r: number, c: number) => `${r},${c}`

export class FakeSheet {
  cells = new Map<string, Cell>()
  formats = new Map<string, string>()
  validations = new Map<string, unknown>()
  formulas = new Map<string, string>()
  maxRows = 1000
  maxColumns = 26
  frozenRows = 0
  tabColor: string | null = null
  conditionalRules: unknown[] = []
  name: string
  constructor(name: string) {
    this.name = name
  }

  getName() {
    return this.name
  }
  getMaxRows() {
    return this.maxRows
  }
  getMaxColumns() {
    return this.maxColumns
  }
  getLastRow() {
    let last = 0
    for (const [k, v] of this.cells) if (v !== '') last = Math.max(last, Number(k.split(',')[0]))
    return last
  }
  getLastColumn() {
    let last = 0
    for (const [k, v] of this.cells) if (v !== '') last = Math.max(last, Number(k.split(',')[1]))
    return last
  }
  getRange(row: number, col: number, numRows = 1, numCols = 1) {
    if (row < 1 || col < 1 || numRows < 1 || numCols < 1 || row + numRows - 1 > this.maxRows || col + numCols - 1 > this.maxColumns) {
      throw new Error(`Range fora da planilha: (${row},${col},${numRows},${numCols}) em ${this.maxRows}x${this.maxColumns}`)
    }
    return new FakeRange(this, row, col, numRows, numCols)
  }
  insertRowsAfter(after: number, n: number) {
    if (after !== this.maxRows) throw new Error('Simulador só suporta inserir linhas no fim')
    this.maxRows += n
  }
  insertColumnsAfter(after: number, n: number) {
    if (after !== this.maxColumns) throw new Error('Simulador só suporta inserir colunas no fim')
    this.maxColumns += n
  }
  setFrozenRows(n: number) {
    this.frozenRows = n
  }
  setColumnWidth() {}
  setTabColor(c: string) {
    this.tabColor = c
  }
  getConditionalFormatRules() {
    return [...this.conditionalRules]
  }
  setConditionalFormatRules(rules: unknown[]) {
    this.conditionalRules = rules
  }

  /** Converte como o Sheets faria ao receber um valor. */
  write(r: number, c: number, value: unknown) {
    const k = key(r, c)
    this.formulas.delete(k)
    if (value === null || value === undefined || value === '') {
      this.cells.set(k, '')
      return
    }
    if (value instanceof Date) {
      this.cells.set(k, new Date(value.getTime()))
      return
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      this.cells.set(k, value)
      return
    }
    const s = String(value)
    if (this.formats.get(k) === '@') {
      this.cells.set(k, s)
      return
    }
    if (s.startsWith("'")) {
      this.cells.set(k, s.slice(1))
      return
    }
    if (s.startsWith('=')) {
      this.formulas.set(k, s)
      this.cells.set(k, '#FORMULA')
      return
    }
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      this.cells.set(k, Number(s))
      return
    }
    const br = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s)
    if (br) {
      // Locale pt_BR: dia/mês/ano
      const y = br[3] ? Number(br[3].length === 2 ? `20${br[3]}` : br[3]) : 2026
      this.cells.set(k, new Date(y, Number(br[2]) - 1, Number(br[1])))
      return
    }
    if (/^(true|false|verdadeiro|falso)$/i.test(s)) {
      this.cells.set(k, /^(true|verdadeiro)$/i.test(s))
      return
    }
    this.cells.set(k, s)
  }

  read(r: number, c: number): Cell {
    const v = this.cells.get(key(r, c))
    if (v === undefined) return ''
    return v instanceof Date ? new Date(v.getTime()) : v
  }

  /** Linhas de dados como objetos {cabeçalho: valor} (para asserções). */
  rowsAsObjects(): Record<string, Cell>[] {
    const width = this.getLastColumn()
    const header = Array.from({ length: width }, (_, i) => String(this.read(1, i + 1)))
    const out: Record<string, Cell>[] = []
    for (let r = 2; r <= this.getLastRow(); r++) {
      const obj: Record<string, Cell> = {}
      header.forEach((h, i) => (obj[h] = this.read(r, i + 1)))
      out.push(obj)
    }
    return out
  }

  headers(): string[] {
    return Array.from({ length: this.getLastColumn() }, (_, i) => String(this.read(1, i + 1)))
  }

  columnOf(header: string): number {
    return this.headers().indexOf(header) + 1
  }
}

export class FakeRange {
  sheet: FakeSheet
  row: number
  col: number
  numRows: number
  numCols: number
  constructor(sheet: FakeSheet, row: number, col: number, numRows: number, numCols: number) {
    this.sheet = sheet
    this.row = row
    this.col = col
    this.numRows = numRows
    this.numCols = numCols
  }
  getValues(): Cell[][] {
    return Array.from({ length: this.numRows }, (_, i) =>
      Array.from({ length: this.numCols }, (_, j) => this.sheet.read(this.row + i, this.col + j)),
    )
  }
  setValues(values: unknown[][]) {
    if (values.length !== this.numRows || values.some((r) => r.length !== this.numCols)) {
      throw new Error(`Dimensões erradas em setValues: esperado ${this.numRows}x${this.numCols}, recebido ${values.length}x${values[0]?.length}`)
    }
    values.forEach((r, i) => r.forEach((v, j) => this.sheet.write(this.row + i, this.col + j, v)))
    return this
  }
  setNumberFormat(fmt: string) {
    this.each((r, c) => this.sheet.formats.set(key(r, c), fmt))
    return this
  }
  setDataValidation(rule: unknown) {
    this.each((r, c) => this.sheet.validations.set(key(r, c), rule))
    return this
  }
  setFontWeight() {
    return this
  }
  setFontColor() {
    return this
  }
  setBackground() {
    return this
  }
  getRow() {
    return this.row
  }
  getLastRow() {
    return this.row + this.numRows - 1
  }
  getSheet() {
    return this.sheet
  }
  private each(fn: (r: number, c: number) => void) {
    for (let i = 0; i < this.numRows; i++) for (let j = 0; j < this.numCols; j++) fn(this.row + i, this.col + j)
  }
}

export class FakeSpreadsheet {
  sheets: FakeSheet[] = [new FakeSheet('Página1')]
  locale = 'en_US'
  name: string
  timeZone: string
  constructor(name = 'Meus Gastos', timeZone = 'America/Sao_Paulo') {
    this.name = name
    this.timeZone = timeZone
  }
  getName() {
    return this.name
  }
  getSpreadsheetTimeZone() {
    return this.timeZone
  }
  getSpreadsheetLocale() {
    return this.locale
  }
  setSpreadsheetLocale(l: string) {
    this.locale = l
  }
  getSheets() {
    return [...this.sheets]
  }
  getSheetByName(name: string) {
    return this.sheets.find((s) => s.name === name) ?? null
  }
  insertSheet(name: string) {
    if (this.getSheetByName(name)) throw new Error(`Já existe a aba ${name}`)
    const sheet = new FakeSheet(name)
    this.sheets.push(sheet)
    return sheet
  }
  deleteSheet(sheet: FakeSheet) {
    this.sheets = this.sheets.filter((s) => s !== sheet)
  }
}

function builder(kind: string) {
  const rule: Record<string, unknown> = { kind }
  const b: Record<string, (...args: unknown[]) => unknown> = {}
  for (const m of ['requireValueInList', 'requireValueInRange', 'requireCheckbox', 'setAllowInvalid', 'whenFormulaSatisfied', 'setFontColor', 'setRanges']) {
    b[m] = (...args: unknown[]) => {
      rule[m] = args
      return b
    }
  }
  b.build = () => ({ ...rule })
  return b
}

export interface GasResponse {
  ok: boolean
  [k: string]: unknown
}

/** Bytes como o Apps Script devolve: números de -128 a 127. */
const toSigned = (buf: Buffer) => Array.from(buf, (b) => (b > 127 ? b - 256 : b))
const toBuffer = (v: string | number[]) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((b) => b & 255)))

export interface GasHarness {
  ss: FakeSpreadsheet
  properties: Map<string, string>
  cache: Map<string, string>
  doGet: (params: Record<string, string>) => GasResponse
  doPost: (body: unknown) => GasResponse
  /** Simula a pessoa editando uma célula na planilha (dispara onEdit). */
  userEdit: (sheetName: string, row: number, header: string, value: unknown) => void
  /** Simula a pessoa digitando uma linha inteira nova. */
  userAppendRow: (sheetName: string, values: Record<string, unknown>) => number
  run: (fnName: string) => unknown
  logs: string[]
  /** Usa como `fetch` global: roteia GET/POST da URL para doGet/doPost. */
  fetch: typeof fetch
}

export const TEST_SETUP_KEY = 'ABCD-EFGH-JKLM-NPQR-STUV'

export function createGasHarness(opts: { setupKey?: string | null } = {}): GasHarness {
  const ss = new FakeSpreadsheet()
  const properties = new Map<string, string>()
  if (opts.setupKey !== null) properties.set('CHAVE_CONFIGURACAO', opts.setupKey ?? TEST_SETUP_KEY)
  const cache = new Map<string, string>()
  const logs: string[] = []

  const pad = (n: number) => String(n).padStart(2, '0')
  const context = vm.createContext({
    Date,
    console: {
      log: (m: unknown) => logs.push(String(m)),
      warn: (m: unknown) => logs.push(String(m)),
      error: (m: unknown) => logs.push(`ERRO: ${String(m)}`),
    },
    SpreadsheetApp: {
      getActive: () => ss,
      newDataValidation: () => builder('validation'),
      newConditionalFormatRule: () => builder('conditional'),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => properties.get(k) ?? null,
        setProperty: (k: string, v: string) => {
          if (v.length > 9 * 1024) throw new Error(`Propriedade ${k} passa de 9 kB`)
          properties.set(k, String(v))
        },
        deleteProperty: (k: string) => properties.delete(k),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache.get(k) ?? null,
        put: (k: string, v: string) => void cache.set(k, String(v)),
        remove: (k: string) => void cache.delete(k),
      }),
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, waitLock: () => undefined, releaseLock: () => undefined }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (content: string) => {
        const out = { content, mime: 'text/plain', setMimeType: (m: string) => ((out.mime = m), out), getContent: () => content }
        return out
      },
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: () => undefined,
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg: string, value: string | number[]) => toSigned(createHash(alg).update(toBuffer(value)).digest()),
      computeHmacSha256Signature: (value: string | number[], key: string | number[]) =>
        toSigned(createHmac('sha256', toBuffer(key)).update(toBuffer(value)).digest()),
      base64Encode: (v: string | number[]) => toBuffer(v).toString('base64'),
      base64EncodeWebSafe: (v: string | number[]) => toBuffer(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      newBlob: (s: string) => ({ getBytes: () => toSigned(Buffer.from(s, 'utf8')) }),
      formatDate: (d: Date, _tz: string, fmt: string) => {
        const y = d.getFullYear()
        const m = pad(d.getMonth() + 1)
        const day = pad(d.getDate())
        if (fmt === 'yyyy-MM-dd') return `${y}-${m}-${day}`
        if (fmt === 'yyyy-MM') return `${y}-${m}`
        throw new Error(`formatDate: formato não suportado ${fmt}`)
      },
    },
  })

  const source = readFileSync(fileURLToPath(new URL('./Code.gs', import.meta.url)), 'utf8')
  vm.runInContext(source, context, { filename: 'Code.gs' })

  const call = (fn: string, arg: unknown) => {
    const out = (context[fn] as (a: unknown) => { getContent: () => string; mime: string })(arg)
    if (out.mime !== 'application/json') throw new Error('Resposta sem MimeType JSON')
    return JSON.parse(out.getContent()) as GasResponse
  }

  const harness: GasHarness = {
    ss,
    properties,
    cache,
    logs,
    doGet: (params) => call('doGet', { parameter: params }),
    doPost: (body) => call('doPost', { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body), type: 'text/plain' } }),
    userEdit(sheetName, row, header, value) {
      const sheet = ss.getSheetByName(sheetName)
      if (!sheet) throw new Error(`Aba ${sheetName} não existe`)
      const col = sheet.columnOf(header)
      if (col < 1) throw new Error(`Coluna ${header} não existe`)
      sheet.write(row, col, value)
      ;(context.onEdit as (e: unknown) => void)({ range: sheet.getRange(row, col) })
    },
    userAppendRow(sheetName, values) {
      const sheet = ss.getSheetByName(sheetName)!
      const row = sheet.getLastRow() + 1
      for (const [h, v] of Object.entries(values)) sheet.write(row, sheet.columnOf(h), v)
      const cols = Object.keys(values).map((h) => sheet.columnOf(h))
      const first = Math.min(...cols)
      ;(context.onEdit as (e: unknown) => void)({ range: sheet.getRange(row, first, 1, Math.max(...cols) - first + 1) })
      return row
    },
    run: (fnName) => (context[fnName] as () => unknown)(),
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      let payload: GasResponse
      if (!init || !init.method || init.method === 'GET') {
        payload = harness.doGet(Object.fromEntries(url.searchParams))
      } else {
        const headers = new Headers(init.headers)
        const type = headers.get('content-type') ?? ''
        if (!type.startsWith('text/plain')) throw new TypeError('Preflight CORS bloqueado: use text/plain')
        payload = harness.doPost(String(init.body))
      }
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch,
  }
  return harness
}
