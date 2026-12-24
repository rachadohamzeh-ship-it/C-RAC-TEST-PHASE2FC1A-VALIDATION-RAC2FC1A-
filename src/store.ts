// Notes, settings and extensions, kept in this browser's localStorage.
import type { Angle, Constant, Format, Rounding, UserFunction } from './engine'
import { INSIDE, keepOrder } from './edit'
import { cleanKeypads, readyKeypads, type Keypad } from './keypads'
import type { Lang } from './i18n'
import { changeCode, cleanVault, makeVault, openVault, seal, unseal, type Vault } from './vault'
import { BUILT_IN, cleanOwn, cleanQuotes, type Quotes, type Rates } from './rates'

export interface Note { id: string; name: string; text: string; excluded: number[]; updated: number; /** id of its folder; empty outside folders */ folder: string; /** read only until it is unlocked */ locked?: boolean }
/** `private`: its notes are encrypted, and seen only after the secret code */
export interface Folder { id: string; name: string; private?: boolean }
/** A private note as it is stored: only its folder and date can be read. */
interface Sealed { id: string; folder: string; updated: number; secret: string }
export interface Template { id: string; name: string; text: string; excluded: number[] }
export interface Extension extends Constant { id: string }
/** 0 is Sunday */
export const WEEKENDS = { satsun: [6, 0], frisat: [5, 6], sun: [0], fri: [5] }
export interface Settings extends Format {
  lang: Lang
  theme: 'auto' | 'light' | 'dark'
  size: 'small' | 'medium' | 'large'
  vibrate: boolean
  /** small number pad for function values and line numbers */
  popup: boolean
  /** hides the phone's own bars */
  full: boolean
  /** height of the keypad; large is as tall as the phone's keyboard */
  pad: 'small' | 'medium' | 'large'
  /** what the app opens with */
  start: 'blank' | 'last'
  /** one-handed: the top bar moves down and the keys to this side */
  hand: 'off' | 'right' | 'left'
  /** decimal places by currency */
  money: boolean
  /** days off, for working days */
  weekend: keyof typeof WEEKENDS
  angle: Angle
  align: 'left' | 'right'
  taxRate: number
  taxDecimals: number
  taxRounding: Rounding
}
export interface OwnFunction extends UserFunction { id: string }
export interface Extensions { constants: Extension[]; actions: Extension[]; functions: OwnFunction[] }

const ext = (o: Record<string, string>) => Object.entries(o).map(([name, value]) => ({ id: name.toLowerCase().replace(/\s/g, ''), name, value }))
const defaultExtensions = (): Extensions => ({
  constants: ext({ Quarter: '.25', Half: '.5', ThreeQ: '.75' }),
  actions: ext({
    twice: '*2', Triple: '*3', Quad: '*4', Quint: '*5', Sixtuple: '*6', Septuple: '*7', Octa: '*8', 'Nine T': '*9', Tenfold: '*10',
    Third: '/3', Fifth: '/5', Sixth: '/6', Seventh: '/7', Eighth: '/8', nineth: '/9', Drate: '$1',
  }),
  functions: [],
})
const defaultSettings = (): Settings => ({
  decimals: 3, rounding: 'half', fixed: false, group: true,
  lang: /^en/i.test(navigator.language) ? 'en' : 'ar', theme: 'auto', size: 'medium', vibrate: true, popup: true, full: false, weekend: 'satsun', money: true, pad: 'medium', hand: 'off', start: 'blank',
  angle: 'rad', align: 'right', taxRate: 0, taxDecimals: 0, taxRounding: 'half',
})

