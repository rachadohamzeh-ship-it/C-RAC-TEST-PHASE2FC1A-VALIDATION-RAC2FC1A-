// Calculation engine: turns the lines of a note into results. No DOM access.
import Decimal from 'decimal.js'

const D = Decimal.clone({ precision: 34, maxE: 5000, minE: -5000 })
export type Num = Decimal

export type Rounding = 'half' | 'down' | 'up' | 'even'
export type Angle = 'rad' | 'deg'
export interface Format { decimals: number; rounding: Rounding; fixed: boolean; group: boolean }
export type ErrorCode = 'syntax' | 'ref' | 'cycle' | 'math'
export type SpanKind = 'num' | 'op' | 'ref' | 'name' | 'fn' | 'text' | 'comment' | 'subtotal' | 'box'
export interface Span { start: number; end: number; kind: SpanKind }
export interface Row {
  value: Num | null
  error: ErrorCode | null
  subtotal: boolean
  excluded: boolean
  /** "@" line: calculated, but left out of totals */
  intermediate: boolean
  /** unticked checkbox: not calculated */
  skipped: boolean
  spans: Span[]
}
export interface Result { rows: Row[]; total: Num; count: number }

interface Token {
  t: 'num' | 'ref' | 'name' | 'fn' | 'ans' | 'op'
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

const PI = D.acos(-1)
const HALF_TURN = new D(180)
type Fn = (args: Num[], angle: Angle) => Num
const fromAngle = (x: Num, a: Angle) => a === 'deg' ? x.mul(PI).div(HALF_TURN) : x
const toAngle = (x: Num, a: Angle) => a === 'deg' ? x.mul(HALF_TURN).div(PI) : x
const single = (f: (x: Num) => Num): Fn => a => one(a, f)
/** sin(π) should be 0, not 1e-34 */
const settle = (x: Num) => x.toDecimalPlaces(30)
const rounder = (mode: Decimal.Rounding): Fn => a => {
  if (a.length !== 1 && a.length !== 2) throw new CalcError('syntax')
  const places = a[1]?.toNumber() ?? 0
  if (!Number.isInteger(places) || Math.abs(places) > 30) throw new CalcError('math')
  const shift = new D(10).pow(places)
  return a[0].mul(shift).toDecimalPlaces(0, mode).div(shift)
}
function factorial(n: Num): Num {
  if (!n.isInteger() || n.isNeg() || n.gt(1000)) throw new CalcError('math')
  let v = new D(1)
  for (let i = 2; i <= n.toNumber(); i++) v = v.mul(i)
  return v
}
function choose(a: Num[], ordered: boolean): Num {
  if (a.length !== 2) throw new CalcError('syntax')
  const [n, k] = a
  if (!n.isInteger() || !k.isInteger() || k.isNeg() || n.lt(k) || k.gt(1000)) throw new CalcError('math')
  let v = new D(1)
  for (let i = 0; i < k.toNumber(); i++) v = v.mul(n.sub(i))
  return ordered ? v : v.div(factorial(k)).toDecimalPlaces(0)
}

const FUNCTIONS: Record<string, Fn> = {
  // L/100km <-> km/L is the same operation in both directions
  lkm_kml: single(x => new D(100).div(x)),
  sin: (a, g) => one(a, x => settle(fromAngle(x, g).sin())),
  cos: (a, g) => one(a, x => settle(fromAngle(x, g).cos())),
  tan: (a, g) => one(a, x => {
    const y = fromAngle(x, g), c = settle(y.cos())
    if (c.isZero()) throw new CalcError('math')
    return settle(y.sin().div(c))
  }),
  asin: (a, g) => one(a, x => settle(toAngle(x.asin(), g))),
  acos: (a, g) => one(a, x => settle(toAngle(x.acos(), g))),
  atan: (a, g) => one(a, x => settle(toAngle(x.atan(), g))),
  sinh: single(x => x.sinh()), cosh: single(x => x.cosh()), tanh: single(x => x.tanh()),
  log: single(x => x.log(10)), log2: single(x => x.log(2)), ln: single(x => x.ln()), exp: single(x => x.exp()),
  sqrt: single(x => x.sqrt()), cbrt: single(x => x.cbrt()), abs: single(x => x.abs()),
  round: rounder(D.ROUND_HALF_UP), rhup: rounder(D.ROUND_HALF_UP), rup: rounder(D.ROUND_UP), rdown: rounder(D.ROUND_DOWN),
  ceil: rounder(D.ROUND_CEIL), floor: rounder(D.ROUND_FLOOR),
  npr: a => choose(a, true), ncr: a => choose(a, false),
  min: a => D.min(...some(a)),
  max: a => D.max(...some(a)),
  sum: a => some(a).reduce((x, y) => x.add(y)),
  avg: a => some(a).reduce((x, y) => x.add(y)).div(a.length),
}
export const FUNCTION_NAMES = [...Object.keys(FUNCTIONS).filter(n => n !== 'npr' && n !== 'ncr'), 'nPr', 'nCr', '√']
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
  return s.replace(/[\u200e\u200f٠-٩۰-۹٫٬،؛٪×÷−]/g, c => {
    const n = c.charCodeAt(0)
    if (n >= 0x660 && n <= 0x669) return String(n - 0x660)
    if (n >= 0x6f0 && n <= 0x6f9) return String(n - 0x6f0)
    switch (c) {
      case '٫': return '.'
      case '٬': case '،': return ','
      case '؛': return ';'
      case '٪': return '%'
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
      if (w === 'ans') { add({ t: 'ans' }, end, 'ref'); continue }
      if (w === 'mod') { add({ t: 'op', op: 'mod' }, end, 'op'); continue }
      if (Object.hasOwn(FUNCTIONS, w) && /^\s*\(/.test(s.slice(end))) {
        add({ t: 'fn', fn: w }, end, 'fn'); continue
      }
      text(end); continue
    }
    const c = s[i]
    if (c === '√') { add({ t: 'fn', fn: 'sqrt' }, i + 1, 'fn'); continue }
    // a comma after words belongs to the words: "ok, done 47 × 5"
    if (c === ',' && !inCall && (gap || !tokens.length)) { text(i + 1); continue }
    if ('+-*/^%!(),='.includes(c)) {
      if (c === '(') parens.push(tokens.at(-1)?.t === 'fn')
      if (c === ')') parens.pop()
      add({ t: 'op', op: c }, i + 1, 'op')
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
  // The bracket of a sum still being typed is already closed: "5 * (3 + )" counts as 5 * (3), "sqrt()" has no result yet
  const out: Token[] = []
  for (const x of t.slice(0, end)) {
    if (x.op === ')') {
      while (['+', '-', '*', '/', '^', 'mod', ','].includes(out.at(-1)?.op ?? '')) out.pop()
      if (out.at(-1)?.op === '(') return []
    }
    out.push(x)
  }
  return out
}

interface Env {
  lookup(line: number): Num
  /** counted values of lines from..to */
  range(from: number, to: number): Num[]
  ans(): Num
  angle: Angle
}

function evaluate(tokens: Token[], { lookup, range, ans, angle }: Env): Num {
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
      if (!n || n.gap || !(n.t === 'name' || n.t === 'ref' || n.t === 'fn' || n.t === 'ans' || n.op === '(')) return { v, pct }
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
    for (;;) {
      if (eat('!')) { v = factorial(v); pct = false }
      else if (eat('%')) { v = v.div(100); pct = true }
      else break
    }
    if (eat('^')) return { v: v.pow(unary().v), pct: false }
    return { v, pct }
  }
  function primary(): Num {
    const t = tokens[p++]
    if (!t) throw new CalcError('syntax')
    if (t.t === 'num') return t.value!
    if (t.t === 'ref') return lookup(t.line!)
    if (t.t === 'name') return t.value ?? lookup(t.line!)
    if (t.t === 'ans') return ans()
    if (t.t === 'fn') {
      // √16 works without brackets
      if (peek() !== '(' && t.end - t.start === 1) return FUNCTIONS.sqrt([primary()], angle)
      if (!eat('(')) throw new CalcError('syntax')
      // sum($1, $3) covers every line from 1 to 3
      const [x, sep, y, close] = tokens.slice(p, p + 4)
      if ((t.fn === 'sum' || t.fn === 'avg') && x?.t === 'ref' && sep?.op === ',' && y?.t === 'ref' && (!close || close.op === ')')) {
        p += 4
        const all = range(Math.min(x.line!, y.line!), Math.max(x.line!, y.line!))
        return t.fn === 'sum' ? all.reduce((a, b) => a.add(b), new D(0)) : FUNCTIONS.avg(all, angle)
      }
      const args: Num[] = []
      do args.push(add()); while (eat(','))
      if (!eat(')') && p < tokens.length) throw new CalcError('syntax')
      return FUNCTIONS[t.fn!](args, angle)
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

export function compute(lines: string[], excluded: ReadonlySet<number>, constants: Constant[], angle: Angle = 'rad'): Result {
  const names = new Names()
  names.set('π', { value: PI })
  names.set('pi', { value: PI })
  for (const c of constants) {
    try { names.set(c.name, { value: new D(normalize(c.value).replace(/[\s,]/g, '')) }) } catch { /* invalid constant */ }
  }

  const parsed: Token[][] = []
  const rows: Row[] = lines.map((raw, i) => {
    const row: Row = { value: null, error: null, subtotal: false, excluded: excluded.has(i), intermediate: false, skipped: false, spans: [] }
    const full = normalize(raw)
    const cut = full.search(/;|\/\//)
    const s = cut < 0 ? full : full.slice(0, cut)
    let tokens: Token[] = []
    let from = 0
    const box = /^\s*([☐☑])/.exec(s)
    if (box) {
      from = box[0].length
      row.spans.push({ start: from - 1, end: from, kind: 'box' })
      row.skipped = box[1] === '☐'
    }
    if (row.skipped) {
      row.spans.push({ start: from, end: s.length, kind: 'comment' })
    } else if (SUBTOTAL.test(s.slice(from))) {
      row.subtotal = true
      row.spans.push({ start: from, end: s.length, kind: 'subtotal' })
    } else {
      // "@" may come before the label or after it: "@ rate: 4", "rate: @ 4"
      const mark = () => {
        const at = /^\s*@/.exec(s.slice(from))
        if (!at) return
        from += at[0].length
        row.intermediate = true
        row.spans.push({ start: from - 1, end: from, kind: 'op' })
      }
      mark()
      const colon = s.indexOf(':', from)
      if (colon >= 0) {
        row.spans.push({ start: from, end: colon + 1, kind: 'comment' })
        from = colon + 1
      }
      if (!row.intermediate) mark()
      const a = ASSIGN.exec(s.slice(from))
      const rhs = a && tokenize(s, from + a[0].length, names)
      if (a && rhs!.tokens.some(isValue)) {
        const start = from + a[0].length - a[0].trimStart().length
        const eq = s.indexOf('=', from)
        row.spans.push({ start, end: start + a[1].length, kind: 'name' }, { start: eq, end: eq + 1, kind: 'op' }, ...rhs!.spans)
        tokens = trimTokens(rhs!.tokens)
        names.set(a[1], { line: i })
      } else {
        const r = tokenize(s, from, names)
        row.spans.push(...r.spans)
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
  const counts = (j: number) => rows[j].value !== null && !rows[j].excluded && !rows[j].intermediate && !rows[j].subtotal
  const range = (from: number, to: number) => {
    if (from < 0 || to >= rows.length) throw new CalcError('ref')
    const out: Num[] = []
    for (let j = from; j <= to; j++) {
      if (state[j] === 1) throw new CalcError('cycle')
      run(j)
      if (rows[j].error) throw new CalcError(rows[j].error === 'cycle' ? 'cycle' : 'ref')
      if (counts(j)) out.push(rows[j].value!)
    }
    return out
  }
  const ansFor = (i: number) => () => {
    for (let j = i - 1; j >= 0; j--) {
      if (state[j] === 1) throw new CalcError('cycle')
      run(j)
      if (rows[j].value || rows[j].error) return lookup(j)
    }
    throw new CalcError('ref')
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
          if (counts(j)) sum = sum.add(rows[j].value!)
        }
        row.value = sum
      } else if (parsed[i].length) {
        row.value = evaluate(parsed[i], { lookup, range, ans: ansFor(i), angle })
      }
    } catch (e) {
      row.error = e instanceof CalcError ? e.code : 'math'
    }
    state[i] = 2
  }

  let total = new D(0), count = 0
  rows.forEach((row, i) => {
    run(i)
    if (counts(i)) { total = total.add(row.value!); count++ }
  })
  return { rows, total, count }
}

const MODES = { half: D.ROUND_HALF_UP, down: D.ROUND_DOWN, up: D.ROUND_UP, even: D.ROUND_HALF_EVEN } as const

/** Value with tax added and with tax taken out. */
export const withTax = (v: Num, rate: number) => ({ inc: v.mul(new D(rate).div(100).add(1)), exc: v.div(new D(rate).div(100).add(1)) })

export function format(v: Num, f: Format): string {
  if (v.abs().gte('1e21')) return v.toExponential(8).replace(/\.?0+e/, 'e')
  const r = v.toDecimalPlaces(f.decimals, MODES[f.rounding])
  const s = (r.isZero() ? new D(0) : r).toFixed(f.fixed ? f.decimals : undefined)
  if (!f.group) return s
  const [int, frac] = s.split('.')
  return int.replace(/\B(?=(\d{3})+$)/g, ',') + (frac ? '.' + frac : '')
}
