import { expect, test } from 'vitest'
import { keepOrder } from '../src/edit'
import { compute } from '../src/engine'
import { BUILT_IN } from '../src/rates'

const run = (s: string) => compute(s.split('\n').map(l => keepOrder(l, 0).text), new Set(), [], 'deg', [], Date.UTC(2026, 11, 23) / 864e5, BUILT_IN.rates, {})
/** price/unit of every line, "*" at the cheapest, and the total */
const told = (s: string) => {
  const r = run(s)
  return r.rows.map(x => x.error ? '!' : !x.value ? '-' : String(x.value.toDecimalPlaces(4)) + (x.offer ? '/' + x.offer.unit + (x.offer.over?.isZero() ? '*' : '') : '')).join(' ') + ' = ' + r.total.toDecimalPlaces(4)
}
test('prices per unit, and the cheapest of them', () => {
  for (const [s, want] of Object.entries({
    '٣ ليتر ب١٢ دولار\n٤ ليتر ب١٥ دولار\n٥ ليتر ب١٧.٥ دولار': '4/لتر 3.75/لتر 3.5/لتر* = 0',
    '3 كيلو تفاح ب 15': '5/كيلو = 0',
    'كيلو ب 5\n500 غرام ب 3\nنص كيلو ب 2': '5/كيلو 6/كيلو 4/كيلو* = 0',
    '6 × 330 مل ب 4\n1.5 لتر ب 1.25\n2 لتر ب 1.5': '2.0202/لتر 0.8333/لتر 0.75/لتر* = 0',
    '330 مل × 6 ب 4': '2.0202/لتر = 0',
    '4 علب 400 غرام ب 10': '6.25/كيلو = 0',
    '72 حفاضة ب 15\n40 حفاضة ب 9': '0.2083/حفاضة* 0.225/حفاضة = 0',
    '6 بيضات ب 3\n30 بيضة ب 11': '0.5/بيضة 0.3667/بيضة* = 0',
    'المراعي 2 لتر ب 6.5 دولار\nنادك 1 لتر ب 3 دولار': '3.25/لتر 3/لتر* = 0',
    'المراعي: 2 لتر ب 6.5\nنادك: 1 لتر ب 3': '3.25/لتر 3/لتر* = 0',
    '3 ليتر ب 12 دولار - 10%\n3 ليتر ب 11 دولار': '3.6/لتر* 3.6667/لتر = 0',
    'كيلو ب مية ألف\n3 كيلو ب 250 ألف': '100000/كيلو 83333.3333/كيلو* = 0',
    '200 غرام قهوة بخمسة': '25/كيلو = 0',
    '3 لتر 12 دولار': '4/لتر = 0', '3 L for 12\n2 L for $7': '4/L 3.5/L* = 0',
    // a blank line begins another comparison
    '500 غ ب 3\n1 كغ ب 5.5\n\n2 لتر ب 3\n1 لتر ب 2': '6/كيلو 5.5/كيلو* - 1.5/لتر* 2/لتر = 0',
    // a shopping list stays one, and other sums keep their meaning
    'كيلو تفاح ب 5\nكيلو موز ب 3': '5 3 = 8', 'خبز ب 3\nتكسي ب 5': '3 5 = 8', 'كيلو ب 5': '5 = 5',
    '3 كيلو × 4': '12 = 12', '2 ب 5': '! = 0', '2 كيلو ب 3 دولار + 5': '! = 0', '100 دولار ب 89500': '! = 0',
  })) expect.soft(told(s), s).toBe(want)
})
test('different currencies are compared by the exchange rate', () => {
  const r = run('3 كيلو ب 500 ألف ليرة\n2 كيلو ب 4 دولار').rows
  expect(r[0].offer!.over!.isZero()).toBe(true)
  expect(r[1].offer!.over!.toNumber()).toBeCloseTo(2 / (500000 / 3 / Number(BUILT_IN.rates.LBP)) - 1, 6)
  expect(r[0].rated).toEqual(['LBP'])
})
