// Calculation engine: turns the lines of a note into results. No DOM access.
import Decimal from 'decimal.js'
import type { Rates } from './rates'
import { namedUnit, nameFor, type Named } from './amounts'
import { cityTime } from './cities'
import { AGE, BARE, BASES, CENTS, CLOCK, CLOCK_PAIRS, CLOCK_SHORT, CURRENCIES, CURRENCY_PAIRS, DURING, EVERY, FRACTIONS, HALF_DAY, HOW_MUCH, INTO, LEFT_OVER, LISTS, MEASURE_PAIRS, MEASURES, MONTHS, NUMBERS, OF, ON, OPERATORS, PAIRS, PARTS, PER, PERCENT, PERIODS, plain, SCALES, SHORT_SCALES, SHY, SPAN, TEMPERATURES, THREE, TILL, TODAY, UNITS, UNKNOWN, WORK, type Unit } from './words'

const D = Decimal.clone({ precision: 34, maxE: 5000, minE: -5000 })
export type Num = Decimal

export type Rounding = 'half' | 'down' | 'up' | 'even'
export type Angle = 'rad' | 'deg'
export interface Format { decimals: number; rounding: Rounding; fixed: boolean; group: boolean }
export type ErrorCode = 'syntax' | 'ref' | 'cycle' | 'math' | 'many' | 'none' | 'any' | 'lost' | 'rate' | 'mixed' | 'unit'
export type SpanKind = 'num' | 'op' | 'ref' | 'name' | 'fn' | 'text' | 'comment' | 'subtotal' | 'box'
export interface Span { start: number; end: number; kind: SpanKind }
/** Saturday and Sunday; 0 is Sunday */
const WEEKEND: readonly number[] = [6, 0]
/** One price among those it can be compared with. `over`: how much more than the cheapest, 0.1 for 10%; null when it stands alone. */
export interface Deal { unit: string; cur: string | null; paid: Num; over: Num | null; group: number[] }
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
  /** currency or unit it was converted to */
  currency: string | null
  /** to be written in this base */
  base: number | null
  /** the line works with binary or hexadecimal numbers */
  digital: boolean
  /** the sum as it was understood, when it was written in words */
  read: string | null
  /** an age or the time in a city: not an amount, so never in a total */
  aside: boolean
  /** more about such a result */
  detail: string[]
  /** changes by the minute */
  live: boolean
  /** the currency it is an amount of, also when that isn't shown; `loose`: one side of a product, so perhaps something else */
  money: string | null
  loose: boolean
  /** currencies whose exchange rates were used */
  rated: string[]
  /** "3 لتر ب 12": the value is the price of one litre */
  offer: Deal | null
}
/** `time`: the note counts nothing but times, so the total is one too */
export interface Result { rows: Row[]; total: Num; count: number; time: boolean; /** currency of the total, if lines in several were converted */ currency: string | null; /** several currencies that can't be added up */ mixed: boolean; /** the currency its lines are in */ money: string | null; /** currencies whose exchange rates were used */ rated: string[] }

interface Token {
  t: 'num' | 'ref' | 'name' | 'fn' | 'ans' | 'op' | 'date' | 'time'
  start: number
  end: number
  op?: string
  value?: Num
  /** "3 weeks": what is counted, when added to a date */
  unit?: Unit
  /** "5 أيام عمل": skips the weekend */
  work?: boolean
  /** a number of days, not an amount */
  days?: boolean
  /** "30 بالساعة", "25 باليوم": what it is paid for */
  per?: 'hour' | Unit
  /** a date without a year */
  yearless?: boolean
  /** "3 hours": seconds in one of what is counted */
  clock?: number
  /** "100 USD", "3 كيلو": what the number counts */
  cur?: string
  /** "sin 90" */
  bare?: boolean
  /** hours, when paid by the hour */
  hours?: Num
  /** what "to" converts to: a currency or a base; `soft`: "300 بالدولار" may only name the currency */
  into?: { cur?: string; base?: number; soft?: boolean; clock?: number; unit?: Unit; label?: string }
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
const ALIASES: Record<string, string> = { log10: 'log', mean: 'avg', trunc: 'rdown', 'إذا': 'if', 'اذا': 'if', 'قسط': 'loan' }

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
  return s.replace(/[\u200e\u200f٠-٩۰-۹٫٬،؛٪×÷−–]/g, c => {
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
      case '−': case '–': return '-'
    }
    return ' '
  })
}

const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

type Target = { value: Num } | { line: number } | { param: number } | { user: Compiled }
class Names {
  /** which days are off, for "أيام عمل" */
  weekend: readonly number[] = WEEKEND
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
  // "3 مية", but not "15 مية"
  if (!by && NUMBERS.get(plain(m[0])) === 100 && /(?<![\d.,])[1-9]$/.test(s.slice(0, at))) return { by: 100, end: start + m[0].length }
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
    } else if (scale && !and) { if (n && !cur) total *= v; else { total += (cur || 1) * v; cur = 0 } } else if (v >= 1000) { total += cur + v; cur = 0 } else cur += v
    if (!n) shy = SHY.has(word.raw)
    last = v; end = word.end; n++
  }
  return n ? { value: total + cur, end, last, shy: shy && n === 1 } : null
}

/** Reads "نصف", "ثلاثة أرباع", "خمس" in front of a number. */
function fractionAt(s: string, at: number, names: Names): { f: [number, number]; end: number } | null {
  const word = wordAt(s, at, names)
  if (!word) return null
  const f = FRACTIONS.get(word.w)
  if (f) return { f, end: word.end }
  const next = wordAt(s, skip(s, word.end), names)
  if (THREE.has(word.w) && next?.w === 'ارباع') return { f: [3, 4], end: next.end }
  const part = PARTS.get(word.w)
  return part && (/^\s*\d/.test(s.slice(word.end)) || (next?.w.startsWith('ال') && NUMBERS.has(next.w.slice(2)))) ? { f: [1, part], end: word.end } : null
}
/** "ونصف" and "إلا ربع" behind a number: 5 ونصف, مليون إلا ربع */
function andFraction(s: string, at: number, names: Names): { by: Num; end: number } | null {
  const from = skip(s, at), word = wordAt(s, from, names), less = word?.w === 'الا'
  if (!word || (!less && word.w[0] !== 'و')) return null
  const x = fractionAt(s, skip(s, less ? word.end : from + 1), names)
  return x && !/^\s*\d/.test(s.slice(x.end)) ? { by: new D(x.f[0]).div(x.f[1]).mul(less ? -1 : 1), end: x.end } : null
}

/** "and a half" is half of the last large unit: half a million, but only 0.5 after 25 */
const unitOf = (last: number) => [1e9, 1e6, 1e3, 100].find(u => last >= u) ?? 1

