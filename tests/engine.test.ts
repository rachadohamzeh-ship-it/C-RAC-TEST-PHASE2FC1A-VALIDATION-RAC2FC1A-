import { expect, test, describe } from 'vitest'
import { checkFunction, compute, format, type Format } from '../src/engine'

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
  ['lkm_kml(8)', '12.5'], ['sqrt(16)', '4'], ['round(2.345, 2)', '2.35'],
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

test('grammar screenshot of the reference app', () => {
  expect(calc('Steak: 3,400.5 * 2\nWine : 12,000.0\nBeer : 450.0 * 3\n\n0.15 ; Tax rate\n\nsum($1, $3)\n@ rdown($7 * $5, 1)').rows)
    .toEqual(['6801', '12000', '1350', '', '0.15', '', '20151', '3022.6'])
})
test.each([
  ['لحمة 2: 3400 * 2', '6800'], ['10 ; 5 apples', '10'], ['10 ؛ 5', '10'], ['15٪', '0.15'], ['; 5', ''], ['5:', ''],
  ['5!', '120'], ['2.5!', '!math'], ['nPr(5, 2)', '20'], ['nCr(5,2)', '10'], ['√16 + 1', '5'], ['2√(9)', '6'], ['cbrt(27)', '3'],
  ['sin(π)', '0'], ['cos(pi)', '-1'], ['2π', '6.283'], ['log(1000)', '3'], ['log2(8)', '3'], ['ln(exp(2))', '2'], ['log(0)', '!math'],
  ['floor(-2.5)', '-3'], ['ceil(2.1)', '3'], ['rup(2.11, 1)', '2.2'], ['rdown(1234, -2)', '1200'], ['sum(1, 2, 3)', '6'], ['avg(1, 2)', '1.5'],
])('%s → %s', (a, b) => expect(one(a)).toBe(b))
test('degrees', () => {
  const deg = (s: string) => { const x = compute([s], new Set(), [], 'deg').rows[0]; return x.error ?? format(x.value!, F) }
  expect([deg('sin(30)'), deg('tan(45)'), deg('atan(1)'), deg('tan(90)')]).toEqual(['0.5', '1', '45', 'math'])
})
test('@ lines are usable but not counted', () => {
  expect(calc('@ 89500 ; rate\n25 * $1\nSubtotal')).toEqual({ rows: ['89500', '2237500', '2237500'], total: '2237500' })
})
test('checkboxes', () => {
  expect(calc('☑ milk: 10\n☐ bread: 5\n☑ 3')).toEqual({ rows: ['10', '', '3'], total: '13' })
})
test('Ans is the result above', () => {
  expect(calc('5\nnote\nAns * 2\nAns + 1').rows).toEqual(['5', '', '10', '11'])
  expect(one('Ans')).toBe('!ref')
})
test('a range containing itself is a cycle', () => expect(calc('1\nsum($1, $2)').rows[1]).toBe('!cycle'))
test('bankers rounding', () => {
  const v = (s: string) => format(compute([s], new Set(), []).rows[0].value!, { ...F, decimals: 0, rounding: 'even' })
  expect([v('2.5'), v('3.5')]).toEqual(['2', '4'])
})

test.each([['lkm_kml()', ''], ['lkm_kml())', ''], ['lkm_kml)', ''], ['5 * 8lkm_kml(100)', '40'], ['5 * (3 + )', '15'], ['max(1, )', '1'],
  ['lkm_kml(270)', '0.37'], ['lkm_kml(190)', '0.526'], ['lkm_kml(4)', '25'], ['5 * ', '5']])('screen recording: %s → %s', (a, b) => expect(one(a)).toBe(b))
