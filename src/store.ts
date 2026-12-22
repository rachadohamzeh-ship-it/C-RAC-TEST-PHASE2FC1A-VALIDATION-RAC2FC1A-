// Notes, settings and extensions, kept in this browser's localStorage.
import type { Constant, Format } from './engine'
import type { Lang } from './i18n'

export interface Note { id: string; name: string; text: string; excluded: number[]; updated: number }
export interface Extension extends Constant { id: string }
export interface Settings extends Format {
  lang: Lang
  theme: 'auto' | 'light' | 'dark'
  size: 'small' | 'medium' | 'large'
  vibrate: boolean
}
export interface Extensions { constants: Extension[]; actions: Extension[] }

const ext = (o: Record<string, string>) => Object.entries(o).map(([name, value]) => ({ id: name.toLowerCase().replace(/\s/g, ''), name, value }))
const defaultExtensions = (): Extensions => ({
  constants: ext({ Quarter: '.25', Half: '.5', ThreeQ: '.75' }),
  actions: ext({
    twice: '*2', Triple: '*3', Quad: '*4', Quint: '*5', Sixtuple: '*6', Septuple: '*7', Octa: '*8', 'Nine T': '*9', Tenfold: '*10',
    Third: '/3', Fifth: '/5', Sixth: '/6', Seventh: '/7', Eighth: '/8', nineth: '/9', Drate: '$1',
  }),
})
const defaultSettings = (): Settings => ({
  decimals: 3, rounding: 'half', fixed: false, group: true,
  lang: /^en/i.test(navigator.language) ? 'en' : 'ar', theme: 'auto', size: 'medium', vibrate: true,
})

const NOTE = 'satr:note:', SETTINGS = 'satr:settings', EXT = 'satr:extensions', OPEN = 'satr:open'
export let failed = false

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); failed = false } catch { failed = true }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function cleanNote(x: unknown): Note | null {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id || typeof x.text !== 'string') return null
  return {
    id: x.id, text: x.text.replace(/\r\n?/g, '\n'), name: typeof x.name === 'string' ? x.name : '',
    excluded: Array.isArray(x.excluded) ? x.excluded.filter(n => Number.isInteger(n) && n >= 0) : [],
    updated: typeof x.updated === 'number' ? x.updated : 0,
  }
}
function cleanSettings(x: unknown): Settings {
  const d = defaultSettings()
  if (!isObj(x)) return d
  const pick = <T,>(v: unknown, allowed: readonly T[], or: T) => allowed.includes(v as T) ? v as T : or
  const bool = (v: unknown, or: boolean) => typeof v === 'boolean' ? v : or
  return {
    decimals: Number.isInteger(x.decimals) && (x.decimals as number) >= 0 && (x.decimals as number) <= 10 ? x.decimals as number : d.decimals,
    rounding: pick(x.rounding, ['half', 'down', 'up'] as const, d.rounding),
    fixed: bool(x.fixed, d.fixed), group: bool(x.group, d.group),
    lang: pick(x.lang, ['ar', 'en'] as const, d.lang), theme: pick(x.theme, ['auto', 'light', 'dark'] as const, d.theme),
    size: pick(x.size, ['small', 'medium', 'large'] as const, d.size), vibrate: bool(x.vibrate, d.vibrate),
  }
}
function cleanExtensions(x: unknown): Extensions {
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter((e): e is Extension =>
    isObj(e) && typeof e.id === 'string' && typeof e.name === 'string' && typeof e.value === 'string').map(({ id, name, value }) => ({ id, name, value }))
  return isObj(x) ? { constants: list(x.constants), actions: list(x.actions) } : defaultExtensions()
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export const notes = new Map<string, Note>()
export let settings = defaultSettings()
export let extensions = defaultExtensions()

export function load() {
  settings = cleanSettings(read(SETTINGS))
  extensions = cleanExtensions(read(EXT))
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(NOTE)) {
      const n = cleanNote(read(k))
      if (n) notes.set(n.id, n)
    }
  } catch { failed = true }
}
export function reloadNote(key: string | null): string | null {
  if (!key?.startsWith(NOTE)) return null
  const id = key.slice(NOTE.length), n = cleanNote(read(key))
  if (n) notes.set(id, n); else notes.delete(id)
  return id
}
export function saveNote(n: Note) { notes.set(n.id, n); write(NOTE + n.id, n) }
export function removeNote(id: string) { notes.delete(id); try { localStorage.removeItem(NOTE + id) } catch { failed = true } }
export const saveSettings = () => write(SETTINGS, settings)
export const saveExtensions = () => write(EXT, extensions)
export const lastOpen = () => read(OPEN) as string | null
export const setOpen = (id: string) => write(OPEN, id)
export const sorted = () => [...notes.values()].sort((a, b) => b.updated - a.updated)

export const exportAll = () => JSON.stringify({ app: 'satr', version: 1, notes: sorted(), settings, extensions }, null, 1)

/** Adds the notes of a backup; where a note exists on both sides the newer one wins. */
export function importAll(json: string): number {
  const data: unknown = JSON.parse(json)
  if (!isObj(data) || data.app !== 'satr' || !Array.isArray(data.notes)) throw new Error('not a backup')
  let n = 0
  for (const raw of data.notes) {
    const note = cleanNote(raw)
    if (!note) continue
    const mine = notes.get(note.id)
    if (!mine || mine.updated < note.updated) { saveNote(note); n++ }
  }
  if (data.settings) { settings = cleanSettings(data.settings); saveSettings() }
  if (data.extensions) {
    const theirs = cleanExtensions(data.extensions)
    for (const kind of ['constants', 'actions'] as const) {
      const ids = new Set(theirs[kind].map(e => e.id)), names = new Set(theirs[kind].map(e => e.name.toLowerCase()))
      extensions[kind] = [...theirs[kind], ...extensions[kind].filter(e => !ids.has(e.id) && !names.has(e.name.toLowerCase()))]
    }
    saveExtensions()
  }
  return n
}