const NOTE = 'satr:note:', SETTINGS = 'satr:settings', EXT = 'satr:extensions', PADS = 'satr:keypads', OPEN = 'satr:open', KEYBOARD = 'satr:keyboard', TEMPLATES = 'satr:templates', FOLDERS = 'satr:folders', RATES = 'satr:rates', VAULT = 'satr:vault', TRIES = 'satr:tries'
export let failed = false

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
const isFull = (e: unknown) => e instanceof DOMException && /quota/i.test(e.name)
function write(key: string, value: unknown) {
  for (;;) {
    try { localStorage.setItem(key, JSON.stringify(value)); failed = false; return } catch (e) { if (!isFull(e) || !shed()) { failed = true; return } }
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function cleanNote(x: unknown): Note | null {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id || typeof x.text !== 'string') return null
  return {
    id: x.id, text: x.text.replace(/\r\n?/g, '\n').replace(INSIDE, ''), name: typeof x.name === 'string' ? x.name : '',
    excluded: Array.isArray(x.excluded) ? x.excluded.filter(n => Number.isInteger(n) && n >= 0) : [],
    updated: typeof x.updated === 'number' ? x.updated : 0, folder: typeof x.folder === 'string' ? x.folder : '',
    ...(x.locked === true ? { locked: true } : {}),
  }
}
const ROUNDINGS = ['half', 'down', 'up', 'even'] as const
function cleanSettings(x: unknown): Settings {
  const d = defaultSettings()
  if (!isObj(x)) return d
  const pick = <T,>(v: unknown, allowed: readonly T[], or: T) => allowed.includes(v as T) ? v as T : or
  const bool = (v: unknown, or: boolean) => typeof v === 'boolean' ? v : or
  return {
    decimals: Number.isInteger(x.decimals) && (x.decimals as number) >= 0 && (x.decimals as number) <= 10 ? x.decimals as number : d.decimals,
    rounding: pick(x.rounding, ROUNDINGS, d.rounding),
    fixed: bool(x.fixed, d.fixed), group: bool(x.group, d.group),
    lang: pick(x.lang, ['ar', 'en'] as const, d.lang), theme: pick(x.theme, ['auto', 'light', 'dark'] as const, d.theme),
    size: pick(x.size, ['small', 'medium', 'large'] as const, d.size), vibrate: bool(x.vibrate, d.vibrate), popup: bool(x.popup, d.popup), full: bool(x.full, d.full), start: pick(x.start, ['blank', 'last'] as const, d.start), money: bool(x.money, d.money), pad: pick(x.pad, ['small', 'medium', 'large'] as const, d.pad), hand: pick(x.hand, ['off', 'right', 'left'] as const, d.hand), weekend: pick(x.weekend, Object.keys(WEEKENDS) as (keyof typeof WEEKENDS)[], d.weekend),
    angle: pick(x.angle, ['rad', 'deg'] as const, d.angle), align: pick(x.align, ['left', 'right'] as const, d.align),
    taxRate: typeof x.taxRate === 'number' && x.taxRate >= 0 && x.taxRate <= 1000 ? x.taxRate : d.taxRate,
    taxDecimals: pick(x.taxDecimals, [0, 1, 2, 3, 4], d.taxDecimals), taxRounding: pick(x.taxRounding, ROUNDINGS, d.taxRounding),
  }
}
function cleanExtensions(x: unknown): Extensions {
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter((e): e is Extension =>
    isObj(e) && typeof e.id === 'string' && typeof e.name === 'string' && typeof e.value === 'string').map(({ id, name, value }) => ({ id, name, value }))
  const functions = (v: unknown) => (Array.isArray(v) ? v : []).filter((e): e is OwnFunction =>
    isObj(e) && typeof e.id === 'string' && typeof e.name === 'string' && !!e.name.trim() && typeof e.body === 'string'
    && Array.isArray(e.params) && e.params.length > 0 && e.params.every(p => typeof p === 'string' && p.trim())).map(({ id, name, params, body }) => ({ id, name, params, body }))
  return isObj(x) ? { constants: list(x.constants), actions: list(x.actions), functions: functions(x.functions) } : defaultExtensions()
}

const cleanTemplates = (x: unknown): Template[] => (Array.isArray(x) ? x : []).flatMap(v => {
  const n = cleanNote(v)
  return n && n.name.trim() ? [{ id: n.id, name: n.name, text: n.text, excluded: n.excluded }] : []
})

const cleanFolders = (x: unknown): Folder[] => (Array.isArray(x) ? x : []).flatMap(f =>
  isObj(f) && typeof f.id === 'string' && f.id && typeof f.name === 'string' && f.name.trim() ? [{ id: f.id, name: f.name, ...(f.private === true ? { private: true } : {}) }] : [])

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export const notes = new Map<string, Note>()
export let settings = defaultSettings()
export let extensions = defaultExtensions()
export let keypads = readyKeypads()
export let templates: Template[] = []
export let folders: Folder[] = []

/** Latest fetched rates, and the user's own, which stay when new ones are fetched. */
export let quotes: Quotes = BUILT_IN
export let ownRates: Rates = {}
export const rates = (): Rates => ({ ...quotes.rates, ...ownRates })
export function saveRates(q: Quotes, own: Rates) { quotes = q; ownRates = own; write(RATES, { ...q, own }) }

export function load() {
  settings = cleanSettings(read(SETTINGS))
  extensions = cleanExtensions(read(EXT))
  keypads = cleanKeypads(read(PADS))
  keyboard = cleanKeyboard(read(KEYBOARD))
  templates = cleanTemplates(read(TEMPLATES))
  folders = cleanFolders(read(FOLDERS))
  const saved = read(RATES), q = cleanQuotes(saved)
  quotes = q && q.date > BUILT_IN.date ? q : BUILT_IN
  if (isObj(saved)) ownRates = cleanOwn(saved.own)
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(NOTE)) {
      const raw = read(k), n = cleanNote(raw), s = cleanSealed(raw)
      if (n) notes.set(n.id, n)
      if (s) sealed.set(s.id, s)
    }
    for (const k of Object.keys(localStorage)) if (k.startsWith(PAST)) indexPast(k.slice(PAST.length))
  } catch { failed = true }
  for (const [id, p] of [...pasts]) {
    if (p.gone && Date.now() - p.gone > KEEP) forget(id)
    else if (!p.gone && !notes.has(id) && !sealed.has(id)) setGone(id, Date.now())
  }
  vault = cleanVault(read(VAULT))
}

