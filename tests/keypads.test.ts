import { expect, test } from 'vitest'
import { cleanKeypads, readyKeypads } from '../src/keypads'
import { BUILT_IN, cleanOwn, cleanQuotes } from '../src/rates'
import { convert, formula, GROUPS, setRates, UNITS, type Group } from '../src/units'
import { checkbox, move } from '../src/edit'
import { compute } from '../src/engine'

test('only the favourite keypad is on by default', () => {
  expect(readyKeypads().filter(p => p.on).map(p => p.id)).toEqual(['mine'])
  for (const p of readyKeypads()) expect(p.keys.length).toBe(p.kind === 'keys' ? 20 : 0)
})
test('stored keypads survive, damaged ones are dropped', () => {
  const mine = { ...readyKeypads()[1], id: 'abc', name: 'shop', on: true }
  const r = cleanKeypads([mine, { id: 'bad', keys: [1] }, { ...mine, id: 'evil', keys: Array(20).fill(['c:hack', null, null]) }])
  expect(r.map(p => p.id)).toEqual(['abc', 'mine', 'numeric', 'math', 'units', 'ext', 'sci', 'base'])
  expect(r.filter(p => p.on).map(p => p.id)).toEqual(['abc'])
  expect(cleanKeypads([{ ...mine, on: false }]).filter(p => p.on).map(p => p.id)).toEqual(['mine'])
  expect(cleanKeypads(JSON.parse(JSON.stringify(readyKeypads())))).toEqual(readyKeypads())
})
test('units', () => {
  expect(convert('1', 'length', 'm', 'in')).toBe('39.37007874')
  expect(convert('5', 'length', 'km', 'm')).toBe('5000')
  expect(convert('100', 'temperature', '°C', '°F')).toBe('212')
  expect(convert('0', 'temperature', 'K', '°C')).toBe('-273.15')
  expect(convert('1', 'volume', 'gal (US)', 'L')).toBe('3.785411784')
  expect(convert('1', 'weight', 'lb', 'g')).toBe('453.59237')
})
test('units as shown by the reference app', () => {
  const near = (g: Group, from: string, to: string, shown: string, v = '1') => {
    const got = Number(convert(v, g, from, to)), want = Number(shown), unit = 10 ** -(shown.split('.')[1]?.length ?? 0)
    // ours keeps 10 significant digits, theirs 7 decimals
    expect(Math.abs(got - want), `${from} > ${to}: ${got}`).toBeLessThanOrEqual(unit * .51 + want * 1e-9)
  }
  const all: [Group, string, Record<string, string>][] = [
    ['length', 'm', { nm: '1000000000', 'µm': '1000000', in: '39.3700787', ft: '3.2808399', yd: '1.0936133', mi: '0.0006214', nmi: '0.00054', fur: '0.004971' }],
    ['area', 'm²', { are: '0.01', ha: '0.0001', 'in²': '1550.0031', 'ft²': '10.7639104', 'yd²': '1.19599', 'mi²': '0.0000004', acre: '0.0002471' }],
    ['volume', 'm³', { tsp: '202884.1362111', tbsp: '67628.0454037', cup: '4226.7528377', 'in³': '61023.7440947', 'ft³': '35.3146667', 'yd³': '1.3079506', 'gal (US)': '264.1720524', 'gal (UK)': '219.9692483', 'fl oz (US)': '33814.0227018', 'fl oz (UK)': '35195.0797279', 'qt (US)': '1056.6882094', 'qt (UK)': '879.8769932', 'pt (US)': '2113.3764189', 'pt (UK)': '1759.7539864', 'bbl (US)': '8.3864144', 'bbl (UK)': '6.1102569' }],
    ['weight', 'kg', { gr: '15432.3583529', oz: '35.2739619', lb: '2.2046226', st: '0.157473', 'short ton': '0.0011023', 'long ton': '0.0009842' }],
    ['temperature', '°C', { '°F': '33.8', K: '274.15', '°R': '493.47', '°D': '148.5', '°N': '0.33', '°Ré': '0.8', '°Rø': '8.025' }],
    ['time', 'sec', { ns: '1000000000', ms: '1000', min: '0.0166667', hours: '0.0002778', days: '0.0000116', weeks: '0.0000017', months: '0.0000004', years: '0.0000000' }],
    ['speed', 'm/s', { 'm/min': '60', 'km/min': '0.06', 'km/h': '3.6', 'mi/h': '2.2369363', 'ft/s': '3.2808399', kn: '1.9438445' }],
    ['fuel', 'km/L', { 'mi/L': '0.6213712', 'MPG (US)': '2.3521458', 'MPG (UK)': '2.8248094', 'L/100km': '100', 'gal/100mi': '42.5143707' }],
    ['pressure', 'Pa', { hPa: '0.01', bar: '0.00001', cmHg: '0.0007501', inHg: '0.0002953', 'cmH₂O': '0.0101972', 'inH₂O': '0.0040146', psi: '0.000145', psf: '0.0208854', atm: '0.0000099', 'kgf/cm²': '0.0000102', Torr: '0.0075006' }],
    ['energy', 'J', { kJ: '0.001', cal: '0.2390057', kcal: '0.000239', Wh: '0.0002778', kWh: '0.0000003', 'kgf·m': '0.1019716', 'N·m': '1', 'lbf·in': '8.8507458', 'lbf·ft': '0.7375621', BTU: '0.0009478', toe: '0.0000000' }],
  ]
  for (const [g, from, to] of all) for (const [u, s] of Object.entries(to)) near(g, from, u, s)
  expect(convert('8', 'fuel', 'L/100km', 'km/L')).toBe('12.5')
  expect(convert('350', 'temperature', '°F', 'Gas Mark')).toBe('4')
  expect(convert('1', 'temperature', '°C', 'Gas Mark')).toBe('')
  expect(convert('1', 'time', 'years', 'months')).toBe('12')
  expect(convert('0', 'fuel', 'km/L', 'L/100km')).toBe('')
})
test('a formula gives the same result as the conversion', () => {
  expect(formula('5', 'temperature', '°C', '°F')).toBe('5 * 1.8 + 32')
  expect(formula('100', 'temperature', '°F', '°C')).toBe('(100 - 32) / 1.8')
  expect(formula('25.4', 'length', 'mm', 'in')).toBe('25.4 / 25.4')
  expect(formula('8', 'fuel', 'L/100km', 'km/L')).toBe('100 / 8')
  for (const g of GROUPS) for (const [a] of UNITS[g]) for (const [b] of UNITS[g]) for (const v of ['1', '7.25', '-40']) if (a !== b) {
    const f = formula(v, g, a, b)
    if (!convert(v, g, a, b)) { expect(f).toBe(''); continue }
    const r = compute([f], new Set(), []).rows[0]
    expect(r.error, f).toBe(null)
    const want = Number(convert(v, g, a, b)), got = Number(r.value)
    expect(Math.abs(got - want), `${f} = ${got}, not ${want}`).toBeLessThanOrEqual(Math.abs(want) * 1e-9)
  }
})
test('checkbox and cursor', () => {
  const on = checkbox({ text: '1\n25', start: 4, end: 4 })
  expect(on).toEqual({ text: '1\n☑ 25', start: 6, end: 6 })
  expect(checkbox(on).text).toBe('1\n☐ 25')
  expect(move({ text: '1\n25', start: 3, end: 3 }, 'home').start).toBe(2)
  expect(move({ text: '1\n25', start: 3, end: 3 }, 'right', true)).toMatchObject({ start: 3, end: 4 })
})
test('every function key does something the engine knows', () => {
  for (const p of readyKeypads()) for (const c of p.keys.flat()) if (c && /^t:.*\($/.test(c) && c !== 't:(') {
    const row = compute([c.slice(2) + '1, 1)'], new Set(), []).rows[0]
    expect(row.spans.some(s => s.kind === 'fn'), c).toBe(true)
  }
})

test('exchange rates', () => {
  setRates({ USD: '1', LBP: '89500', EUR: '0.8' })
  expect(convert('100', 'currency', 'USD', 'LBP')).toBe('8950000')
  expect(convert('8', 'currency', 'EUR', 'USD')).toBe('10')
  expect(compute([formula('8', 'currency', 'EUR', 'LBP')], new Set(), []).total.toFixed()).toBe('895000')
  expect(cleanQuotes(BUILT_IN)).toEqual(BUILT_IN)
  for (const bad of [null, {}, { date: '2026-12-22', rates: { LBP: '1' } }, { date: 'x', rates: BUILT_IN.rates }, { ...BUILT_IN, rates: { ...BUILT_IN.rates, LBP: '0' } }]) expect(cleanQuotes(bad)).toBe(null)
  expect(cleanOwn({ LBP: 89500, USD: 2, XXX: 1, EUR: 'a' })).toEqual({ LBP: '89500' })
})
