// Unit conversion.
import Decimal from 'decimal.js'

const D = Decimal.clone({ precision: 60 })
type Num = Decimal
/**
 * factor: the size of the unit in the first unit of its group, as "a" or "a/b".
 * inverse: less is more, as in L/100 km: first unit = factor / value.
 */
type Unit = [name: string, factor: string, inverse?: true]
export type Group = 'currency' | 'length' | 'area' | 'volume' | 'weight' | 'temperature' | 'time' | 'speed' | 'fuel' | 'pressure' | 'energy'
export const UNITS: Record<Group, Unit[]> = {
  // filled by setRates
  currency: [],
  length: [['m', '1'], ['mm', '0.001'], ['cm', '0.01'], ['km', '1000'], ['in', '0.0254'], ['ft', '0.3048'], ['yd', '0.9144'], ['mi', '1609.344'], ['nmi', '1852'], ['fur', '201.168'], ['µm', '0.000001'], ['nm', '0.000000001'], ['ly', '9460730472580800']],
  area: [['m²', '1'], ['cm²', '0.0001'], ['km²', '1000000'], ['dunam', '1000'], ['are', '100'], ['ha', '10000'], ['in²', '0.00064516'], ['ft²', '0.09290304'], ['yd²', '0.83612736'], ['acre', '4046.8564224'], ['mi²', '2589988.110336']],
  volume: [['L', '1'], ['mL', '0.001'], ['m³', '1000'], ['cm³', '0.001'], ['tsp', '0.00492892159375'], ['tbsp', '0.01478676478125'], ['cup', '0.2365882365'], ['fl oz (US)', '0.0295735295625'], ['fl oz (UK)', '0.0284130625'], ['pt (US)', '0.473176473'], ['pt (UK)', '0.56826125'], ['qt (US)', '0.946352946'], ['qt (UK)', '1.1365225'], ['gal (US)', '3.785411784'], ['gal (UK)', '4.54609'], ['bbl (US)', '119.240471196'], ['bbl (UK)', '163.65924'], ['bbl (oil)', '158.987294928'], ['in³', '0.016387064'], ['ft³', '28.316846592'], ['yd³', '764.554857984']],
  weight: [['kg', '1'], ['g', '0.001'], ['mg', '0.000001'], ['t', '1000'], ['lb', '0.45359237'], ['oz', '0.028349523125'], ['oz t', '0.0311034768'], ['gr', '0.00006479891'], ['st', '6.35029318'], ['short ton', '907.18474'], ['long ton', '1016.0469088']],
  temperature: [['°C', '1'], ['°F', '1'], ['K', '1'], ['°R', '1'], ['°D', '1'], ['°N', '1'], ['°Ré', '1'], ['°Rø', '1'], ['Gas Mark', '1']],
  // months and years are averages: 365.2425 days, as in the calendar's leap-year rule
  time: [['sec', '1'], ['min', '60'], ['hours', '3600'], ['days', '86400'], ['weeks', '604800'], ['months', '2629746'], ['years', '31556952'], ['ms', '0.001'], ['µs', '0.000001'], ['ns', '0.000000001']],
  speed: [['km/h', '1/3.6'], ['m/s', '1'], ['mi/h', '0.44704'], ['kn', '1852/3600'], ['ft/s', '0.3048'], ['m/min', '1/60'], ['km/min', '1000/60']],
  fuel: [['km/L', '1'], ['L/100km', '100', true], ['MPG (US)', '1.609344/3.785411784'], ['MPG (UK)', '1.609344/4.54609'], ['mi/L', '1.609344'], ['gal/100mi', '160.9344/3.785411784', true]],
  pressure: [['Pa', '1'], ['hPa', '100'], ['kPa', '1000'], ['bar', '100000'], ['atm', '101325'], ['psi', '4.4482216152605/0.00064516'], ['psf', '4.4482216152605/0.09290304'], ['kgf/cm²', '98066.5'], ['Torr', '101325/760'], ['mmHg', '133.322387415'], ['cmHg', '1333.22387415'], ['inHg', '3386.388640341'], ['cmH₂O', '98.0665'], ['inH₂O', '249.08891']],
  energy: [['J', '1'], ['kJ', '1000'], ['cal', '4.184'], ['kcal', '4184'], ['Wh', '3600'], ['kWh', '3600000'], ['kgf·m', '9.80665'], ['N·m', '1'], ['lbf·in', '0.1129848290276167'], ['lbf·ft', '1.3558179483314004'], ['BTU', '1055.05585262'], ['toe', '41868000000']],
}
/** `rates`: how much of each currency one dollar buys */
export const setRates = (rates: Record<string, string>) => { UNITS.currency = Object.entries(rates).map(([c, r]) => [c, `1/${r}`]) }
export const GROUPS = Object.keys(UNITS) as Group[]

