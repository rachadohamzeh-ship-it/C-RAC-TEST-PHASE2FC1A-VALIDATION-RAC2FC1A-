import { expect, test, describe } from 'vitest'
import { checkFunction, compute, format, moneyPlaces, toNum, formatDate, type Format, asFraction, formatBase, formatTime } from '../src/engine'
import { BUILT_IN } from '../src/rates'
import { keepOrder } from '../src/edit'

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
  ['10 / 0', '!math'], ['10 20', '!syntax'], ['* 5', '!syntax'], ['sqrt(-1)', '!math'], ['9^9^9^9', '!math'], ['$9', '9'], ['$1', '!cycle'], ['5 $', '5'],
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

describe('written as people write', () => {
  const day = 20809 // 22/12/2026
  const run = (text: string, functions = [] as { name: string; params: string[]; body: string }[]) => {
    const r = compute(text.split('\n'), new Set(), C, 'rad', functions, day)
    return [...r.rows.map(x => x.error ? '!' + x.error : !x.value ? '' : x.kind === 'date' ? formatDate(x.value) : format(x.value, F) + (x.kind === 'days' ? 'd' : '')), format(r.total, F)]
  }
  const each = (list: Record<string, string>) => { for (const [s, want] of Object.entries(list)) expect(run(s)[0], s).toBe(want) }
  test('percent of', () => each({
    '15% of 490': '73.5', '15% من 490': '73.5', '١٥٪ من ٤٩٠': '73.5', 'خصم 15% من السعر 490': '73.5', '15% of (400 + 90)': '73.5', '200 + 15% of 490': '273.5', '15% of 490 + 10': '83.5',
    '15% of': '0.15', '10% من السعر + 5': '5.1', '200 + 10% من البائع': '220', 'خصم من 5': '5', '10% of -50': '-5',
  }))
  test('thousands and millions', () => each({
    '3k earnings / 5 people': '600', '3K * 2': '6000', '2M': '2000000', '1.5bn': '1500000000', '3 آلاف': '3000', '3 ألف + 1': '3001', '2.5 مليون': '2500000', '4 مليارات': '4000000000', '3 thousand': '3000',
    '3 آلاف و500': '3500', '3 آلاف و\u200e 500': '3500', '2 مليون و300 ألف و50': '2300050', '12 ألفًا': '12000', '3k x 5': '15000', '10k%': '100',
    '5m': '5', '5 k': '5', '5km': '5', '5 kg': '5', 'ألف مبروك 5': '5', 'max(3k, 2)': '3000', '3 آلاف و5 آلاف': '8000',
  }))
  test('a name of the note wins over a unit', () => expect(run('k = 7\n3k')[1]).toBe('21'))
  test('dates', () => each({
    '22/12/2026 + 43 days': '03/02/2027', '22/12/2026 + 43 يوم': '03/02/2027', '22/12/2026 + 43': '03/02/2027', '22/12/2026 - 2 weeks': '08/12/2026', '31/1/2026 + 1 month': '28/02/2026', '29/2/2024 + سنة': '28/02/2025',
    '22/12/2026 + شهرين': '22/02/2027', '22/12/2026 + 3 أشهر + 5 أيام': '27/03/2027', '22/12/2026 + 2 * 3 أسابيع': '02/02/2027', '43 days + 22/12/2026': '03/02/2027', '15/1/2026 - 13 months': '15/12/2024',
    '31/12/2026 - 22/12/2026': '9d', '22/12/2026 - 31/12/2026': '-9d', '31/12/2026 - 22/12/2026 + 1': '10d', '(31/12/2026 - 22/12/2026) * 50': '450', 'موعد التسليم: 22/12/2026 + 10 أيام': '01/01/2027',
    'اليوم + 3 أيام': '25/12/2026', 'today + 1 week': '29/12/2026', '1/1/2027 - اليوم': '10d', 'باقي 1/1/2027 - اليوم': '10d', 'اليوم - 1/1/2026': '355d', '1/3/2024 - 28/2/2024': '2d',
  }))
  test('dates and words outside a sum stay text', () => each({
    '22/12/2026': '', '22/12/2026: 26': '26', '22/12/2026 قهوة 5': '5', 'قهوة 5 22/12/2026': '5', '22/12/2026 5 + 3': '8', '22/12/2026 - إيجار 500': '-500', '31/2/2026 + 5': '!math', '500 - 22/12/2026': '500',
    'مصروف اليوم 50': '50', 'مصروف اليوم - 50': '-50', 'اليوم': '', 'today 5': '5', '3 أيام * 50': '150', '5 سنوات + 3 أشهر': '63', 'شهر 5': '5', '22/12/2026 -': '',
  }))
  test('dates of other lines, and totals', () => {
    expect(run('البداية: 22/12/2026\n$1 + 10 أيام\n$2 - $1\n$3 * 50\n7')).toEqual(['', '01/01/2027', '10d', '500', '7', '507'])
    expect(run('بداية = 22/12/2026\nمدة = 2\nبداية + مدة شهر\n$3 - بداية')).toEqual(['', '2', '22/02/2027', '62d', '2'])
    expect(run('5\n22/12/2026 + 1\nمجموع فرعي\nsum($1, $2)')).toEqual(['5', '23/12/2026', '5', '5', '10'])
  })
  test('what makes no sense is an error', () => each({
    '(22/12/2026 + 1) * 2': '!syntax', '22/12/2026 + 10%': '!syntax', '22/12/2026 + 1.5 days': '!math', '22/12/2026 + 9999999 days': '!math', 'round(22/12/2026 + 1)': '!syntax', '1/1/2026 + 2/1/2026': '!syntax',
  }))
  test('in functions of the user', () => {
    const f = { name: 'تسليم', params: ['n'], body: 'اليوم + n يوم' }
    expect(checkFunction(f, [], C)).toBe(null)
    expect(checkFunction({ ...f, body: '15% من n + 3k' }, [], C)).toBe(null)
    expect(run('عمولة(1000)', [{ name: 'عمولة', params: ['n'], body: '15% من n + 3k' }])[0]).toBe('3150')
    expect(run('d(3)', [{ name: 'd', params: ['n'], body: '22/12/2026 + n weeks' }])[0]).toBe('12/01/2027')
  })
})

