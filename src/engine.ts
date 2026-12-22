// Calculation engine: turns the lines of a note into results. No DOM access.
import Decimal from 'decimal.js'
import type { Rates } from './rates'
import { BASES, CENTS, CLOCK, CLOCK_PAIRS, CLOCK_SHORT, CURRENCIES, CURRENCY_PAIRS, DURING, EVERY, FRACTIONS, HALF_DAY, HOW_MUCH, INTO, MEASURES, NUMBERS, OF, ON, OPERATORS, PAIRS, PER, PERCENT, PERIODS, plain, SCALES, SHORT_SCALES, SHY, SPAN, TILL, TODAY, UNITS, UNKNOWN, type Unit } from './words'

const D = Decimal.clone({ precision: 34, maxE: 5000, minE: -5000 })
export type Num = Decimal

export type Rounding = 'half' | 'down' | 'up' | 'even'
export type Angle = 'rad' | 'deg'
export interface Format { decimals: number; rounding: Rounding; fixed: boolean; group: boolean }
export type ErrorCode = 'syntax' | 'ref' | 'cycle' | 'math' | 'many' | 'none' | 'any' | 'lost'
export type SpanKind = 'num' | 'op' | 'ref' | 'name' | 'fn' | 'text' | 'comment' | 'subtotal' | 'box'
export interface Span { start: number; end: number; kind: SpanKind }
export interface Row {
  value: Num | null
  /** a date, as days since 1970; a number of days between two dates; a time, in seconds. None is added to plain numbers in totals */
  kind: 'date' | 'days' | 'time' | 'roots' | null
  error: ErrorCode | null
  subtotal: boolean
  excluded: boolean
  /** "@" line: calculated, but left out of totals */
  intermediate: boolean
  /** unticked checkbox: not calculated */
  skipped: boolean
  spans: Span[]
  /** what the letter of an equation can be; `more`: found by searching, so there may be others */
  solution: { name: string; roots: Num[]; more: boolean } | null
  /** currency it was converted to */
  currency: string | null
  /** to be written in this base */
  base: number | null
  /** the line works with binary or hexadecimal numbers */
  digital: boolean
  /** the sum as it was understood, when it was written in words */
  read: string | null
}
/** `time`: the note counts nothing but times, so the total is one too */
export interface Result { rows: Row[]; total: Num; count: number; time: boolean }

interface Token {
  t: 'num' | 'ref' | 'name' | 'fn' | 'ans' | 'op' | 'date' | 'time'
  start: number
  end: number
  op?: string
  value?: Num
  /** "3 weeks": what is counted, when added to a date */
  unit?: Unit
  /** "3 hours": seconds in one of what is counted */
  clock?: number
  /** "100 USD" */
  cur?: string
  /** what "to" converts to: a currency or a base; `soft`: "300 بالدولار" may only name the currency */
  into?: { cur?: string; base?: number; soft?: boolean }
  /** written in binary or hexadecimal */
  digital?: boolean
  /** written as a word: "زائد", "خمسة" */
  said?: boolean
  /** a number that is just as well an ordinary word */
  shy?: boolean
  /** "نصف": multiplies the value behind it */
  frac?: string
  /** a word that only counts with the next value right behind it */
  near?: boolean
  /** "for 2 years"; `value` is null when no number was written */
  span?: { parts: Part[]; value: Num | null; soft: boolean }
  /** date written as "today" */
  today?: boolean
  /** ref/name: zero-based line this points to */
  line?: number
  fn?: string
  /** a function of the user's own */
  user?: Compiled
  /** inside a user function: which of its inputs this is */
  param?: number
  /** ignored text sits between this token and the previous one */
  gap: boolean
}

class CalcError extends Error {
  constructor(readonly code: ErrorCode) { super(code) }
}

const PI = D.acos(-1), E = new D(1).exp()
const HALF_TURN = new D(180)
type Fn = (args: Num[], angle: Angle) => Num
const fromAngle = (x: Num, a: Angle) => a === 'deg' ? x.mul(PI).div(HALF_TURN) : x
const toAngle = (x: Num, a: Angle) => a === 'deg' ? x.mul(HALF_TURN).div(PI) : x
const single = (f: (x: Num) => Num): Fn => a => one(a, f)
/** sin(π) should be 0, not 1e-34 */
const settle = (x: Num) => x.toDecimalPlaces(30)
/** A third of three is 1, not 0.999…: undoes the cut-off of an endless fraction when a short number is left. */
const tidy = (x: Num) => { const r = x.toSignificantDigits(30); return r.precision() <= 20 ? r : x }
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

const gcd = (a: Num, b: Num): Num => b.isZero() ? a.abs() : gcd(b, a.mod(b))
const whole = (a: Num[]) => { if (a.some(x => !x.isInteger())) throw new CalcError('math'); return some(a) }
/** Mean of the squared distances from the average, over n - less values. */
function variance(a: Num[], less: number): Num {
  if (some(a).length <= less) throw new CalcError('math')
  const mean = a.reduce((x, y) => x.add(y)).div(a.length)
  return a.reduce((sum, x) => sum.add(x.sub(mean).pow(2)), new D(0)).div(a.length - less)
}
function root(a: Num[]): Num {
  if (a.length !== 2) throw new CalcError('syntax')
  const [x, n] = a
  if (n.isZero()) throw new CalcError('math')
  // the cube root of -8 is -2
  return tidy(x.isNeg() && n.isInteger() && !n.mod(2).isZero() ? x.neg().pow(new D(1).div(n)).neg() : x.pow(new D(1).div(n)))
}
const inverse = (name: 'sin' | 'cos' | 'tan'): Fn => (a, g) => one(a, x => {
  if (name === 'tan' && settle(fromAngle(x, g).cos()).isZero()) return new D(0)
  const y = FUNCTIONS[name]([x], g)
  if (y.isZero()) throw new CalcError('math')
  return settle(new D(1).div(y))
})
/** Monthly payment for a loan: amount, yearly interest, number of months. */
function loan(a: Num[]): Num {
  if (a.length !== 3) throw new CalcError('syntax')
  const [amount, rate, months] = a, r = rate.div(12)
  if (!months.isInteger() || months.lt(1)) throw new CalcError('math')
  return r.isZero() ? amount.div(months) : amount.mul(r).div(new D(1).sub(r.add(1).pow(months.neg())))
}
/** What an amount grows to: amount, yearly interest, years, and how often a year interest is added. */
function compound(a: Num[]): Num {
  if (a.length !== 3 && a.length !== 4) throw new CalcError('syntax')
  const [amount, rate, years, times = new D(1)] = a
  if (times.lte(0)) throw new CalcError('math')
  return tidy(amount.mul(rate.div(times).add(1).pow(years.mul(times))))
}
/** Second input is a yearly interest: 6% and 6 are the same. */
const RATED = ['loan', 'compound']
/** Keep working when given times. */
const TIMED = ['sum', 'avg', 'min', 'max', 'abs', 'median']
/** f($1, $3) covers every line from 1 to 3 */
const RANGED = ['sum', 'avg', 'median', 'stdev', 'stdevp', 'var']
const ALIASES: Record<string, string> = { 'إذا': 'if', 'اذا': 'if', 'قسط': 'loan' }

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
  asinh: single(x => x.asinh()), acosh: single(x => x.acosh()), atanh: single(x => x.atanh()),
  sec: inverse('cos'), csc: inverse('sin'), cot: inverse('tan'),
  deg: single(x => tidy(toAngle(x, 'deg'))), rad: single(x => fromAngle(x, 'deg')),
  log: a => a.length === 2 ? tidy(a[0].log(a[1])) : one(a, x => x.log(10)), log2: single(x => x.log(2)), ln: single(x => x.ln()), exp: single(x => x.exp()),
  root, sqrt: single(x => x.sqrt()), cbrt: single(x => x.cbrt()), abs: single(x => x.abs()),
  round: rounder(D.ROUND_HALF_UP), rhup: rounder(D.ROUND_HALF_UP), rup: rounder(D.ROUND_UP), rdown: rounder(D.ROUND_DOWN),
  ceil: rounder(D.ROUND_CEIL), floor: rounder(D.ROUND_FLOOR),
  npr: a => choose(a, true), ncr: a => choose(a, false),
  gcd: a => whole(a).reduce(gcd).abs(),
  lcm: a => whole(a).reduce((x, y) => x.isZero() || y.isZero() ? new D(0) : x.mul(y).abs().div(gcd(x, y))).abs(),
  median: a => { const s = [...some(a)].sort((x, y) => x.cmp(y)), m = s.length >> 1; return s.length % 2 ? s[m] : s[m - 1].add(s[m]).div(2) },
  stdev: a => variance(a, 1).sqrt(), stdevp: a => variance(a, 0).sqrt(), var: a => variance(a, 1),
  loan, compound,
  // these are worked out in evaluate()
  hex: a => some(a)[0], bin: a => some(a)[0],
  if: a => some(a)[0], hours: a => some(a)[0], time: a => some(a)[0],
  min: a => D.min(...some(a)),
  max: a => D.max(...some(a)),
  sum: a => some(a).reduce((x, y) => x.add(y)),
  avg: a => some(a).reduce((x, y) => x.add(y)).div(a.length),
}
/** Words that already mean something, so nothing else can be called that. */
export const isReserved = (name: string) => Object.hasOwn(FUNCTIONS, name.toLowerCase()) || ['ans', 'mod', 'pi', 'π'].includes(name.toLowerCase())
export const FUNCTION_NAMES = [...Object.keys(FUNCTIONS).filter(n => n !== 'npr' && n !== 'ncr'), 'nPr', 'nCr', '√']
function some(a: Num[]) { if (!a.length) throw new CalcError('syntax'); return a }
function one(a: Num[], f: (x: Num) => Num) {
  if (a.length !== 1) throw new CalcError('syntax')
  return f(a[0])
}