// ---------- private notes ----------
const cleanSealed = (x: unknown): Sealed | null => isObj(x) && typeof x.id === 'string' && x.id && typeof x.secret === 'string' && typeof x.folder === 'string' && typeof x.updated === 'number' ? { id: x.id, folder: x.folder, updated: x.updated, secret: x.secret } : null
export let vault: Vault | null = null
let key: CryptoKey | null = null
/** What is stored of the private notes. `notes` has them only while they are unlocked. */
const sealed = new Map<string, Sealed>()
/** Counts the changes of a note, so that a slow encryption never overwrites a newer one */
const turns = new Map<string, number>()
const turn = (id: string) => { const n = (turns.get(id) ?? 0) + 1; turns.set(id, n); return n }
const working = new Set<Promise<void>>()
/** Private notes whose last change isn't stored yet, or couldn't be */
const unwritten = new Set<string>()
let told: () => void = () => { /* set by the page */ }
/** Called when a private note has been written, or could not be */
export const onSealed = (f: () => void) => { told = f }
export const unlocked = () => !!key
export const isPrivate = (id: string) => !!folders.find(f => f.id === id)?.private
export const wasSealed = (id: string) => sealed.has(id)
export const sealedIn = (folder: string) => [...sealed.values()].filter(s => s.folder === folder).length
export const anySealed = () => sealed.size > 0
/** Everything is written */
export const settled = async () => { while (working.size) await Promise.all(working) }
function sealNote(n: Note) {
  const mine = turn(n.id), with_ = key!, { id, folder, updated } = n
  unwritten.add(id)
  const work: Promise<void> = seal(with_, id, n).then(secret => {
    if (turns.get(id) !== mine) return
    const s = { id, folder, updated, secret }
    write(NOTE + id, s)
    if (!failed) { sealed.set(id, s); unwritten.delete(id) }
  }, () => { failed = true }).finally(() => { working.delete(work); told() })
  working.add(work)
}
/** Decrypts the notes; also encrypts any that came into a private folder without the code. */
async function reveal() {
  const with_ = key!
  await Promise.all([...sealed.values()].map(async s => {
    if (unwritten.has(s.id) && notes.has(s.id)) return
    try { const n = cleanNote(await unseal(with_, s.id, s.secret)); if (n && sealed.get(s.id) === s) notes.set(n.id, { ...n, id: s.id, folder: s.folder }) } catch { /* damaged, or of another key: kept as it is */ }
  }))
  for (const n of notes.values()) if (isPrivate(n.folder) && (!sealed.has(n.id) || unwritten.has(n.id))) sealNote(n)
  matchPasts()
}
export async function createVault(code: string) {
  const made = await makeVault(code)
  write(VAULT, made.vault)
  if (failed) throw new Error('not stored')
  vault = made.vault; key = made.key
  await reveal()
}
export async function unlock(code: string): Promise<boolean> {
  const k = vault && await openVault(vault, code)
  if (!k) { const { n } = tries(); write(TRIES, { n: n + 1, at: Date.now() }); return false }
  key = k
  try { localStorage.removeItem(TRIES) } catch { /* no harm */ }
  await reveal()
  return true
}
const tries = () => { const x = read(TRIES); return isObj(x) && typeof x.n === 'number' && typeof x.at === 'number' ? { n: x.n, at: x.at } : { n: 0, at: 0 } }
/** Seconds to wait after five wrong codes; longer after each further one */
export function waiting(): number {
  const { n, at } = tries()
  return n < 5 ? 0 : Math.max(0, Math.min(Math.ceil((at + Math.min(30 * 2 ** (n - 5), 900) * 1000 - Date.now()) / 1000), 900))
}
/** Forgets the key and the readable notes. Returns whether there was anything to forget. */
export async function lock(): Promise<boolean> {
  if (!key) return false
  await settled()
  // a note that could not be written stays in sight rather than being lost
  for (const n of [...notes.values()]) if (isPrivate(n.folder) && sealed.has(n.id) && !unwritten.has(n.id)) notes.delete(n.id)
  key = null
  return true
}
export async function newCode(code: string) {
  const next = await changeCode(vault!, key!, code)
  write(VAULT, next)
  if (failed) throw new Error('not stored')
  vault = next
}
/** Encrypts or decrypts all notes of a folder. Needs the key. */
export async function setPrivate(id: string, on: boolean) {
  saveFolders(folders.map(f => f.id === id ? { id, name: f.name, ...(on ? { private: true } : {}) } : f))
  for (const n of [...notes.values()]) if (n.folder === id) saveNote(n)
  matchPasts()
  await settled()
}
/** Another tab changed something. A private note is read again after the next unlocking. */
export function reloadNote(key: string | null): string | null {
  if (key === VAULT) vault = cleanVault(read(VAULT))
  if (key === FOLDERS) folders = cleanFolders(read(FOLDERS))
  if (key?.startsWith(PAST)) indexPast(key.slice(PAST.length))
  if (!key?.startsWith(NOTE)) return null
  const id = key.slice(NOTE.length), raw = read(key), n = cleanNote(raw), s = cleanSealed(raw)
  if (s) sealed.set(id, s); else sealed.delete(id)
  if (n) notes.set(id, n); else if (!s || !unlocked()) notes.delete(id)
  return id
}
// ---------- earlier versions and deleted notes ----------
/** A note as it once was. Kept apart from the note, newest first, and encrypted if the note is private. */
export interface Version { at: number; name: string; text: string; excluded: number[] }
/** `gone`: when the note was deleted, 0 while it exists. `at`: the newest version. */
interface Past { folder: string; at: number; gone: number; sealed: boolean; size: number }
const PAST = 'satr:past:', MAX_ONE = 60_000, MAX_ALL = 1_500_000
export const KEEP = 30 * 864e5
const pasts = new Map<string, Past>()
/** Counts removals, so that a slow encryption doesn't bring a removed one back */
const drops = new Map<string, number>()
let line: Promise<void> = Promise.resolve()