describe('said in words', () => {
  const row = (s: string) => compute([s], new Set(), C, 'rad', [], 20809).rows[0]
  const each = (list: Record<string, string>) => { for (const [s, want] of Object.entries(list)) { const r = row(s); expect.soft(r.error ? '!' + r.error : !r.value ? '' : r.kind ? formatDate(r.value) : format(r.value, F), s).toBe(want) } }
  test('the user\u2019s own sentences', () => {
    each({ 'وصلني نصف المئة': '50', 'دفع لي كل شهر ٢٠٠ دولار على مدى سنتين': '4800', 'دفع لي كل شهر ٢٠٠\u200e دولار على مدى سنتين': '4800' })
    expect(row('دفع لي كل شهر ٢٠٠ دولار على مدى سنتين').read).toBe('200 × 24')
    expect(row('وصلني نصف المئة').read).toBe('1/2 × 100')
    expect(row('200 + 5').read).toBe(null)
  })
  test('operators', () => each({
    '500 زائد 200': '700', '500 ناقص 10%': '450', '5 ضرب 3': '15', '500 تقسيم 4': '125', '500 على 4 أشخاص': '125', 'قسّم 500 على 4': '125', '500 مقسوم على 4': '125', '500 تقسيم على 4': '125',
    'اشتريت 3 كيلو تفاح بسعر 2.5': '7.5', '100 دولار بسعر 89500': '8950000', 'ضريبة 11% على 500': '55', '15 بالمئة من 490': '73.5', '200 + 10 بالمئة': '220', '50 قهوة و20 شاي': '70', 'دفعت 50 و 20': '70', '5 دولار و20 سنت': '5.2',
    '5 plus 3 times 2': '11', '500 divided by 4': '125', '3 وجبات زائد توصيل 5': '8',
  }))
  test('numbers', () => each({
    'خمسة زائد ثلاثة': '8', 'خمسمئة زائد مئتين': '700', 'خمسة وعشرين ألف وثلاثمئة': '25300', 'خمسة عشر ضرب اثنين': '30', 'مليون ومئتين ألف': '1200000', 'مليون و200 ألف': '1200000', 'ألف وتسعمائة وخمسة وتسعين': '1995', 'وصلني خمسين': '50',
    'ألفين': '2000', 'ثلاث مئة': '300', 'ثلاثة آلاف وخمسين': '3050', '3 آلاف وخمسمئة': '3500', 'ألف و500 * 2': '3000', 'خمستعش زائد تلاتين': '45', 'خمسميه': '500', '5 ونصف': '5.5', '3 آلاف ونصف': '3500', 'مليون ونصف': '1500000', 'خمسة وربع': '5.25', 'مئتين ونصف': '250', 'مليونين ونصف': '2500000', 'خمسين قهوة وعشرين شاي': '70',
    '22/12/2026 + خمسة أيام': '27/12/2026',
  }))
  test('fractions', () => each({ 'نصف 80': '40', 'ربع 200 + 10': '60', '100 / نصف 80': '2.5', 'نصف (10 + 20)': '15', 'ثلثي 90': '60', 'نص الألف': '500', 'نصف من 80': '40' }))
  test('so much per month, for so long', () => each({
    'كل شهر 200 على مدى سنتين': '4800', 'على مدى سنتين دفع لي كل شهر 200': '4800', '200 شهريًا لمدة سنة': '2400', '200 دولار بالشهر لسنتين': '4800', '200 في الشهر لمدة سنة ونصف': '3600', 'كل يوم 5 لمدة أسبوعين': '70', 'كل شهر 200 + 50 لمدة سنة': '3000',
    'كل شهر 200 لمدة سنة - 100': '2300', 'كل 3 أشهر 200 على مدى سنتين': '1600', 'كل شهر مئتين لمدة ثلاث سنوات': '7200', 'كل شهر 100 لمدة سنة و6 أشهر': '1800', '200 per month for 2 years': '4800', '200 a month for 3 months': '600', 'كل أسبوع 50 لمدة سنة': '2600', 'كل يوم 10 لمدة شهر': '300',
    'كل شهر 200': '200', 'كل شهر 300 على 5 سنوات': '18000', 'دفعت 500 خلال 3 أيام': '500', 'مدة 3 أيام': '3', '20 * 3 أيام': '60',
  }))
  test('ordinary words stay words', () => each({
    'ألف مبروك': '', 'ست البيت': '', 'فاتورة مية': '', 'فاتورة مية 50': '50', 'خمسة تفاح 20': '20', 'وزن زائد 5': '5', 'كيلو واحد 5': '5', 'نصف كيلو 20': '20', 'دفعت 300 على الحساب': '300', 'قهوة وخمسة شاي 20': '20', 'خمسة تفاح ثلاثة موز': '',
    'قهوة على الطريق 5': '5', 'خلال سنة': '', 'سلفة على مدى سنة 500': '500', 'كل واحد 5': '5', 'وصل 5': '5', 'a 5': '5', 'مصروف اليوم 50': '50', 'نص الرسالة 5': '5', 'مجموع زائد': '', '500 زائد': '500', 'ضرب 5': '5', 'قهوة وشاي 5': '5',
  }))
  test('names of the note win', () => {
    const r = compute(['خمسة = 7', 'خمسة زائد 1', 'نصف = 3', '2 * نصف'], new Set(), C).rows.map(x => String(x.value))
    expect(r).toEqual(['7', '8', '3', '6'])
  })
})

test('a third of three is exactly one', () => {
  const v = (s: string) => compute([s], new Set(), []).rows[0].value?.toFixed()
  for (const s of ['كم ثلث الثلاثة؟', '1/3*3', '1/3 + 1/3 + 1/3', 'floor(1/3*3)', '3(1/3)']) expect(v(s), s).toBe('1')
  expect(v('1/3')).toBe('0.3333333333333333333333333333333333')
  expect(v('12345678901234567890123456789012 + 1')).toBe('12345678901234567890123456789013')
  expect(v('كم نصف 80؟')).toBe('40')
  expect(v('١٧ بالمئة من ٣٧٠')).toBe('62.9')
})

