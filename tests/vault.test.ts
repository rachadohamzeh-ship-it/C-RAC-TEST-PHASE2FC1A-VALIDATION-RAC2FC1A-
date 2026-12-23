import { beforeEach, expect, test, vi } from 'vitest'

// a phone's storage, and a fresh start of the app on it
let disk = new Map<string, string>(), full = false
const start = async () => {
  vi.resetModules()
  const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); disk.set(k, v) }, removeItem: (k: string) => { disk.delete(k) } }
  vi.stubGlobal('localStorage', new Proxy(storage, { ownKeys: () => [...disk.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }))
  vi.stubGlobal('navigator', { language: 'ar' })
  const s = await import('../src/store')
  s.load()
  return s
}
const note = (id: string, text: string, folder = '', updated = 1) => ({ id, name: 'اسم ' + id, text, excluded: [], updated, folder })
const all = () => [...disk.entries()].map(x => x.join('=')).join('\n')
beforeEach(() => { disk = new Map(); full = false })

test('private notes are unreadable on the phone, and come back with the code', async () => {
  let s = await start()
  s.saveFolders([{ id: 'f', name: 'خاص' }])
  s.saveNote(note('a', 'راتب 5000', 'f')); s.saveNote(note('b', 'قهوة 3'))
  await s.createVault('1234')
  await s.setPrivate('f', true)
  expect(all()).not.toMatch(/راتب|اسم a/)
  expect(all()).toContain('قهوة 3')
  s.saveNote(note('a', 'راتب 6000', 'f', 2)); s.saveNote(note('a', 'راتب 7000', 'f', 3))
  await s.lock()
  expect([...s.notes.keys()]).toEqual(['b'])
  expect(s.sealedIn('f')).toBe(1)
  s = await start()
  expect(s.sorted().map(n => n.id)).toEqual(['b'])
  expect(await s.unlock('1235')).toBe(false)
  expect(s.notes.has('a')).toBe(false)
  // the same digits from an Arabic keyboard
  expect(await s.unlock('١٢٣٤')).toBe(true)
  expect(s.notes.get('a')).toEqual(note('a', 'راتب 7000', 'f', 3))
  await s.newCode('987654')
  s = await start()
  expect(await s.unlock('1234')).toBe(false)
  expect(await s.unlock('987654')).toBe(true)
  expect(s.notes.get('a')!.text).toBe('راتب 7000')
  // open again, and deleted for good
  await s.setPrivate('f', false)
  expect(all()).toContain('راتب 7000')
  s = await start()
  expect(s.notes.get('a')!.text).toBe('راتب 7000')
}, 30000)

test('wrong codes have to wait', async () => {
  let s = await start()
  await s.createVault('1234'); await s.lock()
  for (let i = 0; i < 5; i++) { expect(s.waiting()).toBe(0); await s.unlock('0000') }
  s = await start()
  expect(s.waiting()).toBeGreaterThan(20)
}, 30000)

test('a backup keeps private notes encrypted, also on another phone', async () => {
  let s = await start()
  s.saveFolders([{ id: 'f', name: 'خاص', private: true }])
  await s.createVault('1234')
  s.saveNote(note('a', 'راتب 5000', 'f')); s.saveNote(note('b', 'قهوة 3')); await s.settled()
  const file = s.exportAll(), { openVault } = await import('../src/vault'), ask = (code: string) => (v: Parameters<typeof openVault>[0]) => openVault(v, code)
  expect(file).not.toContain('راتب')
  // a new phone takes over the code
  disk = new Map(); s = await start()
  await expect(s.importAll(file, async () => null)).rejects.toThrow()
  expect(disk.size).toBe(0)
  expect(await s.importAll(file, ask('1234'))).toBe(2)
  expect(all()).not.toContain('راتب')
  s = await start()
  expect(await s.unlock('1234')).toBe(true)
  expect(s.notes.get('a')!.text).toBe('راتب 5000')
  // a phone with a code of its own keeps that one
  disk = new Map(); s = await start()
  await s.createVault('5555')
  expect(await s.importAll(file, ask('1234'))).toBe(2)
  expect(all()).not.toContain('راتب')
  s = await start()
  expect(await s.unlock('5555')).toBe(true)
  expect(s.notes.get('a')!.text).toBe('راتب 5000')
  // restoring once more adds nothing
  expect(await s.importAll(s.exportAll(), async () => null)).toBe(0)
}, 30000)

test('a change that could not be stored survives locking', async () => {
  const s = await start()
  s.saveFolders([{ id: 'f', name: 'خاص', private: true }])
  await s.createVault('1234')
  s.saveNote(note('a', '1', 'f')); await s.settled()
  full = true
  s.saveNote(note('a', '2', 'f', 2)); await s.settled()
  expect(s.failed).toBe(true)
  full = false
  await s.lock()
  expect(s.sorted()).toEqual([])
  await s.unlock('1234'); await s.settled()
  expect(s.notes.get('a')!.text).toBe('2')
  await s.lock(); await s.unlock('1234')
  expect(s.notes.get('a')!.text).toBe('2')
}, 30000)
