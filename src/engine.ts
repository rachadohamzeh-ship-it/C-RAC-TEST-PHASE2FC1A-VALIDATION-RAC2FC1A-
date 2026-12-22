// Calculation engine: turns the lines of a note into results. No DOM access.
import Decimal from 'decimal.js'

const D = Decimal.clone({ precision: 34, maxE: 5000, minE: -5000 })
export type Num = Decimal

export type Rounding = 'half' | 'down' | 'up'
export interface Format { decimals: number; rounding: Rounding; fixed: boolean; group: boolean }
export type ErrorCode = 'syntax' | 'ref' | 'cycle' | 'math'
export type SpanKind = 'num' | 'op' | 'ref' | 'name' | 'fn' | 'text' | 'comment' | 'subtotal'
export interface Span { start: number; end: number; kind: SpanKind }
export interface Row {
  value: Num | null
  error: ErrorCode | null
  subtotal: boolean
  excluded: boolean
  spans: Span[]
}
export interface Result { rows: Row[]; total: Num; count: number }

interface Token {
  t: 'num' | 'ref' | 'name' | 'fn' | 'op'
  start: number
  end: number
  op?: string
  value?: Num
  /** ref/name: zero-based line this points to */
  line?: number
  fn?: string
  /** ignored text sits between this token and the previous one */
  gap: boolean
}

class CalcError extends Error {
  constructor(readonly code: ErrorCode) { super(code) }
}

const FUNCTIONS: Record<string, (args: Num[]) => Num> = {
  // L/100km <-> km/L is the same operation in both directions
  lkm_kml: a => one(a, x => new D(100).div(x)),
  sqrt: a => one(a, x => x.sqrt()),
  abs: a => one(a, x => x.abs()),
  round: a => a.length === 2
    ? a[0].toDecimalPlaces(Math.max(0, Math.min(30, a[1].toNumber() | 0)), D.ROUND_HALF_UP)
    : one(a, x => x.toDecimalPlaces(0, D.ROUND_HALF_UP)),
  min: a => D.min(...some(a)),
  max: a => D.max(...some(a)),
}
function some(a: Num[]) { if (!a.length) throw new CalcError('syntax'); return a }
function one(a: Num[], f: (x: Num) => Num) {
  if (a.length !== 1) throw new CalcError('syntax')
  return f(a[0])
}