interface Part { n: Num; unit: Unit }
/** Reads "سنتين", "3 months", "سنة و6 أشهر". `value` is the number if one was written. */
function spanAt(s: string, at: number, names: Names): { parts: Part[]; value: Num | null; end: number } | null {
  const parts: Part[] = []
  let end = at, value: Num | null = null
  for (;;) {
    let from = skip(s, end), sign = 1
    if (parts.length) {
      const link = /^(?:و\s*|(ناقص|إلا|الا|-)\s+)/.exec(s.slice(from))
      if (!link) break
      if (link[1]) sign = -1
      from += link[0].length
    }
    const m = exec(NUM_GROUPED, s, from) ?? exec(NUM, s, from), part = m ? null : fractionAt(s, from, names), said = m || part ? null : numberAt(s, from, names)
    let n = m ? number(m[0]) : part ? new D(part.f[0]).div(part.f[1]) : said ? new D(said.value) : null
    const unitFrom = m ? from + m[0].length : part ? part.end : said ? said.end : from
    const half = n && andFraction(s, unitFrom, names)
    if (n && half) n = n.add(half.by)
    const word = wordAt(s, skip(s, half ? half.end : unitFrom), names)
    if (!word) break
    const bare = word.w.startsWith('ال') ? word.w.slice(2) : word.w
    const pair = n ? undefined : PAIRS.get(bare), unit = UNITS.get(bare) ?? pair
    if (!unit) break
    const more = half ? null : andFraction(s, word.end, names)
    parts.push({ n: (n ?? new D(pair ? 2 : 1)).add(more?.by ?? 0).mul(sign), unit })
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
  if (sign && !/\p{L}/u.test(s[at]) && !/^\$\d/.test(s.slice(at))) return { cur: sign, end: at + 1 }
  const one = wordAt(s, at, names)
  if (!one) return null
  const bare = (w: string) => w.startsWith('ال') ? w.slice(2) : w
  const two = wordAt(s, skip(s, one.end), names), pair = two && CURRENCY_PAIRS.get(bare(one.w) + '+' + bare(two.w))
  if (pair) return { cur: pair, end: two!.end }
  const code = any ? one.raw.toUpperCase() : one.raw
  const cur = CURRENCIES.get(bare(one.w)) ?? (/^[A-Z]{3}$/.test(code) && CODE.has(code) ? code : undefined)
  return cur ? { cur, end: one.end } : null
}
const w0 = (raw: string) => raw.replace(/^ال/, '')
/** The currency or measure behind a number: "دولار", "كيلو" */
function countedAt(s: string, at: number, names: Names): { cur: string; end: number } | null {
  const word = wordAt(s, at, names)
  if (word && MEASURES.has(word.w)) return { cur: word.w, end: word.end }
  if (word && CENTS.has(word.w)) return { cur: 'USC', end: word.end }
  if (word && TEMPERATURES.has(word.w)) return { cur: TEMPERATURES.get(word.w)!, end: word.end }
  return currencyAt(s, at, names)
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
  if (!cur && to) {
    const w = to.w.replace(/^ال/, ''), clock = CLOCK.get(w), unit = UNITS.get(w), degree = TEMPERATURES.get(w)
    if (degree) return { into: { cur: degree }, end: to.end }
    if (clock) return { into: { clock, label: w0(to.raw) }, end: to.end }
    if (unit) return { into: { unit, label: w0(to.raw) }, end: to.end }
    if (MEASURES.has(w)) return { into: { cur: w }, end: to.end }
    // six countries have a dinar
    if (w === 'دينار') return { into: { cur: '?' }, end: to.end }
  }
  return cur && { into: { cur: cur.cur, soft: joined || word.w === 'in' }, end: cur.end }
}
/** Reads "3 نيسان", "12 كانون الأول 2026", "April 3, 2026". Without a year it is in this one. */
function namedDate(s: string, at: number, now: number, names: Names): { day: number | null; end: number; yearless: boolean } | null {
  if (/[\p{L}\p{N}.,/$]$/u.test(s.slice(0, at))) return null
  const month = (at: number) => {
    const one = wordAt(s, at, names)
    if (!one) return null
    const next = wordAt(s, skip(s, one.end), names), both = next && MONTHS.get(plain(one.w + '_' + next.w))
    const n = both ?? MONTHS.get(one.w)
    return n ? { n, end: both ? next!.end : one.end } : null
  }
  let d: number, m: { n: number; end: number } | null, end: number
  const first = exec(/(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+|من\s+)?/iuy, s, at)
  if (first) {
    m = month(at + first[0].length)
    if (!m) return null
    d = Number(first[1]); end = m.end
  } else {
    // "نيسان 300" is more likely the bill for April; "April 3" is a date
    m = /^[a-z]/i.test(s.slice(at)) ? month(at) : null
    const day = m && exec(/\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?![\p{L}\d]|[.,:]\d|\s*[*/%$€^])/iuy, s, m.end)
    if (!day || currencyAt(s, skip(s, m!.end + day[0].length), names)) return null
    d = Number(day[1]); end = m!.end + day[0].length
  }
  if (d < 1 || d > 31) return null
  const year = exec(/\s*,?\s*(?:(?:سنة|عام)\s+)?((?:19|20)\d\d)(?![\p{L}\d]|[.,:]\d|\s*[*/%$€^])/uy, s, end), dated = year && !currencyAt(s, skip(s, end + year[0].length), names)
  return { day: dayNumber(dated ? Number(year[1]) : makeDate(now).getUTCFullYear(), m!.n, d), end: dated ? end + year[0].length : end, yearless: !dated }
}
/** The same day a year later or earlier, for dates written without a year */
const yearOn = (day: number, by: number) => shiftDate(new D(day), new D(by), 'year').toNumber()
const isWeekend = (day: number, weekend: readonly number[]) => weekend.includes(((day + 4) % 7 + 7) % 7)
/** Working days from one date to another, both included */
function workdays(from: number, to: number, weekend: readonly number[]): number {
  const days = to - from + 1, rest = days % 7
  let n = (days - rest) / 7 * (7 - weekend.length)
  for (let k = 0; k < rest; k++) if (!isWeekend(to - k, weekend)) n++
  return n
}
function shiftWork(date: Num, by: Num, weekend: readonly number[]): Num {
  if (!by.isInteger() || by.abs().gt(1e5)) throw new CalcError('math')
  let day = date.toNumber(), left = by.abs().toNumber()
  const step = by.isNeg() ? -1 : 1
  while (left > 0) { day += step; if (!isWeekend(day, weekend)) left-- }
  return shiftDate(new D(day), new D(0))
}
/** Reads 22/12/2026, 22-12-2026, 2026-12-22. `day` is null for one that doesn't exist. `typed`: in a sum, where "/" also divides. */
function dateAt(s: string, at: number, now: number, names: Names, typed = false): { day: number | null; end: number; yearless?: boolean } | null {
  const of = (d: string, m: string, y: string, length: number) => ({ day: dayNumber(Number(y), Number(m), Number(d)), end: at + length })
  let m = exec(DATE, s, at) ?? exec(/(?<![\d.])(\d{1,2})-(\d{1,2})-(\d{4})(?![\d-])/y, s, at)
  if (m) return of(m[1], m[2], m[3], m[0].length)
  if ((m = exec(/(?<![\d.])((?:19|20)\d\d)[-/](\d{1,2})[-/](\d{1,2})(?!\d)/y, s, at))) return of(m[3], m[2], m[1], m[0].length)
  // the "/" key puts spaces around itself
  if ((m = exec(/(?<![\d./]\s*)(\d{1,2}) *\/ *(\d{1,2}) *\/ *((?:19|20)\d\d)(?=\s*[-+]\s*[^\s])(?!\d)/y, s, at)) && dayNumber(Number(m[3]), Number(m[2]), Number(m[1])) !== null) return of(m[1], m[2], m[3], m[0].length)
  if ((m = exec(/(?<![\d./])(\d{1,2})\/(\d{1,2})\/(\d\d)(?=\s*[-+]\s*\d*\s*(?:يوم|أيام|شهر|أشهر|شهور|أسبوع|أسابيع|سنة|سنين|سنوات|day|week|month|year))/y, s, at))) return of(m[1], m[2], '20' + m[3], m[0].length)
  const named = namedDate(s, at, now, names)
  if (named || typed) return named
  const word = wordAt(s, at, names), away = word && TODAY.get(word.w)
  return word && away !== undefined ? { day: now + away!, end: word.end } : null
}
/** Half a year is 6 months, half a month 15 days; null when no whole number of anything fits. */
function wholeParts(parts: Part[]): Part[] | null {
  const out: Part[] = []
  for (const { n, unit } of parts) {
    const whole = n.trunc(), rest = n.sub(whole), [size, smaller] = unit === 'year' ? [12, 'month' as const] : unit === 'month' ? [30, 'day' as const] : unit === 'week' ? [7, 'day' as const] : [1, 'day' as const]
    if (!whole.isZero()) out.push({ n: whole, unit })
    if (!rest.isZero()) { const x = tidy(rest.mul(size)); if (!x.isInteger()) return null; out.push({ n: x, unit: smaller }) }
  }
  return out.length ? out : null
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
  const pay: Pay = { every: null, second: null, hourly: false, asked: false, left: false }
  const add = (t: Omit<Token, 'start' | 'end' | 'gap'>, end: number, kind: SpanKind) => {
    tokens.push({ ...t, start: i, end, gap })
    spans.push({ start: i, end, kind })
    gap = false
    i = end
  }
  const text = (end: number) => { spans.push({ start: i, end, kind: 'text' }); gap = true; i = end }
  /** The word behind a number, and "ونص" behind that: "3 كيلو ونص" */
  const noun = (end: number) => {
    const last = tokens.at(-1), half = last?.t === 'num' && !gap && !last.span && !last.frac ? andFraction(s, end, names) : null
    text(end)
    if (!half || MEASURES.has(wordAt(s, skip(s, half.end), names)?.w ?? '')) return
    last!.value = last!.value!.add(half.by)
    i = skip(s, i)
    spans.push({ start: i, end: half.end, kind: 'num' }); i = half.end
  }
  /** Tokens that stand for a phrase; they all belong to the same stretch of text. */
  const phrase = (list: Omit<Token, 'start' | 'end' | 'gap'>[], end: number) => {
    for (const t of list) { tokens.push({ ...t, start: i, end, gap }); gap = false }
    spans.push({ start: i, end, kind: 'op' })
    i = end
  }
  /** "5 أيام عمل من 24/12/2026", "45 days after April 3" */
  const fromDate = () => {
    const count = tokens.at(-1)!, m = /^\s*(?:من|بعد|from|after)\s+/i.exec(s.slice(i)), date = m && tokens.length === 1 ? dateAt(s, i + m[0].length, now, names) : null
    if (!date) return
    tokens.pop(); gap = false
    phrase([{ t: 'date', value: new D(date.day ?? NaN) }, sym('+'), { t: 'num', value: count.value, unit: count.unit, work: count.work }], date.end)
  }
  const sym = (op: string) => ({ t: 'op' as const, op, said: true })
  const setEvery = (p: Part) => { if (!every) every = pay.every = p; else if (p.unit !== every.unit) pay.second ??= p }
  /** The days between two dates; without a year the second one comes after the first */
  type Piece = Omit<Token, 'start' | 'end' | 'gap'>
  const inOrder = (a: Piece, b: Piece): [Piece, Piece] => {
    if (!b.value!.lt(a.value!)) return [a, b]
    if (b.yearless) return [a, { ...b, value: new D(yearOn(b.value!.toNumber(), 1)) }]
    return [b, a]
  }
  const apart = (a: Piece, b: Piece): Piece[] => { const [x, y] = inOrder(a, b); return [y, sym('-'), x] }
  /** a plain number or a "$1" */
  const item = (at: number): { token: Omit<Token, 'start' | 'end' | 'gap'>; end: number } | null => {
    const ref = exec(REF, s, at)
    if (ref) return { token: { t: 'ref', line: Number(ref[1]) - 1 }, end: at + ref[0].length }
    const date = dateAt(s, at, now, names)
    if (date) return { token: { t: 'date', value: new D(date.day ?? NaN), yearless: date.yearless }, end: date.end }
    const m = exec(NUM_GROUPED, s, at) ?? exec(NUM, s, at)
    if (!m) return null
    const scale = scaleAt(s, at + m[0].length, names)
    return { token: { t: 'num', value: number(m[0]).mul(scale?.by ?? 1) }, end: scale?.end ?? at + m[0].length }
  }

  while (i < s.length) {
    let m: RegExpExecArray | null
    if ((m = exec(SPACE, s, i))) { i += m[0].length; continue }
    const sum = tokens.at(-1)?.op, found = dateAt(s, i, now, names, true)
    // In "(5376 - 200) / 2 / 3 april" the month is a label; "45 days + 3 April" is a date
    const label = found?.yearless && sum && (/^[*/^%]$/.test(sum) || /^[-+]$/.test(sum) && !tokens.some(x => x.t === 'date' || x.unit))
    const date = label ? null : found
    if (date) {
      const lastWord = /(?:^|\s)(?:إلى|الى|حتى|لحد|لغاية|to|until|till)\s+$/i.test(s.slice(0, i)), start = tokens.at(-1)
      // "من 3 نيسان إلى 12 حزيران"
      if (lastWord && tokens.length === 1 && start?.t === 'date' && !start.today && /^\s*(?:كم\s+يوم\S*)?[\s?؟.]*$/.test(s.slice(date.end))) {
        const b = { t: 'date' as const, value: new D(date.day ?? NaN), yearless: date.yearless }
        tokens.pop(); gap = false
        phrase(apart(start, b), date.end); continue
      }
      add({ t: 'date', value: new D(date.day ?? NaN), yearless: date.yearless }, date.end, 'num'); continue
    }
    // "22/12/2026 + سنة وشهرين"
    const sign = tokens.at(-1), base = tokens.at(-2)
    if (base?.t === 'date' && !gap && (sign?.op === '+' || sign?.op === '-')) {
      const span = spanAt(s, i, names), days = span && wholeParts(span.parts)
      if (days && (days.length > 1 || !days[0].n.eq(span.value ?? days[0].n))) {
        const list = days.flatMap(({ n, unit }, k) => [...(k ? [{ t: 'op' as const, op: sign.op }] : []), { t: 'num' as const, value: n, unit }])
        phrase(list, span.end); spans.at(-1)!.kind = 'num'; continue
      }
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
    // "9 am"
    if ((m = exec(/(\d{1,2})\s*(am|pm)(?![\p{L}\d])/iuy, s, i)) && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
      const seconds = new D((Number(m[1]) % 12 + (/p/i.test(m[2]) ? 12 : 0)) * 3600)
      const last = tokens.at(-1), start = tokens.at(-2)
      add({ t: 'time', value: seconds }, i + m[0].length, 'num')
      if (last?.op === 'till' && start?.t === 'time') { tokens.splice(-2); start.value = seconds.sub(start.value!).add(86400).mod(86400); start.end = i }
      continue
    }
    if (tokens.at(-1)?.op === 'till') { tokens.pop(); spans.at(-1)!.kind = 'text'; gap = true }
    const clock = clockAt(s, i, names)
    if (clock) { add({ t: 'time', value: clock.value }, clock.end, 'num'); continue }
    if ((m = exec(/0[xb][\p{L}\p{N}]+/iuy, s, i)) && !exec(DIGITAL, s, i)) { add({ t: 'op', op: 'bad' }, i + m[0].length, 'op'); continue }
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
      if (part && !MEASURES.has(wordAt(s, skip(s, part.end), names)?.w ?? '') || (part && size === 1)) { value = value.add(part!.by.mul(size)); end = part!.end }
      add({ t: 'num', value }, end, 'num')
      continue
    }
    if ((m = exec(REF, s, i))) { add({ t: 'ref', line: Number(m[1]) - 1 }, i + m[0].length, 'ref'); continue }
    const mine = own.match(s, i)
    if (mine && /^\s*\(/.test(s.slice(mine.end))) { add({ t: 'fn', ...mine.target }, mine.end, 'fn'); continue }
    // "half of 80", also where Half is a constant
    if ((m = exec(/(?:an?\s+)?(half|third|quarter|two\s+thirds|three\s+quarters)\s+of\s+(?=[\d$(.])/iuy, s, i))) {
      const [top, bottom] = ({ h: [1, 2], q: [1, 4] } as Record<string, number[]>)[m[1][0].toLowerCase()] ?? (/^two/i.test(m[1]) ? [2, 3] : /^three/i.test(m[1]) ? [3, 4] : [1, 3])
      phrase([{ t: 'num', value: new D(top).div(bottom) }, sym('*')], i + m[0].length); continue
    }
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
        // "2 * 5 hole diameter in mm" says what the number is
        if (to && gap && bare === 'in' && to.into.cur && isMeasure(to.into.cur) && !tokens.some(x => x.cur || x.unit || x.t === 'ref') && !s.slice(last!.end, i).split(/\s+/).some(x => /^in$/i.test(x) || x && namedUnit([x]))) { text(to.end); continue }
        if (to) { add({ t: 'op', op: 'to', into: to.into }, to.end, 'op'); continue }
      }
      const money = !!last && !gap && !last.unit && !last.clock && !last.cur && (last.t === 'num' || last.t === 'ref' || last.t === 'name' || last.op === ')') && countedAt(s, i, names)
      if (money && !(money.cur === 'USC' && tokens.at(-2)?.said && tokens.at(-2)?.op === '+')) { last!.cur = money.cur; last!.shy = false; noun(money.end); continue }
      if (TILL.has(bare) && last?.t === 'time' && !gap) { add({ t: 'op', op: 'till' }, end, 'op'); continue }
      const clock = CLOCK.get(bare)
      if (clock && last && !gap && !last.unit && !last.clock && !/^\s*\(/.test(s.slice(end)) && (last.t === 'num' || last.t === 'ref' || last.t === 'name')) { last.clock = clock; last.end = end; last.shy = false; noun(end); continue }
      // ---- everyday phrases ----
      const here = s.slice(i), rest = s.slice(end), value = !!last && (isValue(last) || last.op === ')' || last.op === '%'), direct = value && !gap
      const digits = /^\s*[\d$(]/.test(rest)
      if (HOW_MUCH.has(bare)) {
        pay.asked = true
        // "100 دولار كم ليرة"
        const to = last?.cur && !isMeasure(last.cur) ? currencyAt(s, skip(s, end), names) : null
        if (to) { add({ t: 'op', op: 'to', into: { cur: to.cur } }, to.end, 'op'); continue }
      }
      if (LEFT_OVER.has(bare) && (pay.asked || /^\s*[?؟]?\s*$/.test(rest))) pay.left = true
      if (bare === 'بالساعه' || bare === 'للساعه' || bare === 'hourly') { pay.hourly = true; if (last?.t === 'num' && !s.slice(last.end, i).replace(/[\p{L}$€£\s]/gu, '')) last.per = 'hour'; text(end); continue }
      if (DURING.has(bare)) {
        const from = skip(s, end), long = clockAt(s, from, names), n = long ? null : exec(NUM, s, from) ?? null, said = n || long ? null : numberAt(s, from, names)
        const unit = long ? null : wordAt(s, skip(s, n ? from + n[0].length : said ? said.end : from), names), size = unit && (CLOCK.get(unit.w) ?? (n ? undefined : CLOCK_PAIRS.get(unit.w)))
        const seconds = long ? long.value : size ? (n ? number(n[0]) : new D(said ? said.value : CLOCK.has(unit!.w) ? 1 : 2)).mul(size) : null
        if (seconds && pay.hourly) { add({ t: 'num', value: tidy(seconds.div(3600)), said: true, hours: tidy(seconds.div(3600)) }, long?.end ?? unit!.end, 'num'); continue }
      }
      const list = LISTS.get(bare)
      if (list && (!last || last.op) && /^\s*[\d$]/.test(rest)) {
        const items: Omit<Token, 'start' | 'end' | 'gap'>[] = []
        let at = skip(s, end), stop = end
        for (let x; (x = item(at));) { items.push(x.token); stop = x.end; at = stop + /^\s*(?:و|and|,)?\s*/.exec(s.slice(stop))![0].length }
        if (items.length > 1) { phrase([{ t: 'fn', fn: list }, sym('('), ...items.flatMap((x, k) => k ? [sym(','), x] : [x]), sym(')')], stop); continue }
      }
      // "الفرق بين 500 و 350", "كم يوم بين 1/1/2026 و 22/12/2026"
      const between = /^(?:ال)?فرق\s+بين\s+/.exec(here) ?? /^(?:يوم|يوما|أيام|days?)\s+(?:(?:عمل|شغل|دوام)\s+)?(?:بين|between)\s+/iu.exec(here) ?? /^(?:workdays?|weekdays|(?:business|working)\s+days?)\s+between\s+/i.exec(here)
      if (between) {
        const a = item(i + between[0].length), b = a && item(a.end + (/^\s*(?:و|and\s)\s*/i.exec(s.slice(a.end))?.[0].length ?? 0))
        if (b && a.token.t === b.token.t && a.token.t === 'date') {
          const [x, y] = inOrder(a.token, b.token)
          if (/عمل|شغل|دوام|week|work|business/i.test(between[0]) && x.value!.isFinite() && y.value!.isFinite()) phrase([{ t: 'num', value: new D(workdays(x.value!.toNumber(), y.value!.toNumber(), names.weekend)), days: true }], b.end)
          else phrase([y, sym('-'), x], b.end)
          continue
        }
        if (b && a.token.t !== 'date' && b.token.t !== 'date') { phrase([{ t: 'fn', fn: 'abs' }, sym('('), a.token, sym('-'), b.token, sym(')')], b.end); continue }
      }
      // "كم يوم حتى 1/1/2027", "كم باقي لـ 3 نيسان", "كم يوم مضى منذ 5 أيار"
      const wait = !last && (/^(?:(?:يوم|يوما|أيام)\s+(?:(?:باقي|بقي|ضايل)\s+)?(?:حتى|إلى|الى|لحد|ل(?:ـ)?)|(?:باقي|بقي|ضايل)\s+(?:(?:يوم|أيام)\s+)?(?:حتى|إلى|الى|لحد|ل(?:ـ)?)|days?\s+(?:until|till|to))\s*(?=[\d\p{L}])/iu.exec(here) ?? (/^(?:(?:يوم|يوما|أيام)\s+(?:(?:مضى|مرّ?|صار)\s+)?(?:منذ|من)|days?\s+since)\s+/iu.exec(here)))
      if (wait) {
        const to = dateAt(s, i + wait[0].length, now, names), since = /(?:منذ|من|since)\s+$/i.test(wait[0])
        if (to && to.day !== null && (pay.asked || /^d/i.test(here))) {
          const day = to.yearless && (since ? to.day > now : to.day < now) ? yearOn(to.day, since ? -1 : 1) : to.day
          const a: Piece = { t: 'date', value: new D(day) }, b: Piece = { t: 'date', value: new D(now) }
          phrase(since ? [b, sym('-'), a] : [a, sym('-'), b], to.end); continue
        }
      }
      // "بعد 45 يوم من 22/12/2026", "5 أيام عمل من 24/12/2026"
      if ((bare === 'بعد' || bare === 'قبل') && !last) {
        const span = spanAt(s, end, names), of = span && wordAt(s, skip(s, span.end), names), date = of && OF.has(of.w) ? dateAt(s, skip(s, of.end), now, names) : null, parts = span && wholeParts(span.parts)
        if (date && parts) { phrase([{ t: 'date', value: new D(date.day ?? NaN) }, ...parts.flatMap(({ n, unit }) => [sym(bare === 'بعد' ? '+' : '-'), { t: 'num' as const, value: n, unit }])], date.end); continue }
      }
      const rooted = /^(?:ال)?جذر(?:\s+(?:ال)?(تربيعي|تكعيبي))?\s+(?:ل\S*\s+|ل(?=\d))?(?=[\d(])/.exec(here)
      if (rooted) { add({ t: 'fn', fn: rooted[1] === 'تكعيبي' ? 'cbrt' : 'sqrt', bare: true }, i + rooted[0].length, 'fn'); continue }
      if (!value && digits && bare === 'ضعف') { phrase([{ t: 'num', value: new D(2), said: true }, sym('*')], end); continue }
      if (!value && digits && (bare === 'سالب' || bare === 'ناقص' || bare === 'minus')) { add({ t: 'op', op: '-' }, end, 'op'); continue }
      if (!last && !gap && (bare === 'مربع' || bare === 'مكعب')) {
        const x = item(skip(s, end))
        if (x) { phrase([x.token, sym('^'), { t: 'num', value: new D(bare === 'مربع' ? 2 : 3) }], x.end); continue }
      }
      if (direct && (bare === 'تربيع' || bare === 'تكعيب')) { phrase([sym('^'), { t: 'num', value: new D(bare === 'تربيع' ? 2 : 3) }], end); continue }
      if (!last && (bare === 'اطرح' || bare === 'اضرب')) {
        const a = item(skip(s, end)), link = a && wordAt(s, skip(s, a.end), names), b = link && (bare === 'اطرح' ? OF.has(link.w) : link.w === 'في' || link.w === 'ب') ? item(skip(s, link.end)) : null
        if (a && b) { phrase(bare === 'اطرح' ? [b.token, sym('-'), a.token] : [a.token, sym('*'), b.token], b.end); continue }
      }
      if (bare === 'نسبه') {
        const a = item(skip(s, end)), of = a && wordAt(s, skip(s, a.end), names), b = of && OF.has(of.w) ? item(skip(s, of.end)) : null
        if (a && b) { phrase([a.token, sym('pct'), b.token], b.end); continue }
      }
      const share = direct && /^as\s*%\s*of\s+/i.exec(here)
      if (share) { add({ t: 'op', op: 'pct' }, i + share[0].length, 'op'); continue }
      // "50 بعد خصم 20%", "50 مع ضريبة 11%"
      const change = value && /^(?:(?:بعد|مع|وبعد|ومع|with|plus|less)\s+)?(?:ال)?(?:(خصم|حسم|تخفيض|تنزيل|discount)|ضريبة|زيادة|خدمة|عمولة|ربح|tax|tip)\s+(?=\d+(?:\.\d+)?\s*%)/iu.exec(here)
      if (change && !/(?:^|\s)(?:بدون|بلا|دون|قبل|without|before)\s*$/.test(s.slice(0, i)) && !/^(?:قبل|بدون|بلا)/.test(here)) { add({ t: 'op', op: change[1] ? '-' : '+' }, i + change[0].length, 'op'); continue }
      // 11% or 11? 50% or 50? Better no answer than a wrong one
      if (!value && /^(?:خصم|حسم|ضريبة|عمولة|فائدة)\s+[\d.,]+\s+(?:على|من)\s+[\d$]/.test(here)) { add({ t: 'op', op: 'bad' }, end, 'op'); continue }
      if (direct && /^\s*\d/.test(rest) && (bare === 'الا' || (bare === 'بين' && !/^\s*[\d.,]+\s*و/.test(rest)))) { add({ t: 'op', op: bare === 'بين' ? '/' : '-', said: true }, end, 'op'); continue }
      // "8:30 إلى 17:15 ناقص ساعة", "ساعتين + 15 دقيقة", "نص ساعة"
      const quarter = fractionAt(s, i, names), hour = quarter ? wordAt(s, skip(s, quarter.end), names) : { w: bare, end }
      const long = hour && (CLOCK.get(hour.w) ?? (quarter ? undefined : CLOCK_PAIRS.get(hour.w)))
      if (long && !/^[a-z]/.test(hour.w)) {
        const before = last && !gap && (last.op === '+' || last.op === '-') && tokens.at(-2), after = /^\s*(?:[-+]|زائد|ناقص)\s*/.exec(s.slice(hour.end))
        const near = after && hour.end + after[0].length, ahead = near && (timeAt(s, near, names) ?? clockAt(s, near, names) ?? (() => { const n = exec(NUM, s, near), w = wordAt(s, skip(s, n ? near + n[0].length : near), names); return w && (CLOCK.has(w.w) || (!n && CLOCK_PAIRS.has(w.w))) })())
        if ((before && (before.t === 'time' || before.clock || before.op === ')')) || (!value && (ahead || (CLOCK_PAIRS.has(hour.w) && /^\s*[*/]\s*[\d$]/.test(s.slice(hour.end)))))) {
          add({ t: 'num', value: quarter ? new D(quarter.f[0]).div(quarter.f[1]) : new D(CLOCK.has(hour.w) ? 1 : 2), clock: long }, hour.end, 'num'); continue
        }
      }
      const pair = MEASURE_PAIRS.get(bare)
      if (pair) { add({ t: 'num', value: new D(2), said: true, shy: true, cur: pair }, end, 'num'); continue }
      if (BARE.has(ALIASES[w] ?? w) && /^\s*[\d$π]/.test(rest)) { add({ t: 'fn', fn: ALIASES[w] ?? w, bare: true }, end, 'fn'); continue }
      if (direct && (w === 'deg' || w === 'degrees' || bare === 'درجه') && (parens.at(-1) || tokens.at(-2)?.bare)) { add({ t: 'op', op: '°' }, end, 'op'); continue }
      // Euler's number, only as part of a sum: "e^2", "3 * e"
      if (m[0] === 'e' && !gap && (/^\s*[\^*/+\-)]/.test(s.slice(end)) || (last?.op && '+-*/^('.includes(last.op)))) { add({ t: 'name', value: E }, end, 'name'); continue }
      const next = wordAt(s, skip(s, end), names), arithmetic = !!last?.op && '+-*/^'.includes(last.op)
      // "كل شهر", "شهريا", "في الشهر"
      const often = EVERY.has(bare) ? spanAt(s, end, names) : null, adverb = PERIODS.get(bare)
      const within = bare === 'في' && next?.w.startsWith('ال') ? UNITS.get(next.w.slice(2)) : undefined
      if (often && (bare !== 'a' || !often.value) && !often.parts[0].n.isZero()) { setEvery(often.parts[0]); text(often.end); continue }
      if (adverb || within) { setEvery({ n: new D(1), unit: (adverb ?? within)! }); if (last?.t === 'num' && !s.slice(last.end, i).replace(/[\p{L}$€£\s]/gu, '')) last.per = adverb ?? within!; text(within ? next!.end : end); continue }
      // "على مدى سنتين", "لمدة 3 أشهر", "لسنتين"
      if (!arithmetic) {
        const soft = bare[0] === 'ل' && (PAIRS.has(bare.slice(1)) || UNITS.has(bare.slice(1)))
        const at = bare === ON && next && SPAN.has(next.w) ? next.end : bare === ON && every ? end : DURING.has(bare) ? end : soft ? i + 1 : -1
        const during = at < 0 ? null : spanAt(s, at, names)
        if (during) { add({ t: 'num', value: during.value ?? new D(1), said: true, span: { ...during, soft } }, during.end, 'num'); continue }
      }
      if (PERCENT.has(bare) && last && !gap && isValue(last)) { add({ t: 'op', op: '%', said: true }, end, 'op'); continue }
      if (CENTS.has(bare) && last?.value && !gap && tokens.at(-2)?.said && tokens.at(-2)?.op === '+') { last.value = last.value.div(100); text(end); continue }
      if (TODAY.has(bare) && (TODAY.get(bare) === 0 || last?.op || /^\s*[-+]/.test(rest) || /^\s*(?:زائد|ناقص)\s/.test(rest))) { add({ t: 'date', value: new D(now + TODAY.get(bare)!), today: true }, end, 'num'); continue }
      // "15% of 490"
      if ((OF.has(bare) || bare === ON) && last?.op === '%' && !gap) { add({ t: 'op', op: 'of' }, end, 'op'); continue }
      if (last?.t === 'num' && !gap && !last.unit && !last.cur) {
        const work = /^(?:workdays?|weekdays?|(?:business|working)\s+days?)(?!\p{L})/iu.exec(here)
        if (work) { last.unit = 'day'; last.work = true; last.end = i + work[0].length; text(last.end); fromDate(); continue }
      }
      // "30 hours at 20"
      if (bare === 'at' && last && (last.clock || last.unit) && /^\s*\$?\d+(?:\.\d+)?(?!\s*(?:am|pm)|[\d:])/i.test(rest)) { gap = false; add({ t: 'op', op: '*' }, end, 'op'); continue }
      if (unit && last && !gap && !last.unit && (last.t === 'num' || last.t === 'ref' || last.t === 'name')) { last.unit = unit; last.end = end; last.shy = false; noun(end); if (!WORK.has(wordAt(s, skip(s, i), names)?.w ?? '')) fromDate(); continue }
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
      if (WORK.has(bare) && last?.unit === 'day' && !s.slice(last.end, i).trim()) { last.work = true; text(end); fromDate(); continue }
      const op = bare === ON ? '/' : OPERATORS.get(bare)
      if (op) { add({ t: 'op', op, said: true, near: bare === ON }, end, 'op'); continue }
      const part = fractionAt(s, i, names)
      if (part) {
        const { f } = part, word = wordAt(s, skip(s, part.end), names)
        if (word && MEASURES.has(word.w) && /^\s*[-+*/]/.test(s.slice(word.end))) { add({ t: 'num', value: new D(f[0]).div(f[1]), said: true, cur: word.w }, word.end, 'num'); continue }
        const of = word && OF.has(word.w) ? word.end : part.end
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
      // "خبز 5000 ولبنة 20000"
      if (value && bare[0] === 'و' && /^و\p{L}[\p{L}\p{M}]+\s+[\d$]/u.test(here) && !andFraction(s, i, names) && !known) { add({ t: 'op', op: '+', said: true }, i + 1, 'op'); continue }
      if (bare[0] === 'و' && (/^و\s*[\d$]/.test(s.slice(i)) || numberAt(s, skip(s, i + 1), names))) { add({ t: 'op', op: '+', said: true }, i + 1, 'op'); continue }
      noun(end); continue
    }
    const c = s[i]
    // "$30/hour", "25 / يوم"
    if (c === '/' && before && (isValue(before) || before.op === ')') && (m = exec(/\/\s*(?:ال)?(\p{L}+)(?![\p{L}\p{N}(])/uy, s, i))) {
      const w = plain(m[1]), unit = UNITS.get(w)
      if (CLOCK.get(w) === 3600) { pay.hourly = true; if (before.t === 'num') before.per = 'hour'; text(i + m[0].length); continue }
      if (unit) { setEvery({ n: new D(1), unit }); if (before.t === 'num') before.per = unit; text(i + m[0].length); continue }
    }
    if (c === '∛') { add({ t: 'fn', fn: 'cbrt', bare: true }, i + 1, 'fn'); continue }
    if (c === '*' && s[i + 1] === '*') { add({ t: 'op', op: '^' }, i + 2, 'op'); continue }
    // "%10 من 200"
    if (c === '%' && (m = exec(/%\s*(\d+(?:\.\d+)?)/y, s, i)) && !(before && !gap && (isValue(before) || before.op === ')'))) { phrase([{ t: 'num', value: new D(m[1]) }, { t: 'op', op: '%' }], i + m[0].length); continue }
    if (c === '√') { add({ t: 'fn', fn: 'sqrt' }, i + 1, 'fn'); continue }
    if (touching || (before && !gap && (isValue(before) || before.op === ')'))) {
      const money = /[€£¥$]/.test(c) && !before!.cur && currencyAt(s, i, names)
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
    if (t.op !== 'to' || !tokens[k + 1] || tokens[k + 1].op === '=' || tokens[k + 1].op === ')') return true
    // "100 دولار إلى ليرة + 10%": what is before it is converted first
    if (tokens[k + 1].op && isSum(tokens[k + 1].op!)) return true
    spans.find(x => x.start === t.start)!.kind = 'text'
    tokens[k + 1].gap = true
    return false
  })
  for (let k = 0; k < done.length; k++) if (done[k].op === 'to' && done[k + 1]?.op && isSum(done[k + 1].op!)) {
    let start = k, depth = 0
    while (start > 0 && !(depth === 0 && (done[start - 1].op === '=' || done[start - 1].op === '(' || done[start - 1].op === ','))) { start--; depth += done[start].op === ')' ? 1 : done[start].op === '(' ? -1 : 0 }
    const at = { start: done[k].start, end: done[k].start, gap: false }
    done.splice(k + 1, 0, { t: 'op', op: ')', ...at }); done.splice(start, 0, { t: 'op', op: '(', ...at, start: done[start].start, end: done[start].start })
    k += 2
  }
  return settleWords(settleSaid(done, spans, pay), spans)
}

interface Pay { every: Part | null; second: Part | null; hourly: boolean; /** "كم" */ asked: boolean; /** "كم باقي" */ left: boolean }
const isSum = (op: string) => ['+', '-', '*', '/', '^', 'mod'].includes(op)
const NO_NAMES = new Names()
/**
 * "كيلو الخس ب2000، نصف كيلو بقديش؟" is 2000 × 0.5. Needs the question word, one price and two amounts of the same thing;
 * anything else is read as an ordinary line.
 */
function priceQuestion(s: string, from: number): { tokens: Token[]; spans: Span[] } | null {
  interface Amount { n: Num; of: string; size: number; at: number }
  const amounts: Amount[] = [], spans: Span[] = []
  let price: { v: Num; at: number; end: number; cur?: string } | null = null, asked = false, titled = false, i = from
  let to: Token['into'], ask = -1
  const loose: { at: number; end: number }[] = []
  const value = (at: number, cost = false): { v: Num; end: number } | null => {
    const m = exec(NUM_GROUPED, s, at) ?? exec(NUM, s, at), scale = m && scaleAt(s, at + m[0].length, NO_NAMES)
    let v: Num, end: number
    if (m) { v = number(m[0]).mul(scale?.by ?? 1); end = scale?.end ?? at + m[0].length } else {
      const part = fractionAt(s, at, NO_NAMES), said = part ? null : numberAt(s, at, NO_NAMES)
      if (part) { v = new D(part.f[0]).div(part.f[1]); end = part.end } else if (said) { v = new D(said.value); end = said.end } else return null
    }
    const half = andFraction(s, end, NO_NAMES)
    // "ب 6 ونصف كيلو بقديش": the half is of the kilo, not of the price
    const more = cost && half && MEASURES.has(wordAt(s, skip(s, half.end), NO_NAMES)?.w ?? '') ? null : half
    const size = scale?.by ?? (m ? 1 : [1e9, 1e6, 1e3].find(x => v.gte(x) && v.mod(x).isZero()) ?? 1)
    return more ? { v: v.add(more.by.mul(size)), end: more.end } : { v, end }
  }
  const bare = (w: string) => w.startsWith('ال') ? w.slice(2) : w
  /** "كيلو و200 غرام" is one amount */
  const rest = () => {
    for (;;) {
      const from = skip(s, i), n = s[from] === 'و' ? value(skip(s, from + 1)) : null, what = n && wordAt(s, skip(s, n.end), NO_NAMES), known = what && MEASURES.get(bare(what.w)), last = amounts.at(-1)!
      if (!known || known[0] !== last.of || known[1] >= last.size) return
      spans.push({ start: skip(s, from + 1), end: n!.end, kind: 'num' })
      last.n = last.n.add(n!.v.mul(known[1]).div(last.size)); i = what!.end
    }
  }
  while (i < s.length) {
    const word = wordAt(s, i, NO_NAMES), start = i
    if (word && HOW_MUCH.has(word.w)) { asked = true; ask = i; i = word.end; continue }
    if (word && (word.w === 'سعر' || word.w === 'ثمن')) { titled = true; i = word.end; continue }
    const other = asked && word?.w.startsWith('بال') ? intoAt(s, i, NO_NAMES) : null
    if (other) { to = other.into; i = other.end; continue }
    const by: string[] | null = exec(/(?:بسعر\s+|ب\u0640*\s*(?=\d)|ب\s*(?=[\p{L}]))/uy, s, i) ?? (titled && !price && amounts.length === 1 ? [''] : null)
    let cost: { v: Num; end: number } | null = by && value(i + by[0].length, true)
    // "سعر 3 كيلو 10": the 3 is not the price
    if (cost && !by![0] && MEASURES.has(wordAt(s, skip(s, cost.end), NO_NAMES)?.w ?? '')) cost = null
    if (cost) {
      if (price) return null
      price = { v: cost.v, at: start, end: cost.end }
      spans.push({ start: i + by![0].length, end: cost.end, kind: 'num' })
      i = cost.end
      const cur = currencyAt(s, skip(s, i), NO_NAMES)
      if (cur) { i = price.end = cur.end; price.cur = cur.cur }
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
      rest()
      continue
    }
    const pair = word && MEASURE_PAIRS.get(word.w), known = word && MEASURES.get(pair ?? bare(word.w))
    if (known) {
      const half = andFraction(s, word.end, NO_NAMES)
      amounts.push({ n: new D(pair ? 2 : 1).add(half?.by ?? 0), of: known[0], size: known[1], at: start })
      i = half?.end ?? word.end
      rest()
    } else if (word) { loose.push({ at: i, end: word.end }); i = word.end }
    else if (/[\s,.؟?!]/.test(s[i])) i++
    else return null
  }
  // "دزينة البيض ب 3 بيضة بقديش": the one egg has no number
  if (asked && price && amounts.length === 1 && amounts[0].of === 'one') {
    const first = amounts[0].at < price.at, noun = loose.filter(x => first ? x.at >= price!.end && skip(s, x.end) === ask : skip(s, x.end) === price!.at).at(-1)
    if (noun) amounts.push({ n: new D(1), of: 'one', size: 1, at: noun.at })
  }
  const dozen = amounts.find(a => a.of === 'one'), nouns = amounts.find(a => a !== dozen)
  if (dozen?.size === 12 && nouns && ![...MEASURES.values()].some(([kind]) => kind === nouns.of)) nouns.of = 'one'
  if (!asked || !price || amounts.length !== 2 || amounts[0].of !== amounts[1].of) return null
  // the price belongs to the amount right before it
  const sold = amounts.filter(a => a.at < price.at).at(-1), wanted = amounts.find(a => a !== sold)
  if (!sold || sold.n.isZero()) return null
  const op = (op: string): Token => ({ t: 'op', op, start: from, end: from, gap: false, said: true }), num = (value: Num): Token => ({ t: 'num', value, start: from, end: from, gap: false, said: true })
  return { tokens: [{ ...num(price.v), cur: price.cur }, ...(sold.n.eq(1) ? [] : [op('/'), num(sold.n)]), op('*'), num(wanted!.n.mul(wanted!.size).div(sold.size)), ...(to ? [{ ...op('to'), into: to }] : [])], spans }
}

/** Decides which of the words in a line are part of the sum; the others become text. */
function settleSaid(tokens: Token[], spans: Span[], pay: Pay): Token[] {
  const { every } = pay, bad = (): Token[] => [...tokens, { t: 'op', op: 'bad', start: 0, end: 0, gap: false }]
  if (every && !tokens.some(t => t.span)) {
    // "25 باليوم 22 يوم"
    const long = tokens.filter(t => t.unit && t.t === 'num'), rest = tokens.filter(t => isValue(t) && !t.unit)
    if (long.length === 1 && rest.length && !tokens.some(t => t.op === '*') && !tokens.some(t => t.op && !t.said)) { long[0].span = { parts: [{ n: long[0].value!, unit: long[0].unit! }], value: long[0].value!, soft: false }; long[0].said = true }
    // "1200 بالسنة كم بالشهر"
    else if (pay.second && pay.asked && tokens.length === 1) {
      const [a, b] = PER[every.unit][pay.second.unit], at = { start: tokens[0].end, end: tokens[0].end, gap: false, said: true }
      return [...tokens, { t: 'op', op: '*', ...at }, { t: 'num', value: tidy(new D(a).div(b).div(every.n).mul(pay.second.n)), ...at }]
    }
  }
  if (tokens.some(t => t.span) && tokens.some(t => isValue(t) && !t.span) && (pay.hourly || (pay.second && every) || (every && tokens.filter(t => t.span).length > 1))) return bad()
  const worked = tokens.find(t => t.hours) ?? (pay.hourly && tokens.length === 2 && tokens[1].t === 'num' && tokens[1].clock ? tokens[1] : undefined)
  if (worked) {
    const rest = tokens.filter(t => t !== worked), at = { start: worked.start, end: worked.end, gap: false, said: true }
    if (pay.hourly && rest.some(isValue)) return [{ t: 'op', op: '(', ...at, said: false }, ...rest, { t: 'op', op: ')', ...at, said: false }, { t: 'op', op: '*', ...at }, { t: 'num', value: worked.hours ?? tidy(worked.value!.mul(worked.clock!).div(3600)), ...at }]
    tokens = tokens.filter(t => t !== worked)
  }
  // "معي 100 دفعت 30 كم باقي"
  if (pay.left && tokens.filter(isValue).length > 1 && tokens.every(t => isValue(t) || (t.op === '+' && t.said))) {
    const [first, ...others] = tokens.filter(isValue), at = { start: first.end, end: first.end, gap: false, said: true }
    return [first, ...others.flatMap((t): Token[] => [{ t: 'op', op: '-', ...at }, { ...t, gap: false }])]
  }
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
  // "100 زائد نص": here the half is a number of its own
  tokens.forEach((t, i) => { const prev = tokens[i - 1], next = tokens[i + 1]; if (t.frac && !t.gap && prev?.op && isSum(prev.op) && isValueEnd(tokens[i - 2]) && (!next || (next.op && next.op !== '('))) t.frac = undefined })
  const fractions = () => keep((t, _, next) => !t.frac || (!!next && !next.gap && (isValue(next) || next.op === '(') && !next.frac))
  operators()
  fractions()
  const joined = (t: Token, i: number) => {
    const prev = tokens[i - 1], next = tokens[i + 1]
    return (!!prev && !t.gap && (prev.frac || (!!prev.op && prev.op !== '='))) || (!!next?.op && next.op !== '=' && (next.said || !next.gap || (!t.shy && (isSum(next.op) || next.op === 'to')))) || (!!prev?.op && !!prev.said)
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
const HANGING = ['+', '-', '*', '/', '^', 'mod', ',', '<', '>', '<=', '>=', '==', '!=', 'AND', 'OR', 'XOR', 'NOT', '<<', '>>', 'pct']
const CODE = new Set('USD LBP EUR SAR AED EGP JOD KWD QAR BHD OMR IQD TRY GBP CAD AUD CHF SEK NOK DKK JPY CNY INR RUB BRL MAD DZD TND LYD SDG YER IRR'.split(' '))
const isMeasure = (cur: string) => MEASURES.has(cur) || cur[0] === '°' || cur === 'شهر'
const isMoney = (cur: string) => /^[A-Z]{3}$/.test(cur)
/** Different, but one can be turned into the other */
const areForeign = (a: string, b: string) => {
  if (a === b) return false
  if (isMoney(a) && isMoney(b)) return true
  const x = MEASURES.get(a), y = MEASURES.get(b)
  return !!x && !!y && x[0] === y[0] && x[1] !== y[1]
}
const isValueEnd = (t?: Token) => !!t && (isValue(t) || t.op === ')' || t.op === '%')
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
  weekend?: readonly number[]
  /** collects the currencies whose rates were used */
  rated?: Set<string>
  lookup(line: number): Val
  /** counted values of lines from..to; times if there is nothing else */
  range(from: number, to: number): { all: Num[]; time: boolean; cur?: string | null; mixed?: boolean }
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
interface Val { v: Num; date?: boolean; days?: boolean; time?: boolean; clock?: number; cur?: string; /** the currency of one side of a product */ weak?: boolean; /** converted, so the result names its currency */ shown?: boolean; base?: number; pct?: boolean; unit?: Unit; work?: boolean; per?: 'hour' | Unit }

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
    if (from[0] === '°' && to[0] === '°') return tidy(to === '°F' ? v.mul(9).div(5).add(32) : v.sub(32).mul(5).div(9))
    const a = MEASURES.get(from), b = MEASURES.get(to)
    if (a && b && a[0] === b[0]) return tidy(v.mul(a[1]).div(b[1]))
    if (a || b || from[0] === '°' || to[0] === '°') throw new CalcError('syntax')
    if (from === 'USC') return tidy(exchange(v.div(100), 'USD', to))
    if (!rates[from] || !rates[to]) throw new CalcError('rate')
    for (const c of [from, to]) if (c !== 'USD') env.rated?.add(c)
    return tidy(v.mul(rates[to]).div(rates[from]))
  }
  const foreign = (a: Val, b: Val) => !!a.cur && !!b.cur && !a.weak && !b.weak && areForeign(a.cur, b.cur)
  const product = (a: Val, b: Val): Val => {
    if (a.date || b.date || (a.time && b.time)) throw new CalcError('syntax')
    // "30 ساعة × 20 بالساعة", "8:30 إلى 17:15 × 15 بالساعة", "3 أسابيع × 25 باليوم"
    const pay = a.per && !b.per ? a : b.per && !a.per ? b : null, long = pay === a ? b : a
    if (pay) {
      const keep = { cur: pay.cur, weak: pay.weak, shown: pay.shown }
      if (pay.per === 'hour') {
        if (long.time || long.clock) return { v: tidy(seconds(long).div(3600).mul(pay.v)), ...keep }
        if (long.unit) throw new CalcError('syntax')
      } else if (long.unit) { const [x, y] = PER[pay.per!][long.unit]; return { v: tidy(long.v.mul(x).div(y).mul(pay.v)), ...keep } }
      else if (long.time || long.clock) throw new CalcError('syntax')
    }
    return { v: tidy(a.v.mul(b.v)), time: a.time || b.time, unit: a.unit ?? b.unit, clock: a.clock ?? b.clock, ...(a.cur && b.cur && a.cur !== b.cur ? isMoney(a.cur) !== isMoney(b.cur) ? { cur: isMoney(a.cur) ? a.cur : b.cur, weak: true } : {} : { cur: a.cur ?? b.cur, weak: true }) }
  }
  /** Brings two values that are compared or added to the same measure. */
  const sameKind = (a: Val, b: Val): { a: Num; b: Num; time: boolean; unit?: Unit } => {
    // 50 cents and a dollar are 1.5 dollars
    if (foreign(a, b) && a.cur === 'USC') { a.v = exchange(number(a), 'USC', b.cur!); a.cur = b.cur; return { a: a.v, b: number(b), time: false } }
    if (foreign(a, b)) return { a: number(a), b: exchange(number(b), b.cur!, a.cur!), time: false }
    if (a.date && b.date) return { a: a.v, b: b.v, time: false }
    if (a.unit && b.unit && a.unit !== b.unit) {
      const size: Record<Unit, [string, number]> = { day: ['d', 1], week: ['d', 7], month: ['m', 1], year: ['m', 12] }, x = size[a.unit], y = size[b.unit]
      if (x[0] !== y[0]) throw new CalcError('syntax')
      return { a: number(a).mul(x[1]), b: number(b).mul(y[1]), time: false, unit: x[0] === 'd' ? 'day' : 'month' }
    }
    // "2 يوم + 3 ساعات"
    const inHours = (x: Val, y: Val) => { if ((x.unit === 'day' || x.unit === 'week') && !x.time && (y.time || y.clock)) { x.clock = x.unit === 'day' ? 86400 : 604800; x.unit = undefined } }
    inHours(a, b); inHours(b, a)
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
        left = { v: by.work ? shiftWork(date.v, by.v.mul(sign), env.weekend ?? WEEKEND) : shiftDate(date.v, by.v.mul(sign), by.unit), date: true }
      } else {
        // 200 + 10% = 220
        const other = !r.pct && foreign(left, r), x = r.pct ? { a: left.v, b: left.v.mul(r.v), time: !!left.time, unit: undefined } : sameKind(left, r)
        if (x.unit) { const v = tidy(sign > 0 ? x.a.add(x.b) : x.a.sub(x.b)); left = x.unit === 'day' ? { v, days: true, unit: 'day' } : { v, cur: 'شهر', shown: true, unit: 'month' }; continue }
        left = { v: tidy(sign > 0 ? x.a.add(x.b) : x.a.sub(x.b)), days: left.days || r.days, time: x.time, clock: x.time ? undefined : r.pct || left.clock === r.clock ? left.clock : undefined,
          unit: left.unit === r.unit ? left.unit : undefined,
          ...(left.cur && r.cur && left.cur !== r.cur && !other ? {} : { cur: left.cur ?? r.cur, weak: left.weak || r.weak, shown: left.shown || r.shown || other }) }
      }
    }
  }
  function mul(): Val {
    let left = implicit()
    for (;;) {
      const op = eat('*') || eat('of') ? '*' : eat('/') ? '/' : eat('mod') ? 'mod' : eat('pct') ? 'pct' : ''
      if (!op) return left
      const r = implicit()
      if (op === '*') { left = product(left, r); continue }
      if (r.v.isZero()) throw new CalcError('math')
      if (op === 'pct') { left = { v: tidy(number(left).div(number(r)).mul(100)) }; continue }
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
    if (t.t === 'num') return { v: t.value!, unit: t.unit, clock: t.clock, cur: t.cur, work: t.work, per: t.per, days: t.days }
    if (t.t === 'time') return { v: t.value!, time: true }
    if (t.t === 'date') return { v: t.value!, date: true }
    if (t.t === 'ref') return named(lookup(t.line!), t)
    if (t.t === 'name') return named(t.param !== undefined ? params![t.param] : t.value ? { v: t.value } : lookup(t.line!), t)
    if (t.t === 'ans') return ans()
    if (t.t === 'fn') {
      // √16 works without brackets
      if (t.bare && peek() !== '(') return { v: FUNCTIONS[t.fn!]([number(power())], angle) }
      if (peek() !== '(' && t.end - t.start === 1) return { v: FUNCTIONS.sqrt([number(primary())], angle) }
      if (!eat('(')) throw new CalcError('syntax')
      if (t.fn === 'if') return choice()
      // sum($1, $3) covers every line from 1 to 3
      const [x, sep, y, close] = tokens.slice(p, p + 4)
      if (RANGED.includes(t.fn!) && x?.t === 'ref' && sep?.op === ',' && y?.t === 'ref' && (!close || close.op === ')')) {
        p += 4
        const { all, time, cur, mixed } = range(Math.min(x.line!, y.line!), Math.max(x.line!, y.line!))
        if (mixed) throw new CalcError('mixed')
        if (time && !TIMED.includes(t.fn!)) throw new CalcError('syntax')
        return { v: t.fn === 'sum' ? all.reduce((a, b) => a.add(b), new D(0)) : FUNCTIONS[t.fn!](all, angle), time, ...(cur ? { cur, shown: true } : {}) }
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
      const v = convert(add())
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
    return { ...x, unit: t.unit, clock: t.clock, ...(t.cur && !(x.cur && x.shown) ? { cur: t.cur, weak: false } : {}), ...(t.t === 'ref' ? { pct: undefined } : {}) }
  }

  /** "to dollars", "to hex", behind what it converts */
  function convert(v: Val): Val {
    const into = tokens[p]?.into
    if (!into) return v
    p++
    if (into.base) { whole(v); return { v: v.v, base: into.base } }
    if (v.date) throw new CalcError('syntax')
    if (into.clock) return { v: tidy(seconds(v).div(into.clock)), clock: into.clock, cur: into.label, shown: true }
    if (into.unit) {
      const [a, b] = v.unit ? PER[into.unit][v.unit] : [0, 0]
      if (!a) throw new CalcError('syntax')
      return { v: tidy(number(v).mul(a).div(b)), unit: into.unit, cur: into.label, shown: true }
    }
    if (v.cur && !v.time) return { v: exchange(v.v, v.cur, into.cur!), cur: into.cur, shown: true }
    if (into.soft && !v.time) return { ...v, cur: into.cur }
    throw new CalcError('syntax')
  }

  const v = convert(add())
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

/** "$55" is 55 dollars when the note has no line 55: read as "55$". Line numbers of a sum with another line in it stay what they are. */
function dollarsBehind(s: string, lines: number): string {
  const line = (n: string) => /^\d+$/.test(n) && Number(n) <= lines
  const all = [...s.matchAll(/\$(\d+(?:,\d{3})*(?:\.\d+)?)/g)]
  if (!all.length || all.some(m => line(m[1]))) return s.replace(/\$(\d+(?:,\d{3})*\.\d+|\d{1,3}(?:,\d{3})+)(?![\d,])/g, '$1$$')
  return s.replace(/\$(\d+(?:,\d{3})*(?:\.\d+)?)(\s*(?:k|K|M|bn|thousand|million|billion|ألف|آلاف|مليون|ملايين|مليار)(?![\p{L}\p{M}]))?/gu, (x, n: string, scale = '', at: number) =>
    // sum($1, $9) is about lines
    /[\p{L}\p{N}_]\s*\([^()]*$/u.test(s.slice(0, at)) ? x : n + scale + '$')
}
/** "عمري 15/3/1990": whole years, and the rest as detail. Under a year in months, under a month in days. */
function ageOn(s: string, from: number, now: number, names: Names): { n: number; unit: string; detail: string[] } | null {
  let said = false, born: number | null = null
  for (let i = from; i < s.length;) {
    const date = dateAt(s, i, now, names, true)
    if (date) {
      if (born !== null || date.day === null || date.yearless) return null
      born = date.day; i = date.end; continue
    }
    const word = wordAt(s, i, names)
    if (word) { said ||= AGE.has(word.w); i = word.end; continue }
    if (!/[\s?؟.,()]/.test(s[i])) return null
    i++
  }
  if (!said || born === null || born > now) return null
  const a = makeDate(born), b = makeDate(now)
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth()
  if (shiftDate(new D(born), new D(months), 'month').gt(now)) months--
  const years = Math.floor(months / 12), days = now - shiftDate(new D(born), new D(months), 'month').toNumber(), arabic = /[\u0600-\u06ff]/.test(s)
  const word = (n: number, one: string, few: string, en: string) => arabic ? (n % 100 >= 3 && n % 100 <= 10 ? few : one) : n === 1 ? en : en + 's'
  const parts: [number, string][] = [[years, word(years, 'سنة', 'سنوات', 'year')], [months % 12, word(months % 12, 'شهر', 'أشهر', 'month')], [days, word(days, 'يوم', 'أيام', 'day')]]
  const first = parts.find(([n]) => n) ?? parts[2]
  return { n: first[0], unit: first[1], detail: [parts.filter(([n]) => n).map(x => x.join(' ')).join(arabic ? ' و' : ', ') || first.join(' ')] }
}
/** "7 أيام كم ساعة", "كم يوم في السنة", "how many hours in 7 days". `value` is null when the two can't be compared. */
function howMany(s: string, from: number, names: Names): { value: Num | null; unit: string; detail: string[]; spans: Span[] } | null {
  const line = s.slice(from), ask = /(?:^|\s)(كم|قديش|how\s+many|how\s+much)(?=\s)/iu
  // "20 كم" is kilometres
  let q: RegExpExecArray | null = null
  for (const m of line.matchAll(new RegExp(ask, 'giu'))) if (!/\d\s*$/.test(line.slice(0, m.index))) q = m as RegExpExecArray
  if (!q) return null
  const start = q.index + q[0].length, clean = (x: string) => x.replace(/[?؟!.\s]+$/, '')
  const words = (x: string) => clean(x).trim().split(/\s+/).filter(Boolean)
  const after = words(line.slice(start)), first = after[0] ?? ''
  if (!after.length || !/^\p{L}/u.test(first)) return null
  const wanted = /^ال/.test(first) ? null : namedUnit(after), behind = wanted ? after.slice(wanted.used) : []
  let text: string, base: number
  if (wanted && behind.length && /^(?:في|بال|ب|in|are|is)/iu.test(behind[0])) {
    // "كم ساعة في 7 أيام"
    if (line.slice(0, q.index).trim()) return null
    const m = /\s(?:في|بـ?|(?:are\s+(?:there\s+)?)?in)(?=\s|ال|\d)\s*/iu.exec(line.slice(start))
    if (!m) return null
    base = start + m.index + m[0].length; text = line.slice(base)
  } else {
    if (behind.length && !/^(?:فيها|فيه|فيهم|بيطلع|بيطلعوا|يعني|هي|هو)$/.test(behind.join(' '))) return null
    base = 0; text = line.slice(0, q.index)
  }
  // The known side: "7 أيام", "يومين و3 ساعات", "السنة"
  const amounts: { n: Num; unit: Named }[] = [], spans: Span[] = []
  const lead = /^\s*(?:(?:في|بـ?|إذا|اذا|if|in|=)\s+|ب(?=\d))?(?:(?:an?|one|the)\s+)?/iu.exec(text)![0].length
  const t = text.slice(0, clean(text).length)
  let i = skip(t, lead), numbered = false
  while (i < t.length) {
    if (amounts.length) {
      const and = /^(?:\+|,|و|and\s)\s*/iu.exec(t.slice(i))
      if (!and) break
      i += and[0].length
    }
    const m = exec(NUM_GROUPED, t, i) ?? exec(NUM, t, i), part = m ? null : fractionAt(t, i, names), said = m || part ? null : numberAt(t, i, names)
    let n = new D(1), end = i
    if (m) { const scale = scaleAt(t, i + m[0].length, names); n = number(m[0]).mul(scale?.by ?? 1); end = scale?.end ?? i + m[0].length } else if (part) { n = new D(part.f[0]).div(part.f[1]); end = part.end } else if (said) { n = new D(said.value); end = said.end }
    if (m || said) { const half = andFraction(t, end, names); if (half) { n = n.add(half.by); end = half.end } }
    if (m || part || said) { numbered = true; spans.push({ start: from + base + i, end: from + base + end, kind: 'num' }) }
    end = skip(t, end)
    const pieces = [...t.slice(end).matchAll(/\S+/g)], unit = namedUnit(pieces.slice(0, 3).map(x => x[0]))
    if (!unit) { if (!amounts.length || m || part || said) amounts.length = 0; break }
    const last = pieces[unit.used - 1]
    end += last.index + last[0].length
    if (unit.two) n = n.mul(2)
    const half = m || part || said ? andFraction(t, end, names) : andFraction(t, end, names)
    if (half) { n = n.add(half.by); end = half.end }
    amounts.push({ n, unit: unit.unit })
    i = skip(t, end)
  }
  const rest = t.slice(i).trim(), filler = /^(?:فيها|فيه|فيهم|بيطلعوا|بيطلع|يعني|هي|هو|هم|تساوي|يساوي|بتساوي|بيساوي|=|:|are|is)?$/iu
  spans.push({ start: from + q.index + q[0].search(/\S/), end: from + start, kind: 'op' })
  spans.sort((a, b) => a.start - b.start)
  const none = { value: null, unit: '', detail: [], spans }
  if (!amounts.length || !filler.test(rest)) {
    // "80 فولت كم واط": a question with one amount that has no answer here is better than a wrong number
    return /^\s*\d[\d.,]*\s+\p{L}+\s+$/u.test(text + ' ') && base === 0 && after.length === 1 && (wanted || !NOT_UNITS.test(first)) && !currencyAt(first, 0, names) ? none : null
  }
  if (!wanted) return numbered && base === 0 && after.length === 1 && !NOT_UNITS.test(first) && !currencyAt(first, 0, names) ? none : null
  const to = wanted.unit, value = amounts.reduce<Num | null>((sum, { n, unit }) => {
    const v = into(n, unit, to)
    return sum && v ? sum.add(v) : null
  }, new D(0))
  if (!value) return none
  const v = tidy(value), arabic = /[\u0600-\u06ff]/.test(first), detail: string[] = [], has = (id: string) => to.id === id || amounts.some(a => a.unit.id === id)
  if (arabic && amounts.some(a => a.unit.id === 'سنة') && !has('شهر')) detail.push('السنة 365 يومًا، والكبيسة 366.')
  if (arabic && has('شهر') && !has('سنة')) detail.push('الشهر محسوب 30 يومًا.')
  if (arabic && has('سنة_قمرية')) detail.push('السنة القمرية 354 يومًا، أو 355 في الكبيسة.')
  if (to.kind === 'data' && [to, ...amounts.map(a => a.unit)].some(u => Number(u.size) >= 1024)) detail.push(arabic ? 'الكيلو هنا 1024. بعض الشركات تحسبه 1000.' : 'Kilo is 1024 here. Some companies count 1000.')
  return { value: v, unit: nameFor(v.toNumber(), after.slice(0, wanted.used).join(' ')), detail, spans }
}
/** What a price buys. `size`: in the first unit of its kind, or in pieces; `base`: size of the unit that the price is shown for. */
interface Offer { kind: string; size: Num; own: { size: Num; name: string }; item: string; explicit: boolean; /** the price is in words, which a sum would leave out */ worded: boolean; paid: Num; cur: string | null; arabic: boolean; spans: Span[] }
const stem = (w: string) => { const x = plain(w).replace(/^ال/, ''); return x.length > 3 ? x.replace(/(?:ات|ه|es|s)$/, '') : x }
/** "3 لتر ب 12 دولار", "المراعي 6 × 330 مل ب 4", "72 حفاضة ب 15 - 10%", "نص كيلو جبنة ب 5", "500g for $3" */
function readOffer(s: string, from: number): Offer | null {
  const spans: Span[] = [], num = (at: number, any = false): { v: Num; end: number } | null => {
    const m = exec(NUM_GROUPED, s, at) ?? exec(NUM, s, at), scale = m && scaleAt(s, at + m[0].length, NO_NAMES)
    let n: { v: Num; end: number } | null = m ? { v: number(m[0]).mul(scale?.by ?? 1), end: scale?.end ?? at + m[0].length } : null
    if (!n && any) {
      const part = fractionAt(s, at, NO_NAMES), said = part ? null : numberAt(s, at, NO_NAMES)
      n = part ? { v: new D(part.f[0]).div(part.f[1]), end: part.end } : said ? { v: new D(said.value), end: said.end } : null
    }
    if (n) spans.push({ start: at, end: n.end, kind: 'num' })
    return n
  }
  const half = (n: { v: Num; end: number }) => { const x = andFraction(s, n.end, NO_NAMES); return x ? { v: n.v.add(x.by), end: x.end } : n }
  const words = (at: number) => [...(/^(?:[\p{L}\p{M}²٢'’]+\s*){0,3}/u.exec(s.slice(at))![0]).matchAll(/\S+/g)]
  const unitAt = (at: number) => {
    const list = words(at), u = namedUnit(list.map(x => x[0]))
    return u && !['celsius', 'fahrenheit', 'angle', 'speed'].includes(u.unit.kind) ? { ...u, end: at + list[u.used - 1].index + list[u.used - 1][0].length, raw: s.slice(at, at + list[u.used - 1].index + list[u.used - 1][0].length) } : null
  }
  const sep = /(?:بسعر\s+|(?:for|at)\s+(?=[\d.$])|ب\u0640*\s*(?=[\d.$]))/iuy
  let i = skip(s, from), size: Num | null = null, unit: Named | null = null, noun = '', named = '', explicit = false
  const item: string[] = []
  const sized = (n: Num, u: NonNullable<ReturnType<typeof unitAt>>) => {
    const [a, b] = u.unit.size.split('/')
    unit = u.unit; named = u.two || /[\u0600-\u06ff]/.test(u.raw) ? u.unit.id.replace(/_/g, ' ') : u.raw
    if (/^كيلو/.test(plain(u.raw)) && u.unit.id === 'كيلو') named = 'كيلو'
    return n.mul(u.two ? 2 : 1).mul(a).div(b ?? 1)
  }
  // The amount, perhaps behind a name
  for (;;) {
    const w = exec(/[\p{L}\p{M}'’]+/uy, s, i)
    if (!w) break
    const part = fractionAt(s, i, NO_NAMES), u = unitAt(part ? skip(s, part.end) : i)
    if (u && exec(sep, s, i) === null) {
      if (part) spans.push({ start: i, end: part.end, kind: 'num' })
      size = sized(part ? new D(part.f[0]).div(part.f[1]) : new D(1), u); i = u.end
      const more = andFraction(s, i, NO_NAMES)
      if (more) { size = size.add(sized(more.by, { ...u, two: false })); i = more.end }
      break
    }
    if (exec(sep, s, i) || HOW_MUCH.has(plain(w[0]))) return null
    i = skip(s, i + w[0].length)
    const mark = exec(/[-:]\s+/y, s, i)
    if (mark) i += mark[0].length
  }
  if (!size) {
    let n = num(i)
    if (!n) return null
    explicit = true
    const times = exec(/\s*[x*]\s*(?=\d)/iy, s, n.end)
    if (times) { const each = num(n.end + times[0].length)!; n = { v: n.v.mul(each.v), end: each.end } }
    n = half(n)
    let u = unitAt(skip(s, n.end))
    if (u) {
      const more = half({ v: n.v, end: u.end })
      size = sized(more.v, u); i = more.end
      const pack = exec(/\s*[x*]\s*(?=\d)/iy, s, i)
      if (pack) { const count = num(i + pack[0].length)!; size = size.mul(count.v); i = count.end } else {
        // "كيلو و200 غرام"
        const and = exec(/\s*(?:\+|و)\s*(?=\d)/uy, s, i), mark = spans.length, small = and && num(i + and[0].length), v = small && unitAt(skip(s, small.end))
        if (v && v.unit.kind === u.unit.kind) { const keep = [unit, named] as const; size = size.add(sized(small!.v, v)); [unit, named] = keep; i = v.end } else spans.length = mark
      }
    } else {
      const at = skip(s, n.end), w = exec(/[\p{L}\p{M}'’]+/uy, s, at)
      if (!w || exec(sep, s, at) || HOW_MUCH.has(plain(w[0])) || MONTHS.has(plain(w[0])) || NOT_UNITS.test(w[0]) || currencyAt(s, at, NO_NAMES)) return null
      i = at + w[0].length; noun = w[0]
      // "4 علب 400 غرام"
      const mark = spans.length, second = num(skip(s, i))
      u = second && unitAt(skip(s, second.end))
      if (u) { size = sized(second!.v.mul(n.v), u); noun = ''; i = u.end } else { spans.length = mark; size = n.v }
    }
  }
  // The price: "ب 12", "for $12", or only "12 دولار"
  let cost = false, worded = false
  for (;;) {
    i = skip(s, i)
    const by = exec(sep, s, i)
    if (by) { i += by[0].length; cost = true; break }
    const said = /^ب(?=[\p{L}\s])/u.test(s.slice(i)) ? numberAt(s, skip(s, i + 1), NO_NAMES) : null
    if (said) { i = skip(s, i + 1); cost = worded = true; break }
    const w = exec(/[\p{L}\p{M}'’]+/uy, s, i)
    if (!w) break
    if (HOW_MUCH.has(plain(w[0]))) return null
    item.push(stem(w[0])); i += w[0].length
  }
  let cur: string | null = null
  if (s[i] === '$') { cur = 'USD'; i++ }
  let price = num(i, true)
  if (!price) return null
  price = half(price)
  const after = currencyAt(s, skip(s, price.end), NO_NAMES)
  i = after?.end ?? price.end
  cur = after?.cur ?? cur
  if (!cost && !cur) return null
  let paid = price.v
  const off = exec(/\s*(?:-|خصم|حسم)\s*(?=\d)/uy, s, i)
  if (off) {
    const n = num(i + off[0].length)!
    if (s[skip(s, n.end)] !== '%') return null
    paid = paid.mul(new D(100).sub(n.v)).div(100); i = skip(s, n.end) + 1
  }
  if (cur === 'USC') { cur = 'USD'; paid = paid.div(100) }
  // A name may follow, but no other sum
  const tail = s.slice(i)
  if (/[^\p{L}\p{M}\s.'’]/u.test(tail) || tail.split(/\s+/).some(w => HOW_MUCH.has(plain(w))) || !size.gt(0) || !paid.gt(0)) return null
  const u = unit as Named | null, arabic = /[\u0600-\u06ff]/.test(s.slice(from))
  return { kind: u ? u.kind : 'piece ' + stem(noun), size, own: { size: u ? sizeOf(u) : new D(1), name: u ? named : noun }, item: item.join(' '), explicit, worded, paid, cur, arabic, spans }
}
// Only the line being typed is new at each key
const offersSeen = new Map<string, Offer | null>()
function offerOf(s: string, from: number): Offer | null {
  const key = from + '|' + s
  let o = offersSeen.get(key)
  if (o === undefined) {
    o = readOffer(s, from)
    if (offersSeen.size > 3000) offersSeen.clear()
    offersSeen.set(key, o)
  }
  return o
}
const sizeOf = (u: Named) => { const [a, b] = u.size.split('/'); return new D(a).div(b ?? 1) }
/** Weights are shown for a kilo and volumes for a litre, so that a packet and a sack can be compared at a glance. */
function compareOffers(offers: (Offer | null)[], rates: Rates): (Deal & { price: Num; rated: string[] } | undefined)[] {
  const out: (Deal & { price: Num; rated: string[] } | undefined)[] = []
  for (let a = 0; a < offers.length; a++) {
    if (!offers[a]) continue
    let b = a
    while (offers[b + 1]) b++
    const block = Array.from({ length: b - a + 1 }, (_, k) => a + k)
    for (const kind of new Set(block.map(i => offers[i]!.kind))) {
      const same = block.filter(i => offers[i]!.kind === kind), sure = same.filter(i => offers[i]!.explicit)
      // "كيلو تفاح ب 5" and "كيلو موز ب 3" are a shopping list
      const all = sure.length ? same.filter(i => offers[i]!.explicit || !offers[i]!.item || sure.some(j => offers[j]!.item === offers[i]!.item)) : []
      const curs = new Set(all.map(i => offers[i]!.cur).filter((c): c is string => !!c)), first = offers[all[0]]
      if (!first) continue
      const base = kind === 'weight' ? { size: new D(1000), name: first.arabic ? 'كيلو' : 'kg' } : kind === 'volume' ? { size: new D(1), name: first.arabic ? 'لتر' : 'L' } : { ...first.own }
      // the singular, if someone wrote it
      if (kind.startsWith('piece')) base.name = all.map(i => offers[i]!.own.name).reduce((x, y) => y.length < x.length ? y : x)
      const known = [...curs].every(c => c === 'USD' || new D(rates[c] ?? 0).gt(0)), one = curs.size === 1 ? [...curs][0] : null
      // Without a currency the price is in the one currency that the others name
      const curOf = (i: number) => offers[i]!.cur ?? one, dollars = (i: number, v: Num) => curs.size < 2 || curOf(i) === 'USD' ? v : v.div(new D(rates[curOf(i)!] ?? 1))
      const comparable = curs.size < 2 ? all : known ? all.filter(i => offers[i]!.cur) : []
      const price = new Map(all.map(i => [i, tidy(offers[i]!.paid.mul(base.size).div(offers[i]!.size))]))
      const low = comparable.length > 1 ? comparable.map(i => dollars(i, price.get(i)!)).reduce((x, y) => y.lt(x) ? y : x) : null
      for (const i of all) {
        const inside = low && comparable.includes(i)
        out[i] = { unit: base.name, cur: curOf(i), paid: offers[i]!.paid, price: price.get(i)!, over: inside ? tidy(dollars(i, price.get(i)!).div(low).sub(1)) : null, group: inside ? comparable : [i], rated: inside && curs.size > 1 ? [...curs].filter(c => c !== 'USD') : [] }
      }
    }
    a = b
  }
  return out
}
/** Words behind "كم" that don't ask for a unit */
const NOT_UNITS = /^(?:ال|بال|لل|باقي|بقي|بقى|بيبقى|ضل|سعر|ثمن|حق|مرة|بالم|في|من|صار|صاروا|يعني|نسبة|شخص|واحد|بيطلع|بيصير|المجموع|مجموع|كان|is|are|left)/iu
function into(n: Num, a: Named, b: Named): Num | null {
  if (a.kind === 'celsius' && b.kind === 'fahrenheit') return n.mul(9).div(5).add(32)
  if (a.kind === 'fahrenheit' && b.kind === 'celsius') return n.sub(32).mul(5).div(9)
  if (a.kind !== b.kind) return null
  const months = (u: Named) => ({ شهر: 1, سنة: 12, عقد: 120, قرن: 1200 } as Record<string, number>)[u.id], x = months(a), y = months(b)
  if (x && y) return n.mul(x).div(y)
  const [p, q] = a.size.split('/'), [r, t] = b.size.split('/')
  return n.mul(p).mul(t ?? 1).div(new D(q ?? 1).mul(r))
}
/** "50 هي 25% من كم\", "30 كم بالمئة من 120", "إذا 10 ب 20 فكم 50": two known amounts and a question. */
function relation(s: string, from: number): { tokens: Token[]; spans: Span[] } | null {
  const line = s.slice(from).replace(/[\s?؟.]+$/, ''), start = from
  if (!/كم|قديش|what|بشو|how much/i.test(line)) return null
  const N = '(\\d+(?:,\\d{3})*(?:\\.\\d+)?)\\$?', W = '(?:\\s+(\\p{L}[\\p{L}\\p{M}]*))?', IS = '(?:هي|هو|هم|تساوي|يساوي|بتساوي|بيساوي|is|are|=)', WHAT = '(?:ال)?(?:كم|قديش|what)', AS = '(?:مقابل|بـ?|لكل|يساوي|تساوي|بيساوي|is\\s+to|=)'
  const run = (body: string) => new RegExp('^\\s*' + body + '$', 'iu').exec(line)
  const token = (x: Partial<Token>): Token => ({ t: 'op', start, end: start, gap: false, said: true, ...x }), op = (op: string) => token({ op }), num = (v: Num | string) => token({ t: 'num', value: typeof v === 'string' ? number(v) : v })
  const spans = [...line.matchAll(/\d[\d.,]*/g)].map((m): Span => ({ start: from + m.index, end: from + m.index + m[0].length, kind: 'num' }))
  const done = (...tokens: Token[]) => ({ tokens, spans })
  let m = run(`${N}${W}\\s*${IS}\\s*${N}\\s*%\\s*(?:من|of)\\s*${WHAT}`)
  if (m) return done(num(m[1]), op('/'), num(number(m[3]).div(100)))
  if ((m = run(`${N}\\s*%\\s*(?:من|of)\\s*${WHAT}\\s*${IS}\\s*${N}${W}`))) return done(num(m[2]), op('/'), num(number(m[1]).div(100)))
  if ((m = run(`${N}${W}\\s*(?:${IS}\\s*)?(?:كم|قديش|what|what's)\\s*(?:بالمئة|بالمية|بالمائة|في المئة|%|percent|percentage)\\s*(?:من|of)\\s*${N}${W}`))) return done(num(m[1]), op('pct'), num(m[3]))
  if ((m = run(`(?:كم|قديش|what)\\s*(?:بالمئة|بالمية|بالمائة|%|percent)\\s*(?:هي\\s+|هو\\s+|is\\s+)?${N}${W}\\s*(?:من|of)\\s*${N}${W}`))) return done(num(m[1]), op('pct'), num(m[3]))
  if ((m = run(`${N}\\s+is\\s+to\\s+${N}\\s+as\\s+${N}\\s+is\\s+to\\s+what`))) return done(num(m[2]), op('*'), num(m[3]), op('/'), num(m[1]))
  if ((m = run(`${N}\\s+is\\s+to\\s+${N}\\s+as\\s+what\\s+is\\s+to\\s+${N}`))) return done(num(m[1]), op('*'), num(m[3]), op('/'), num(m[2]))
  const IF = '(?:(?:إذا|اذا|لو|if)\\s+)?(?:كان\\p{L}*\\s+)?', ASK = '(?:[,\\s]+ف?|\\s*,?\\s*)(?:كم|قديش)'
  /** How many of the first measure one of the second is; null when they are different things */
  const ratio = (a?: string, b?: string): Num | null => {
    if (!a || !b) return new D(1)
    const x = MEASURES.get(plain(a)), y = MEASURES.get(plain(b))
    if (!x && !y) return new D(1)
    return x && y && x[0] === y[0] ? new D(y[1]).div(x[1]) : null
  }
  // "إذا 3 كيلو ب 15 فكم كيلو ب 50"
  if ((m = run(`${IF}${N}${W}\\s*${AS}\\s*${N}${W}${ASK}\\s+(\\p{L}{3,})\\s+(?:ب|مقابل)\\s*${N}${W}`)) && !/^(?:مقابل|يساوي|تساوي|سعر|ثمن)$/.test(m[5])) {
    const r = ratio(m[2], m[5])
    if (!r || !m[2]) return null
    return done(num(m[1]), op('*'), num(m[6]), op('/'), num(tidy(number(m[3]).mul(r))))
  }
  m = run(`${IF}${N}${W}\\s*${AS}\\s*${N}${W}${ASK}\\s*(?:(?:مقابل|يساوي|تساوي|سعر|ثمن|حق|ل|ب)\\s*)?${N}${W}`) ?? run(`${IF}${N}${W}\\s*${AS}\\s*${N}${W}[,\\s]+(?:ف|و)?${N}${W}\\s*(?:ب|مقابل\\s*)?(?:كم|قديش)`)
  if (!m) return null
  const r = ratio(m[2], m[6])
  return r && !number(m[1]).isZero() ? done(num(m[3]), op('/'), num(m[1]), op('*'), num(tidy(number(m[5]).mul(r)))) : null
}
export function compute(lines: string[], excluded: ReadonlySet<number>, constants: Constant[], angle: Angle = 'rad', functions: UserFunction[] = [], now = today(), rates: Rates = {}, { weekend = WEEKEND, clock = Date.now() }: { /** days off, 0 is Sunday */ weekend?: readonly number[]; /** this moment, in ms */ clock?: number } = {}): Result {
  const names = constantNames(constants), own = ownNames(functions, constants)
  const active = new Set<Compiled>(), calls = { n: 0 }

  names.weekend = weekend
  const asides: (Num | undefined)[] = [], unanswered = new Set<number>(), offers: (Offer | null)[] = []
  const parsed: Token[][] = []
  const equations: ({ name: string; left: Token[]; right: Token[]; key: string | null } | undefined)[] = []
  const rows: Row[] = lines.map((raw, i) => {
    const row: Row = { value: null, kind: null, error: null, subtotal: false, excluded: excluded.has(i), intermediate: false, skipped: false, spans: [], solution: null, currency: null, base: null, digital: false, read: null, aside: false, detail: [], live: false, money: null, loose: false, rated: [], offer: null }
    const full = dollarsBehind(normalize(raw), lines.length)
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
      const city = cityTime(s.slice(from), clock), age = city ? null : ageOn(s, from, now, names)
      if (city || age) {
        row.aside = true
        row.detail = city ? city.detail : age!.detail
        row.live = !!city?.live
        if (city) row.kind = 'time'; else row.currency = age!.unit
        asides[i] = new D(city ? city.seconds : age!.n)
        row.spans.push({ start: from, end: s.length, kind: 'text' })
        if (cut >= 0) row.spans.push({ start: cut, end: raw.length, kind: 'comment' })
        parsed.push([])
        return row
      }
      if (!row.intermediate) offers[i] = offerOf(s, from)
      const many = howMany(s, from, names)
      if (many) {
        row.aside = true
        row.spans.push(...many.spans)
        if (cut >= 0) row.spans.push({ start: cut, end: raw.length, kind: 'comment' })
        if (many.value) { asides[i] = many.value; row.currency = many.unit; row.detail = many.detail } else unanswered.add(i)
        parsed.push([])
        return row
      }
      const question = priceQuestion(s, from) ?? relation(s, from)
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

  // "$55" was read as "55$": colour it as one number
  rows.forEach((row, i) => {
    const s = normalize(lines[i])
    if (dollarsBehind(s, lines.length) === s) return
    for (const m of s.matchAll(/\$\d+(?:,\d{3})*(?:\.\d+)?/g)) {
      const a = m.index, b = a + m[0].length
      row.spans = row.spans.flatMap(x => x.end <= a || x.start >= b ? [x] : x.start < a ? [{ ...x }] : x.start === a ? [{ ...x, end: b }] : x.end > b ? [{ ...x, start: b }] : [])
    }
  })

  const deals = compareOffers(offers, rates)
  // "كيلو ب 5" is an amount by itself, and a price per kilo next to "3 كيلو ب 12"
  const deal = (i: number) => {
    const { price, rated, ...offer } = deals[i]!, row = rows[i]
    for (const c of rated) using?.add(c)
    row.offer = offer; row.aside = true; row.error = null; row.kind = null; row.read = null
    row.value = price; row.currency = null; row.excluded = false
    const numbers = offers[i]!.spans, notes = row.spans.filter(x => x.kind === 'comment'), end = notes.find(x => x.start > numbers[0].start)?.start ?? lines[i].length
    let at = notes.filter(x => x.start < numbers[0].start).at(-1)?.end ?? 0
    row.spans = [...notes, ...numbers.sort((a, b) => a.start - b.start).flatMap(x => { const words: Span = { start: at, end: x.start, kind: 'text' }; at = x.end; return [words, x] }), { start: at, end, kind: 'text' as const }].filter(x => x.end > x.start).sort((a, b) => a.start - b.start)
  }
  const state = new Uint8Array(lines.length) // 0 new, 1 running, 2 done
  /** a line that is only a date shows no result, but can be referred to */
  const dates: (Num | undefined)[] = []
  const money: Pick<Val, 'cur' | 'weak' | 'shown' | 'pct' | 'unit'>[] = []
  let using: Set<string> | null = null
  const lookup = (line: number): Val => {
    if (line < 0 || line >= rows.length) throw new CalcError('ref')
    if (state[line] === 1) throw new CalcError('cycle')
    run(line)
    const r = rows[line]
    for (const c of r.rated) using?.add(c)
    if (r.error) throw new CalcError(r.error === 'cycle' ? 'cycle' : 'ref')
    if (dates[line]) return { v: dates[line], date: true }
    if (!r.value) throw new CalcError('ref')
    if (r.solution && r.solution.roots.length > 1) throw new CalcError('many')
    return { v: r.value, date: r.kind === 'date', days: r.kind === 'days', time: r.kind === 'time', ...money[line] }
  }
  const counts = (j: number, time = false) => !rows[j].aside && rows[j].value !== null && rows[j].kind === (time ? 'time' : null) && !rows[j].excluded && !rows[j].intermediate && !rows[j].subtotal
  /** Plain numbers among these lines, or the times if there are no numbers. */
  const counted = (lines: number[]) => {
    const numbers = lines.filter(j => counts(j)), times = numbers.length ? [] : lines.filter(j => counts(j, true))
    // Dollars and liras are only added up after turning them into the currency of the first line
    const named = numbers.map(j => money[j]?.cur && !money[j].weak && isMoney(money[j].cur!) ? money[j].cur! : ''), kinds = new Set(named.filter(Boolean))
    if (kinds.size > 1) {
      const to = named.find(Boolean)!, rate = (c: string) => c === 'USC' ? new D(rates.USD ?? 0).mul(100) : new D(rates[c] ?? 0)
      if (named.includes('') || [...kinds].some(c => rate(c).isZero())) return { all: [], time: false, cur: null, mixed: true, rated: [] as string[] }
      return { all: numbers.map((j, k) => tidy(rows[j].value!.mul(rate(to)).div(rate(named[k])))), time: false, cur: to, mixed: false, rated: [...kinds].map(c => c === 'USC' ? 'USD' : c).filter(c => c !== 'USD') }
    }
    return { all: (times.length ? times : numbers).map(j => rows[j].value!), time: times.length > 0, cur: null, mixed: false, rated: [] as string[] }
  }
  const add = (all: Num[]) => all.reduce((a, b) => a.add(b), new D(0))
  const range = (from: number, to: number) => {
    if (from < 0 || to >= rows.length) throw new CalcError('ref')
    const out: number[] = []
    for (let j = from; j <= to; j++) {
      if (state[j] === 1) throw new CalcError('cycle')
      run(j)
      if (rows[j].error) throw new CalcError(rows[j].error === 'cycle' ? 'cycle' : 'ref')
      for (const c of rows[j].rated) using?.add(c)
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
    const row = rows[i], rated = new Set<string>(), before = using
    using = rated
    try {
      if (row.subtotal) {
        const above: number[] = []
        for (let j = i - 1; j >= 0 && !rows[j].subtotal; j--) {
          if (state[j] === 1) throw new CalcError('cycle')
          run(j)
          above.push(j)
        }
        const { all, time, cur, mixed } = counted(above)
        if (mixed) throw new CalcError('mixed')
        row.value = add(all)
        if (cur) { row.currency = cur; money[i] = { cur, shown: true } }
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
      } else if (deals[i] && (!offers[i]!.explicit || offers[i]!.worded)) deal(i)
      else if (unanswered.has(i)) throw new CalcError('unit')
      else if (asides[i]) row.value = asides[i]!
      else if (parsed[i].length) {
        const x = evaluate(parsed[i], { weekend, rated, lookup, range, ans: ansFor(i), angle, rates, active, calls })
        money[i] = { cur: x.cur, weak: x.weak, shown: x.shown, pct: x.pct }
        if (x.shown) row.currency = x.cur?.replace(/^(دزين|اونص|علب|ربط|قنين|كرتون|تنك|حب|قطع)ه$/, '$1ة') ?? null
        row.base = x.base ?? null
        if (x.date && parsed[i].length === 1 && parsed[i][0].t === 'date') dates[i] = x.v
        else { row.value = x.v; row.kind = x.date ? 'date' : x.days ? 'days' : x.time ? 'time' : null }
      }
    } catch (e) {
      row.error = e instanceof CalcError ? e.code : 'math'
      // Only where the line has no other meaning
      if (deals[i] && row.error === 'syntax') deal(i)
    }
    using = before
    row.rated = [...rated]
    const m = money[i]
    if (m?.cur && isMoney(m.cur) && row.kind === null) { row.money = m.cur; row.loose = !!m.weak }
    state[i] = 2
  }

  rows.forEach((_, i) => run(i))
  const { all, time, cur, mixed, rated } = counted(rows.map((_, i) => i))
  const inTotal = rows.filter((_, j) => counts(j))
  return { rows, total: add(all), count: all.length, time, currency: cur, mixed, money: time ? null : cur ?? inTotal.find(r => r.money && !r.loose)?.money ?? null, rated: [...new Set([...rated ?? [], ...inTotal.flatMap(r => r.rated)])] }
}

const MONEY_PLACES: Record<string, number> = { LBP: 0, SYP: 0, IQD: 0, IRR: 0, JPY: 0, YER: 0, KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3, LYD: 3 }
/** Decimal places for an amount of money: dollars and cents, whole liras. A very small amount shows three digits, never 0. */
export function moneyPlaces(v: Num, currency: string, loose: boolean, general: number): number {
  const n = MONEY_PLACES[currency] ?? 2, small = v.abs()
  if (loose) return Math.max(n, general)
  return !small.isZero() && small.lt(n ? .1 : 10) ? Math.min(10, Math.max(n, 2 - small.log(10).floor().toNumber())) : n
}
const MODES = { half: D.ROUND_HALF_UP, down: D.ROUND_DOWN, up: D.ROUND_UP, even: D.ROUND_HALF_EVEN } as const

/** Value with tax added and with tax taken out. */
export const withTax = (v: Num, rate: number) => ({ inc: v.mul(new D(rate).div(100).add(1)), exc: v.div(new D(rate).div(100).add(1)) })

/** Whether rounding for display changes the value */
export const isRoundedBy = (v: Num, f: Format) => v.abs().lt('1e21') && !v.toDecimalPlaces(f.decimals, MODES[f.rounding]).eq(v)
export const toNum = (s: string): Num => new D(s)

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
  return (n < 0n ? '-' : '') + (base === 16 ? '0x' : base === 2 ? '0b' : base === 8 ? '0o' : '') + digits
}