const cleanVersions = (x: unknown): Version[] => (Array.isArray(x) ? x : []).flatMap(v => {
  const n = isObj(v) && typeof v.at === 'number' ? cleanNote({ ...v, id: 'v', updated: v.at }) : null
  return n ? [{ at: n.updated, name: n.name, text: n.text, excluded: n.excluded }] : []
})
/** The ten newest versions, then the last one of each day, forty at most. */
export function thin(list: Version[]): Version[] {
  const out: Version[] = []
  let size = 0
  for (const v of [...list].sort((a, b) => b.at - a.at)) {
    if (out.length >= 10 && new Date(out.at(-1)!.at).toDateString() === new Date(v.at).toDateString()) continue
    size += v.text.length
    if (out.length >= 40 || (out.length && size > MAX_ONE)) break
    out.push(v)
  }
  return out
}
function indexPast(id: string) {
  const x = read(PAST + id)
  if (!isObj(x)) { pasts.delete(id); return }
  pasts.set(id, { folder: typeof x.folder === 'string' ? x.folder : '', at: Number(x.at) || 0, gone: Number(x.gone) || 0, sealed: typeof x.secret === 'string', size: JSON.stringify(x).length })
}
const folderNow = (id: string) => (notes.get(id) ?? sealed.get(id) ?? pasts.get(id))?.folder ?? ''
/** Makes room by forgetting the oldest history, deleted notes last. False when there is none left. */
function shed(except?: string): boolean {
  const old = [...pasts].filter(([id, p]) => id !== except && p.size).sort(([, a], [, b]) => Number(!!a.gone) - Number(!!b.gone) || (a.gone || a.at) - (b.gone || b.at))[0]
  if (old) forget(old[0])
  return !!old
}
export function forget(id: string) {
  drops.set(id, (drops.get(id) ?? 0) + 1)
  pasts.delete(id)
  try { localStorage.removeItem(PAST + id) } catch { /* no harm */ }
}
/** A history that can't be stored never counts as a failure: the notes come first. */
function putPast(id: string, body: { versions: Version[] } | { secret: string }, at: number): boolean {
  const p = pasts.get(id) ?? { folder: '', at, gone: 0, sealed: false, size: 0 }
  const value = JSON.stringify({ id, folder: folderNow(id), at, gone: p.gone, ...body })
  pasts.set(id, { ...p, folder: folderNow(id), at, sealed: 'secret' in body, size: value.length })
  while ([...pasts.values()].reduce((s, x) => s + x.size, 0) > MAX_ALL && shed(id));
  for (;;) {
    try { localStorage.setItem(PAST + id, value); return true } catch (e) { if (!isFull(e) || !shed(id)) { indexPast(id); return false } }
  }
}
/** Changes the versions of a note and stores them as its folder asks: readable, or encrypted. `before` runs just before writing. */
function rewrite(id: string, change: (v: Version[]) => Version[] = v => v, before = () => { /* nothing */ }): Promise<void> {
  const stored = () => { const x = read(PAST + id); return isObj(x) ? x : {} }
  const secret = 'secret' in stored(), want = isPrivate(folderNow(id)), with_ = key, dropped = drops.get(id)
  const p = pasts.get(id)
  if (!secret && !want && !busy.has(id)) {
    const next = thin(change(cleanVersions(stored().versions)))
    before()
    if (next.length && !putPast(id, { versions: next }, next[0].at)) putPast(id, { versions: next.slice(0, 1) }, next[0].at)
    return Promise.resolve()
  }
  if (!with_) return Promise.resolve()
  if (p) p.sealed = want
  busy.set(id, (busy.get(id) ?? 0) + 1)
  const work: Promise<void> = line.then(async () => {
    const x = stored()
    const next = thin(change(cleanVersions(typeof x.secret === 'string' ? await unseal(with_, 'past:' + id, x.secret).catch(() => []) : x.versions)))
    const body = isPrivate(folderNow(id)) ? { secret: await seal(with_, 'past:' + id, next) } : { versions: next }
    if (drops.get(id) !== dropped) return
    before()
    if (next.length) putPast(id, body, next[0].at)
  }).catch(() => { /* the history stays as it was */ }).finally(() => {
    working.delete(work)
    const n = busy.get(id)! - 1
    if (n) busy.set(id, n); else busy.delete(id)
  })
  line = work
  working.add(work)
  return work
}
const busy = new Map<string, number>()
/** Keeps the note as it is now among its earlier versions. */
export function remember(n: Note, before?: () => void): Promise<void> {
  const v: Version = { at: n.updated, name: n.name, text: n.text, excluded: [...n.excluded] }
  pasts.set(n.id, { at: 0, gone: 0, sealed: false, size: 0, ...pasts.get(n.id), folder: n.folder })
  return rewrite(n.id, old => [v, ...old.filter(o => o.text !== v.text || String(o.excluded) !== String(v.excluded))], before)
}
function setGone(id: string, when: number, folder = folderNow(id)) {
  const p = pasts.get(id), x = read(PAST + id)
  if (!p) return
  p.gone = when; p.folder = folder
  if (isObj(x)) try { localStorage.setItem(PAST + id, JSON.stringify({ ...x, gone: when, folder })) } catch { /* told again at the next start */ }
}
/** Encrypts or decrypts histories that don't match the folder of their note. */
function matchPasts() {
  for (const [id, p] of pasts) {
    const folder = folderNow(id), want = isPrivate(folder)
    if (want !== p.sealed && (want || notes.has(id) || folders.some(f => f.id === folder))) void rewrite(id)
  }
}
/** Deletes a note; for a month it can be brought back. */
export async function trash(n: Note) {
  if (n.text.trim()) await remember(n, () => removeNote(n.id))
  removeNote(n.id)
}
export const hasPast = (id: string) => !!pasts.get(id)?.size
/** Newest first; none while they are locked. */
export async function versionsOf(id: string): Promise<Version[]> {
  await settled()
  const x = read(PAST + id)
  if (!isObj(x)) return []
  if (typeof x.secret !== 'string') return cleanVersions(x.versions)
  try { return key ? cleanVersions(await unseal(key, 'past:' + id, x.secret)) : [] } catch { return [] }
}
export interface Trashed extends Version { id: string; gone: number; folder: string; sealed: boolean }
/** Deleted notes, last deleted first, without private ones that need the code */
export async function trashed(): Promise<Trashed[]> {
  const list = await Promise.all([...pasts].filter(([, p]) => p.gone && p.size).map(async ([id, p]) => {
    const v = (await versionsOf(id))[0]
    return v ? [{ ...v, id, gone: p.gone, folder: p.folder, sealed: p.sealed }] : []
  }))
  return list.flat().sort((a, b) => b.gone - a.gone)
}
export const trashCount = () => [...pasts.values()].filter(p => p.gone && p.size).length
export const trashLocked = () => key ? 0 : [...pasts.values()].filter(p => p.gone && p.sealed).length