const SUBTOTAL = /^\s*(?:sub-?total|st|(?:ال)?مجموع(?:\s+(?:ال)?فرعي)?)\s*:?\s*$/iu
const ASSIGN = /^\s*([\p{L}_][\p{L}\p{M}\p{N}_]*(?:\s+[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*)\s*=\s*(?=\S)/u
const WORD = /[\p{L}\p{M}_][\p{L}\p{M}\p{N}_]*/uy
const DATE = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/y
const NUM_GROUPED = /\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?/y
/** 2:30 or 2:30:15; "110: 5" and "5:500" are labels */
const TIME = /(?<![\d.:])(\d{1,4}):([0-5]\d)(?::([0-5]\d))?(?!:?\d|\.\d)/y
const TIMES = new RegExp(TIME.source, 'g')
const DIGITAL = /0x[\da-f]+(?![\p{L}\p{N}])|0b[01]+(?![\p{L}\p{N}])/iuy
const BITS = /<<|>>|&/y
const SCIENTIFIC = /(?:\d+\.?\d*|\.\d+)[eE][+-]?\d{1,4}(?![\p{L}\d.])/uy
const COMPARE = /[<>=!]=|<>|[<>=≤≥≠]/y
const POWERS = '⁰¹²³⁴⁵⁶⁷⁸⁹', RAISED = /⁻?[⁰¹²³⁴-⁹]+/y
const VULGAR: Record<string, [number, number]> = { '½': [1, 2], '¼': [1, 4], '¾': [3, 4], '⅓': [1, 3], '⅔': [2, 3] }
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

type Target = { value: Num } | { line: number } | { param: number } | { user: Compiled }
class Names {
  private map = new Map<string, Target>()
  private longest = 1
  set(name: string, target: Target) {
    const k = key(name)
    this.map.set(k, target)
    this.longest = Math.max(this.longest, k.split(' ').length)
  }
  plus(name: string, target: Target): Names {
    const n = new Names()
    n.map = new Map(this.map)
    n.longest = this.longest
    n.set(name, target)
    return n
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
      // "x²" is x, squared
      const bare = end - (/[⁰¹²³⁴-⁹]+$/.exec(s.slice(at, end))?.[0].length ?? 0)
      for (const stop of [end, bare]) {
        const target = this.map.get(key(s.slice(at, stop)))
        if (target) { best = { end: stop, target }; break }
      }
    }
    return best
  }
}

/** Days since 1970, or null for something like 31/2/2026. */
function dayNumber(y: number, m: number, d: number): number | null {
  const x = new Date(Date.UTC(y, m - 1, d))
  return y >= 1000 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.getTime() / 864e5 : null
}
export const today = (now = new Date()) => dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate())!
const makeDate = (n: number) => new Date(n * 864e5)
export function formatDate(v: Num): string {
  const x = makeDate(v.toNumber()), p = (n: number) => String(n).padStart(2, '0')
  return `${p(x.getUTCDate())}/${p(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`
}
function shiftDate(date: Num, by: Num, unit: Unit = 'day'): Num {
  if (!by.isInteger() || by.abs().gt(4e6)) throw new CalcError('math')
  const n = by.toNumber(), x = makeDate(date.toNumber())
  let out = date.toNumber() + n * (unit === 'week' ? 7 : 1)
  if (unit === 'month' || unit === 'year') {
    const months = x.getUTCFullYear() * 12 + x.getUTCMonth() + n * (unit === 'year' ? 12 : 1), y = Math.floor(months / 12), m = months - y * 12
    // a month after 31 January is the last day of February
    out = Date.UTC(y, m, Math.min(x.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())) / 864e5
  }
  const year = makeDate(out).getUTCFullYear()
  if (!(year >= 1000 && year <= 9999)) throw new CalcError('math')
  return new D(out)
}

/** Reads "k", " thousand" and "3 آلاف و500" behind a number; returns the size of the unit and where it ends. */
function scaleAt(s: string, at: number, names: Names): { by: number; end: number } | null {
  const sp = exec(SPACE, s, at), start = at + (sp?.[0].length ?? 0), m = exec(WORD, s, start)
  if (!m || names.match(s, start)) return null
  const by = SCALES.get(plain(m[0])) ?? (sp ? undefined : SHORT_SCALES.get(m[0]))
  return by ? { by, end: start + m[0].length } : null
}
const AND = /\s*و\s*(?=\d)/y
const number = (s: string) => new D(s.replace(/,/g, '').replace(/\.$/, ''))
const skip = (s: string, at: number) => at + (exec(SPACE, s, at)?.[0].length ?? 0)
/** The word at a position, unless it is a name of the user's. */
function wordAt(s: string, at: number, names: Names): { w: string; raw: string; end: number } | null {
  const m = names.match(s, at) ? null : exec(WORD, s, at)
  return m && { w: plain(m[0]), raw: m[0], end: at + m[0].length }
}

/** Reads "خمسة وعشرين ألف وثلاثمئة". */
function numberAt(s: string, at: number, names: Names): { value: number; end: number; last: number; shy: boolean } | null {
  const known = (w: string) => NUMBERS.get(w) ?? (w.startsWith('ال') ? NUMBERS.get(w.slice(2)) : undefined)
  let total = 0, cur = 0, last = 0, n = 0, end = at, shy = false
  for (;;) {
    let word = wordAt(s, n ? skip(s, end) : at, names)
    if (!word) break
    let v = known(word.w), and = false
    if (n && v === undefined && word.w[0] === 'و') {
      and = true
      if (word.w === 'و') { word = wordAt(s, skip(s, word.end), names); if (!word) break; v = known(word.w) } else v = known(word.w.slice(1))
    }
    if (v === undefined) break
    const scale = v === 1e3 || v === 1e6 || v === 1e9
    if (n && !and && !scale) {
      if (v === 10 && last < 10) cur += 10
      else if (v === 100 && last > 2 && last < 10) cur += last * 99
      else break
    } else if (scale && !and) { total += (cur || 1) * v; cur = 0 } else if (v >= 1000) { total += cur + v; cur = 0 } else cur += v
    if (!n) shy = SHY.has(word.raw)
    last = v; end = word.end; n++
  }
  return n ? { value: total + cur, end, last, shy: shy && n === 1 } : null
}

/** "ونصف" behind a number: 5 ونصف, مليون ونصف */
function andFraction(s: string, at: number, names: Names): { by: Num; end: number } | null {
  let word = wordAt(s, skip(s, at), names)
  if (word?.w === 'و') { word = wordAt(s, skip(s, word.end), names); if (word) word.w = 'و' + word.w }
  const f = word?.w[0] === 'و' && FRACTIONS.get(word.w.slice(1))
  return f ? { by: new D(f[0]).div(f[1]), end: word!.end } : null
}

/** "and a half" is half of the last large unit: half a million, but only 0.5 after 25 */
const unitOf = (last: number) => [1e9, 1e6, 1e3, 100].find(u => last >= u) ?? 1

interface Part { n: Num; unit: Unit }
/** Reads "سنتين", "3 months", "سنة و6 أشهر". `value` is the number if one was written. */
function spanAt(s: string, at: number, names: Names): { parts: Part[]; value: Num | null; end: number } | null {
  const parts: Part[] = []
  let end = at, value: Num | null = null
  for (;;) {
    let from = skip(s, end)
    if (parts.length) { if (s[from] !== 'و') break; from = skip(s, from + 1) }
    const m = exec(NUM_GROUPED, s, from) ?? exec(NUM, s, from), said = m ? null : numberAt(s, from, names)
    let n = m ? number(m[0]) : said ? new D(said.value) : null
    const unitFrom = m ? from + m[0].length : said ? said.end : from
    const half = n && andFraction(s, unitFrom, names)
    if (n && half) n = n.add(half.by)
    const word = wordAt(s, skip(s, half ? half.end : unitFrom), names)
    if (!word) break
    const bare = word.w.startsWith('ال') ? word.w.slice(2) : word.w
    const pair = n ? undefined : PAIRS.get(bare), unit = UNITS.get(bare) ?? pair
    if (!unit) break
    const more = half ? null : andFraction(s, word.end, names)
    parts.push({ n: (n ?? new D(pair ? 2 : 1)).add(more?.by ?? 0), unit })
    if (n) value ??= n
    end = more?.end ?? word.end
  }
  return parts.length ? { parts, value, end } : null
}