describe('a complete calculator', () => {
  const show = (r: { value: any; kind: string | null; error: string | null }) => r.error ? '!' + r.error : !r.value ? '' : r.kind === 'time' ? formatTime(r.value) : r.kind === 'date' ? formatDate(r.value) : format(r.value, { ...F, decimals: 6 })
  const each = (list: Record<string, string>, angle: 'deg' | 'rad' = 'deg') => { for (const [s, want] of Object.entries(list)) expect.soft(show(compute([s], new Set(), C, angle, [], 20809).rows[0]), s).toBe(want) }
  const note = (s: string) => { const r = compute(s.split('\n'), new Set(), []); return [...r.rows.map(show), r.time ? formatTime(r.total) : r.total.toFixed()] }
  test('pasted signs', () => each({ '5²': '25', '2 * 3³ + 1': '55', '10⁻²': '0.01', '(1+2)²': '9', '1e5 * 2': '200000', '1.5e3': '1500', '2e-3': '0.002', '|−5|': '5', '3 + |2 - 7| * 2': '13', '5½': '5.5', '½ * 8': '4', 'غرفة 20 م²': '20', 'قهوة | 5': '5', '3 em 5': '!syntax' }))
  test('times', () => each({
    '2:30 + 1:45': '4:15', '3 ساعات و20 دقيقة': '3:20', '2h 30m + 1h 45m': '4:15', '2h30m': '2:30', 'ساعتين وربع': '2:15', 'ساعة ونصف': '1:30', '3 ساعات + 20 دقيقة': '3:20', '3 hours and 20 minutes': '3:20', '٢:٣٠ + ٠:٤٥': '3:15',
    '2:30 * 2': '5:00', '2 * 2:30': '5:00', '5:00 / 2': '2:30', '5:00 / 0:30': '10', 'نصف 5:00': '2:30', '1:00 - 2:30': '-1:30', '1:59:30 + 0:00:45': '2:00:15', '2:00 + 10%': '2:12', '8:30 إلى 17:15': '8:45', 'من 22:00 إلى 6:30': '8:30', 'دوام: 8:30 ص إلى 5:15 م': '8:45', '9:00 am to 5:00 pm': '8:00',
    'hours(2:30) * 20': '50', 'hours(3 ساعات و30 دقيقة)': '3.5', 'time(2.5)': '2:30', 'sum(2:30, 1:45)': '4:15', 'avg(2:00, 3:00)': '2:30', 'أحمد: 2:30': '2:30', 'موعد 8:30': '8:30', '2:30 + 45 دقيقة': '3:15',
    '2:30 + 5': '!syntax', '2:30 * 1:00': '!syntax', 'sin(2:30)': '!syntax', '50 / 2:30': '!syntax', '22/12/2026 + 5 ساعات': '!syntax',
  }))
  test('what was a number stays one', () => each({
    '3 ساعات * 20': '60', '(3 ساعات + 2 ساعات) * 20': '100', '40 دقيقة + 50 دقيقة': '90', 'شاي 5 دقائق': '5', '8:30 قهوة 5': '5', 'الساعة 8:30: قهوة 5': '5', 'قهوة 5 الساعة 8:30': '5', 'تاكسي ساعة 8': '8', 'بند 5: 500': '500', 'بند 5:500': '500', 'if 5': '5', '8:30 - قهوة 5': '-5', '8:30 - 5': '!syntax', 'e 5': '5', '5 > 3': '!syntax', 'إذا 5': '5', 'نص ساعة 8': '8', 'ساعتين 40': '40', '3 ساعات و20 شاي': '23',
  }))
  test('times in totals', () => {
    expect(note('2:30\n1:45\nمجموع فرعي\nsum($1, $2)')).toEqual(['2:30', '1:45', '4:15', '4:15', '8:30'])
    expect(note('2:30\n20\nhours($1) * $2\nمجموع فرعي')).toEqual(['2:30', '20', '50', '70', '70'])
  })
  test('functions', () => each({
    'log(8, 2)': '3', 'log(1000)': '3', 'root(27, 3)': '3', 'root(-8, 3)': '-2', 'root(81, 4)': '3', 'root(-4, 2)': '!math', 'gcd(12, 18)': '6', 'gcd(12, 18, 8)': '2', 'lcm(4, 6)': '12', 'gcd(1.5, 3)': '!math',
    'median(3, 9, 5)': '5', 'median(1, 2, 3, 10)': '2.5', 'stdev(2, 4, 6)': '2', 'stdevp(2, 4, 6)': '1.632993', 'var(2, 4, 6)': '4', 'stdev(5)': '!math',
    'e^2': '7.389056', '3 * e': '8.154845', 'ln(e)': '1', 'sec(60)': '2', 'csc(30)': '2', 'cot(45)': '1', 'cot(90)': '0', 'csc(0)': '!math', 'sinh(asinh(2))': '2', 'deg(π)': '180', 'sin(rad(180))': '0.054804',
    'loan(10000, 6%, 24)': '443.206103', 'loan(10000, 6, 24)': '443.206103', 'loan(1200, 0, 12)': '100', 'قسط(1200, 0, 12)': '100', 'compound(1000, 5%, 2)': '1102.5', 'compound(1000, 12, 1, 12)': '1126.82503',
  }))
  test('degree sign', () => { each({ 'sin(30°)': '0.5' }, 'rad'); each({ 'sin(30°)': '0.5', 'حرارة 30° 5': '!syntax' }) })
  test('conditions', () => {
    each({ 'if(5 > 3, 10, 20)': '10', 'if(5 < 3, 10, 20)': '20', 'if(5 = 5, 1, 0)': '1', 'if(5 ≠ 5, 1, 0)': '0', 'if(5 <= 4, 1, 1/0)': '!math', 'if(5 >= 4, 1, 1/0)': '1', 'إذا(2 > 1, 7, 8) + 1': '8', 'if(1 > 2, 1, if(3 > 2, (4), 5)) * 2': '8', 'if(2:30 > 2 ساعات, 1, 0)': '1', 'if(5 > 3, 1)': '!syntax' })
    expect(note('1500\nif($1 > 1000, $1 - 10%, $1)\nخصم = if($1 = 0, 0, 5/$1)').slice(0, 2)).toEqual(['1500', '1350'])
    const f = { name: 'سعر', params: ['x'], body: 'if(x >= 100, x - 10%, x)' }
    expect(checkFunction(f, [], [])).toBe(null)
    expect(compute(['سعر(200)', 'سعر(50)'], new Set(), [], 'rad', [f]).rows.map(show)).toEqual(['180', '50'])
    const wage = { name: 'أجر', params: ['t'], body: 'hours(t) * 20' }
    expect(checkFunction(wage, [], [])).toBe(null)
    expect(show(compute(['أجر(2:30)'], new Set(), [], 'rad', [wage]).rows[0])).toBe('50')
  })
  test('as a fraction', () => {
    const f = (s: string) => asFraction(compute([s], new Set(), []).rows[0].value!)
    expect(['1/2 + 1/3', '0.75', '-1/3', '5', 'π', '√2'].map(f)).toEqual(['5/6', '3/4', '-1/3', null, null, null])
  })
})

