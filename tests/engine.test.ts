import { expect, test, describe } from 'vitest'
import { checkFunction, compute, format, formatDate, type Format } from '../src/engine'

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
    '22/12/2026': '', '22/12/2026: 26': '26', '22/12/2026 قهوة 5': '5', 'قهوة 5 22/12/2026': '5', '22/12/2026 5 + 3': '8', '22/12/2026 - إيجار 500': '-500', '31/2/2026 + 5': '5', '500 - 22/12/2026': '500',
    'مصروف اليوم 50': '50', 'مصروف اليوم - 50': '-50', 'اليوم': '', 'today 5': '5', '3 أيام * 50': '150', '5 سنوات + 3 أشهر': '8', 'شهر 5': '5', '22/12/2026 -': '',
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
