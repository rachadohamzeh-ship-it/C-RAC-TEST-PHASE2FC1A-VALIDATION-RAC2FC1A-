import { expect, test } from 'vitest'
import { cleanKeypads, readyKeypads } from '../src/keypads'
import { convert } from '../src/units'
import { checkbox, move } from '../src/edit'
import { compute } from '../src/engine'

test('only the favourite keypad is on by default', () => {
  expect(readyKeypads().filter(p => p.on).map(p => p.id)).toEqual(['mine'])
  for (const p of readyKeypads()) expect(p.keys.length).toBe(p.kind === 'keys' ? 20 : 0)
})
test('stored keypads survive, damaged ones are dropped', () => {
  const mine = { ...readyKeypads()[1], id: 'abc', name: 'shop', on: true }
  const r = cleanKeypads([mine, { id: 'bad', keys: [1] }, { ...mine, id: 'evil', keys: Array(20).fill(['c:hack', null, null]) }])
  expect(r.map(p => p.id)).toEqual(['abc', 'mine', 'numeric', 'math', 'units', 'ext'])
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
