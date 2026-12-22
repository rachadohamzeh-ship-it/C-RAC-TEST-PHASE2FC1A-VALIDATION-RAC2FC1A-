import { expect, test, describe } from 'vitest'
import { compute, format, type Format } from '../src/engine'

const F: Format = { decimals: 3, rounding: 'half', fixed: false, group: false }
const C = [{ name: 'Half', value: '.5' }, { name: 'Quarter', value: '.25' }]
const calc = (text: string, ex: number[] = []) => {
  const r = compute(text.split('\n'), new Set(ex), C)
  return { rows: r.rows.map(x => x.error ? '!' + x.error : x.value ? format(x.value, F) : ''), total: format(r.total, F) }
}
const one = (s: string) => calc(s).rows[0]

describe('screenshots of the reference app', () => {
  test('first note', () => expect(calc('jinko\n390 / 10 * 7\n350 * 7\n')).toEqual({ rows: ['', '273', '2450', ''], total: '2723' }))
  test('references', () => expect(calc('This is comment!!\n80 + 70 + 100\n20 + 30\n$2 - $3')).toEqual({ rows: ['', '250', '50', '200'], total: '500' }))
  test('constant and action', () => { expect(one('10Half')).toBe('5'); expect(one('10 *2')).toBe('20') })
})

test.each([
  ['2+3*4', '14'], ['(2+3)*4', '20'], ['2^3^2', '512'], ['-2^2', '-4'], ['2^-1', '0.5'], ['0.1+0.2', '0.3'],
  ['200 + 10%', '220'], ['200 - 10%', '180'], ['200 * 10%', '20'], ['10%', '0.1'], ['100+50+10%', '165'],
  ['100 / 10Half', '20'], ['2(3+4)', '14'], ['10 mod 3', '1'], ['5 * -3', '-15'],
  ['1,000 + 2,500.5', '3500.5'], ['3x5', '15'], ['٥ × ٣٫٥', '17.5'], ['8 ÷ 2', '4'], ['max(1,200)', '200'],
  ['lkm_kml(8)', '12.5'], ['sqrt(16)', '4'], ['round(2.345;2)', '2.35'],
  ['10 +', '10'], ['5 * (3 + 2', '25'], ['5 + 5 = ', '10'], ['5+5 = 11', '10'],
  ['قهوة 20 + 30 شاي', '50'], ['40 // 50', '40'], ['22/12/2026', ''], ['hello', ''], ['', ''], ['+', ''], ['//', ''],
  ['10 / 0', '!math'], ['10 20', '!syntax'], ['* 5', '!syntax'], ['sqrt(-1)', '!math'], ['9^9^9^9', '!math'], ['$9', '!ref'], ['$1', '!cycle'], ['5 $', '5'],
])('%s → %s', (a, b) => expect(one(a)).toBe(b))

test('variables, single and multi-word, Arabic', () => {
  expect(calc('الإيجار = 500\nسعر الدولار\u200e = 89500\nالإيجار + 10%\n2 * سعر الدولار').rows).toEqual(['500', '89500', '550', '179000'])
})
test('a variable uses the nearest definition above', () => {
  expect(calc('x = 1\nx = x + 5\nx').rows).toEqual(['1', '6', '6'])
})
test('forward references and cycles', () => {
  expect(calc('$2 * 2\n5').rows).toEqual(['10', '5'])
  expect(calc('$2\n$1').rows).toEqual(['!cycle', '!cycle'])
})
test('excluded line stays usable but leaves total and subtotal', () => {
  expect(calc('89500\n25 * $1\nSubtotal\n10\nمجموع فرعي', [0])).toEqual({ rows: ['89500', '2237500', '2237500', '10', '10'], total: '2237510' })
})
test('format', () => {
  const v = (s: string) => compute([s], new Set(), []).rows[0].value!
  expect(format(v('2237500.5'), { ...F, group: true })).toBe('2,237,500.5')
  expect(format(v('-1234567'), { ...F, group: true })).toBe('-1,234,567')
  expect(format(v('2'), { ...F, fixed: true, decimals: 2 })).toBe('2.00')
  expect(format(v('10/3'), F)).toBe('3.333')
  expect(format(v('2/3'), { ...F, rounding: 'down' })).toBe('0.666')
  expect(format(v('10/3'), { ...F, rounding: 'up' })).toBe('3.334')
  expect(format(v('0-0.00001'), F)).toBe('0')
  expect(format(v('10^30'), F)).toBe('1e+30')
})