export function saveNote(n: Note) {
  notes.set(n.id, n)
  const past = pasts.get(n.id)
  if (past?.gone) setGone(n.id, 0)
  if (past && past.sealed !== isPrivate(n.folder)) void rewrite(n.id)
  if (key && isPrivate(n.folder)) { sealNote(n); return }
  turn(n.id)
  write(NOTE + n.id, n)
  if (!failed) { sealed.delete(n.id); unwritten.delete(n.id) }
}
/** Its earlier versions, if there are any, stay for a month. */
export function removeNote(id: string) {
  const folder = folderNow(id), there = notes.has(id) || sealed.has(id)
  turn(id); notes.delete(id); sealed.delete(id)
  if (there) setGone(id, Date.now(), folder)
  try { localStorage.removeItem(NOTE + id) } catch { failed = true }
}
export const saveSettings = () => write(SETTINGS, settings)
export const saveExtensions = () => write(EXT, extensions)
export const saveKeypads = (list: Keypad[]) => { keypads = list; write(PADS, list) }
export const saveTemplates = (list: Template[]) => { templates = list; write(TEMPLATES, list) }
export const saveFolders = (list: Folder[]) => { folders = list.sort((a, b) => a.name.localeCompare(b.name)); write(FOLDERS, folders) }
/** Undefined outside folders, also when the folder is gone. */
export const folderOf = (n: Pick<Note, 'folder'>) => folders.find(f => f.id === n.folder)
/** The notes of a deleted folder are kept, outside folders. */
export function removeFolder(id: string) {
  for (const n of notes.values()) if (n.folder === id) { n.folder = ''; saveNote(n) }
  saveFolders(folders.filter(f => f.id !== id))
}
/** Height of the phone's keyboard, as last seen at this screen width. */
const cleanKeyboard = (x: unknown) => isObj(x) && typeof x.width === 'number' && typeof x.height === 'number' && x.height > 0 ? { width: x.width, height: x.height } : null
export let keyboard: { width: number; height: number } | null = null
export const saveKeyboard = (k: { width: number; height: number }) => { keyboard = k; write(KEYBOARD, k) }
export const lastOpen = () => read(OPEN) as string | null
export const setOpen = (id: string) => write(OPEN, id)
/** Newest first, without notes that need the code */
export const sorted = () => [...notes.values()].filter(n => key || !isPrivate(n.folder)).sort((a, b) => b.updated - a.updated)