describe('equations, currencies and bases', () => {
  const R = { USD: '1', LBP: '90000', EUR: '0.8', TRY: '50', KWD: '0.3' }
  const show = (r: any) => r.error ? '!' + r.error : !r.value ? '' : r.solution ? r.solution.roots.map((x: any) => format(x, { ...F, decimals: 6 })).join(' , ') : r.base ? formatBase(r.value, r.base) : (r.kind === 'time' ? formatTime(r.value) : format(r.value, { ...F, decimals: 6 })) + (r.currency ? ' ' + r.currency : '')
  const rows = (s: string, angle: 'deg' | 'rad' = 'deg') => compute(s.split('\n'), new Set(), C, angle, [], 20809, R)
  const each = (list: Record<string, string>) => { for (const [s, want] of Object.entries(list)) expect.soft(show(rows(s).rows[0]), s).toBe(want) }
  test('equations', () => each({
    '5x + 3 = 18': '3', '5س + 3 = 18': '3', 'حل: 2(x + 1) = x - 4': '-6', '18 = 5x + 3': '3', 'x^2 = 4': '2 , -2', 'x² - 5x + 6 = 0': '3 , 2', 'x + 5 = 12': '7', 'x = 2x - 4': '4', '3x = 1': '0.333333', 'x/3 + x/6 = 1': '2', '200 + x% = 220': '10',
    'x^2 + 1 = 0': '!none', 'x = x': '!any', 'x + 1 = x + 2': '!none', '(x-1)^2 = 0': '1', '1/x = 4': '0.25', 'x^3 = 27': '3', 'x^3 - 6x^2 + 11x - 6 = 0': '1 , 2 , 3', '2^x = 1000': '9.965784', '√x = 5': '25', 'ln(x) = 1': '2.718282', 'loan(x, 6%, 24) = 443.206103': '10000.000011', '1/x = 0': '!lost',
  }))
  test('what is no equation', () => each({ 'x = 5': '5', 'سعر x = 5': '5', '3 x 5 = 15': '15', '3x5 =': '15', '5 + 3 =': '8', '5 + 3 = 8': '8', 'قهوة ص 5': '5', 'fix 5 = 5': '5', 'if(5 = 5, 1, 0)': '1' }))
  test('equations in a note', () => {
    const r = rows('5x + 3 = 18\n$1 * 2\nx^2 = 4\n$3 + 1\n2x = $1 + 1')
    expect(r.rows.map(show)).toEqual(['3', '6', '2 , -2', '!many', '2'])
    expect(r.total.toFixed()).toBe('6')
    expect(show(rows('sin(x) = 0.5').rows[0]).split(' , ')).toContain('30')
    expect(rows('sin(x) = 0.5').rows[0].solution!.more).toBe(true)
  })
  test('currencies', () => each({
    '100 دولار إلى ليرة': '9000000 LBP', '100 دولار بالليرة': '9000000 LBP', '100 USD to LBP': '9000000 LBP', '100 usd to try': '5000 TRY', '100 دولار إلى ليرة تركية': '5000 TRY', '180,000 ليرة بالدولار': '2 USD', '30 دينار كويتي بالدولار': '100 USD', '8€ in USD': '10 USD',
    '100 دولار + 8 يورو': '110 USD', '100 دولار + 90000 ليرة': '101 USD', '(100 + 50) دولار إلى يورو': '120 EUR', '3 * 20 دولار إلى يورو': '48 EUR', '10 دولار + 10% إلى يورو': '8.8 EUR', '100 USD to GBP': '!rate',
    '100 دولار': '100', '100 دولار + 50 دولار': '150', '100 دولار بسعر 89500': '8950000', '100 دولار بسعر 89500 + 500000 ليرة': '9450000', 'دفعت 300 بالدولار': '300', '5 دولار و20 سنت': '5.2', '20 دينار + 5 دولار': '25', '100 إلى ليرة': '!syntax', 'try 5': '5', '100 دولار في البنك': '100', 'من بيروت إلى صيدا 20': '20', '20 إلى البيت': '20',
  }))
  test('currencies of other lines', () => {
    expect(rows('100 دولار\n8 يورو\n$1 + $2\n$3 إلى ليرة\n$1 * 89500').rows.map(show)).toEqual(['100', '8', '110 USD', '9900000 LBP', '8950000'])
  })
  test('binary and hexadecimal', () => each({
    '0xFF': '255', '0b1010 + 1': '11', '0xFF + 0b1': '256', 'hex(255)': '0xFF', 'bin(10)': '0b1010', '255 to hex': '0xFF', '10 إلى binary': '0b1010', '255 إلى Hexadecimal': '0xFF', '0xff to decimal': '255', 'hex(-255)': '-0xFF', 'hex(1.5)': '!math',
    '12 AND 10': '8', '12 OR 3': '15', '12 XOR 10': '6', 'NOT 5': '-6', '1 << 8': '256', '256 >> 4': '16', '12 & 10': '8', '1 + 1 << 2': '8', '6 AND 3 OR 8': '10', 'hex(0xF0 OR 0x0F)': '0xFF', '1.5 AND 1': '!math', '5 AND': '5', 'tea and 5': '5', '10x5': '50',
  }))
  test('speed', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `sin(x) + x^3 = ${i + 5}`), t = performance.now()
    rows(lines.join('\n'))
    expect(performance.now() - t).toBeLessThan(6000)
    const again = performance.now()
    rows(lines.join('\n'))
    expect(performance.now() - again).toBeLessThan(100)
    console.log('SPEED', Math.round((again - t) / 20), 'ms per equation')
  })
})