const SUBTOTAL = /^\s*(?:sub-?total|st|(?:ال)?مجموع(?:\s+(?:ال)?فرعي)?)\s*:?\s*$/iu
const ASSIGN = /^\s*([\p{L}_][\p{L}\p{M}\p{N}_]*(?:\s+[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*)\s*=\s*(?=\S)/u
const WORD = /[\p{L}\p{M}_][\p{L}\p{M}\p{N}_]*/uy
const DATE = /\d{1,2}\/\d{1,2}\/\d{4}(?!\d)/y
const NUM_GROUPED = /\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?/y
const NUM = /\d+\.?\d*|\.\d+/y
const REF = /\$(\d+)/y
const SPACE = /\s+/y

/** Same-length normalisation, so offsets still match the original text. */
export function normalize(s: string): string {
  return s.replace(/[\u200e\u200f٠-٩۰-۹٫٬،×÷−]/g, c => {
    const n = c.charCodeAt(0)
    if (n >= 0x660 && n <= 0x669) return String(n - 0x660)
    if (n >= 0x6f0 && n <= 0x6f9) return String(n - 0x6f0)
    switch (c) {
      case '٫': return '.'
      case '٬': case '،': return ','
      case '×': return '*'
      case '÷': return '/'
      case '−': return '-'
    }
    return ' '
  })
}

const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

type Target = { value: Num } | { line: number }
class Names {
  private map = new Map<string, Target>()
  private longest = 1
  set(name: string, target: Target) {
    const k = key(name)
    this.map.set(k, target)
    this.longest = Math.max(this.longest, k.split(' ').length)
  }
  /** Longest known name that starts at `at`. */
  match(s: string, at: number): { end: number; target: Target } | null {
    let end = at, best: { end: number; target: Target } | null = null
    for (let i = 0; i < this.longest; i++) {
      if (i) {
        const sp = exec(SPACE, s, end)
        if (!sp) break
        end += sp[0].length
      }
      const w = i ? exec(/[\p{L}\p{M}\p{N}_]+/uy, s, end) : exec(WORD, s, end)
      if (!w) break
      end += w[0].length
      const target = this.map.get(key(s.slice(at, end)))
      if (target) best = { end, target }
    }
    return best
  }
}

function exec(re: RegExp, s: string, at: number) {
  re.lastIndex = at
  return re.exec(s)
}

function tokenize(s: string, from: number, names: Names): { tokens: Token[]; spans: Span[] } {
  const tokens: Token[] = [], spans: Span[] = []
  const parens: boolean[] = [] // true for a function call
  let i = from, gap = false
  const add = (t: Omit<Token, 'start' | 'end' | 'gap'>, end: number, kind: SpanKind) => {
    tokens.push({ ...t, start: i, end, gap })
    spans.push({ start: i, end, kind })
    gap = false
    i = end
  }
  const text = (end: number) => { spans.push({ start: i, end, kind: 'text' }); gap = true; i = end }

  while (i < s.length) {
    let m: RegExpExecArray | null
    if ((m = exec(SPACE, s, i))) { i += m[0].length; continue }
    if ((m = exec(DATE, s, i))) { text(i + m[0].length); continue }
    const inCall = parens[parens.length - 1] === true
    if ((!inCall && (m = exec(NUM_GROUPED, s, i))) || (m = exec(NUM, s, i))) {
      const clean = m[0].replace(/,/g, '').replace(/\.$/, '')
      add({ t: 'num', value: new D(clean) }, i + m[0].length, 'num')
      continue
    }
    if ((m = exec(REF, s, i))) { add({ t: 'ref', line: Number(m[1]) - 1 }, i + m[0].length, 'ref'); continue }
    const known = names.match(s, i)
    if (known) { add({ t: 'name', ...known.target }, known.end, 'name'); continue }
    // "3x5" means 3 × 5
    if (/x/i.test(s[i]) && tokens.at(-1)?.t === 'num' && !gap && /^\s*[\d.]/.test(s.slice(i + 1))) {
      add({ t: 'op', op: '*' }, i + 1, 'op'); continue
    }
    if ((m = exec(WORD, s, i))) {
      const w = m[0].toLowerCase(), end = i + m[0].length
      if (w === 'mod') { add({ t: 'op', op: 'mod' }, end, 'op'); continue }
      if (Object.hasOwn(FUNCTIONS, w) && /^\s*\(/.test(s.slice(end))) {
        add({ t: 'fn', fn: w }, end, 'fn'); continue
      }
      text(end); continue
    }
    const c = s[i]
    if ('+-*/^%(),;='.includes(c)) {
      if (c === '(') parens.push(tokens.at(-1)?.t === 'fn')
      if (c === ')') parens.pop()
      add({ t: 'op', op: c === ';' ? ',' : c }, i + 1, 'op')
      continue
    }
    text(i + (s.codePointAt(i)! > 0xffff ? 2 : 1))
  }
  return { tokens, spans }
}

const isValue = (t: Token) => t.t !== 'op'

/** What is left to evaluate once "=" and half-typed endings are dropped. */
function trimTokens(tokens: Token[]): Token[] {
  let t = tokens
  while (t[0]?.op === '=') t = t.slice(1)
  const eq = t.findIndex(x => x.op === '=')
  if (eq >= 0) t = t.slice(0, eq)
  let end = t.length
  while (end && ['+', '-', '*', '/', '^', 'mod', '(', ','].includes(t[end - 1].op ?? '')) end--
  while (end && t[end - 1].t === 'fn') end--
  while (end && ['+', '-', '*', '/', '^', 'mod', '(', ','].includes(t[end - 1].op ?? '')) end--
  return t.slice(0, end)
}

function evaluate(tokens: Token[], lookup: (line: number) => Num): Num {
  let p = 0
  const peek = () => tokens[p]?.op
  const eat = (op: string) => peek() === op ? (p++, true) : false

  function add(): Num {
    let left = mul().v
    for (;;) {
      const sign = eat('+') ? 1 : eat('-') ? -1 : 0
      if (!sign) return left
      const r = mul()
      // 200 + 10% = 220
      const amount = r.pct ? left.mul(r.v) : r.v
      left = sign > 0 ? left.add(amount) : left.sub(amount)
    }
  }
  function mul(): { v: Num; pct: boolean } {
    let { v, pct } = implicit()
    for (;;) {
      const op = eat('*') ? '*' : eat('/') ? '/' : eat('mod') ? 'mod' : ''
      if (!op) return { v, pct }
      const r = implicit().v
      if (op !== '*' && r.isZero()) throw new CalcError('math')
      v = op === '*' ? v.mul(r) : op === '/' ? v.div(r) : v.mod(r)
      pct = false
    }
  }
  // "10Half" and "2(3+4)" multiply, and bind tighter than "/"
  function implicit(): { v: Num; pct: boolean } {
    let { v, pct } = unary()
    for (;;) {
      const n = tokens[p]
      if (!n || n.gap || !(n.t === 'name' || n.t === 'ref' || n.t === 'fn' || n.op === '(')) return { v, pct }
      v = v.mul(power().v)
      pct = false
    }
  }
  function unary(): { v: Num; pct: boolean } {
    if (eat('-')) { const r = unary(); return { v: r.v.neg(), pct: r.pct } }
    if (eat('+')) return unary()
    return power()
  }
  function power(): { v: Num; pct: boolean } {
    const base = primary()
    let v = base, pct = false
    while (eat('%')) { v = v.div(100); pct = true }
    if (eat('^')) return { v: v.pow(unary().v), pct: false }
    return { v, pct }
  }
  function primary(): Num {
    const t = tokens[p++]
    if (!t) throw new CalcError('syntax')
    if (t.t === 'num') return t.value!
    if (t.t === 'ref') return lookup(t.line!)
    if (t.t === 'name') return t.value ?? lookup(t.line!)
    if (t.t === 'fn') {
      if (!eat('(')) throw new CalcError('syntax')
      const args: Num[] = []
      do args.push(add()); while (eat(','))
      if (!eat(')') && p < tokens.length) throw new CalcError('syntax')
      return FUNCTIONS[t.fn!](args)
    }
    if (t.op === '(') {
      const v = add()
      if (!eat(')') && p < tokens.length) throw new CalcError('syntax')
      return v
    }
    throw new CalcError('syntax')
  }

  const v = add()
  if (p < tokens.length) throw new CalcError('syntax')
  if (!v.isFinite()) throw new CalcError('math')
  return v
}

export interface Constant { name: string; value: string }

export function compute(lines: string[], excluded: ReadonlySet<number>, constants: Constant[]): Result {
  const names = new Names()
  for (const c of constants) {
    try { names.set(c.name, { value: new D(normalize(c.value).replace(/[\s,]/g, '')) }) } catch { /* invalid constant */ }
  }

  const parsed: Token[][] = []
  const rows: Row[] = lines.map((raw, i) => {
    const row: Row = { value: null, error: null, subtotal: false, excluded: excluded.has(i), spans: [] }
    const full = normalize(raw)
    const cut = full.indexOf('//')
    const s = cut < 0 ? full : full.slice(0, cut)
    let tokens: Token[] = []
    if (SUBTOTAL.test(s)) {
      row.subtotal = true
      row.spans.push({ start: 0, end: s.length, kind: 'subtotal' })
    } else {
      const a = ASSIGN.exec(s)
      if (a) {
        const rhs = tokenize(s, a[0].length, names)
        if (rhs.tokens.some(isValue)) {
          const start = a[0].length - a[0].trimStart().length
          const eq = s.indexOf('=')
          row.spans.push({ start, end: start + a[1].length, kind: 'name' }, { start: eq, end: eq + 1, kind: 'op' }, ...rhs.spans)
          tokens = trimTokens(rhs.tokens)
          names.set(a[1], { line: i })
        }
      }
      if (!row.spans.length) {
        const r = tokenize(s, 0, names)
        row.spans = r.spans
        tokens = trimTokens(r.tokens)
      }
    }
    if (cut >= 0) row.spans.push({ start: cut, end: raw.length, kind: 'comment' })
    parsed.push(tokens.some(isValue) ? tokens : [])
    return row
  })

  const state = new Uint8Array(lines.length) // 0 new, 1 running, 2 done
  const lookup = (line: number): Num => {
    if (line < 0 || line >= rows.length) throw new CalcError('ref')
    if (state[line] === 1) throw new CalcError('cycle')
    run(line)
    const r = rows[line]
    if (r.error) throw new CalcError(r.error === 'cycle' ? 'cycle' : 'ref')
    if (!r.value) throw new CalcError('ref')
    return r.value
  }
  const run = (i: number) => {
    if (state[i]) return
    state[i] = 1
    const row = rows[i]
    try {
      if (row.subtotal) {
        let sum = new D(0)
        for (let j = i - 1; j >= 0 && !rows[j].subtotal; j--) {
          if (state[j] === 1) throw new CalcError('cycle')
          run(j)
          if (rows[j].value && !rows[j].excluded) sum = sum.add(rows[j].value!)
        }
        row.value = sum
      } else if (parsed[i].length) {
        row.value = evaluate(parsed[i], lookup)
      }
    } catch (e) {
      row.error = e instanceof CalcError ? e.code : 'math'
    }
    state[i] = 2
  }

  let total = new D(0), count = 0
  rows.forEach((row, i) => {
    run(i)
    if (row.value && !row.subtotal && !row.excluded) { total = total.add(row.value); count++ }
  })
  return { rows, total, count }
}

const MODES = { half: D.ROUND_HALF_UP, down: D.ROUND_DOWN, up: D.ROUND_UP } as const

export function format(v: Num, f: Format): string {
  if (v.abs().gte('1e21')) return v.toExponential(8).replace(/\.?0+e/, 'e')
  const r = v.toDecimalPlaces(f.decimals, MODES[f.rounding])
  const s = (r.isZero() ? new D(0) : r).toFixed(f.fixed ? f.decimals : undefined)
  if (!f.group) return s
  const [int, frac] = s.split('.')
  return int.replace(/\B(?=(\d{3})+$)/g, ',') + (frac ? '.' + frac : '')
}