/** Private notes stay encrypted in a backup; `settled` first. */
export const exportAll = () => JSON.stringify({ app: 'satr', version: 1, notes: [...[...notes.values()].filter(n => !isPrivate(n.folder) && !sealed.has(n.id)), ...sealed.values()], vault, settings, extensions, keypads, templates, folders, ownRates }, null, 1)

/** Entries of a backup, then ours that it doesn't have. */
function merge<T extends { id: string; name: string }>(theirs: T[], ours: T[]): T[] {
  const ids = new Set(theirs.map(e => e.id)), names = new Set(theirs.map(e => e.name.toLowerCase()))
  return [...theirs, ...ours.filter(e => !ids.has(e.id) && !names.has(e.name.toLowerCase()))]
}

export class Cancelled extends Error {}
/** A backup of the CalcNote app is a list of files. Their own ids keep a second import from doubling them. */
function importCalcNote(files: unknown[]): number {
  const found = files.flatMap(f => {
    if (!isObj(f) || typeof f.formulas !== 'string' || typeof f.title !== 'string' || !f.formulas.trim()) return []
    const id = typeof f.externalId === 'string' && f.externalId ? f.externalId : `${f.id}-${f.creationTime}`
    const text = keepOrder(f.formulas.replace(/\r\n?/g, '\n').replace(INSIDE, '').trimEnd(), 0).text
    return [{ id: 'calcnote-' + id, name: f.title.trim(), text, excluded: [], updated: typeof f.modificationTime === 'number' ? f.modificationTime : 0, folder: '' }]
  })
  if (!found.length) throw new Error('not a backup')
  const fresh = found.filter(f => (notes.get(f.id)?.updated ?? -1) < f.updated)
  if (!fresh.length) return 0
  let folder = folders.find(f => f.name === 'CalcNote')
  if (!folder) { folder = { id: newId(), name: 'CalcNote' }; saveFolders([...folders, folder]) }
  for (const f of fresh) { const mine = notes.get(f.id); if (mine) void remember(mine) }
  for (const f of fresh) saveNote({ ...f, folder: notes.get(f.id)?.folder || folder.id })
  return fresh.length
}