test('what does that much cost', () => {
  const row = (s: string) => compute([s], new Set(), [], 'rad', [], 20809).rows[0]
  const v = (s: string) => { const r = row(s); return r.error ? '!' + r.error : r.value ? format(r.value, F) : '' }
  for (const [s, want] of Object.entries({
    'كيلو الخس ب٢٠٠٠ نصف كيلو بقديش؟': '1000', 'كيلو الخس بـ2000، نص كيلو بكم؟': '1000', 'الكيلو بألفين، ربع كيلو قديش': '500', 'نصف كيلو بقديش إذا الكيلو ب 2000': '1000', 'كيلو اللحمة ب 15 دولار 300 غرام بقديش': '4.5',
    '3 كيلو ب 6000 كيلو ونصف بكم؟': '3000', '3 خبزات ب 4.5 و7 خبزات بقديش؟': '10.5', 'الدزينة ب 6 دولار، حبة بكم': '0.5', 'لتر الحليب بسعر 2 نصف لتر بكم': '1', 'كيلو البندورة ب 3 آلاف 2 كيلو بقديش؟': '6000',
    // not such a question
    'كيلو الخس ب2000': '2000', 'قهوة ب5 + 3': '8', '3 كيلو ب6000': '!syntax', 'كيلو ب 6 ونصف كيلو بقديش': '3', 'كم نصف 80؟': '40', 'كم ثلث الثلاثة؟': '1', 'كيلو ب 5 لتر بكم': '5', 'اشتريت 3 كيلو تفاح بسعر 2.5': '7.5', 'بكم 5': '5',
  })) expect.soft(v(s), s).toBe(want)
  expect(row('كيلو الخس ب٢٠٠٠ نصف كيلو بقديش؟').read).toBe('2000 × 0.5')
  expect(row('3 خبزات ب 4.5 و7 خبزات بقديش؟').read).toBe('4.5 ÷ 3 × 7')
})