/** Reads "3 ساعات و20 دقيقة", "ساعتين وربع", "2h 30m", as seconds. A single "3 hours" stays a number. */
function clockAt(s: string, at: number, names: Names): { value: Num; end: number } | null {
  let value = new D(0), end = at, size = Infinity, parts = 0
  for (;;) {
    let from = skip(s, end)
    if (parts) {
      const and = /^(?:و\s*|and\s+|,\s*)/i.exec(s.slice(from))
      if (and) from += and[0].length
    }
    if (names.match(s, from)) break
    const m = exec(NUM, s, from), said = m ? null : numberAt(s, from, names)
    const n = m ? number(m[0]) : said ? new D(said.value) : null, at = m ? from + m[0].length : said ? said.end : from
    const half = n && andFraction(s, at, names)
    // "2h30m" has no spaces
    const w = exec(/[\p{L}\p{M}]+/uy, s, skip(s, half ? half.end : at))
    if (!w) break
    const word = plain(w[0]), unit = CLOCK.get(word) ?? (n ? CLOCK_SHORT.get(w[0]) : CLOCK_PAIRS.get(word))
    if (!unit || unit >= size || (!n && /^[a-z]/.test(word))) break
    const stop = w.index + w[0].length, more = half ? null : andFraction(s, stop, names)
    value = value.add((n ?? new D(CLOCK.has(word) ? 1 : 2)).add(half?.by ?? 0).add(more?.by ?? 0).mul(unit))
    size = unit
    end = more?.end ?? stop
    parts += more ? 2 : 1
  }
  return parts > 1 ? { value: tidy(value), end } : null
}
/** Reads "دولار", "ليرة تركية", "USD". `any`: also "try" in small letters, which is a word elsewhere. */
function currencyAt(s: string, at: number, names: Names, any = false): { cur: string; end: number } | null {
  const sign = CURRENCIES.get(s[at] ?? '')
  if (sign && !/[\p{L}$]/u.test(s[at])) return { cur: sign, end: at + 1 }
  const one = wordAt(s, at, names)
  if (!one) return null
  const bare = (w: string) => w.startsWith('ال') ? w.slice(2) : w
  const two = wordAt(s, skip(s, one.end), names), pair = two && CURRENCY_PAIRS.get(bare(one.w) + '+' + bare(two.w))
  if (pair) return { cur: pair, end: two!.end }
  const code = any ? one.raw.toUpperCase() : one.raw
  const cur = CURRENCIES.get(bare(one.w)) ?? (/^[A-Z]{3}$/.test(code) && CODE.has(code) ? code : undefined)
  return cur ? { cur, end: one.end } : null
}
/** Reads "إلى ليرة", "بالليرة", "to hex" */
function intoAt(s: string, at: number, names: Names): { into: NonNullable<Token['into']>; end: number } | null {
  const word = wordAt(s, at, names)
  if (!word) return null
  const joined = word.w.startsWith('بال'), from = joined ? at + word.raw.indexOf('ا') : INTO.has(word.w) ? skip(s, word.end) : -1
  if (from < 0) return null
  const to = joined ? null : wordAt(s, from, names), base = BASES.get(joined ? word.w.slice(3) : to?.w.replace(/^ال/, '') ?? '')
  if (base) return { into: { base }, end: joined ? word.end : to!.end }
  const cur = currencyAt(s, from, names, !joined)
  return cur && { into: { cur: cur.cur, soft: joined || word.w === 'in' }, end: cur.end }
}
/** Reads "8:30", "5:15 pm" */
function timeAt(s: string, at: number, names: Names): { value: Num; end: number } | null {
  const m = exec(TIME, s, at)
  if (!m) return null
  let hours = Number(m[1]), end = at + m[0].length
  const word = wordAt(s, skip(s, end), names), half = word && HALF_DAY.get(word.w)
  if (half !== undefined && half !== null && hours >= 1 && hours <= 12) { hours = hours % 12 + half; end = word!.end }
  return { value: new D(hours * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0)), end }
}

function exec(re: RegExp, s: string, at: number) {
  re.lastIndex = at
  return re.exec(s)
}