/** °C = (value - zero) × top / bottom */
const TEMPERATURE: Record<string, [zero: string, top: number, bottom: number]> = {
  '°C': ['0', 1, 1], '°F': ['32', 5, 9], K: ['273.15', 1, 1], '°R': ['491.67', 5, 9], '°D': ['150', -2, 3], '°N': ['0', 100, 33], '°Ré': ['0', 5, 4], '°Rø': ['7.5', 40, 21], 'Gas Mark': ['-8.72', 125, 9],
}

/** result = (value - zero) × top / bottom + plus, or for `inverse`: top / bottom / value */
interface Rule { zero: Num; top: Num; bottom: Num; plus: Num; inverse: boolean }
const fraction = (s: string): [Num, Num] => { const [a, b] = s.split('/'); return [new D(a), new D(b ?? 1)] }
function rule(group: Group, from: string, to: string): Rule {
  const zero = new D(0)
  if (group === 'temperature') {
    const [z1, t1, b1] = TEMPERATURE[from], [z2, t2, b2] = TEMPERATURE[to]
    return { zero: new D(z1), top: new D(t1 * b2), bottom: new D(b1 * t2), plus: new D(z2), inverse: false }
  }
  const find = (n: string) => UNITS[group].find(u => u[0] === n)!
  const [, f1, inv1] = find(from), [, f2, inv2] = find(to), [a1, b1] = fraction(f1), [a2, b2] = fraction(f2)
  return inv1 && inv2 ? { zero, top: a2.mul(b1), bottom: b2.mul(a1), plus: zero, inverse: false }
    : inv2 ? { zero, top: a2.mul(b1), bottom: b2.mul(a1), plus: zero, inverse: true }
      : { zero, top: a1.mul(b2), bottom: b1.mul(a2), plus: zero, inverse: !!inv1 }
}

/** Oven marks start at 1 (275 °F) */
const noMark = (unit: string, v: Num) => unit === 'Gas Mark' && v.lt(1)

/** "" where there is no answer, such as 0 km/L in L/100km. */
export function convert(value: string, group: Group, from: string, to: string): string {
  const v = new D(value), r = rule(group, from, to)
  if (r.inverse && v.isZero() || noMark(from, v)) return ''
  const x = r.inverse ? r.top.div(r.bottom).div(v) : v.sub(r.zero).mul(r.top).div(r.bottom).add(r.plus)
  return noMark(to, x) ? '' : x.toSignificantDigits(10).toFixed()
}

/** a / b as one exact number, if it is a short one */
const short = (a: Num, b: Num): string | null => {
  const q = a.div(b).toSignificantDigits(17)
  return q.mul(b).eq(a) ? q.toFixed() : null
}
/** The same conversion written out, such as "5 * 1.8 + 32", so that the number can be changed later. */
export function formula(value: string, group: Group, from: string, to: string): string {
  if (!convert(value, group, from, to)) return ''
  const v = new D(value).toFixed(), r = rule(group, from, to), whole = short(r.top, r.bottom)
  if (r.inverse) return `${whole ?? `${r.top.toFixed()} / ${r.bottom.toFixed()}`} / ${v}`
  const add = (s: string, n: Num) => n.isZero() ? s : `${s} ${n.isNeg() ? '-' : '+'} ${n.abs().toFixed()}`
  if (whole) return add(whole === '1' ? v : `${v} * ${whole}`, r.plus.sub(r.zero.mul(whole)))
  const back = short(r.bottom, r.top), start = r.zero.isZero() ? v : `(${add(v, r.zero.neg())})`
  if (back) return add(`${start} / ${back}`, r.plus)
  let { top, bottom } = r
  if (top.isInteger() && bottom.isInteger()) {
    let a = top.abs(), b = bottom.abs()
    while (!b.isZero()) [a, b] = [b, a.mod(b)]
    if (bottom.isNeg()) a = a.neg()
    top = top.div(a); bottom = bottom.div(a)
  }
  return add(`${start} * ${top.toFixed()} / ${bottom.toFixed()}`, r.plus)
}