// What an independent tester typed into the app, with the answers a person expects
test('wrong answers found by a tester', () => {
  const now = Date.UTC(2026, 11, 22) / 864e5
  const run = (s: string, angle: 'deg' | 'rad' = 'deg') => compute(s.split('\n').map(l => keepOrder(l, 0).text), new Set(), [], angle, [], now, BUILT_IN.rates)
  const v = (s: string) => {
    const r = run(s).rows[0]
    if (r.error) return 'err'
    if (!r.value) return ''
    if (r.kind === 'time') return `${r.value.div(3600).trunc()}:${String(r.value.div(60).trunc().mod(60)).padStart(2, '0')}`
    if (r.kind === 'date') return formatDate(r.value)
    return String(r.value.toDecimalPlaces(8)) + (r.currency ? ' ' + r.currency : '')
  }
  for (const [s, want] of Object.entries({
    '2 كيلو + 500 غرام': '2.5', '1 كيلو - 250 غرام': '0.75', '100 متر + 2 كم': '2100', '2 متر + 50 سم': '2.5',
    '1 لتر + 250 مل': '1.25', '1 طن - 200 كيلو': '0.8', '2 يوم + 3 ساعات': '51:00', '2 أسبوع + 3 يوم': '17',
    '2 سنة + 3 أشهر': '27', '50 سنت + 1 دولار': '1.5', '5 كم إلى متر': '5000', '3 كيلو إلى غرام': '3000',
    '90 دقيقة إلى ساعة': '1.5', '100 فهرنهايت إلى مئوية': '37.77777778 °C', 'عشرين دولار + خمسة دولار': '25', 'مئة دولار + 50': '150',
    'عشرين ليرة - 5': '15', 'عشرين تفاحة + خمس تفاحات': '25', '8:30 إلى 17:15 ناقص ساعة': '7:45', '8:30 إلى 17:15 ناقص ساعة استراحة': '7:45',
    '8:30 إلى 17:15 ناقص نص ساعة': '8:15', '17:15 - ساعة': '16:15', '17:15 + ساعتين': '19:15', '17:15 - نص ساعة': '16:45',
    '17:15 + ربع ساعة': '17:30', 'ساعتين + 15 دقيقة': '2:15', 'ساعة - 20 دقيقة': '0:40', '45 دقيقة + ساعة': '1:45',
    'خمس ساعات + 20 دقيقة': '5:20', '3 كيلو ونص × 10': '35', '2 كيلو ونص × 1000': '2500', '3 دولار ونص × 2': '7',
    '3 ونص كيلو × 10': '35', 'كيلو ب 10 كيلو و200 غرام بقديش': '12', 'كيلو ب 10 كيلوين بقديش': '20', 'كيلو ب 10 كيلوين ونص بقديش': '25',
    'كيلوين ب 30 الكيلو بقديش': '15', 'كيلو ب 10 ثلاثة أرباع الكيلو بقديش': '7.5', 'كيلو اللحمة ب 15 دولار كيلو إلا ربع بقديش': '11.25', 'كيلو الخس ب ألفين نص كيلو بقديش': '1000',
    'كيلو الخس ب مليون ونص نص كيلو بقديش': '750000', 'كيلو ب مية ألف نص كيلو بقديش': '50000', 'سعر الكيلو 10 نصف كيلو بقديش': '5', 'دزينة البيض ب 3 بيضة بقديش': '0.25',
    'البيضة ب 10000 دزينة بقديش': '120000', 'تنكة ب 25 نص تنكة بقديش': '12.5', 'كيلو ب 3 دولار 700 غرام بقديش بالليرة': '188589.1812 LBP', 'كيلو الخس ب٢٠٠٠ نصف كيلو بقديش؟': '1000',
    'كيلو ب 3$ 2 كيلو بقديش': '6', '٢٢/١٢/٢٠٢٦ + ٤٣ يوم': '03/02/2027', '٢٢/١٢/٢٠٢٦ + شهر': '22/01/2027', '٢٢/١٢/٢٠٢٦ - ١/١/٢٠٢٦': '355',
    '22 / 12 / 2026 + 43 يوم': '03/02/2027', '2026-12-22 + 10 يوم': '01/01/2027', '22-12-2026 + 10 يوم': '01/01/2027', '22/12/26 + 10 يوم': '01/01/2027',
    '31/2/2026 + 1 يوم': 'err', '31/4/2026 + 1 يوم': 'err', '12/25/2026 + 1 يوم': 'err', 'بعد 45 يوم من 22/12/2026': '05/02/2027',
    'غدا + 3 أيام': '26/12/2026', '22/12/2026 + سنة وشهرين': '22/02/2028', '22/12/2026 + سنة ونص': '22/06/2028', '22/12/2026 + شهر وأسبوع': '29/01/2027',
    '22/12/2026 + شهر ونص': '06/02/2027', 'الفرق بين 500 و 350': '150', 'متوسط 10 و 20 و 30': '20', 'معدل 4 و 6': '5',
    'أكبر 5 و 9': '9', 'جذر 81': '9', 'الجذر التربيعي ل 81': '9', 'ضعف 50': '100',
    'مربع 5': '25', '5 تربيع': '25', 'سالب 5 + 10': '5', 'ناقص 5 + 10': '5',
    'خمستعشر ضرب تلاتة': '45', '100 زائد خمستعشر': '115', '100 زائد ستعشر': '116', '100 زائد حداشر': '111',
    '100 زائد حداعش': '111', '100 زائد تلطعش': '113', '100 ألف زائد مئتي ألف': '300000', '100 زائد نص': '100.5',
    '100 ضرب نص': '50', '100 على ربع': '400', 'مليون إلا ربع': '750000', 'خمس المئة': '20',
    'خمس 100': '20', 'سدس 60': '10', 'ثلاثة ارباع 100': '75', '3 مية': '300',
    '5 مئة': '500', 'خمس تلاف': '5000', 'ألف ألف': '1000000', '100 زائد تمنين': '180',
    '500 بالشهر لمدة نص سنة': '3000', '500 بالشهر لمدة نصف سنة': '3000', '500 بالشهر لمدة ربع سنة': '1500', '500 بالشهر و 100 بالأسبوع لمدة سنة': 'err',
    '500 بالشهر لمدة سنة + 100 بالشهر لمدة سنة': 'err', '500 بالشهر لمدة سنة ناقص شهر': '5500', '1200 بالسنة كم بالشهر': '100', 'إيجار 400 للشهر لمدة 8 أشهر': '3200',
    '400 دولار شهري لمدة سنة': '4800', 'يومية 25 لمدة 22 يوم': '550', '15 بالساعة لمدة 5 أيام': 'err', '15 بالساعة لمدة 8 ساعات': '120',
    '15 بالساعة 8 ساعات': '120', '25 باليوم 22 يوم': '550', '500 بالشهر 12 شهر': '6000', '100 دولار إلى ليرة * 2': '17960874.4',
    '100 دولار إلى ليرة + 5000': '8985437.2 LBP', '100 دولار إلى ليرة سورية': 'err', '100 دولار كم ليرة': '8980437.2 LBP', '100 ليرة كم دولار': '0.00111353 USD',
    '100 دولار إلى دينار': 'err', 'خصم 50 على 200': 'err', 'ضريبة 11 على 200': 'err', 'log10(1000)': '3',
    'log 1000': '3', 'sqrt 16': '4', 'sin 90': '1', 'cos 0': '1',
    '∛27': '3', 'cos(180 deg)': '-1', 'trunc(-2.7)': '-2', '15 to octal': '15',
    '30 as % of 120': '25', '٨:٣٠ إلى ١٧:١٥': '8:45', '٢:٣٠ + ١:٤٥': '4:15', '9am to 5pm': '8:00',
    'معي 100 دفعت 30 كم باقي': '70', '120 بين 4 أشخاص': '30', 'اطرح 5 من 20': '15', 'اضرب 5 في 4': '20',
    '50 إلا 10': '40', '50 خصم 20%': '40', '50 بعد خصم 20%': '40', '50 مع ضريبة 11%': '55.5',
    'كم نسبة 30 من 120': '25', '%10 من 200': '20', '500 زيادة 10%': '550', 'خبز 5000 ولبنة 20000': '25000',
    'نص كيلو × 10': '5', 'خمس ساعات × 3': '15', 'ساعتين × 5': '10', '100$ إلى ليرة': '8980437.2 LBP',
    'مية دولار إلى ليرة': '8980437.2 LBP', 'كم يوم بين 1/1/2026 و 22/12/2026': '355', '5 – 3': '2', '2**3': '8',
    '٢.٥': '2.5', '١,٥٠٠': '1500', '5 كم إلى كيلو': 'err', 'قهوة وشاي 5': '5',
    'حساب العشر 100': '100', 'خمس تفاحات 100': '100', 'سعر الذهب اليوم 2000': '2000', 'موعد الساعة 5': '5',
    'دفعة يوم الأحد 300': '300', 'رقم المتوسط 5': '5', '22/12/2026 - إيجار 500': '-500', '100 / 5': '20',
    '2 كيلو × 3 دولار': '6', '24 شهر إلى سنة': '2 سنة', '1 ميل إلى كم': '1.609344 كم', 'قميص 20 وبنطلون 30 وحذاء 50': '100',
    '50 بدون ضريبة 11%': 'err', 'موعد غدا 5:30': '5:30', 'سعر 3 كيلو 10': 'err', '500 - ربح 10%': '450',
    'معدل الصرف 89500': '89500', 'الباقي 50': '50', 'ساعة عمل 20 دولار': '20', '100 كم / 8': '12.5',
    'بعد الظهر 20': '20', '2 متر × 3 متر': '6',
  })) { const got = v(s); expect.soft(want.includes(' ') ? got : got.split(' ')[0], s).toBe(want) }

  // Different currencies are never added up as plain numbers
  const mixed = run('100 دولار\n89804.372 ليرة')
  expect(mixed.currency).toBe('USD')
  expect(mixed.total.toFixed(2)).toBe('101.00')
  expect(run('100 دولار\n5000 ليرة\n7').mixed).toBe(true)
  expect(run('100 دولار\n50').total.toString()).toBe('150')
  expect(run('100 دولار\n50 دولار')).toMatchObject({ mixed: false, currency: null })
})