function tokenize(s: string, from: number, names: Names, own: Names, now: number): { tokens: Token[]; spans: Span[] } {
  const tokens: Token[] = [], spans: Span[] = []
  const parens: boolean[] = [] // true for a function call
  const ifs: boolean[] = [] // true for the brackets of if()
  let bar = false // inside |x|
  let i = from, gap = false, every: Part | null = null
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
    if ((m = exec(DATE, s, i))) {
      const day = dayNumber(Number(m[3]), Number(m[2]), Number(m[1])), end = i + m[0].length
      if (day === null) text(end); else add({ t: 'date', value: new D(day) }, end, 'num')
      continue
    }
    const time = timeAt(s, i, names)
    if (time) {
      const last = tokens.at(-1), from = tokens.at(-2)
      // "8:30 إلى 17:15", past midnight if need be
      if (last?.op === 'till' && from?.t === 'time') {
        tokens.pop()
        from.value = time.value.sub(from.value!).add(86400).mod(86400)
        from.end = time.end
        spans.push({ start: i, end: time.end, kind: 'num' }); i = time.end; gap = false
      } else add({ t: 'time', value: time.value }, time.end, 'num')
      continue
    }
    if (tokens.at(-1)?.op === 'till') { tokens.pop(); spans.at(-1)!.kind = 'text'; gap = true }
    const clock = clockAt(s, i, names)
    if (clock) { add({ t: 'time', value: clock.value }, clock.end, 'num'); continue }
    if ((m = exec(DIGITAL, s, i))) { add({ t: 'num', value: new D(BigInt(m[0]).toString()), digital: true }, i + m[0].length, 'num'); continue }
    if ((m = exec(SCIENTIFIC, s, i))) { add({ t: 'num', value: new D(m[0]) }, i + m[0].length, 'num'); continue }
    const before = tokens.at(-1), touching = !!before && !gap && before.end === i && (isValue(before) || before.op === ')')
    if (touching && (m = exec(RAISED, s, i))) {
      const digits = m[0].replace('⁻', '-').replace(/[^-]/g, c => String(POWERS.indexOf(c)))
      tokens.push({ t: 'op', op: '^', start: i, end: i, gap: false })
      add({ t: 'num', value: new D(digits) }, i + m[0].length, 'num'); continue
    }
    const vulgar = VULGAR[s[i]]
    if (vulgar) {
      const value = new D(vulgar[0]).div(vulgar[1])
      if (touching && before!.t === 'num') { before!.value = before!.value!.add(value); before!.end = i + 1; spans.push({ start: i, end: i + 1, kind: 'num' }); i++ } else add({ t: 'num', value }, i + 1, 'num')
      continue
    }
    const inCall = parens[parens.length - 1] === true
    if ((!inCall && (m = exec(NUM_GROUPED, s, i))) || (m = exec(NUM, s, i))) {
      const clean = m[0].replace(/,/g, '').replace(/\.$/, '')
      let value = new D(clean), end = i + m[0].length, scale = scaleAt(s, end, names), size = 1
      if (scale) {
        value = value.mul(scale.by)
        end = scale.end
        size = scale.by
        // "3 آلاف و500", "2 مليون و300 ألف"
        for (let and; scale && (and = exec(AND, s, end));) {
          const from = end + and[0].length, n = exec(NUM_GROUPED, s, from) ?? exec(NUM, s, from)!
          const next = scaleAt(s, from + n[0].length, names)
          const more = new D(n[0].replace(/,/g, '').replace(/\.$/, '')).mul(next?.by ?? 1)
          value = value.add(more)
          end = next?.end ?? from + n[0].length
          scale = next
          size = next?.by ?? 1
        }
        // "3 آلاف وخمسمئة"
        const sp = skip(s, end), rest = s[sp] === 'و' && !names.match(s, sp) ? numberAt(s, skip(s, sp + 1), names) : null
        if (rest) { value = value.add(rest.value); end = rest.end; size = 1 }
      }
      const part = andFraction(s, end, names)
      if (part) { value = value.add(part.by.mul(size)); end = part.end }
      add({ t: 'num', value }, end, 'num')
      continue
    }
    if ((m = exec(REF, s, i))) { add({ t: 'ref', line: Number(m[1]) - 1 }, i + m[0].length, 'ref'); continue }
    const mine = own.match(s, i)
    if (mine && /^\s*\(/.test(s.slice(mine.end))) { add({ t: 'fn', ...mine.target }, mine.end, 'fn'); continue }
    const known = names.match(s, i)
    if (known) { add({ t: 'name', ...known.target }, known.end, 'name'); continue }
    // "3x5" means 3 × 5
    if (/x/i.test(s[i]) && tokens.at(-1)?.t === 'num' && !gap && /^\s*[\d.]/.test(s.slice(i + 1))) {
      add({ t: 'op', op: '*' }, i + 1, 'op'); continue
    }
    if ((m = exec(WORD, s, i))) {
      const w = m[0].toLowerCase(), end = i + m[0].length, bare = plain(w), last = tokens.at(-1), unit = UNITS.get(bare)
      const after = !!last && !gap && (isValue(last) || last.op === ')')
      if (after && /^(AND|OR|XOR)$/.test(m[0])) { add({ t: 'op', op: m[0], digital: true }, end, 'op'); continue }
      if (m[0] === 'NOT' && /^\s*[\d(]/.test(s.slice(end))) { add({ t: 'op', op: 'NOT', digital: true }, end, 'op'); continue }
      if (tokens.some(isValue)) {
        const to = intoAt(s, i, names)
        if (to) { add({ t: 'op', op: 'to', into: to.into }, to.end, 'op'); continue }
      }
      const money = !!last && !gap && !last.unit && !last.clock && !last.cur && (last.t === 'num' || last.t === 'ref' || last.t === 'name' || last.op === ')') && currencyAt(s, i, names)
      if (money) { last!.cur = money.cur; text(money.end); continue }
      if (TILL.has(bare) && last?.t === 'time' && !gap) { add({ t: 'op', op: 'till' }, end, 'op'); continue }
      const clock = CLOCK.get(bare)
      if (clock && last && !gap && !last.unit && !last.clock && !/^\s*\(/.test(s.slice(end)) && (last.t === 'num' || last.t === 'ref' || last.t === 'name')) { last.clock = clock; last.end = end; text(end); continue }
      // Euler's number, only as part of a sum: "e^2", "3 * e"
      if (m[0] === 'e' && !gap && (/^\s*[\^*/+\-)]/.test(s.slice(end)) || (last?.op && '+-*/^('.includes(last.op)))) { add({ t: 'name', value: E }, end, 'name'); continue }
      const next = wordAt(s, skip(s, end), names), arithmetic = !!last?.op && '+-*/^'.includes(last.op)
      // "كل شهر", "شهريا", "في الشهر"
      const often = EVERY.has(bare) ? spanAt(s, end, names) : null, adverb = PERIODS.get(bare)
      const within = bare === 'في' && next?.w.startsWith('ال') ? UNITS.get(next.w.slice(2)) : undefined
      if (often && (bare !== 'a' || !often.value) && !often.parts[0].n.isZero()) { every ??= often.parts[0]; text(often.end); continue }
      if (adverb || within) { every ??= { n: new D(1), unit: (adverb ?? within)! }; text(within ? next!.end : end); continue }
      // "على مدى سنتين", "لمدة 3 أشهر", "لسنتين"
      if (!arithmetic) {
        const soft = bare[0] === 'ل' && (PAIRS.has(bare.slice(1)) || UNITS.has(bare.slice(1)))
        const at = bare === ON && next && SPAN.has(next.w) ? next.end : bare === ON && every ? end : DURING.has(bare) ? end : soft ? i + 1 : -1
        const during = at < 0 ? null : spanAt(s, at, names)
        if (during) { add({ t: 'num', value: during.value ?? new D(1), said: true, span: { ...during, soft } }, during.end, 'num'); continue }
      }
      if (PERCENT.has(bare) && last && !gap && isValue(last)) { add({ t: 'op', op: '%', said: true }, end, 'op'); continue }
      if (CENTS.has(bare) && last?.value && !gap && tokens.at(-2)?.said && tokens.at(-2)?.op === '+') { last.value = last.value.div(100); text(end); continue }
      if (TODAY.has(bare)) { add({ t: 'date', value: new D(now), today: true }, end, 'num'); continue }
      // "15% of 490"
      if ((OF.has(bare) || bare === ON) && last?.op === '%' && !gap) { add({ t: 'op', op: 'of' }, end, 'op'); continue }
      if (unit && last && !gap && !last.unit && (last.t === 'num' || last.t === 'ref' || last.t === 'name')) { last.unit = unit; last.end = end; text(end); continue }
      // "+ شهر", "+ شهرين"
      const one = unit ?? PAIRS.get(bare)
      if (one && !gap && (last?.op === '+' || last?.op === '-') && tokens.at(-2)?.t === 'date') { add({ t: 'num', value: new D(unit ? 1 : 2), unit: one }, end, 'num'); continue }
      if (w === 'ans') { add({ t: 'ans' }, end, 'ref'); continue }
      if (w === 'mod') { add({ t: 'op', op: 'mod' }, end, 'op'); continue }
      const fn = Object.hasOwn(ALIASES, w) ? ALIASES[w] : w
      if (Object.hasOwn(FUNCTIONS, fn) && /^\s*\(/.test(s.slice(end))) {
        add({ t: 'fn', fn }, end, 'fn'); continue
      }
      // "قهوة ب5"
      if (/^ب\u0640*\d/.test(s.slice(i))) { text(i + /^ب\u0640*/.exec(s.slice(i))![0].length); continue }
      const op = bare === ON ? '/' : OPERATORS.get(bare)
      if (op) { add({ t: 'op', op, said: true, near: bare === ON }, end, 'op'); continue }
      const f = FRACTIONS.get(bare)
      if (f) {
        const of = next && OF.has(next.w) ? next.end : end
        add({ t: 'num', value: new D(f[0]).div(f[1]), said: true, frac: f.join('/') }, of, 'num'); continue
      }
      const said = numberAt(s, i, names)
      if (said) {
        let value = new D(said.value), stop = said.end
        // "ألف و500"
        for (let and; value.gte(100) && (and = exec(AND, s, stop));) {
          const from = stop + and[0].length, n = exec(NUM_GROUPED, s, from) ?? exec(NUM, s, from)!, scale = scaleAt(s, from + n[0].length, names)
          value = value.add(number(n[0]).mul(scale?.by ?? 1))
          stop = scale?.end ?? from + n[0].length
        }
        const part = andFraction(s, stop, names)
        if (part) { value = value.add(part.by.mul(stop === said.end ? unitOf(said.last) : 1)); stop = part.end }
        add({ t: 'num', value, said: true, shy: said.shy && stop === said.end }, stop, 'num'); continue
      }
      // "50 قهوة و20 شاي"
      if (bare[0] === 'و' && (/^و\s*[\d$]/.test(s.slice(i)) || numberAt(s, skip(s, i + 1), names))) { add({ t: 'op', op: '+', said: true }, i + 1, 'op'); continue }
      text(end); continue
    }
    const c = s[i]
    if (c === '√') { add({ t: 'fn', fn: 'sqrt' }, i + 1, 'fn'); continue }
    if (touching || (before && !gap && (isValue(before) || before.op === ')'))) {
      const money = /[€£¥]/.test(c) && !before!.cur && currencyAt(s, i, names)
      if (money) { before!.cur = money.cur; text(money.end); continue }
      if ((m = exec(BITS, s, i))) { add({ t: 'op', op: m[0] === '&' ? 'AND' : m[0], digital: true }, i + m[0].length, 'op'); continue }
    }
    if (ifs.includes(true) && (m = exec(COMPARE, s, i))) {
      add({ t: 'op', op: COMPARISONS[m[0]] }, i + m[0].length, 'op'); continue
    }
    if (c === '|' && (bar || s.includes('|', i + 1))) {
      if (!bar) { add({ t: 'fn', fn: 'abs' }, i + 1, 'fn'); tokens.push({ t: 'op', op: '(', start: i, end: i, gap: false }) } else add({ t: 'op', op: ')' }, i + 1, 'op')
      bar = !bar
      continue
    }
    // sin(30°), whatever the setting is
    if (c === '°' && inCall && touching && !/\p{L}/u.test(s[i + 1] ?? '')) { add({ t: 'op', op: '°' }, i + 1, 'op'); continue }
    // a comma after words belongs to the words: "ok, done 47 × 5"
    if (c === ',' && !inCall && (gap || !tokens.length)) { text(i + 1); continue }
    if ('+-*/^%!(),='.includes(c)) {
      if (c === '(') { parens.push(tokens.at(-1)?.t === 'fn'); ifs.push(tokens.at(-1)?.fn === 'if') }
      if (c === ')') { parens.pop(); ifs.pop() }
      add({ t: 'op', op: c }, i + 1, 'op')
      continue
    }
    text(i + (s.codePointAt(i)! > 0xffff ? 2 : 1))
  }
  if (tokens.at(-1)?.op === 'till') { tokens.pop(); [...spans].reverse().find(x => x.kind === 'op')!.kind = 'text' }
  // Only the end of a sum can say what to convert it to
  const done = tokens.filter((t, k) => {
    if (t.op !== 'to' || !tokens[k + 1] || tokens[k + 1].op === '=') return true
    spans.find(x => x.start === t.start)!.kind = 'text'
    tokens[k + 1].gap = true
    return false
  })
  return settleWords(settleSaid(done, spans, every), spans)
}

const NO_NAMES = new Names()
/**
 * "كيلو الخس ب2000، نصف كيلو بقديش؟" is 2000 × 0.5. Needs the question word, one price and two amounts of the same thing;
 * anything else is read as an ordinary line.
 */
function priceQuestion(s: string, from: number): { tokens: Token[]; spans: Span[] } | null {
  interface Amount { n: Num; of: string; size: number; at: number }
  const amounts: Amount[] = [], spans: Span[] = []
  let price: { v: Num; at: number } | null = null, asked = false, i = from
  const value = (at: number, cost = false): { v: Num; end: number } | null => {
    const m = exec(NUM_GROUPED, s, at) ?? exec(NUM, s, at), scale = m && scaleAt(s, at + m[0].length, NO_NAMES)
    let v: Num, end: number
    if (m) { v = number(m[0]).mul(scale?.by ?? 1); end = scale?.end ?? at + m[0].length } else {
      const word = wordAt(s, at, NO_NAMES), f = word && FRACTIONS.get(word.w), said = f ? null : numberAt(s, at, NO_NAMES)
      if (f) { v = new D(f[0]).div(f[1]); end = word!.end } else if (said) { v = new D(said.value); end = said.end } else return null
    }
    const half = andFraction(s, end, NO_NAMES)
    // "ب 6 ونصف كيلو بقديش": the half is of the kilo, not of the price
    const more = cost && half && MEASURES.has(wordAt(s, skip(s, half.end), NO_NAMES)?.w ?? '') ? null : half
    return more ? { v: v.add(more.by), end: more.end } : { v, end }
  }
  const bare = (w: string) => w.startsWith('ال') ? w.slice(2) : w
  while (i < s.length) {
    const word = wordAt(s, i, NO_NAMES), start = i
    if (word && HOW_MUCH.has(word.w)) { asked = true; i = word.end; continue }
    const by = exec(/(?:بسعر\s+|ب\u0640*\s*(?=\d)|ب(?=[\p{L}]))/uy, s, i), cost = by && value(i + by[0].length, true)
    if (cost) {
      if (price) return null
      price = { v: cost.v, at: start }
      spans.push({ start: i + by![0].length, end: cost.end, kind: 'num' })
      i = cost.end
      const cur = currencyAt(s, skip(s, i), NO_NAMES)
      if (cur) i = cur.end
      continue
    }
    if (s[i] === 'و' && value(skip(s, i + 1))) { i++; continue }
    const n = value(i)
    if (n) {
      spans.push({ start: i, end: n.end, kind: 'num' })
      const what = wordAt(s, skip(s, n.end), NO_NAMES), known = what && MEASURES.get(bare(what.w))
      if (!what || HOW_MUCH.has(what.w)) return null
      const half = andFraction(s, what.end, NO_NAMES)
      amounts.push({ n: n.v.add(half?.by ?? 0), of: known?.[0] ?? bare(what.w), size: known?.[1] ?? 1, at: start })
      i = half?.end ?? what.end
      continue
    }
    const known = word && MEASURES.get(bare(word.w))
    if (known) {
      const half = andFraction(s, word.end, NO_NAMES)
      amounts.push({ n: new D(1).add(half?.by ?? 0), of: known[0], size: known[1], at: start })
      i = half?.end ?? word.end
    } else if (word) i = word.end
    else if (/[\s,.؟?!]/.test(s[i])) i++
    else return null
  }
  if (!asked || !price || amounts.length !== 2 || amounts[0].of !== amounts[1].of) return null
  // the price belongs to the amount right before it
  const sold = amounts.filter(a => a.at < price.at).at(-1), wanted = amounts.find(a => a !== sold)
  if (!sold || sold.n.isZero()) return null
  const op = (op: string): Token => ({ t: 'op', op, start: from, end: from, gap: false, said: true }), num = (value: Num): Token => ({ t: 'num', value, start: from, end: from, gap: false, said: true })
  return { tokens: [num(price.v), ...(sold.n.eq(1) ? [] : [op('/'), num(sold.n)]), op('*'), num(wanted!.n.mul(wanted!.size).div(sold.size))], spans }
}

/** Decides which of the words in a line are part of the sum; the others become text. */
function settleSaid(tokens: Token[], spans: Span[], every: Part | null): Token[] {
  if (!tokens.some(t => t.said)) return tokens
  const keep = (test: (t: Token, prev: Token | undefined, next: Token | undefined, i: number) => boolean) => {
    const out: Token[] = []
    tokens.forEach((t, i) => {
      if (test(t, out.at(-1), tokens[i + 1], i)) { out.push(t); return }
      const span = spans.find(s => s.start === t.start)
      if (span) span.kind = 'text'
      if (tokens[i + 1] && !(t.op && out.at(-1)?.said && out.at(-1)?.op)) tokens[i + 1].gap = true
    })
    tokens = out
  }

  // "كل شهر 200 على مدى سنتين" is 200 × 24
  const at = tokens.findIndex(t => t.span)
  if (at >= 0) {
    const t = tokens[at], { parts, value, soft } = t.span!, others = tokens.some((x, i) => i !== at && isValue(x) && !x.span)
    if (every && others) {
      const times = parts.reduce((sum, p) => { const [a, b] = PER[every.unit][p.unit]; return sum.add(p.n.mul(a).div(b)) }, new D(0)).div(every.n)
      const op = (op: string): Token => ({ t: 'op', op, start: t.start, end: t.end, gap: false, said: true })
      const count: Token = { ...t, value: times, span: undefined, gap: false }
      const before = tokens.slice(0, at), after = tokens.slice(at + 1)
      const wrap = (x: Token[]) => x.length > 1 ? [{ ...op('('), said: false }, ...x, { ...op(')'), said: false }] : x
      tokens = before.some(isValue) ? [...wrap(before), op('*'), count, ...after] : [...before, count, op('*'), ...wrap(after)]
      return tokens.filter(x => !x.span)
    }
    keep(x => !x.span || (!others && !soft && !!value && x === t))
  }

  const ends = (t?: Token) => !!t && (isValue(t) || t.op === ')' || t.op === '%' || t.op === '!')
  const operators = () => keep((t, prev, next) => !t.said || !t.op || t.op === '%' || (ends(prev) && !prev!.frac && !!next && (isValue(next) || next.op === '(' || (!!next.op && !!next.said)) && !(t.near && next.gap)))
  const fractions = () => keep((t, _, next) => !t.frac || (!!next && !next.gap && (isValue(next) || next.op === '(') && !next.frac))
  operators()
  fractions()
  const joined = (t: Token, i: number) => {
    const prev = tokens[i - 1], next = tokens[i + 1]
    return (!!prev && !t.gap && (prev.frac || (!!prev.op && prev.op !== '='))) || (!!next?.op && next.op !== '=' && (next.said || !next.gap)) || (!!prev?.op && !!prev.said)
  }
  const written = tokens.some(t => isValue(t) && !t.said && t.t !== 'date')
  const loose = tokens.filter((t, i) => t.said && t.t === 'num' && !t.frac && !joined(t, i))
  const lone = !written && loose.length === 1 && !loose[0].shy && tokens.filter(isValue).length === 1
  if (!lone) keep(t => !loose.includes(t))
  fractions()
  operators()
  return tokens
}

/**
 * Dates, times and "of" are ordinary words unless they are part of a sum: "22/12/2026 coffee 5" is 5.
 * Those that aren't become text.
 */
function settleWords(tokens: Token[], spans: Span[]): { tokens: Token[]; spans: Span[] } {
  if (!tokens.some(t => t.t === 'date' || t.t === 'time' || t.op === 'of')) return { tokens, spans }
  const out: Token[] = []
  const sign = (t?: Token) => t?.op === '+' || t?.op === '-'
  const alone = tokens.filter(t => t.op !== '=').length === 1
  tokens.forEach((t, i) => {
    const prev = out.at(-1), next = tokens[i + 1], then = tokens[i + 2]
    let keep = true
    if (t.op === 'of') keep = !!next && (isValue(next) || next.op === '(' || (next.op === '-' && !next.gap && then?.start === next.end))
    else if (t.t === 'time') {
      const joins = (x?: Token) => !!x?.op && x.op !== '%' && x.op !== '!'
      keep = alone || (joins(prev) && !t.gap) || !!prev?.frac || (joins(next) && !next!.gap && !then?.gap)
    } else if (t.t === 'date') {
      const left = out.at(-2)
      const behind = sign(prev) && !t.gap && !!left && (left.t === 'date' || left.t === 'ref' || left.t === 'name' || left.op === ')' || !!left.unit)
      const ahead = (!prev || ['(', ',', '='].includes(prev.op ?? '')) && sign(next) && !next.gap && (!then
        // "22/12/2026 - rent 500" is a dash, and "the day - 500" is no date either
        || then.t === 'date' || then.t === 'ref' || then.t === 'name' || then.op === '(' || !!then.unit || (then.t === 'num' && !then.gap && !t.today))
      keep = behind || ahead || (alone && !t.today)
    }
    if (keep) { out.push(t); return }
    const span = spans.find(s => s.start === t.start)
    if (span) span.kind = 'text'
    if (next) next.gap = true
  })
  return { tokens: out, spans }
}

const COMPARISONS: Record<string, string> = { '<': '<', '>': '>', '<=': '<=', '>=': '>=', '≤': '<=', '≥': '>=', '=': '==', '==': '==', '!=': '!=', '<>': '!=', '≠': '!=' }
const HANGING = ['+', '-', '*', '/', '^', 'mod', ',', '<', '>', '<=', '>=', '==', '!=', 'AND', 'OR', 'XOR', 'NOT', '<<', '>>']
const CODE = new Set('USD LBP EUR SAR AED EGP JOD KWD QAR BHD OMR IQD TRY GBP CAD AUD CHF SEK NOK DKK JPY CNY INR RUB BRL MAD DZD TND LYD SDG YER IRR'.split(' '))
const isValue = (t: Token) => t.t !== 'op'

/** What is left to evaluate once "=" and half-typed endings are dropped. */
function trimTokens(tokens: Token[]): Token[] {
  let t = tokens
  while (t[0]?.op === '=') t = t.slice(1)
  const eq = t.findIndex(x => x.op === '=')
  if (eq >= 0) t = t.slice(0, eq)
  let end = t.length
  while (end && [...HANGING, '('].includes(t[end - 1].op ?? '')) end--
  while (end && t[end - 1].t === 'fn') end--
  while (end && [...HANGING, '('].includes(t[end - 1].op ?? '')) end--
  // The bracket of a sum still being typed is already closed: "5 * (3 + )" counts as 5 * (3), "sqrt()" has no result yet
  const out: Token[] = []
  for (const x of t.slice(0, end)) {
    if (x.op === ')') {
      while (HANGING.includes(out.at(-1)?.op ?? '')) out.pop()
      if (out.at(-1)?.op === '(') return []
    }
    out.push(x)
  }
  return out
}

interface Env {
  lookup(line: number): Val
  /** counted values of lines from..to; times if there is nothing else */
  range(from: number, to: number): { all: Num[]; time: boolean }
  ans(): Val
  angle: Angle
  rates: Rates
  /** user functions being worked out, to notice one that calls itself */
  active: Set<Compiled>
  /** calls made so far: functions built on each other can multiply without end */
  calls: { n: number }
  /** values of the inputs, inside a user function */
  params?: Val[]
}

/** A number, a date (days since 1970), a number of days or a time (seconds). `pct`, `unit` and `clock` tell how it was written. */
interface Val { v: Num; date?: boolean; days?: boolean; time?: boolean; clock?: number; cur?: string; /** the currency of one side of a product */ weak?: boolean; /** converted, so the result names its currency */ shown?: boolean; base?: number; pct?: boolean; unit?: Unit }

export interface UserFunction { name: string; params: string[]; body: string }
interface Compiled { params: string[]; tokens(): Token[] }
class UnknownWord extends CalcError {
  constructor(readonly word: string) { super('syntax') }
}
function compile({ params, body }: UserFunction, constants: Constant[], own: Names): Compiled {
  let done: Token[] | null = null
  return {
    params,
    tokens() {
      if (done) return done
      const names = constantNames(constants), s = normalize(body)
      params.forEach((p, param) => names.set(normalize(p), { param }))
      const { tokens, spans } = tokenize(s, /^\s*=?/.exec(s)![0].length, names, own, today())
      // In a note other words are ignored; in a formula they are a mistake
      const odd = spans.find(x => x.kind === 'text' && !tokens.some(t => t.start <= x.start && t.end >= x.end)) ?? tokens.find(x => x.t === 'ans')
      if (odd) throw new UnknownWord(s.slice(odd.start, odd.end))
      if (!tokens.some(isValue) || tokens.some(x => x.op === '=') || trimTokens(tokens).length !== tokens.length) throw new CalcError('syntax')
      return done = tokens
    },
  }
}
function ownNames(functions: UserFunction[], constants: Constant[]): Names {
  const own = new Names()
  for (const f of functions) own.set(normalize(f.name), { user: compile(f, constants, own) })
  return own
}

/** Why a function can't work, or null. Problems that depend on the numbers given to it don't count. */
export function checkFunction(f: UserFunction, functions: UserFunction[], constants: Constant[]): { error: 'syntax' | 'cycle' } | { word: string } | null {
  const own = ownNames([...functions, f], constants), one = new D(1)
  try {
    evaluate(tokenize(`${normalize(f.name)}(${f.params.map(() => 1).join()})`, 0, new Names(), own, today()).tokens,
      { lookup: () => ({ v: one }), range: () => ({ all: [one], time: false }), ans: () => ({ v: one }), angle: 'rad', rates: {}, active: new Set(), calls: { n: 0 } })
  } catch (e) {
    if (e instanceof UnknownWord) return { word: e.word }
    if (e instanceof CalcError && (e.code === 'syntax' || e.code === 'cycle')) return { error: e.code }
  }
  return null
}

function evaluate(tokens: Token[], env: Env): Val {
  const { lookup, range, ans, angle, rates, active, calls, params } = env
  let p = 0
  const peek = () => tokens[p]?.op
  const eat = (op: string) => peek() === op ? (p++, true) : false

  /** Only adding and subtracting make sense for a date; a time can also be multiplied and divided. */
  const number = (x: Val): Num => { if (x.date || x.time) throw new CalcError('syntax'); return x.v }
  const seconds = (x: Val): Num => { if (x.time) return x.v; if (!x.clock) throw new CalcError('syntax'); return x.v.mul(x.clock) }
  const exchange = (v: Num, from: string, to: string): Num => {
    if (from === to) return v
    if (!rates[from] || !rates[to]) throw new CalcError('math')
    return tidy(v.mul(rates[to]).div(rates[from]))
  }
  const foreign = (a: Val, b: Val) => !!a.cur && !!b.cur && !a.weak && !b.weak && a.cur !== b.cur
  const product = (a: Val, b: Val): Val => {
    if (a.date || b.date || (a.time && b.time)) throw new CalcError('syntax')
    return { v: tidy(a.v.mul(b.v)), time: a.time || b.time, unit: a.unit ?? b.unit, clock: a.clock ?? b.clock, ...(a.cur && b.cur && a.cur !== b.cur ? {} : { cur: a.cur ?? b.cur, weak: true }) }
  }
  /** Brings two values that are compared or added to the same measure. */
  const sameKind = (a: Val, b: Val): { a: Num; b: Num; time: boolean } => {
    if (foreign(a, b)) return { a: number(a), b: exchange(number(b), b.cur!, a.cur!), time: false }
    if (a.date && b.date) return { a: a.v, b: b.v, time: false }
    const time = !!(a.time || b.time || (a.clock && b.clock && a.clock !== b.clock))
    return time ? { a: seconds(a), b: seconds(b), time } : { a: number(a), b: number(b), time }
  }

  /** OR, XOR, AND, shifts; then + and - */
  const LEVELS = [['OR'], ['XOR'], ['AND'], ['<<', '>>']]
  const whole = (x: Val) => { const v = number(x); if (!v.isInteger() || v.abs().gte('1e60')) throw new CalcError('math'); return BigInt(v.toFixed()) }
  function add(level = 0): Val {
    if (level === LEVELS.length) return sum()
    let left = add(level + 1)
    for (;;) {
      const op = LEVELS[level].find(eat)
      if (!op) return left
      const a = whole(left), b = whole(add(level + 1))
      if (op.length === 2 && op !== 'OR' && (b < 0n || b > 128n)) throw new CalcError('math')
      left = { v: new D((op === 'OR' ? a | b : op === 'XOR' ? a ^ b : op === 'AND' ? a & b : op === '<<' ? a << b : a >> b).toString()) }
    }
  }
  function sum(): Val {
    let left = mul()
    for (;;) {
      const sign = eat('+') ? 1 : eat('-') ? -1 : 0
      if (!sign) return left
      const r = mul()
      if (left.date && r.date) {
        if (sign > 0) throw new CalcError('syntax')
        left = { v: left.v.sub(r.v), days: true }
      } else if (left.date || r.date) {
        const [date, by] = left.date ? [left, r] : [r, left]
        if (by.pct || by.time || by.clock || (r.date && sign < 0)) throw new CalcError('syntax')
        left = { v: shiftDate(date.v, by.v.mul(sign), by.unit), date: true }
      } else {
        // 200 + 10% = 220
        const x = r.pct ? { a: left.v, b: left.v.mul(r.v), time: !!left.time } : sameKind(left, r)
        left = { v: tidy(sign > 0 ? x.a.add(x.b) : x.a.sub(x.b)), days: left.days || r.days, time: x.time, clock: x.time ? undefined : r.pct || left.clock === r.clock ? left.clock : undefined,
          ...(left.cur && r.cur && left.cur !== r.cur && !foreign(left, r) ? {} : { cur: left.cur ?? r.cur, weak: left.weak || r.weak, shown: left.shown || r.shown || foreign(left, r) }) }
      }
    }
  }
  function mul(): Val {
    let left = implicit()
    for (;;) {
      const op = eat('*') || eat('of') ? '*' : eat('/') ? '/' : eat('mod') ? 'mod' : ''
      if (!op) return left
      const r = implicit()
      if (op === '*') { left = product(left, r); continue }
      if (r.v.isZero()) throw new CalcError('math')
      // 2:30 / 0:30 = 5, but 2:30 / 2 = 1:15
      const both = left.time && (r.time || !!r.clock), a = both ? left.v : left.time ? left.v : number(left), b = both ? seconds(r) : number(r)
      if (left.time && !both && op === 'mod') throw new CalcError('syntax')
      left = { v: tidy(op === '/' ? a.div(b) : a.mod(b)), time: left.time && (!both || op === 'mod'), unit: left.unit ?? r.unit, clock: both ? undefined : left.clock, ...(!r.cur && op === '/' ? { cur: left.cur, weak: true } : {}) }
    }
  }
  // "10Half" and "2(3+4)" multiply, and bind tighter than "/"
  function implicit(): Val {
    let left = unary()
    for (;;) {
      const n = tokens[p]
      if (!n || n.gap || !(((n.t === 'num' || n.t === 'time') && tokens[p - 1].frac) || n.t === 'name' || n.t === 'ref' || n.t === 'fn' || n.t === 'ans' || n.op === '(')) return left
      left = product(left, power())
    }
  }
  function unary(): Val {
    if (eat('-')) { const r = unary(); if (r.date) throw new CalcError('syntax'); return { ...r, v: r.v.neg() } }
    if (eat('+')) return unary()
    if (eat('NOT')) return { v: new D((~whole(unary())).toString()) }
    return power()
  }
  function power(): Val {
    let left = primary()
    for (;;) {
      if (eat('!')) left = { v: factorial(number(left)) }
      else if (eat('°')) left = { v: angle === 'deg' ? number(left) : fromAngle(number(left), 'deg') }
      else if (eat('%')) left = { v: number(left).div(100), pct: true }
      else break
    }
    if (eat('^')) return { v: tidy(number(left).pow(number(unary()))) }
    return left
  }
  function primary(): Val {
    const t = tokens[p++]
    if (!t) throw new CalcError('syntax')
    if (t.t === 'num') return { v: t.value!, unit: t.unit, clock: t.clock, cur: t.cur }
    if (t.t === 'time') return { v: t.value!, time: true }
    if (t.t === 'date') return { v: t.value!, date: true }
    if (t.t === 'ref') return named(lookup(t.line!), t)
    if (t.t === 'name') return named(t.param !== undefined ? params![t.param] : t.value ? { v: t.value } : lookup(t.line!), t)
    if (t.t === 'ans') return ans()
    if (t.t === 'fn') {
      // √16 works without brackets
      if (peek() !== '(' && t.end - t.start === 1) return { v: FUNCTIONS.sqrt([number(primary())], angle) }
      if (!eat('(')) throw new CalcError('syntax')
      if (t.fn === 'if') return choice()
      // sum($1, $3) covers every line from 1 to 3
      const [x, sep, y, close] = tokens.slice(p, p + 4)
      if (RANGED.includes(t.fn!) && x?.t === 'ref' && sep?.op === ',' && y?.t === 'ref' && (!close || close.op === ')')) {
        p += 4
        const { all, time } = range(Math.min(x.line!, y.line!), Math.max(x.line!, y.line!))
        if (time && !TIMED.includes(t.fn!)) throw new CalcError('syntax')
        return { v: t.fn === 'sum' ? all.reduce((a, b) => a.add(b), new D(0)) : FUNCTIONS[t.fn!](all, angle), time }
      }
      const args: Val[] = []
      do args.push(add()); while (eat(','))
      if (!eat(')') && p < tokens.length) throw new CalcError('syntax')
      if (t.user) return callUser(t.user, args.map(({ v, date, days, time }) => ({ v, date, days, time })))
      if (t.fn === 'hex' || t.fn === 'bin') {
        if (args.length !== 1) throw new CalcError('syntax')
        whole(args[0])
        return { v: args[0].v, base: t.fn === 'hex' ? 16 : 2 }
      }
      if (t.fn === 'hours' || t.fn === 'time') {
        if (args.length !== 1) throw new CalcError('syntax')
        const x = args[0], inHours = x.time || x.clock ? tidy(seconds(x).div(3600)) : number(x)
        return t.fn === 'hours' ? { v: inHours } : { v: inHours.mul(3600), time: true }
      }
      if (RATED.includes(t.fn!) && args[1] && !args[1].pct && args[1].v.abs().gte(1)) args[1] = { v: number(args[1]).div(100) }
      const time = TIMED.includes(t.fn!) && args.some(x => x.time)
      return { v: FUNCTIONS[t.fn!](args.map(time ? seconds : number), angle), time }
    }
    if (t.op === '(') {
      const v = add()
      if (!eat(')') && p < tokens.length) throw new CalcError('syntax')
      const cur = tokens[p - 1]?.cur
      return cur ? { ...v, cur, weak: false } : v
    }
    throw new CalcError('syntax')
  }

  /** if(a > b, x, y): only the chosen side is worked out, so the other may divide by zero */
  function choice(): Val {
    const a = add(), op = peek()
    let yes = !a.v.isZero()
    if (op && ['<', '>', '<=', '>=', '==', '!='].includes(op)) {
      p++
      const x = sameKind(a, add()), c = x.a.cmp(x.b)
      yes = op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : op === '>=' ? c >= 0 : op === '==' ? c === 0 : c !== 0
    }
    const pass = () => { for (let depth = 0; p < tokens.length && (depth || (peek() !== ',' && peek() !== ')')); p++) depth += peek() === '(' ? 1 : peek() === ')' ? -1 : 0 }
    const comma = () => { if (!eat(',')) throw new CalcError('syntax') }
    comma()
    let v: Val
    if (yes) { v = add(); comma(); pass() } else { pass(); comma(); v = add() }
    if (!eat(')') && p < tokens.length) throw new CalcError('syntax')
    return v
  }
  function callUser(f: Compiled, args: Val[]): Val {
    if (args.length !== f.params.length) throw new CalcError('syntax')
    if (active.has(f)) throw new CalcError('cycle')
    if (++calls.n > 100_000) throw new CalcError('math')
    active.add(f)
    try { return evaluate(f.tokens(), { ...env, params: args }) } finally { active.delete(f) }
  }

  /** "$1 USD": the word says what the number is, unless the line it comes from knows better */
  function named(x: Val, t: Token): Val {
    return { ...x, unit: t.unit, clock: t.clock, ...(t.cur && !(x.cur && x.shown) ? { cur: t.cur, weak: false } : {}) }
  }

  let v = add()
  const into = tokens[p]?.into
  if (into) {
    p++
    if (into.base) { whole(v); v = { v: v.v, base: into.base } } else if (v.cur && !v.date && !v.time) v = { v: exchange(v.v, v.cur, into.cur!), cur: into.cur, shown: true }
    else if (into.soft && !v.date && !v.time) v = { ...v, cur: into.cur }
    else throw new CalcError('syntax')
  }
  if (p < tokens.length) throw new CalcError('syntax')
  if (!v.v.isFinite()) throw new CalcError('math')
  return v
}

type Solution = { roots: Num[]; more: boolean }
/** Where to look for a change of sign: densely near zero, then further and further apart. */
const PLACES = (() => {
  const up = [.01, .05, .2]
  for (let x = .5; x <= 20; x += .5) up.push(x)
  for (let x = 25; x < 1e7; x *= 1.3) up.push(Math.round(x))
  return up
})()
const MOST_ROOTS = 6
/** Finds the numbers for which f is zero. */
function solve(f: (x: Num) => Num): Solution {
  /** null where there is no answer, such as 1/x at 0 */
  const at = (x: Num): Num | null => { try { return f(x) } catch (e) { if (e instanceof CalcError && e.code === 'math') return null; throw e } }
  const zero = (y: Num) => y.abs().lt('1e-27')
  // up to x²: worked out exactly
  const c = at(new D(0)), p = at(new D(1)), n = at(new D(-1))
  if (c && p && n) {
    const a = tidy(p.add(n).div(2).sub(c)), b = tidy(p.sub(n).div(2))
    const same = [2, 3, 7.5, -4, 41].every(k => { const y = at(new D(k)), q = a.mul(k).add(b).mul(k).add(c); return y && y.sub(q).abs().lte(y.abs().add(1).mul('1e-24')) })
    if (same) {
      if (zero(a)) {
        if (zero(b)) throw new CalcError(zero(c) ? 'any' : 'none')
        return { roots: [tidy(c.neg().div(b))], more: false }
      }
      const d = tidy(b.mul(b).sub(a.mul(c).mul(4)))
      if (d.isNeg() && !d.isZero()) throw new CalcError('none')
      const r = [1, -1].map(s => tidy(b.neg().add(d.sqrt().mul(s)).div(a.mul(2))))
      return { roots: r[0].eq(r[1]) ? [r[0]] : r.sort((x, y) => y.cmp(x)), more: false }
    }
  }
  type Point = { x: Num; y: Num }
  const roots: Num[] = []
  /** The zero between two points of opposite sign, or null at a gap, as in 1/x. */
  const between = (a: Point, b: Point): Num | null => {
    const size = a.y.abs().add(b.y.abs()).add(1)
    const halve = (times: number): Num | null | undefined => {
      for (let i = 0; i < times; i++) {
        const x = a.x.add(b.x).div(2), y = at(x)
        if (!y || y.abs().gt(size.mul(1000))) return null
        if (zero(y)) return x
        if (y.isNeg() === a.y.isNeg()) a = { x, y }; else b = { x, y }
      }
      return undefined
    }
    const early = halve(6)
    if (early !== undefined) return early
    // close enough for straight lines, which get there in a few steps
    let p = a, q = b
    for (let i = 0; i < 12 && !q.y.eq(p.y); i++) {
      const x = q.x.sub(q.y.mul(q.x.sub(p.x)).div(q.y.sub(p.y)))
      if (x.lt(D.min(a.x, b.x)) || x.gt(D.max(a.x, b.x))) break
      const y = at(x)
      if (!y) break
      if (zero(y)) return x
      p = q; q = { x, y }
    }
    const late = halve(100)
    return late !== undefined ? late : a.y.abs().lt(size.mul('1e-15')) ? a.x : null
  }
  // both ways from zero, so that the nearest are found first
  const start = c && { x: new D(0), y: c }, last: (Point | null)[] = [start, start]
  if (c && zero(c)) { roots.push(new D(0)); last.fill(null) }
  for (const place of PLACES) {
    if (roots.length >= MOST_ROOTS) break
    for (const side of [0, 1]) {
      const x = new D(side ? -place : place), y = at(x), before = last[side]
      last[side] = y && { x, y }
      if (y && zero(y)) { roots.push(x); last[side] = null; continue }
      const r = y && before && y.isNeg() !== before.y.isNeg() && between(before, { x, y })
      if (r) roots.push(tidy(r.toSignificantDigits(24)))
    }
  }
  if (!roots.length) throw new CalcError('lost')
  return { roots: roots.sort((x, y) => x.abs().cmp(y.abs()) || y.cmp(x)).slice(0, MOST_ROOTS), more: true }
}
/** Searching takes a while, and a note is worked out again at every key. */
const solved = new Map<string, Solution | CalcError>()

export interface Constant { name: string; value: string }

const SIGNS: Record<string, string> = { '*': '×', of: '×', '/': '÷', '-': '−' }
/** A sum said in words, written out: "200 × 24" */
function readBack(tokens: Token[], s: string): string | null {
  if (!tokens.some(t => t.said) || tokens.length < 2) return null
  return tokens.map(t => t.op ? SIGNS[t.op] ?? t.op : t.frac ? t.frac + ' ×' : t.t === 'num' ? t.value!.toSignificantDigits(8).toFixed() : s.slice(t.start, t.end).trim()).join(' ')
    .replace(/ (?=[%!),])/g, '').replace(/\( /g, '(')
}

function constantNames(constants: Constant[]): Names {
  const names = new Names()
  names.set('π', { value: PI })
  names.set('pi', { value: PI })
  for (const c of constants) {
    try { names.set(c.name, { value: new D(normalize(c.value).replace(/[\s,]/g, '')) }) } catch { /* invalid constant */ }
  }
  return names
}

export function compute(lines: string[], excluded: ReadonlySet<number>, constants: Constant[], angle: Angle = 'rad', functions: UserFunction[] = [], now = today(), rates: Rates = {}): Result {
  const names = constantNames(constants), own = ownNames(functions, constants)
  const active = new Set<Compiled>(), calls = { n: 0 }

  const parsed: Token[][] = []
  const equations: ({ name: string; left: Token[]; right: Token[]; key: string | null } | undefined)[] = []
  const rows: Row[] = lines.map((raw, i) => {
    const row: Row = { value: null, kind: null, error: null, subtotal: false, excluded: excluded.has(i), intermediate: false, skipped: false, spans: [], solution: null, currency: null, base: null, digital: false, read: null }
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
      // the ":" of a time doesn't end a label
      const colon = s.replace(TIMES, x => '0'.repeat(x.length)).indexOf(':', from)
      if (colon >= 0) {
        row.spans.push({ start: from, end: colon + 1, kind: 'comment' })
        from = colon + 1
      }
      if (!row.intermediate) mark()
      const unknown = s.includes('=', from) ? UNKNOWN.exec(s.slice(from)) : null
      if (unknown && !names.match(s, from + unknown.index)) {
        const r = tokenize(s, from, names.plus(unknown[0], { param: 0 }), own, now), eq = r.tokens.findIndex(t => t.op === '=')
        const left = trimTokens(r.tokens.slice(0, Math.max(eq, 0))), right = trimTokens(r.tokens.slice(eq + 1))
        const has = (x: Token[]) => x.some(t => t.param !== undefined)
        // "x = 5" and "price x = 5" give a name to a number
        if (eq > 0 && left.some(isValue) && right.some(isValue) && !r.tokens.slice(eq + 1).some(t => t.op === '=') && (has(right) || (has(left) && left.length > 1))) {
          row.spans.push(...r.spans)
          const plain = [...left, ...right].every(t => !t.user)
          equations[i] = { name: unknown[0], left, right, key: plain ? angle + s.slice(from) : null }
          if (cut >= 0) row.spans.push({ start: cut, end: raw.length, kind: 'comment' })
          parsed.push([])
          return row
        }
      }
      const question = priceQuestion(s, from)
      const a = question ? null : ASSIGN.exec(s.slice(from))
      const rhs = a && tokenize(s, from + a[0].length, names, own, now)
      if (a && rhs!.tokens.some(isValue)) {
        const start = from + a[0].length - a[0].trimStart().length
        const eq = s.indexOf('=', from)
        row.spans.push({ start, end: start + a[1].length, kind: 'name' }, { start: eq, end: eq + 1, kind: 'op' }, ...rhs!.spans)
        tokens = trimTokens(rhs!.tokens)
        names.set(a[1], { line: i })
      } else {
        const r = question ?? tokenize(s, from, names, own, now)
        row.spans.push(...r.spans)
        tokens = trimTokens(r.tokens)
      }
    }
    if (cut >= 0) row.spans.push({ start: cut, end: raw.length, kind: 'comment' })
    parsed.push(tokens.some(isValue) ? tokens : [])
    row.read = readBack(tokens, s)
    row.digital = tokens.some(t => t.digital || t.into?.base || t.fn === 'hex' || t.fn === 'bin')
    return row
  })

  const state = new Uint8Array(lines.length) // 0 new, 1 running, 2 done
  /** a line that is only a date shows no result, but can be referred to */
  const dates: (Num | undefined)[] = []
  const money: Pick<Val, 'cur' | 'weak' | 'shown'>[] = []
  const lookup = (line: number): Val => {
    if (line < 0 || line >= rows.length) throw new CalcError('ref')
    if (state[line] === 1) throw new CalcError('cycle')
    run(line)
    const r = rows[line]
    if (r.error) throw new CalcError(r.error === 'cycle' ? 'cycle' : 'ref')
    if (dates[line]) return { v: dates[line], date: true }
    if (!r.value) throw new CalcError('ref')
    if (r.solution && r.solution.roots.length > 1) throw new CalcError('many')
    return { v: r.value, date: r.kind === 'date', days: r.kind === 'days', time: r.kind === 'time', ...money[line] }
  }
  const counts = (j: number, time = false) => rows[j].value !== null && rows[j].kind === (time ? 'time' : null) && !rows[j].excluded && !rows[j].intermediate && !rows[j].subtotal
  /** Plain numbers among these lines, or the times if there are no numbers. */
  const counted = (lines: number[]) => {
    const numbers = lines.filter(j => counts(j)), times = numbers.length ? [] : lines.filter(j => counts(j, true))
    return { all: (times.length ? times : numbers).map(j => rows[j].value!), time: times.length > 0 }
  }
  const add = (all: Num[]) => all.reduce((a, b) => a.add(b), new D(0))
  const range = (from: number, to: number) => {
    if (from < 0 || to >= rows.length) throw new CalcError('ref')
    const out: number[] = []
    for (let j = from; j <= to; j++) {
      if (state[j] === 1) throw new CalcError('cycle')
      run(j)
      if (rows[j].error) throw new CalcError(rows[j].error === 'cycle' ? 'cycle' : 'ref')
      out.push(j)
    }
    return counted(out)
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
        const above: number[] = []
        for (let j = i - 1; j >= 0 && !rows[j].subtotal; j--) {
          if (state[j] === 1) throw new CalcError('cycle')
          run(j)
          above.push(j)
        }
        const { all, time } = counted(above)
        row.value = add(all)
        if (time) row.kind = 'time'
      } else if (equations[i]) {
        const { name, left, right, key } = equations[i]
        // the same letters mean something else once another line changes
        const known = [...left, ...right].map(t => t.t === 'ans' ? ansFor(i)().v : t.line !== undefined ? lookup(t.line).v : t.value).join()
        const id = key === null ? null : `${key}|${known}`
        let found = id === null ? undefined : solved.get(id)
        if (!found) {
          const env = { lookup, range, ans: ansFor(i), angle, rates, active }
          const side = (tokens: Token[], v: Num) => { const x = evaluate(tokens, { ...env, calls: { n: 0 }, params: [{ v }] }); if (x.date || x.time) throw new CalcError('syntax'); return x.v }
          try { found = solve(v => side(left, v).sub(side(right, v))) } catch (e) { if (!(e instanceof CalcError)) throw e; found = e }
          if (solved.size > 200) solved.clear()
          if (id !== null) solved.set(id, found)
        }
        if (found instanceof CalcError) throw found
        row.solution = { name, ...found }
        row.value = found.roots[0]
        row.kind = 'roots'
      } else if (parsed[i].length) {
        const x = evaluate(parsed[i], { lookup, range, ans: ansFor(i), angle, rates, active, calls })
        money[i] = { cur: x.cur, weak: x.weak, shown: x.shown }
        if (x.shown) row.currency = x.cur ?? null
        row.base = x.base ?? null
        if (x.date && parsed[i].length === 1 && parsed[i][0].t === 'date') dates[i] = x.v
        else { row.value = x.v; row.kind = x.date ? 'date' : x.days ? 'days' : x.time ? 'time' : null }
      }
    } catch (e) {
      row.error = e instanceof CalcError ? e.code : 'math'
    }
    state[i] = 2
  }

  rows.forEach((_, i) => run(i))
  const { all, time } = counted(rows.map((_, i) => i))
  return { rows, total: add(all), count: all.length, time }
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

