import { expect, test } from 'vitest'
import { keepOrder } from '../src/edit'
import { compute } from '../src/engine'
import { examples } from '../src/examples'
import { BUILT_IN } from '../src/rates'

const now = Date.UTC(2026, 11, 23) / 864e5
const run = (s: string) => compute(s.split('\n').map(l => keepOrder(l, 0).text), new Set(), [{ name: 'Half', value: '.5' }, { name: 'Quarter', value: '.25' }], 'deg', [], now, BUILT_IN.rates, { clock: Date.UTC(2026, 11, 23, 6, 10) })

test('every example has a result on every line', () => {
  for (const lang of ['ar', 'en'] as const) for (const g of examples(lang, 2027)) for (const s of g.lines) for (const r of run(s).rows) {
    expect(r.error, s).toBeFalsy()
    expect(r.value ?? r.solution, s).toBeTruthy()
  }
})
test('a month or a measure behind a sum is a label', () => {
  for (const [s, want] of Object.entries({
    '(5000 - 200) / 2 / 3 april': '800', '(5000 - 200) / 2 / 3 may': '800', '4800 / 2 / 3 نيسان': '800', '100 + 5 + 3 april': '108', '100 + 200 + 7 آذار': '307', '40 * 12 june': '480',
    'half of 80': '40', 'a quarter of 80 + 5': '25', 'a third of 90': '30', 'three quarters of 80': '60', '100 + half of 80': '140', 'Half * 80': '40', '10Half': '5', '1.5 * 2 hole diameter in mm': '3',
  })) expect.soft(String(run(s).rows[0].value), s).toBe(want)
  // never the bare number when a conversion was asked for
  for (const s of ['12 in in cm', '5 feet long in cm']) expect.soft(String(run(s).rows[0].value), s).not.toMatch(/^(12|5)$/)
  for (const s of ['3 april + 45', '45 days + 3 april', 'today + 3 days']) expect.soft(run(s).rows[0].kind, s).toBe('date')
})