/** Adds the notes of a backup; where a note exists on both sides the newer one wins. */
/** `ask` gets the key of a backup with another secret code. With a vault of our own it has to be unlocked. */
export async function importAll(json: string, ask: (v: Vault) => Promise<CryptoKey | null>): Promise<number> {
  const data: unknown = JSON.parse(json.replace(/^\ufeff/, ''))
  if (Array.isArray(data)) return importCalcNote(data)
  if (!isObj(data) || data.app !== 'satr' || !Array.isArray(data.notes)) throw new Error('not a backup')
  const secrets = data.notes.flatMap(x => cleanSealed(x) ?? []), theirVault = secrets.length ? cleanVault(data.vault) : null
  if (secrets.length && !theirVault) throw new Error('no key')
  const theirKey = theirVault && vault && theirVault.id === vault.id && key ? key : theirVault ? await ask(theirVault) : null
  if (theirVault && !theirKey) throw new Cancelled()
  if (theirVault && !vault) { write(VAULT, theirVault); vault = theirVault; key = theirKey }
  const opened = await Promise.all(secrets.map(async s => ({ ...cleanNote(await unseal(theirKey!, s.id, s.secret))!, id: s.id, folder: s.folder })))
  // A folder with the same name on both sides is one folder
  const added: Folder[] = [], same = new Map<string, string>()
  for (const f of cleanFolders(data.folders)) {
    const twin = [...folders, ...added].find(o => o.id === f.id) ?? [...folders, ...added].find(o => o.name.toLowerCase() === f.name.toLowerCase())
    if (twin && f.private && key) twin.private = true
    if (twin?.id === f.id) continue
    if (twin) same.set(f.id, twin.id); else added.push(f)
  }
  // Without a key a folder can't be private yet
  if (!key) for (const f of added) delete f.private
  saveFolders([...folders, ...added])
  let n = 0
  for (const raw of [...data.notes, ...opened]) {
    const note = cleanNote(raw)
    if (!note) continue
    note.folder = same.get(note.folder) ?? note.folder
    const mine = notes.get(note.id)
    // a readable copy never brings a private note out of its folder
    if (mine && isPrivate(mine.folder)) note.folder = mine.folder
    if (!mine || mine.updated < note.updated) { if (mine) void remember(mine); saveNote(note); n++ }
  }
  if (key) for (const x of notes.values()) if (isPrivate(x.folder) && !sealed.has(x.id)) sealNote(x)
  matchPasts()
  await settled()
  if (data.settings) { settings = cleanSettings(data.settings); saveSettings() }
  if (data.extensions) {
    const theirs = cleanExtensions(data.extensions)
    extensions = {
      constants: merge(theirs.constants, extensions.constants), actions: merge(theirs.actions, extensions.actions),
      functions: merge(theirs.functions, extensions.functions),
    }
    saveExtensions()
  }
  if (data.templates) saveTemplates(merge(cleanTemplates(data.templates), templates))
  if (data.ownRates) saveRates(quotes, { ...ownRates, ...cleanOwn(data.ownRates) })
  if (data.keypads) saveKeypads(cleanKeypads(data.keypads))
  return n
}