/** 9000 seconds as 2:30, with seconds only if there are any. */
export function formatTime(v: Num): string {
  const s = v.abs().toDecimalPlaces(0, D.ROUND_HALF_UP), p = (n: Num) => n.toFixed().padStart(2, '0'), left = s.mod(60)
  return (v.isNeg() && !s.isZero() ? '-' : '') + s.div(3600).floor().toFixed() + ':' + p(s.div(60).floor().mod(60)) + (left.isZero() ? '' : ':' + p(left))
}
export const inHours = (v: Num) => v.div(3600)

/** 0.8333… as 5/6, or null when no small fraction is exactly this value. */
export function asFraction(v: Num): string | null {
  if (v.isInteger() || v.abs().gte(1e6)) return null
  let x = v.abs(), [a, b, c, d] = [1, 0, 0, 1]
  for (let i = 0; i < 20; i++) {
    const n = x.floor().toNumber();
    [a, b, c, d] = [a * n + b, a, c * n + d, c]
    if (c > 1000) return null
    if (new D(a).div(c).sub(v.abs()).abs().lt('1e-28')) return `${v.isNeg() ? '-' : ''}${a}/${c}`
    x = new D(1).div(x.sub(n))
  }
  return null
}

/** 255 as 0xFF or 0b11111111. The number must be whole. */
export function formatBase(v: Num, base: number): string {
  const n = BigInt(v.toFixed(0)), digits = (n < 0n ? -n : n).toString(base).toUpperCase()
  return (n < 0n ? '-' : '') + (base === 16 ? '0x' : base === 2 ? '0b' : '') + digits
}