test('months, ages, working days, proportions, pay by the hour, dollars and cities', () => {
  const now = Date.UTC(2026, 11, 23) / 864e5
  const run = (s: string, weekend?: number[]) => compute(s.split('\n').map(l => keepOrder(l, 0).text), new Set(), [], 'deg', [], now, BUILT_IN.rates, { clock: Date.UTC(2026, 11, 23, 6, 10), weekend })
  const v = (s: string, weekend?: number[]) => {
    const r = run(s, weekend).rows.at(-1)!
    if (r.error) return 'err'
    if (!r.value) return ''
    if (r.kind === 'time') return `${r.value.div(3600).trunc()}:${String(r.value.div(60).trunc().mod(60)).padStart(2, '0')}`
    if (r.kind === 'date') return formatDate(r.value)
    return String(r.value.toDecimalPlaces(8)) + (r.currency ? ' ' + r.currency : '')
  }
  for (const [s, want] of Object.entries({
    '3 نيسان + 45 يوم': '18/05/2026', '٣ نيسان + ٤٥ يوم': '18/05/2026', 'كم يوم بين 3 نيسان و 12 حزيران': '70', 'كم يوم بين 3 نيسان و12 حزيران؟': '70',
    'Days between April 3 and June 12': '70', 'كم يوم بين 20 كانون الأول و 5 كانون الثاني': '16', 'من 3 نيسان إلى 12 حزيران': '70', 'إجازة من 1/7/2026 إلى 15/7/2026': '14',
    'من 20 كانون الأول إلى 5 كانون الثاني': '16', 'كم يوم حتى 1/1/2027': '9', 'كم يوم حتى 3 نيسان': '101', 'كم يوم باقي ل 3 نيسان؟': '101',
    'كم باقي ل 1 كانون الثاني': '9', 'days until April 3': '101', 'كم يوم منذ 1/12/2026': '22', '12 كانون الأول 2026 + شهر': '12/01/2027',
    'April 3, 2026 + 2 weeks': '17/04/2026', '3 April 2026 + 2 weeks': '17/04/2026', '45 يوم من 3 نيسان': '18/05/2026', 'إيجار 500 نيسان': '500',
    'إيجار نيسان 20': '20', 'فاتورة نيسان 300': '300', 'دفعة 3 نيسان 200': '200', '3 نيسان قهوة 5': '5',
    '3 نيسان 2000 ليرة': '2000', 'كهرباء شباط 40 + 10': '50', 'May 5 + 3 days': '08/05/2026', 'march 10 usd': '10',
    '30 شباط + 1 يوم': 'err', 'عمري 15/3/1990': '36 سنة', 'عمر ليلى 15/3/2020': '6 سنوات', 'مواليد 1/12/2026': '22 يوم',
    'مواليد 1 كانون الأول 2020': '6 سنوات', 'born 15/3/1990': '36 years', 'عمري 36': '36', 'عمر البطارية 5': '5',
    '24/12/2026 + 5 أيام عمل': '31/12/2026', '24/12/2026 + 5 أيام': '29/12/2026', '5 أيام عمل من 24/12/2026': '31/12/2026', 'December 24 + 2 workdays': '28/12/2026',
    '24/12/2026 + 2 business days': '28/12/2026', '24/12/2026 - 5 أيام عمل': '17/12/2026', 'كم يوم عمل بين 1/12/2026 و 31/12/2026': '23', 'workdays between 1/12/2026 and 31/12/2026': '23',
    '22 يوم عمل × 25': '550', '50 هي 25% من كم': '200', '50 يساوي 25% من كم؟': '200', '50 is 25% of what': '200',
    '25% من كم تساوي 50': '200', '30 كم بالمئة من 120': '25', '30 is what % of 120': '25', 'كم بالمئة 30 من 120': '25',
    'إذا 10 ب 20 فكم 50': '100', 'إذا 10 مقابل 20 كم مقابل 50': '100', '10 is to 20 as 50 is to what': '100', 'إذا 3 كيلو ب 15 فكم 5 كيلو': '25',
    'إذا 3 كيلو ب 15 دولار فكم كيلو ب 50 دولار': '10', 'إذا 3 عمال ب 150 فكم 5 عمال': '250', 'إذا 2 كيلو ب 20 فكم 500 غرام': '5', 'كم 5 + 3': '8',
    '30 ساعة × 30 بالساعة': '900', '30 hours at $30/hour': '900', '30 hours at 30/hour': '900', '30 ساعة بسعر 30 بالساعة': '900',
    '8:30 إلى 17:15 × 15 بالساعة': '131.25', '90 دقيقة × 20 بالساعة': '30', '20 يوم × 25 باليوم': '500', '3 أسابيع × 25 باليوم': '525',
    '20 days at $25/day': '500', '15 بالساعة لمدة 8 ساعات': '120', '500 بالشهر لمدة سنة': '6000', 'lunch was $55 + 25% tip': '68.75',
    '$55': '55', '$55.50 + 5': '60.5', '$1,500 + 5': '1505', '$5k + 5': '5005',
    '$50 + $20': '70', 'sum($3, $9)': 'err', '$1': 'err', '100 / 5': '20',
    '5:00 PM + 2 hours': '19:00', 'meeting at 5 pm': '17:00', 'الساعة في باريس': '7:10', 'كم الساعة في نيويورك؟': '1:10',
    'كم الساعة هلق ببيروت': '8:10', 'time in Tokyo': '15:10', 'الساعة باريس': '7:10', '9:00 في بيروت كم في دبي': '11:00',
    '9:00 بيروت إلى نيويورك': '2:00', '5pm London to Toronto': '12:00', 'فرق التوقيت بين بيروت ونيويورك': '7:00', 'فرق التوقيت بين باريس و لندن': '1:00',
    '5:00 إلى 7:00': '2:00', 'توقيت العمل 8': '8',
  })) { const got = v(s); expect.soft(want.includes(' ') ? got : got.split(' ')[0], s).toBe(want) }

  expect(run('عمري 15/3/1990').rows[0].detail).toEqual(['36 سنة و9 أشهر و8 أيام'])
  expect(v('24/12/2026 + 1 يوم عمل', [5, 6])).toBe('27/12/2026')
  // an age or a clock is not an amount
  expect(run('عمري 15/3/1990\nالساعة في باريس\n10').total.toString()).toBe('10')
  expect(run('الساعة في باريس\n1:30').total.toString()).toBe('5400')
  // $2 is line 2 when there is one
  expect(v('5\n7\n$2 + 1')).toBe('8')
  expect(v('5\n$55 + 1')).toBe('56')
  expect(run('$55 + 1').rows[0].spans.filter(x => x.start < 4)).toEqual([{ start: 0, end: 3, kind: 'num' }])
  expect(v('5\n$1 + $55')).toBe('err')
})