test('second screen recording', () => {
  expect(calc('10 *2\nlog(10)\ncos(30)\n√25\n\nok, done 47×5\n\n$4 * $4\n22/12/2026: 26')).toEqual({ rows: ['20', '1', '0.154', '5', '', '235', '', '25', '26'], total: '312.154' })
  expect(one('ok, done. 47×5')).toBe('235')
  expect(one('round(3.14159, 2)')).toBe('3.14')
  expect(one('cos(30)√25')).toBe('0.771')
  expect(calc('10 *2\nSubtotal').rows).toEqual(['20', '20'])
})
test('@ before or after a label', () => {
  expect(calc('@ سعر الدولار: 4\n25 * $1')).toEqual({ rows: ['4', '100'], total: '100' })
  expect(calc('rate: @ 4\n25 * $1').total).toBe('100')
  expect(calc('☑ @ rate: 4\n1').total).toBe('1')
  expect(calc('a@b.com: 4').total).toBe('4')
})

describe('functions of the user', () => {
  const fn = (name: string, params: string, body: string) => ({ name, params: params.split(' '), body })
  const FN = [fn('ربح', 'x', 'x * 0.15'), fn('margin', 'sell cost', '(sell - cost) / sell * 100'), fn('usd', 'x', 'x * $1'), fn('net price', 'x', 'x - ربح(x)'), fn('half', 'n', '2n * Quarter')]
  const run = (text: string, functions = FN) => compute(text.split('\n'), new Set(), C, 'rad', functions).rows.map(r => r.error ? '!' + r.error : r.value ? format(r.value, F) : '')
  test('calls', () => {
    expect(run('ربح(200)')).toEqual(['30'])
    expect(run('ربح\u200e(٢٠٠) + 5')).toEqual(['35'])
    expect(run('margin(100, 80)\nMargin(100، 80)')).toEqual(['20', '20'])
    expect(run('89500\nusd(2) + 1')).toEqual(['89500', '179001'])
    expect(run('net price(200)\nربح(ربح(200))\n2ربح(100)\nhalf(10)')).toEqual(['170', '4.5', '30', '5'])
    expect(run('sum(ربح(100), ربح(200))\ns = ربح(100)\ns * 2')).toEqual(['45', '15', '30'])
    expect(run('ربح 200\nربح(')).toEqual(['200', ''])
    expect(run('ربح(10 + 10%)\nربح(100')).toEqual(['1.65', '15'])
  })
  test('a name used in the note does not reach inside a function', () => {
    expect(run('x = 7\ncost = 3\nربح(100)\nx')).toEqual(['7', '3', '15', '7'])
  })
  test('mistakes show', () => {
    expect(run('margin(5)\nربح(1, 2)\nusd(1)')).toEqual(['!syntax', '!syntax', '!ref'])
    expect(run('usd(3)')).toEqual(['!cycle'])
    expect(run('f(1)', [fn('f', 'x', '1 / (x - 1)')])).toEqual(['!math'])
    expect(run('f(1)\n2', [fn('f', 'x', 'g(x)'), fn('g', 'x', 'f(x)')])).toEqual(['!cycle', '2'])
    const deep = Array.from({ length: 40 }, (_, i) => fn('f' + i, 'x', i ? `f${i - 1}(x) + f${i - 1}(x)` : 'x'))
    expect(run('f39(1)\n3', deep)).toEqual(['!math', '3'])
  })
  test('checked before saving', () => {
    const check = (params: string, body: string) => checkFunction(fn('new', params, body), FN, C)
    for (const [p, b] of [['x', 'x * 0.15'], ['x', '= x + 10%'], ['بيع كلفة', '(بيع - كلفة) ÷ بيع'], ['x', '1 / (x - 1)'], ['x', '√x + sin(x) + sum($1, $3)'], ['x', 'margin(x, Half)']]) expect(check(p, b), b).toBe(null)
    expect(check('x', 'x * tax')).toEqual({ word: 'tax' })
    expect(check('x', 'x + Ans')).toEqual({ word: 'Ans' })
    for (const b of ['x *', '(', 'x = 3', 'x 3', 'margin(x)', 'x * ()']) expect(check('x', b), b).toEqual({ error: 'syntax' })
    expect(check('x', 'new(x)')).toEqual({ error: 'cycle' })
  })
})
