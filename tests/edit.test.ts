import { expect, test } from 'vitest'
import { action, backspace, deleteLine, followLines, insert, keepOrder, LRM, operator, paren, renameCalls, subtotal, type Edit } from '../src/edit'

const at = (s: string): Edit => { const i = s.indexOf('|'); return { text: s.replace('|', ''), start: i, end: i } }
const show = (e: Edit) => e.text.slice(0, e.start) + '|' + e.text.slice(e.start)

test('operators', () => {
  expect(show(operator(at('10|'), '+'))).toBe('10 + |')
  expect(show(operator(at('10 + |'), '*'))).toBe('10 * |')
  expect(show(operator(at('|'), '-'))).toBe('-|')
  expect(show(operator(at('10 * |'), '-'))).toBe('10 * -|')
  expect(show(action(at('10|'), '*2'))).toBe('10 *2|')
  expect(show(action(at('25 * |'), '$1'))).toBe('25 * $1|')
})
test('parentheses', () => {
  expect(show(paren(at('2 * |')))).toBe('2 * (|')
  expect(show(paren(at('(2 + 3|')))).toBe('(2 + 3)|')
})
test('backspace', () => {
  expect(show(backspace(at('10 + |'), []))).toBe('10|')
  expect(show(backspace(at('10Half|'), ['Half']))).toBe('10|')
  expect(show(backspace(at('ab' + LRM + '|'), []))).toBe('a|')
  expect(show(backspace(at('1\n|2'), []))).toBe('1|2')
  expect(show(backspace(at('|2'), []))).toBe('|2')
})
test('lines', () => {
  expect(show(deleteLine(at('1\n2|\n3')))).toBe('1\n|3')
  expect(show(deleteLine(at('1\n2|')))).toBe('1\n|')
  expect(show(deleteLine(at('1|')))).toBe('|')
  expect(show(subtotal(at('5|'), 'ST'))).toBe('5\nST\n|')
  expect(show(subtotal(at('5\n|'), 'ST'))).toBe('5\nST\n|')
  expect(show(insert(at('1|2'), '000'))).toBe('1000|2')
})
test('templates', async () => {
  const { insertLines, firstGap } = await import('../src/edit')
  const put = (s: string, x: string) => { const e = insertLines(at(s), x); return [show(e), e.first] }
  expect(put('|', '5\n$1*2')).toEqual(['5\n$1*2|', 0])
  expect(put('7\n|', '5\n$1*2')).toEqual(['7\n5\n$2*2|', 1])
  expect(put('7|\n8', '5\n$1*2 + $0')).toEqual(['7\n5\n$2*2 + $0|\n8', 1])
  expect(put('7\n \n|8', '5')).toEqual(['7\n \n8\n5|', 3])
  expect(firstGap('@ rate: \n25 * $1')).toBe(8)
  expect(firstGap('x: 5\ny =\nz:')).toBe(8)
  expect(firstGap('5\n6')).toBe(3)
})
test('references follow lines', () => {
  const f = (a: string, b: string, ex: number[] = [], c = 0) => { const r = followLines(a, b, new Set(ex), c); return [r.text, [...r.excluded], r.caret] }
  expect(f('5\n6\n$1+$2', '5\n\n6\n$1+$2', [1])).toEqual(['5\n\n6\n$1+$3', [2], 0])
  expect(f('5\n6\n$1+$2', '5\n$1+$2', [1])).toEqual(['5\n$1+$0', [], 0])
  expect(followLines('5100\n200\n$1+$2', '5\n100\n200\n$1+$2', new Set([0]), 2, '100')).toEqual({ text: '5\n100\n200\n$2+$3', excluded: new Set([1]), caret: 2 })
  expect(followLines('5100\n$1', '5\n100\n$1', new Set(), 2, '5100').text).toBe('5\n100\n$1')
  // 3 dollars stay dollars when the note gets a third line
  expect(f('5\n$3', '5\n$3\n')[0]).toBe('5\n3$\n')
  expect(f('5\n$1', '5\n$1\n', [0])).toEqual(['5\n$1\n', [0], 0])
  const lines = Array.from({ length: 9 }, () => '1').join('\n')
  expect(f(lines + '\n$9', '0\n' + lines + '\n$9', [], 22)).toEqual(['0\n' + lines + '\n$10', [], 23])
})
test('exclusion survives retyping a line but not clearing the note', () => {
  const ex = (a: string, b: string) => [...followLines(a, b, new Set([0]), 0).excluded]
  expect(ex('89500\n5', '\n5')).toEqual([0])
  expect(ex('89500\n5', '')).toEqual([])
  expect(ex('1\n2\n3', '7\n8')).toEqual([])
})
test('Arabic words keep the written order of a sum', () => {
  expect(keepOrder('الإيجار - 10', 12)).toEqual({ text: 'الإيجار' + LRM + ' - 10', caret: 13 })
  const once = keepOrder('الإيجار - 10', 12)
  expect(keepOrder(once.text, once.caret)).toEqual(once)
  expect(keepOrder('مرحبا، كيف - حالك', 3).text).not.toContain(LRM)
})

const cursor = (s: string) => ({ text: s.replace('|', ''), start: s.indexOf('|'), end: s.indexOf('|') })
const marked = (e: { text: string; start: number }) => e.text.slice(0, e.start) + '|' + e.text.slice(e.start)
test('functions are typed with both brackets', async () => {
  const ed = await import('../src/edit')
  expect(marked(ed.call(cursor('5 * 8|'), 'lkm_kml'))).toBe('5 * 8lkm_kml(|)')
  expect(marked(ed.call(cursor('|16'), 'sqrt'))).toBe('sqrt(|16')
  expect(ed.call({ text: '16', start: 0, end: 2 }, 'sqrt').text).toBe('sqrt(16)')
  expect(marked(ed.paren(cursor('lkm_kml(20|)')))).toBe('lkm_kml(20)|')
  expect(marked(ed.close(cursor('((2|)')))).toBe('((2)|)')
  expect(marked(ed.enter(cursor('lkm_kml(20|)\n7')))).toBe('lkm_kml(20)\n|\n7')
  expect(marked(ed.enter(cursor('1|2')))).toBe('1\n|2')
  expect(marked(ed.backspace(cursor('2 + sqrt(|)'), ['sqrt(']))).toBe('2 + |')
})
test('a date starts the line as its label', async () => {
  const ed = await import('../src/edit')
  expect(ed.date(cursor('|'), '22/12/2026').text).toBe('22/12/2026: ')
  expect(ed.date(cursor('rent |'), '22/12/2026').text).toBe('rent 22/12/2026')
})

test('a renamed function is followed wherever it is called', () => {
  expect(renameCalls('ربح\u200e(200) + 2ربح(5) ; ربح', 'ربح', 'مكسب')).toBe('مكسب\u200e(200) + 2مكسب(5) ; ربح')
  expect(renameCalls('myربح(1) a1f(2) F (3) f', 'f', 'g')).toBe('myربح(1) a1f(2) g (3) f')
  expect(renameCalls('net  price(1)', 'net price', 'n')).toBe('net  price(1)'.replace('net  price', 'n'))
})

test('"3 thousand and 500" keeps its order in Arabic', () => {
  const once = keepOrder('3 آلاف و500', 11)
  expect(once).toEqual({ text: `3 آلاف${LRM} و${LRM}500`, caret: 13 })
  expect(keepOrder(once.text, 13)).toEqual(once)
  expect(keepOrder('قهوة وشاي 5', 0).text).toBe(`قهوة وشاي${LRM} 5`)
})