test('decimals by currency, and which rates were used', () => {
  const places = (v: string, c: string, loose = false, general = 0) => moneyPlaces(toNum(v), c, loose, general)
  expect([places('0.3', 'USD'), places('0.3', 'USD', false, 6), places('8980437.2', 'LBP', false, 3), places('1.5', 'KWD'), places('0', 'USD')]).toEqual([2, 2, 0, 3, 0 + 2])
  // small amounts are not shown as 0
  expect([places('0.0011135', 'USD'), places('0.56', 'LBP')]).toEqual([5, 3])
  expect([places('0.559', 'LBP', true, 3), places('0.559', 'LBP', true, 0)]).toEqual([3, 0])
  const run = (s: string) => compute(s.split('\n'), new Set(), [], 'deg', [], undefined, BUILT_IN.rates)
  const r = run('100 دولار إلى ليرة\n$1 + 5\n7\n12.5 دولار\n5 كيلو × 2000 ليرة\n100 يورو إلى ليرة')
  expect(r.rows.map(x => x.rated)).toEqual([['LBP'], ['LBP'], [], [], [], ['EUR', 'LBP']])
  expect(r.rows.map(x => x.money)).toEqual(['LBP', 'LBP', null, 'USD', 'LBP', 'LBP'])
  expect(run('100 دولار\n50000 ليرة')).toMatchObject({ money: 'USD', rated: ['LBP'] })
  expect(run('10\n12.5 دولار').money).toBe('USD')
  expect(run('10\n5').money).toBe(null)
})

test('how many of one unit in another', () => {
  const now = Date.UTC(2026, 11, 23) / 864e5
  const run = (s: string) => compute(s.split('\n').map(l => keepOrder(l, 0).text), new Set(), [], 'deg', [], now, BUILT_IN.rates, { clock: Date.UTC(2026, 11, 23, 6, 10) })
  for (const [s, want] of Object.entries({
    '٧ أيام كم ساعة؟': '168 ساعة', '٨٠ بايت كم بت؟': '640 بت', 'السنة القمرية كم يوم؟': '354.367066 يوم', 'السنة كم يوم؟': '365 يوم',
    'السنة الكبيسة كم يوم': '366 يوم', 'السنة فيها كم أسبوع': '52.142857 أسبوع', 'السنة كم شهر': '12 شهر', 'السنة كم ساعة؟': '8760 ساعة',
    'الشهر كم يوم': '30 يوم', 'اليوم كم ساعة': '24 ساعة', 'اليوم كم دقيقة؟': '1440 دقيقة', 'الساعة كم دقيقة': '60 دقيقة',
    'الساعة كم ثانية': '3600 ثانية', 'الأسبوع كم يوم': '7 أيام', 'يومين كم ساعة': '48 ساعة', 'يومين و3 ساعات كم ساعة': '51 ساعة',
    'يوم ونص كم ساعة': '36 ساعة', '3 أيام ونص كم ساعة': '84 ساعة', 'نص ساعة كم دقيقة': '30 دقيقة', 'ربع ساعة كم دقيقة؟': '15 دقيقة',
    '100 يوم كم أسبوع': '14.285714', '90 دقيقة كم ساعة': '1.5 ساعة', 'خمسة أيام كم ساعة': '120 ساعة', 'ثلاث سنوات كم شهر': '36 شهر',
    '18 شهر كم سنة': '1.5 سنة', 'القرن كم سنة': '100 سنة', 'كم ساعة في 7 أيام؟': '168 ساعة', 'كم يوم في السنة': '365 يوم',
    'كم يوم في السنة القمرية؟': '354.367066 يوم', 'كم ساعة باليوم': '24 ساعة', 'كم غرام في الكيلو': '1000 غرام', 'كم كيلو في الطن': '1000 كيلو',
    'how many hours in 7 days': '168 hours', 'how many bits in a byte?': '8 bits', '7 days how many hours': '168 hours', 'الغيغا كم ميغا': '1024 ميغا',
    'غيغابايت كم ميغابايت': '1024 ميغابايت', '2 تيرا كم جيجا': '2048 جيجا', 'الكيلوبايت كم بايت': '1024 بايت', 'الكيلو كم غرام': '1000 غرام',
    '3 كيلو و200 غرام كم غرام': '3200 غرام', 'الطن كم كيلو؟': '1000 كيلو', 'الأونصة كم غرام': '28.349523 غرام', 'أونصة الذهب كم غرام': '31.103477 غرام',
    'رطل كم غرام': '453.59237 غرام', 'الميل كم كيلومتر': '1.609344 كيلومتر', '5 ميل كم كم': '8.04672 كم', 'الدونم كم متر مربع': '1000 متر مربع',
    'الهكتار كم دونم': '10 دونمات', 'الإنش كم سم': '2.54 سم', 'المتر كم سنتيمتر': '100 سنتيمتر', '10 أقدام كم متر': '3.048 متر',
    'البرميل كم لتر': '158.987295 لتر', 'المتر المكعب كم لتر': '1000 لتر', 'دزينتين كم حبة': '24 حبة', '30 درجة مئوية كم فهرنهايت': '86 فهرنهايت',
    'حصان كم واط': '735.49875 واط', '7 أيام كم كيلو': 'err', '80 فولت كم واط': 'err', '7 أيام كم شمعة': 'err',
    '100 دولار كم ليرة': '8980437.2 LBP', '1200 بالسنة كم بالشهر': '100', 'معي 100 دفعت 30 كم باقي': '70', 'رحلة 120 كم': '120',
    'مشوار 20 كم بيروت': '20', 'كم يوم بين 3 نيسان و12 حزيران': '70', 'كم يوم حتى 1/1/2027': '9', 'كم الساعة في نيويورك؟': '1:10',
    'كم نصف 80؟': '40', 'كم كيلو 5': '5', 'كيلو ب 10 كم 5 كيلو': '50', '30 كم بالمئة من 120': '25',
    'كم سعر 20': '20', 'إذا 3 كيلو ب 15 فكم 5 كيلو': '25', 'كيلو الخس ب2000 كم نص كيلو': '1000', '5 تفاحات كم سعرة': 'err',
    'كم 20% من 50': '10', 'اليوم كم الساعة': '',
  })) {
    const r = run(s).rows[0]
    const got = r.error ? 'err' : !r.value ? '' : r.kind === 'time' ? formatTime(r.value) : String(r.value.toDecimalPlaces(6)) + (r.currency ? ' ' + r.currency : '')
    expect.soft(want.includes(' ') || !want ? got : got.split(' ')[0], s).toBe(want)
  }
  // an answer is not an amount
  expect(run('7 أيام كم ساعة\n80 بايت كم بت؟\n5').total.toString()).toBe('5')
  expect(run('7 أيام كم ساعة\n$1 * 2').rows[1].value!.toString()).toBe('336')
  expect(run('7 أيام كم كيلو').rows[0].error).toBe('unit')
})
