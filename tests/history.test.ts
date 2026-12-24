import { beforeEach, expect, test, vi } from 'vitest'

let disk = new Map<string, string>(), room = Infinity
const start = async () => {
  vi.resetModules()
  const used = () => [...disk.values()].reduce((s, x) => s + x.length, 0)
  const storage = { getItem: (k: string) => disk.get(k) ?? null, removeItem: (k: string) => { disk.delete(k) },
    setItem: (k: string, v: string) => { if (used() - (disk.get(k)?.length ?? 0) + v.length > room) throw new DOMException('full', 'QuotaExceededError'); disk.set(k, v) } }
  vi.stubGlobal('localStorage', new Proxy(storage, { ownKeys: () => [...disk.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }))
  vi.stubGlobal('navigator', { language: 'ar' })
  const s = await import('../src/store')
  s.load()
  return s
}
const DAY = 864e5
const note = (id: string, text: string, updated = 1, folder = '') => ({ id, name: '', text, excluded: [], updated, folder })
const all = () => [...disk.entries()].map(x => x.join('=')).join('\n')
beforeEach(() => { disk = new Map(); room = Infinity })

test('versions are newest first, without repeats', async () => {
  let s = await start()
  const n = note('a', 'one')
  s.saveNote(n)
  expect(s.hasPast('a')).toBe(false)
  void s.remember(n); void s.remember(n)
  Object.assign(n, { text: 'two', updated: 2 }); s.saveNote(n); void s.remember(n)
  s = await start()
  expect((await s.versionsOf('a')).map(v => v.text)).toEqual(['two', 'one'])
  expect(s.notes.get('a')!.text).toBe('two')
  expect(await s.trashed()).toEqual([])
})

test('old versions thin out to one a day', async () => {
  const { thin } = await start(), at = (day: number, i = 0) => ({ at: new Date(2026, 0, day, 10, i).getTime(), name: '', text: `${day}.${i}`, excluded: [] })
  const many = Array.from({ length: 15 }, (_, i) => at(20, i)), kept = thin([at(3), at(3, 5), ...many, at(2)])
  expect(kept.map(v => v.text)).toEqual([...Array.from({ length: 10 }, (_, i) => `20.${14 - i}`), '3.5', '2.0'])
  expect(thin(Array.from({ length: 100 }, (_, i) => at(i + 1)))).toHaveLength(40)
  expect(thin([at(2), at(1)].map(v => ({ ...v, text: 'x'.repeat(50_000) })))).toHaveLength(1)
})

test('a deleted note can come back for thirty days', async () => {
  let s = await start()
  s.saveFolders([{ id: 'f', name: 'F' }])
  s.saveNote(note('a', 'salary 5', 1, 'f'))
  await s.trash(s.notes.get('a')!)
  expect(disk.has('satr:note:a')).toBe(false)
  s = await start()
  expect(s.sorted()).toEqual([])
  expect(await s.trashed()).toMatchObject([{ id: 'a', text: 'salary 5', folder: 'f' }])
  // saving it again takes it out
  s.saveNote(note('a', 'salary 5', 9, 'f'))
  expect(s.trashCount()).toBe(0)
  s = await start()
  expect(s.trashCount()).toBe(0)
  await s.trash(s.notes.get('a')!)
  const now = Date.now()
  vi.useFakeTimers({ now: now + 29 * DAY, toFake: ['Date'] })
  expect((await start()).trashCount()).toBe(1)
  vi.setSystemTime(now + 31 * DAY)
  expect((await start()).trashCount()).toBe(0)
  vi.useRealTimers()
  expect(all()).not.toContain('salary')
})

test('the history of a private note is encrypted with it', async () => {
  let s = await start()
  s.saveFolders([{ id: 'f', name: 'F' }])
  const n = note('a', 'salary 1', 1, 'f')
  s.saveNote(n); void s.remember(n); Object.assign(n, { text: 'salary 2', updated: 2 }); s.saveNote(n)
  s.saveNote(note('b', 'salary 3', 1, 'f')); await s.trash(s.notes.get('b')!)
  expect(all()).toContain('salary 1')
  await s.createVault('1234'); await s.setPrivate('f', true)
  expect(all()).not.toContain('salary')
  // changing and deleting while it is open
  void s.remember(n); Object.assign(n, { text: 'salary 4', updated: 4 }); s.saveNote(n); await s.settled()
  expect(all()).not.toContain('salary')
  s = await start()
  expect(await s.versionsOf('a')).toEqual([])
  expect([await s.trashed(), s.trashLocked()]).toEqual([[], 1])
  await s.unlock('1234')
  expect((await s.versionsOf('a')).map(v => v.text)).toEqual(['salary 2', 'salary 1'])
  await s.trash(s.notes.get('a')!)
  expect((await s.trashed()).map(v => v.text).sort()).toEqual(['salary 3', 'salary 4'])
  expect(all()).not.toContain('salary')
  s = await start(); await s.unlock('1234')
  s.saveNote(note('a', 'salary 4', 9, 'f')); await s.settled()
  expect((await s.versionsOf('a')).map(v => v.text)).toEqual(['salary 4', 'salary 2', 'salary 1'])
  // moved out of the folder it is readable again, with its history
  s.saveNote(note('a', 'salary 4', 10)); await s.settled()
  s = await start()
  expect((await s.versionsOf('a')).map(v => v.text)).toEqual(['salary 4', 'salary 2', 'salary 1'])
  // and private once more
  await s.unlock('1234')
  s.saveNote(note('a', 'salary 4', 11, 'f')); await s.settled()
  expect(all()).not.toContain('salary')
  await s.setPrivate('f', false)
  s = await start()
  expect((await s.trashed()).map(v => v.text)).toEqual(['salary 3'])
}, 30000)

test('history gives way when the storage is full', async () => {
  const s = await start()
  for (let i = 0; i < 5; i++) { s.saveNote(note('n' + i, 'x'.repeat(1000), i)); void s.remember(s.notes.get('n' + i)!) }
  room = 10_500
  s.saveNote(note('new', 'y'.repeat(3000), 99))
  expect(s.failed).toBe(false)
  expect(JSON.parse(disk.get('satr:note:new')!).text).toHaveLength(3000)
  expect([0, 1, 2, 3, 4].map(i => s.hasPast('n' + i))).toEqual([false, false, false, false, true])
  room = 100
  s.saveNote(note('new', 'z'.repeat(3000), 100))
  expect(s.failed).toBe(true)
})

test('a backup that replaces a note leaves the old one among its versions', async () => {
  const s = await start()
  s.saveNote(note('a', 'mine', 1))
  await s.importAll(JSON.stringify({ app: 'satr', notes: [note('a', 'theirs', 5)] }), async () => null)
  expect((await s.versionsOf('a')).map(v => v.text)).toEqual(['mine'])
})
