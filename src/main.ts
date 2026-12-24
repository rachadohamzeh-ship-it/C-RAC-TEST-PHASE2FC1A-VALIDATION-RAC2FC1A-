import './style.css'
import { asFraction, checkFunction, compute as computeLines, format, formatBase, formatDate, formatTime, FUNCTION_NAMES, inHours, isReserved, isRoundedBy, moneyPlaces, normalize, today, toNum, withTax, type Format, type Num, type Result, type Row } from './engine'
import * as ed from './edit'
import { examples } from './examples'
import { helpFor, noteFor } from './help'
import { plain } from './words'
import { icon } from './icons'
import { translator, type Key as TKey } from './i18n'
import { COMMANDS, READY, readyKeypads, TEXT_CHOICES, type Code, type Command, type KeyDef, type Keypad, type ReadyId } from './keypads'
import { CODES, fetchQuotes } from './rates'
import { convert, formula, GROUPS, setRates, UNITS, type Group } from './units'
import * as store from './store'
import { canEncrypt, cleanCode, openVault, type Vault } from './vault'
import type { Extension, Folder, Note, OwnFunction, Template } from './store'

type Attrs = Record<string, unknown>
/** Small DOM builder: strings become text, never markup; `html` is only for our own icons. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false || v === null) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'html') e.innerHTML = v as string
    else if (k === 'value') (e as unknown as HTMLInputElement).value = v as string
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  e.append(...kids.filter((x): x is Node | string => x !== null && x !== false))
  return e
}

store.load()
let t = translator(store.settings.lang)
let note: Note
let result: Result
let mode: 'keys' | 'abc' | 'hidden' = 'keys'
const compute = (n: Pick<Note, 'text' | 'excluded'>) => computeLines(n.text.split('\n'), new Set(n.excluded), store.extensions.constants, store.settings.angle, store.extensions.functions, today(), store.rates(), { weekend: store.WEEKENDS[store.settings.weekend] })

/** A line's result as shown: a number, a date, a time or a number of days */
const places = (v: Row['value'], currency: string | null, loose = false): Format =>
  v && currency && store.settings.money ? { ...store.settings, decimals: moneyPlaces(v, currency, loose, store.settings.decimals) } : store.settings
/** Prices per unit are only of use with enough digits to tell them apart */
const offerFormat = (v: Num): Format => ({ ...store.settings, decimals: v.gte(1000) ? 0 : v.gte(1) ? 2 : v.gte(.1) ? 3 : 4 })
const formatOf = (r: Row) => r.offer && r.value ? offerFormat(r.value) : places(r.value, r.money, r.loose)
const showValue = (r: Row, f = formatOf(r)) => {
  if (r.value && r.kind === 'time') return formatTime(r.value)
  if (r.value && r.base && r.base !== 10) return formatBase(r.value, r.base)
  if (r.solution) return `${r.solution.name} = ` + r.solution.roots.slice(0, 2).map(x => format(x, f)).join(' , ') + (r.solution.roots.length > 2 ? ' …' : '')
  if (!r.value || r.kind === 'date') return r.value ? formatDate(r.value) : ''
  if (r.offer) return `${format(r.value, f)} / ${r.offer.unit}`
  const n = format(r.value, f), days = r.value.abs().toNumber(), last = days % 100
  if (r.currency) return n + ' ' + r.currency
  return r.kind !== 'days' ? n : `${n} ${t(days === 1 ? 'day' : last >= 3 && last <= 10 ? 'days' : last > 10 ? 'days11' : 'days100')}`
}
const isRounded = (r: Row) => !!r.value && !r.error && !r.base && (r.solution ? r.solution.roots.some(x => isRoundedBy(x, formatOf(r))) : r.kind === null && isRoundedBy(r.value, formatOf(r)))
const totalFormat = (r: Result) => places(r.total, r.money)
const totalRounded = (r: Result) => !r.mixed && !r.time && isRoundedBy(r.total, totalFormat(r))
/** The same in text that leaves the app */
const written = (r: Row) => (isRounded(r) ? '≈ ' : '') + showValue(r)
const showTotalOf = (r: Result, group = store.settings.group) => r.mixed ? '؟' : r.time ? formatTime(r.total) : format(r.total, { ...totalFormat(r), group }) + (r.currency ? ' ' + r.currency : '')
const writtenTotal = (r: Result) => (totalRounded(r) ? '≈ ' : '') + showTotalOf(r)
const about = () => h('span', { class: 'about', title: t('rounded') }, '≈')
const unitDir = (r: Row) => /[\u0600-\u06ff]/.test(r.offer!.unit) ? 'rtl' : 'ltr'
const showOffer = (r: Row) => showValue(r).replace(' / ', `${r.offer!.cur ? ' ' + r.offer!.cur : ''} / `)
const isBest = (r: Row) => !!r.offer?.over?.isZero()
const percent = (v: Num) => format(v.mul(100), { decimals: v.lt(.1) ? 1 : 0, rounding: 'half', fixed: false, group: true })
/** The comparison to show in place of an empty total: the one at the cursor, else the last */
function comparison(r: Result): { best: number; next: Num | null } | null {
  if (r.count || r.mixed) return null
  const at = note.text.slice(0, ta.selectionStart ?? 0).split('\n').length - 1, here = r.rows[at]?.offer?.group ?? [], rows = here.length > 1 ? here : [...r.rows].reverse().find(x => x.offer && x.offer.group.length > 1)?.offer!.group
  return rows ? bestOf(r, rows) : null
}
function bestOf(r: Result, rows: number[]) {
  const sorted = [...rows].sort((a, b) => r.rows[a].offer!.over!.cmp(r.rows[b].offer!.over!)), next = r.rows[sorted[1]].offer!.over!
  return { best: sorted[0], next: next.isZero() ? null : next.div(next.add(1)) }
}
/** A line's result for copying: no thousands separators, no unit */
const copyValue = (r: Row) => r.kind === 'date' ? formatDate(r.value!) : r.kind === 'time' ? formatTime(r.value!) : r.base && r.base !== 10 ? formatBase(r.value!, r.base) : r.solution ? r.solution.roots.map(x => format(x, { ...store.settings, group: false })).join(' , ') : format(r.value!, { ...formatOf(r), group: false })

// ---------- layout ----------
const app = document.getElementById('app')!
const title = h('button', { class: 'title', onclick: () => noteOptions(note, () => render()) })
const warn = h('div', { class: 'warn', role: 'alert', hidden: true })
const rowsEl = h('div')
const ta = h('textarea', { id: 'ta', inputmode: 'none', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', dir: 'ltr' })
const scroll = h('div', { id: 'scroll' }, h('div', { id: 'sheet' }, rowsEl, ta))
const totalEl = h('button', { id: 'total', onclick: showTotal })
const bar = h('div', { id: 'bar' })
const pad = h('div', { id: 'pad' })
const toastEl = h('div', { id: 'toast', role: 'status', popover: 'manual' })
const header = h('header')
const lockBar = h('div', { class: 'lock', hidden: true })
app.append(header, warn, lockBar, scroll, bar, pad)
// Lies where the phone's keyboard is; seen only after that keyboard was dismissed
const under = h('button', { id: 'under', hidden: true, onclick: () => setMode('abc') })
app.append(under)
document.body.append(toastEl)

const iconBtn = (name: string, label: TKey, onclick: () => void) => h('button', { 'aria-label': t(label), title: t(label), onclick, html: icon(name) })

function applySettings() {
  const s = store.settings
  t = translator(s.lang)
  const root = document.documentElement
  root.lang = s.lang
  root.dir = s.lang === 'ar' ? 'rtl' : 'ltr'
  if (s.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = s.theme
  root.style.setProperty('--fs', { small: '18px', medium: '22px', large: '27px' }[s.size])
  root.style.setProperty('--align', s.align)
  root.style.setProperty('--ks', { small: '.92', medium: '1', large: '1.12' }[s.size])
  root.dataset.hand = s.hand
  root.dataset.pad = s.pad
  if (note) layout()
  document.title = t('app')
  ta.setAttribute('aria-label', t('editor'))
  header.replaceChildren(iconBtn('menu', 'menu', openMenu), title, iconBtn('plus', 'newNote', () => { openNote(createNote('', '', openFolder())); ta.focus() }), iconBtn('scales', 'compare', openCompare), iconBtn('gear', 'settings', openSettings))
  renderBar()
  renderPad()
  if (note) render()
}

let toastTimer = 0
function toast(msg: string) {
  toastEl.textContent = msg
  try { toastEl.hidePopover(); toastEl.showPopover() } catch { /* not supported */ }
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { try { toastEl.hidePopover() } catch { /* gone */ } }, 2600)
}

// ---------- notes ----------
/** Name shown for an unnamed note: its first line, or the comment on that line. */
const firstLine = (n: Note) => {
  const l = ed.stripMarks(n.text).split('\n').find(l => l.trim())?.trim() ?? ''
  return /(?:;|؛|\/\/)\s*(.+)$/.exec(l)?.[1].trim() || l.replace(/^[☐☑@\s]+/, '')
}
const titleOf = (n: Note) => n.name || firstLine(n) || t('untitled')

function createNote(text = '', name = '', folder = ''): Note {
  return { id: store.newId(), name, text, excluded: [], updated: Date.now(), folder }
}
/** The folder for a new note: a quick sum after a private note isn't private */
const openFolder = () => { const f = store.folderOf(note); return !f || f.private ? '' : f.id }
function openNote(n: Note, caret = n.text.length) {
  note = n
  store.setOpen(n.id)
  showLock()
  undoStack = []; redoStack = []; lastEdit = 0
  visit = { old: store.notes.has(n.id), last: 0 }
  ta.value = n.text
  ta.setSelectionRange(caret, caret)
  render()
  reveal()
}
/** Whether the note may not be changed; says so if someone tries. */
function locked(): boolean {
  if (note.locked) toast(t('isLocked'))
  return !!note.locked
}
function showLock() {
  ta.readOnly = !!note.locked
  document.documentElement.toggleAttribute('data-locked', !!note.locked)
  lockBar.hidden = !note.locked
  lockBar.replaceChildren(h('i', { html: icon('lock') }), h('span', {}, t('lockedNote')), h('button', { type: 'button', onclick: () => { setLock(note, false); ta.focus({ preventScroll: true }) } }, t('unlock')))
  // the phone's keyboard has nothing to write here
  if (note.locked && mode === 'abc') setMode('keys')
}
function setLock(n: Note, on: boolean) {
  if (on) n.locked = true; else delete n.locked
  store.saveNote(n)
  showWarning()
  if (n.id === note.id) { showLock(); render() }
  if (on) toast(t('nowLocked'))
}
/** Whole lines for the note, or for a new one if this one is locked. */
function addLines(at: ed.Edit, lines: string): boolean {
  if (note.locked) {
    const text = ed.keepOrder(lines, 0).text
    openNote(createNote(text, '', openFolder()))
    persist(); render()
    toast(t('madeNew'))
    return false
  }
  apply(ed.insertLines(at, lines))
  return true
}
/** When the note was last saved: the time today, else the day */
function savedAt(): string {
  if (store.failed) return t('notSaved')
  if (!store.notes.has(note.id)) return ''
  const d = new Date(note.updated), lang = store.settings.lang === 'ar' ? 'ar-u-nu-latn' : 'en'
  return `${t('saved')}${store.isPrivate(note.folder) ? ' · ' + t('privateFolder') : ''} · ${d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(lang, { timeStyle: 'short' }) : d.toLocaleDateString(lang, { dateStyle: 'medium' })}`
}
let shownFailed = false
store.onSealed(() => { if (store.failed !== shownFailed) { shownFailed = store.failed; showWarning(); render() } })
/** Nothing in it: no text, no name of its own */
const isHollow = (n: Note) => !n.name && !n.locked && !ed.stripMarks(n.text).trim()
/** Pages that were written on and wiped again are not kept as notes. */
const tidy = () => { for (const n of [...store.notes.values()]) if (isHollow(n)) store.removeNote(n.id) }
function persist() {
  note.updated = Date.now()
  // undoing the wipe, or typing again, brings the note back
  if (isHollow(note)) store.removeNote(note.id)
  else store.saveNote(note)
  showWarning()
}
function showWarning() {
  warn.hidden = !store.failed
  warn.textContent = t('noStorage')
}

// ---------- editing ----------
interface Snapshot { text: string; excluded: number[]; caret: number }
let undoStack: Snapshot[] = [], redoStack: Snapshot[] = [], lastEdit = 0, lastCaret = 0
const snapshot = (): Snapshot => ({ text: note.text, excluded: note.excluded, caret: lastCaret })

/** The line the caret is in, as it was when the caret got there */
let entered = { note: '', line: -1, lines: 0, text: '' }
function enter() {
  const lines = note.text.split('\n'), line = note.text.slice(0, ta.selectionStart).split('\n').length - 1
  if (entered.note !== note.id || entered.line !== line || entered.lines !== lines.length) entered = { note: note.id, line, lines: lines.length, text: lines[line] ?? '' }
}
/** `old`: the note was there before it was opened. `last`: its last change since then. */
let visit = { old: false, last: 0 }
/** Keeps the note as it was before the first change of a visit, after a pause of ten minutes, and before most of it is wiped. */
function keepVersion(next: string) {
  const now = Date.now(), first = visit.old && !visit.last, pause = !!visit.last && now - visit.last > 6e5
  const filled = (s: string) => ed.stripMarks(s).split('\n').filter(l => l.trim()).length
  visit.last = now
  if (!store.notes.has(note.id) || isHollow(note)) return
  const before = filled(note.text)
  if (first || pause || (filled(next) < before / 2 && (visit.old || before > 2))) void store.remember(note)
}
/** Every text change ends up here, from the keypad and from the phone's keyboard. */
function commit(text: string, caret: number, end = caret, group = false, always = false) {
  if (text === note.text) { ta.setSelectionRange(caret, end); track(); return }
  if (!always && locked()) return
  const now = Date.now()
  if (!group || now - lastEdit > 700) undoStack.push(snapshot())
  if (undoStack.length > 300) undoStack.shift()
  lastEdit = group ? now : 0
  redoStack = []
  const f = ed.followLines(note.text, text, new Set(note.excluded), caret, entered.text)
  const k = ed.keepOrder(f.text, f.caret)
  keepVersion(k.text)
  note.text = k.text
  const kept = k.text.split('\n')
  // an emptied line starts afresh: what is typed there next counts in the total
  note.excluded = [...f.excluded].filter(i => kept[i]?.trim())
  if (ta.value !== k.text) ta.value = k.text
  if (k.text !== text || ta.selectionStart !== k.caret) { caret = k.caret; end = caret }
  ta.setSelectionRange(caret, end)
  persist()
  render()
  reveal()
}
function travel(from: Snapshot[], to: Snapshot[]) {
  if (from.length && locked()) return
  const s = from.pop()
  if (!s) return
  to.push(snapshot())
  note.text = s.text; note.excluded = s.excluded; lastEdit = 0
  ta.value = s.text
  ta.setSelectionRange(s.caret, s.caret)
  persist(); render(); reveal()
}
const undo = () => travel(undoStack, redoStack)
const redo = () => travel(redoStack, undoStack)
const state = (): ed.Edit => ({ text: ta.value, start: ta.selectionStart, end: ta.selectionEnd })
const apply = (e: ed.Edit, group = false) => commit(e.text, e.start, e.end, group)

let composing = false
ta.addEventListener('compositionstart', () => { composing = true })
ta.addEventListener('compositionend', () => { composing = false; onInput() })
ta.addEventListener('input', e => onInput(e as InputEvent))
function onInput(e?: InputEvent) {
  let text = ta.value.replace(/\r/g, ''), caret = ta.selectionStart
  if (composing || e?.isComposing) {
    // Rewriting the field now would break the phone keyboard's current word: show it, tidy up afterwards.
    if (text.split('\n').length === note.text.split('\n').length) {
      if (Date.now() - lastEdit > 700) undoStack.push(snapshot())
      lastEdit = Date.now()
      redoStack = []
      note.text = text
      persist(); render(); reveal()
      return
    }
  }
  // Backspace that only removed an invisible mark should also remove the letter before it
  if (e?.inputType === 'deleteContentBackward' && note.text.length === text.length + 1 && note.text[caret] === ed.LRM && caret) {
    text = text.slice(0, caret - 1) + text.slice(caret)
    caret--
  }
  // Tidying after composition may find nothing new to commit, only marks to add
  if (text === note.text) {
    const k = ed.keepOrder(text, caret)
    if (k.text !== text) { note.text = ta.value = k.text; ta.setSelectionRange(k.caret, k.caret); persist(); render() }
    return
  }
  commit(text, caret, caret, true)
}
ta.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return
  const k = e.key.toLowerCase()
  if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
  if (k === 'y') { e.preventDefault(); redo() }
})
for (const type of ['copy', 'cut'] as const) ta.addEventListener(type, e => {
  const s = state()
  if (s.start === s.end || !e.clipboardData) return
  e.preventDefault()
  e.clipboardData.setData('text/plain', ed.stripMarks(s.text.slice(s.start, s.end)))
  if (type === 'cut') apply(ed.insert(s, ''))
})

// Tapping the box at the start of a line ticks or unticks it
ta.addEventListener('click', e => {
  const s = state(), b = ta.value.lastIndexOf('\n', s.start - 1) + 1
  if (s.start !== s.end || s.start - b > 2 || !/[☐☑]/.test(ta.value[b] ?? '')) return
  if (e.clientX < ta.getBoundingClientRect().left + parseFloat(getComputedStyle(ta).fontSize) * 1.5) apply(ed.checkbox(s))
})

const currentLine = () => ta.value.slice(0, ta.selectionStart).split('\n').length - 1
function track() {
  lastCaret = ta.selectionStart
  if (ta.value === note.text) enter()
  const i = currentLine()
  rowsEl.querySelector('.cur')?.classList.remove('cur')
  rowsEl.children[i]?.classList.add('cur')
}
document.addEventListener('selectionchange', () => { if (document.activeElement === ta) track() })
function reveal() { rowsEl.children[currentLine()]?.scrollIntoView({ block: 'nearest' }) }

// ---------- rendering ----------
/**
 * Shrinks a number until all its digits fit: a cut-off result would be a wrong result.
 * `size` is the size it inherits. The answer is in em because a phone set to larger text enlarges every px size,
 * and `size` was already enlarged.
 */
const pen = document.createElement('canvas').getContext('2d')
const widths = new Map<string, number>()
/** Width of a bold result; digits all count as wide as a 0, as they are shown. */
function widthOf(s: string, size: number, near = false): number {
  const key = `${size}|${near}|${s}`
  let w = widths.get(key)
  if (w === undefined) {
    if (pen) pen.font = `700 ${size}px ${getComputedStyle(document.body).fontFamily}`
    w = (pen?.measureText(s.replace(/\d/g, '0')).width ?? s.length * .64 * size) + (near ? size : 0)
    // spaces come out wider beside digits of equal width than the canvas says
    if (s.includes(' ')) w *= 1.05
    if (widths.size > 3000) widths.clear()
    widths.set(key, w)
  }
  return w
}
const fitText = (width: number, room: number) => `font-size:${Math.min(1, room / width).toFixed(3)}em`
/** Padding and border of a result */
const AROUND = 14
let drawn: { key: string; el: HTMLElement }[] = []
function render() {
  const lines = note.text.split('\n')
  result = compute(note)
  const fs = parseFloat(getComputedStyle(scroll).fontSize), all = scroll.clientWidth
  const texts = result.rows.map(r => r.error ? '؟' : showValue(r))
  // The line between text and results stays where it is: typing comes first, and a long result is written smaller
  const column = Math.round(all * .28), room = column - AROUND
  document.documentElement.style.setProperty('--res', column + 'px')
  let rated = false
  const old = drawn
  drawn = lines.map((line, i) => {
    const r = result.rows[i]
    if (r.rated.length) rated = true
    const shown = texts[i], near = isRounded(r)
    const key = JSON.stringify([line, shown, near, r.spans, r.error, r.subtotal, r.skipped, r.intermediate, r.excluded, isBest(r), fs, room, store.settings.lang])
    // Only lines that changed are drawn again
    if (old[i]?.key === key) return old[i]
    const c = h('div', { class: 'c', 'aria-hidden': 'true' })
    let at = 0
    for (const s of r.spans) {
      if (s.start > at) c.append(line.slice(at, s.start))
      c.append(h('span', { class: s.kind }, line.slice(s.start, s.end)))
      at = s.end
    }
    c.append(line.slice(at) || (at ? '' : '\u200b'))
    const el = h('div', { class: 'row' + (r.subtotal ? ' sub' : '') + (r.skipped ? ' skip' : '') },
      h('button', { class: 'n', tabindex: '-1', 'aria-label': t('insertRef', '$' + (i + 1)), onclick: () => { apply(ed.insert(state(), '$' + (i + 1))); ta.focus({ preventScroll: true }) } }, String(i + 1)),
      c,
      shown ? h('button', { style: fitText(widthOf(shown, fs, near), room), class: 'r' + (r.error ? ' err' : isBest(r) ? ' best' : r.intermediate ? ' mid' : r.excluded && !r.subtotal ? ' out' : ''), 'data-i': i }, ...(near ? [about()] : []), r.offer ? h('bdi', { dir: 'auto' }, shown) : shown) : h('div', { class: 'r' }))
    return { key, el }
  })
  drawn.forEach((x, i) => { const at = rowsEl.children[i]; if (at !== x.el) { if (at) at.replaceWith(x.el); else rowsEl.append(x.el) } })
  while (rowsEl.children.length > drawn.length) rowsEl.lastElementChild!.remove()
  // room for 99, and for more once there are more lines
  const digits = Math.max(2, String(lines.length).length)
  document.documentElement.style.setProperty('--num', Math.ceil(widthOf('0'.repeat(digits), fs * .72)) + 8 + 'px')
  const saved = savedAt()
  title.replaceChildren(h('bdi', {}, titleOf(note)), ...(saved ? [h('small', { class: store.failed ? 'bad' : '' }, saved)] : []))
  title.setAttribute('aria-label', `${t('options')}: ${titleOf(note)}`)
  const total = showTotalOf(result)
  const deal = comparison(result)
  if (deal) totalEl.replaceChildren(h('small', {}, t('cheapest') + (deal.next ? ' · ' + t('saves', percent(deal.next)) : '')), h('b', { class: 'best' }, t('cheapestLine', deal.best + 1)))
  else totalEl.replaceChildren(h('small', {}, t('total')), h('b', { style: fitText(widthOf(total, parseFloat(getComputedStyle(totalEl).fontSize), totalRounded(result)), bar.clientWidth - 176) }, ...(totalRounded(result) ? [about()] : []), total))
  track()
  if ((rated || result.rated.length) && !reminded && oldRates([...result.rated, ...result.rows.flatMap(r => r.rated)])) { reminded = true; toast(t('oldRates', quotesDay())) }
}

// "today" may have changed while the app was in the background
let shownOn = today()
document.addEventListener('visibilitychange', () => { if (!document.hidden && (shownOn !== today() || result.rows.some(r => r.live))) { shownOn = today(); render() } })
// the clock of a city
let minute = 0
setInterval(() => {
  const now = Math.floor(Date.now() / 6e4)
  if (now === minute || document.hidden || composing) return
  minute = now
  if (result.rows.some(r => r.live)) render()
}, 1000)

// Tap a result for its options, hold it to copy.
let holdTimer = 0, held = false
rowsEl.addEventListener('pointerdown', e => {
  const b = (e.target as Element).closest<HTMLElement>('.r[data-i]')
  held = false
  clearTimeout(holdTimer)
  if (b) holdTimer = window.setTimeout(() => {
    held = true
    const r = result.rows[Number(b.dataset.i)]
    if (r?.value) { buzz(); copy(copyValue(r)) }
  }, 500)
})
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) rowsEl.addEventListener(ev, () => clearTimeout(holdTimer))
rowsEl.addEventListener('contextmenu', e => { if ((e.target as Element).closest('.r')) e.preventDefault() })
rowsEl.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('.r[data-i]')
  if (b && !held) showResult(Number(b.dataset.i))
  held = false
})
rowsEl.addEventListener('mousedown', e => e.preventDefault())

async function copy(s: string) {
  try { await navigator.clipboard.writeText(s); toast(t('copied')) } catch { toast(t('copyFail')) }
}

// ---------- dialogs ----------
function dialog(kids: Node[], cls = ''): HTMLDialogElement {
  const d = h('dialog', { class: cls }, h('div', { class: 'in' }, ...kids))
  // The tap that opened this dialog still sends its click, which would close it or press whatever is underneath
  let touched = false
  d.addEventListener('pointerdown', () => { touched = true }, true)
  d.addEventListener('click', e => { if (e.detail && !touched) { e.preventDefault(); e.stopPropagation() } }, true)
  d.addEventListener('click', e => { if (e.target === d) d.close() })
  d.addEventListener('close', () => { d.remove(); keyboardRoom() })
  document.body.append(d)
  d.showModal()
  keyboardRoom()
  return d
}
const btn = (label: string, onclick: () => void, cls = '') => h('button', { class: 'btn ' + cls, type: 'button', onclick }, label)
const head = (text: string) => h('div', { class: 'head' }, h('h2', {}, text), h('button', { 'aria-label': t('done'), html: icon('close'), onclick: (e: Event) => (e.currentTarget as Element).closest('dialog')!.close() }))

const setLine = (k: TKey, v: string) => h('div', { class: 'set' }, h('span', {}, t(k)), h('b', { dir: 'ltr' }, v))
function taxLines(v: Num): Node[] {
  const s = store.settings
  if (!s.taxRate) return []
  const f = { decimals: s.taxDecimals, rounding: s.taxRounding, fixed: s.fixed, group: s.group }, x = withTax(v, s.taxRate)
  return [setLine('inc', format(x.inc, f)), setLine('exc', format(x.exc, f))]
}
function showResult(i: number) {
  const r = result.rows[i], ref = '$' + (i + 1)
  if (r.error) { toast(t(`e_${r.error}`)); return }
  if (!r.value) return
  const shown = showValue(r), full = r.value.toString(), fraction = asFraction(r.value)
  const d = dialog([
    head(t('result', i + 1)),
    h('div', { class: 'big' }, r.offer ? h('bdi', { dir: unitDir(r) }, showOffer(r)) : shown),
    ...(r.read ? [h('p', {}, t('understood') + ' ', h('bdi', { dir: 'ltr' }, ordered(r.read)))] : []),
    ...r.detail.map(x => h('p', {}, x)),
    ...(r.offer && r.offer.group.length > 1 ? [...r.offer.group].sort((a, b) => result.rows[a].offer!.over!.cmp(result.rows[b].offer!.over!)).map(j => {
      const x = result.rows[j]
      return h('div', { class: 'set offer' + (isBest(x) ? ' best' : '') }, h('bdi', { dir: 'auto' }, note.text.split('\n')[j]), h('b', { dir: unitDir(x) }, (isRounded(x) ? '≈ ' : '') + showOffer(x)), h('small', {}, isBest(x) ? t('cheapest') : t('dearer', percent(x.offer!.over!))))
    }) : []),
    ...(r.solution && r.solution.roots.length > 1 ? r.solution.roots.map(x => h('div', { class: 'set' }, h('span', { dir: 'ltr' }, r.solution!.name), h('b', { dir: 'ltr' }, format(x, store.settings)))) : []),
    ...(r.solution?.more ? [h('p', {}, t('moreRoots'))] : []),
    ...(r.digital && r.value.isInteger() ? [['Decimal', 10], ['Binary', 2], ['Hexadecimal', 16]].map(([name, base]) => h('div', { class: 'set' }, h('span', {}, name as string), h('b', { dir: 'ltr', style: 'overflow-wrap:anywhere' }, formatBase(r.value!, base as number)))) : []),
    ...(!r.kind && !r.base && isRounded(r) ? [h('p', {}, t('exact') + ': ', h('bdi', { dir: 'ltr' }, r.rated.length ? r.value.toSignificantDigits(15).toString() : full))] : []),
    ...rateLines(r.rated, () => { d.close(); showResult(i) }),
    ...(r.aside ? [] : r.kind === 'time' ? [setLine('inHours', format(inHours(r.value), store.settings))] : r.kind ? [] : fraction ? [setLine('fraction', fraction)] : []),
    ...(r.kind || r.aside ? [] : taxLines(r.value)),
    h('div', { class: 'btns' },
      btn(t('copy'), () => { d.close(); copy(copyValue(r)) }, 'main'),
      btn(t('insertRef', ref), () => { d.close(); apply(ed.insert(state(), ref)); ta.focus() }),
      !r.subtotal && !r.intermediate && !r.aside && (!r.kind || r.kind === 'time') && btn(t(r.excluded ? 'include' : 'exclude'), () => { d.close(); toggle(i) })),
  ])
}
const quotesDay = () => store.quotes.date.split('-').reverse().join('/')
let reminded = false
/** Rates of more than a week ago; a rate of one's own doesn't age */
const oldRates = (codes: string[]) => codes.some(c => !(c in store.ownRates)) && today() - Date.parse(store.quotes.date) / 864e5 > 7
/** Which exchange rates were used, and of which day */
function rateLines(codes: string[], again: () => void): Node[] {
  if (!codes.length) return []
  const rates = store.rates(), publicOnes = codes.some(c => !(c in store.ownRates)), old = oldRates(codes)
  return [
    ...codes.map(c => h('div', { class: 'set' }, h('span', {}, h('bdi', { dir: 'ltr' }, `1 USD = ${format(toNum(rates[c]), { decimals: 4, rounding: 'half', fixed: false, group: true })} ${c}`)), h('b', {}, c in store.ownRates ? t('ownRate') : quotesDay()))),
    ...(old ? [h('p', { class: 'old' }, t('oldRates', quotesDay()))] : []),
    ...(publicOnes && !import.meta.env.VITE_PREVIEW ? [h('div', { class: 'btns' }, btn(t('updateRates'), async () => { if (await updateRates()) { render(); again() } }))] : []),
  ]
}
function toggle(i: number) {
  if (locked()) return
  undoStack.push(snapshot()); redoStack = []; lastEdit = 0
  keepVersion(note.text)
  note.excluded = note.excluded.includes(i) ? note.excluded.filter(x => x !== i) : [...note.excluded, i]
  persist(); render()
}
function showTotal() {
  const deal = comparison(result)
  if (deal) { showResult(deal.best); return }
  if (result.mixed) { toast(t('e_mixed')); return }
  const avg = result.count ? result.total.div(result.count) : result.total
  const d = dialog([
    head(t('total')), h('div', { class: 'big' }, showTotalOf(result)),
    ...rateLines(result.rated, () => { d.close(); showTotal() }), ...(totalRounded(result) ? [h('p', {}, t('exact') + ': ', h('bdi', { dir: 'ltr' }, result.rated.length ? result.total.toSignificantDigits(15).toString() : result.total.toString()))] : []),
    setLine('average', result.time ? formatTime(avg) : format(avg, totalFormat(result))), setLine('count', String(result.count)), ...(result.time ? [setLine('inHours', format(inHours(result.total), store.settings))] : taxLines(result.total)),
    h('div', { class: 'btns' }, btn(t('copy'), () => { d.close(); copy(showTotalOf(result, false)) }, 'main'), btn(t('shareNote'), () => { d.close(); openShare(note) })),
  ])
}

/** Form in a dialog; `submit` returns an error message, or nothing to close. */
function form(heading: string, fields: { label: string; value: string; ltr?: boolean; area?: boolean }[], submit: (v: string[]) => string | void | Promise<string | void>, more: Node[] = []) {
  const inputs = fields.map((f, i) => f.area
    ? h('textarea', { id: 'f' + i, rows: 6, value: f.value, dir: 'ltr' })
    : h('input', { id: 'f' + i, value: f.value, dir: f.ltr ? 'ltr' : 'auto', autocomplete: 'off', autocapitalize: 'off' }))
  const err = h('div', { class: 'formerr', role: 'alert' })
  const f = h('form', { onsubmit: async (e: Event) => {
    e.preventDefault()
    const said = submit(inputs.map(x => x.value)), m = said instanceof Promise ? await said : said
    if (m) err.textContent = m; else d.close()
  } }, ...fields.map((x, i) => h('label', { class: 'field' }, x.label, inputs[i])), err,
    h('div', { class: 'btns' }, h('button', { class: 'btn main' }, t('save')), btn(t('cancel'), () => d.close()), ...more))
  const d = dialog([h('h2', {}, heading), f])
  inputs[0].focus()
  return d
}
function ask(question: string, yes: string, act: () => void) {
  const d = dialog([h('h2', {}, question), h('div', { class: 'btns' }, btn(yes, () => { d.close(); act() }, 'bad'), btn(t('cancel'), () => d.close()))])
}

function renameNote(n: Note, after?: () => void) {
  form(t('rename'), [{ label: t('name'), value: titleOf(n) === t('untitled') ? '' : titleOf(n) }], ([v]) => {
    const name = v.trim()
    n.name = name === firstLine(n) ? '' : name
    store.saveNote(n)
    showWarning()
    render()
    after?.()
  })
}

function editFolder(x: Folder | null, after: (f: Folder) => void) {
  form(t(x ? 'rename' : 'newFolder'), [{ label: t('name'), value: x?.name ?? '' }], ([raw]) => {
    const name = raw.trim().replace(/\s+/g, ' ')
    if (!name) return t('needName')
    if (store.folders.some(f => f.id !== x?.id && f.name.toLowerCase() === name.toLowerCase())) return t('dupName')
    const made: Folder = { ...x, id: x?.id ?? store.newId(), name }
    store.saveFolders(x ? store.folders.map(f => f.id === x.id ? made : f) : [...store.folders, made])
    showWarning()
    after(made)
  })
}
// ---------- private notes ----------
/** Asks for codes; true once `submit` had nothing to object. Not a password field: the phone would offer to store it. */
function askCodes(heading: string, notes: Node[], labels: string[], yes: string, submit: (v: string[]) => Promise<string | null>): Promise<boolean> {
  return new Promise(resolve => {
    let done = false, busy = false
    const inputs = labels.map((_, i) => h('input', { id: 'code' + i, class: 'code', inputmode: 'numeric', autocomplete: 'off', dir: 'ltr', maxlength: 24 }))
    const err = h('div', { class: 'formerr', role: 'alert' }), go = h('button', { class: 'btn main' }, yes)
    const f = h('form', { onsubmit: async (e: Event) => {
      e.preventDefault()
      if (busy) return
      busy = go.disabled = true
      let wrong: string | null
      try { wrong = await submit(inputs.map(x => cleanCode(x.value))) } catch { wrong = t('noStorage') }
      busy = go.disabled = false
      if (wrong) { err.textContent = wrong; for (const x of inputs) x.value = ''; inputs[0].focus() } else { done = true; d.close() }
    } }, ...labels.map((x, i) => h('label', { class: 'field' }, x, inputs[i])), err, h('div', { class: 'btns' }, go, btn(t('cancel'), () => d.close())))
    const d = dialog([h('h2', {}, heading), ...notes, f])
    d.addEventListener('close', () => resolve(done))
    inputs[0].focus()
  })
}
const badCode = (a: string, b: string) => !/^\d{4,}$/.test(a) ? t('codeShort') : a !== b ? t('codeDiffers') : null
const warning = () => h('p', { class: 'old' }, t('codeWarning'))
/** Makes sure that private notes can be read and written, asking for the code, or for a new one the first time. */
async function openPrivate(): Promise<boolean> {
  if (store.unlocked()) return true
  if (!canEncrypt()) { toast(t('noCrypto')); return false }
  if (!store.vault) return askCodes(t('newSecret'), [h('p', {}, t('secretHint')), warning()], [t('code'), t('codeAgain')], t('next'), async ([a, b]) => {
    const bad = badCode(a, b)
    if (!bad) await store.createVault(a)
    return bad
  })
  return askCodes(t('enterCode'), [], [t('secret')], t('open'), async ([a]) => {
    const wait = store.waiting()
    if (wait) return t('codeWait', wait)
    if (!await store.unlock(a)) return t('codeWrong')
    tidy()
    return null
  })
}
/** The code of a backup from elsewhere */
async function theirKey(v: Vault): Promise<CryptoKey | null> {
  let k: CryptoKey | null = null
  await askCodes(t('theirCode'), [], [t('secret')], t('open'), async ([a]) => (k = await openVault(v, a)) ? null : t('codeWrong'))
  return k
}
async function hideNote(n: Note, after: () => void) {
  if (!await openPrivate()) return
  const f = privateFolder()
  n.folder = f.id
  store.saveNote(n)
  after()
  render()
  toast(t('madePrivate', f.name))
}
function privateFolder(): Folder {
  const old = store.folders.find(f => f.private)
  if (old) return old
  let name = t('privateFolder')
  for (let i = 2; store.folders.some(f => f.name === name); i++) name = `${t('privateFolder')} ${i}`
  const made: Folder = { id: store.newId(), name, private: true }
  store.saveFolders([...store.folders, made])
  return made
}
/** Takes private notes off the screen at once, then out of memory. */
async function lockPrivate(say = false) {
  if (!store.unlocked()) return
  for (const d of document.querySelectorAll('dialog')) d.close()
  if (store.isPrivate(note.folder)) openNote(createNote())
  await store.lock()
  if (say) toast(t('nowHidden'))
}
const AWAY = 6e4
let leftAt = 0, awayTimer = 0
document.addEventListener('visibilitychange', () => {
  clearTimeout(awayTimer)
  if (document.hidden) {
    if (!store.unlocked()) return
    leftAt = Date.now()
    // nothing to see in the list of open apps
    document.documentElement.toggleAttribute('data-away', true)
    awayTimer = window.setTimeout(() => { void lockPrivate() }, AWAY)
    return
  }
  if (leftAt && Date.now() - leftAt >= AWAY) void lockPrivate()
  leftAt = 0
  document.documentElement.toggleAttribute('data-away', false)
})
function codeChange() {
  void askCodes(t('changeCode'), [warning()], [t('oldCode'), t('code'), t('codeAgain')], t('save'), async ([old, a, b]) => {
    const wait = store.waiting()
    if (wait) return t('codeWait', wait)
    const bad = badCode(a, b)
    if (bad) return bad
    if (!await store.unlock(old)) return t('codeWrong')
    await store.newCode(a)
    return null
  }).then(ok => { if (ok) toast(t('codeChanged')) })
}

function folderOptions(f: Folder, refresh: () => void) {
  const d = dialog([head(f.name), h('div', { class: 'btns' },
    btn(t(f.private ? 'makeOpen' : 'makePrivate'), async () => {
      if (!await openPrivate()) return
      d.close()
      await store.setPrivate(f.id, !f.private)
      showWarning(); refresh(); render()
      toast(t(f.private ? 'folderOpen' : 'folderPrivate'))
    }, f.private ? '' : 'main'),
    btn(t('rename'), () => { d.close(); editFolder(f, refresh) }),
    btn(t('delete'), async () => { if (f.private && !await openPrivate()) return; d.close(); ask(t('confirmDeleteFolder', f.name), t('delete'), () => { store.removeFolder(f.id); showWarning(); refresh() }) }, 'bad'))])
}
function moveNote(n: Note, after: () => void) {
  const now = store.folderOf(n)?.id ?? ''
  const move = async (folder: string) => { if (store.isPrivate(folder) && !await openPrivate()) return; d.close(); n.folder = folder; store.saveNote(n); showWarning(); after() }
  const row = (id: string, name: string, pic?: string) => h('li', { class: id === now ? 'now' : '' }, h('button', { 'aria-current': id === now && 'true', onclick: () => move(id) }, pic ? h('i', { html: icon(pic) }) : null, h('span', { dir: 'auto' }, name)))
  const d = dialog([head(t('moveTo')), h('ul', { class: 'list folders' }, row('', t('noFolder')), ...store.folders.map(f => row(f.id, f.name, f.private ? 'lock' : 'folder'))),
    h('div', { class: 'btns' }, btn(t('newFolder'), () => editFolder(null, f => move(f.id)), store.folders.length ? '' : 'main'))])
}
const count = (f: Folder) => f.private && !store.unlocked() ? store.sealedIn(f.id) : [...store.notes.values()].filter(n => n.folder === f.id).length

/** The list of notes, starting in the folder of the open note. */
function openMenu() {
  let inside = store.folderOf(note)?.id ?? ''
  const list = h('ul', { class: 'list folders' }), top = h('div')
  const search = h('input', { class: 'search', id: 'search', type: 'search', placeholder: t('search'), 'aria-label': t('search'), oninput: () => fill() })
  const add = btn(t('newFolder'), () => editFolder(null, f => enter(f.id))), hide = btn(t('lockNow'), () => { void lockPrivate(true) }, 'main')
  const enter = async (id: string) => { if (store.isPrivate(id) && !await openPrivate()) return; inside = id; search.value = ''; fill(); d.querySelector('.in')!.scrollTop = 0 }
  const fill = () => {
    const q = ed.stripMarks(search.value).trim().toLowerCase()
    const here = store.folders.find(f => f.id === inside)
    if (!here) inside = ''
    add.style.display = here ? 'none' : ''
    hide.hidden = !store.unlocked()
    top.replaceChildren(here
      ? h('div', { class: 'head' }, h('button', { 'aria-label': t('allNotes'), title: t('allNotes'), class: 'up', html: icon('left'), onclick: () => enter('') }), h('h2', { dir: 'auto' }, here.name),
        h('button', { 'aria-label': t('edit') + ': ' + here.name, html: icon('more'), onclick: () => folderOptions(here, fill) }), h('button', { 'aria-label': t('done'), html: icon('close'), onclick: () => d.close() }))
      : head(t('notes')))
    const shownFolders = here ? [] : store.folders.filter(f => f.name.toLowerCase().includes(q))
    const items = store.sorted().flatMap(n => {
      const folder = store.folderOf(n)
      if (!q) return (folder?.id ?? '') === inside ? [{ n, at: -1, sub: new Date(n.updated).toLocaleDateString(store.settings.lang === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium' }) }] : []
      const lines = n.text.split('\n'), i = lines.findIndex(l => ed.stripMarks(l).toLowerCase().includes(q))
      if (i < 0 && !titleOf(n).toLowerCase().includes(q)) return []
      return [{ n, at: i, sub: i < 0 ? '' : ed.stripMarks(lines[i]), where: folder?.name }]
    })
    list.replaceChildren(
      ...shownFolders.map(f => h('li', {},
        h('button', { onclick: () => enter(f.id) }, h('i', { html: icon(f.private ? 'lock' : 'folder') }), h('span', { dir: 'auto' }, f.name), h('small', {}, String(count(f)))),
        h('button', { 'aria-label': t('edit') + ': ' + f.name, html: icon('more'), onclick: () => folderOptions(f, fill) }))),
      ...items.map(({ n, at, sub, where }: { n: Note; at: number; sub: string; where?: string }) => h('li', { class: n.id === note.id ? 'now' : '' },
        h('button', { onclick: () => {
          d.close()
          openNote(n, at < 0 ? undefined : n.text.split('\n').slice(0, at + 1).join('\n').length)
        } }, h('span', { dir: 'auto' }, titleOf(n)), h('small', { dir: 'auto' }, sub), n.locked ? h('small', { class: 'where' }, h('i', { html: icon('lock') }), t('lockedNote')) : null, where ? h('small', { class: 'where' }, h('i', { html: icon('folder') }), h('bdi', {}, where)) : null),
        h('button', { 'aria-label': t('edit') + ': ' + titleOf(n), html: icon('more'), onclick: () => noteOptions(n, fill) }))))
    if (!items.length && !shownFolders.length) list.append(h('li', {}, h('p', { style: 'margin:16px 0' }, t(q ? 'noResults' : 'emptyFolder'))))
    if (!here && !q && store.trashCount()) list.append(h('li', { class: 'trash' }, h('button', { onclick: () => { void openTrash(fill) } }, h('i', { html: icon('clear') }), h('span', {}, t('trash')), h('small', {}, String(store.trashCount())))))
  }
  const d = dialog([
    top,
    h('div', { class: 'btns', style: 'margin:0 0 12px' }, btn(t('newNote'), () => { d.close(); openNote(createNote('', '', inside)); ta.focus() }, 'main'),
      btn(t('fromTemplate'), () => { d.close(); openTemplates(false, inside) }), add, hide, btn(t('examples'), () => { d.close(); openExamples() })),
    search, list,
  ], 'side')
  fill()
}
function noteOptions(n: Note, refresh: () => void) {
  const boxed = /^\s*[☐☑]/m.test(n.text)
  const d = dialog([head(titleOf(n)), h('div', { class: 'btns' },
    btn(t(n.locked ? 'unlock' : 'lock'), () => { d.close(); setLock(n, !n.locked); refresh() }, 'main'),
    !store.isPrivate(n.folder) && btn(t('makePrivate'), () => { void hideNote(n, () => { d.close(); refresh() }) }),
    btn(t('rename'), () => { d.close(); renameNote(n, refresh) }),
    store.hasPast(n.id) && btn(t('versions'), () => { d.close(); void openVersions(n) }),
    btn(t('duplicate'), () => { d.close(); store.saveNote({ ...n, id: store.newId(), updated: Date.now(), locked: undefined }); refresh() }),
    btn(t('moveTo'), () => { d.close(); moveNote(n, refresh) }),
    btn(t('share'), () => { d.close(); openShare(n) }),
    btn(t('saveAsTemplate'), () => { d.close(); editTemplate(null, () => {}, n) }),
    !n.locked && btn(t(boxed ? 'uncheckAll' : 'checkAll'), () => { d.close(); openNote(n); commit(n.text.split('\n').map(l => boxed ? l.replace(/^\s*[☐☑] ?/, '') : l.trim() ? '☑ ' + l : l).join('\n'), 0); refresh() }),
    !n.locked && btn(t('delete'), () => { d.close(); ask(t('confirmTrash', titleOf(n)), t('delete'), async () => {
      await store.trash(n)
      if (n.id === note.id) openNote(store.sorted()[0] ?? createNote())
      refresh()
    }) }, 'bad'))])
}
// ---------- earlier versions and deleted notes ----------
const stamp = (at: number, time = true) => new Date(at).toLocaleString(store.settings.lang === 'ar' ? 'ar-u-nu-latn' : 'en', time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' })
const versionTitle = (v: Pick<Note, 'name' | 'text'>) => titleOf(v as Note)
/** The lines of a version with their results, to look at only */
function versionLines(v: store.Version): Node {
  const r = compute(v)
  return h('div', { class: 'lines', dir: 'ltr' }, ...v.text.split('\n').map((l, i) => h('div', {}, h('span', { dir: 'auto' }, l || '\u200b'), h('b', {}, r.rows[i].error ? '؟' : showValue(r.rows[i])))),
    h('div', { class: 'sum' }, h('span', { dir: 'auto' }, t('total')), h('b', {}, showTotalOf(r))))
}
async function openVersions(n: Note) {
  const list = await store.versionsOf(n.id)
  const d = dialog([head(t('versions')), h('p', {}, t('versionsHint')), h('ul', { class: 'list' }, ...list.map(v => h('li', {}, h('button', { onclick: () => view(v) },
    h('span', {}, stamp(v.at)), h('small', { dir: 'auto' }, `${versionTitle(v)} · ${t('total')}: `, h('bdi', { dir: 'ltr' }, showTotalOf(compute(v)))))))),
  ])
  const view = (v: store.Version) => {
    const x = dialog([head(stamp(v.at)), versionLines(v), h('div', { class: 'btns' },
      !n.locked && btn(t('restoreVersion'), () => {
        x.close(); d.close()
        void store.remember(n)
        Object.assign(n, { text: v.text, excluded: [...v.excluded], updated: Date.now() })
        store.saveNote(n)
        showWarning()
        openNote(n)
        toast(t('versionBack'))
      }, 'main'),
      btn(t('asNewNote'), () => {
        x.close(); d.close()
        openNote({ ...createNote(v.text, n.name, n.folder), excluded: [...v.excluded] })
        persist(); render()
        toast(t('madeCopy'))
      }))])
  }
}
async function openTrash(after: () => void) {
  const list = h('ul', { class: 'list folders' })
  const fill = async () => {
    const items = await store.trashed(), hidden = store.trashLocked()
    if (!items.length && !hidden) { d.close(); return }
    list.replaceChildren(
      ...(hidden ? [h('li', {}, h('button', { onclick: async () => { if (await openPrivate()) void fill() } }, h('i', { html: icon('lock') }), h('span', {}, t('hiddenTrash')), h('small', {}, String(hidden))))] : []),
      ...items.map(x => h('li', {}, h('button', { onclick: () => view(x) }, h('span', { dir: 'auto' }, versionTitle(x)), h('small', {}, t('goneOn', stamp(x.gone, false), stamp(x.gone + store.KEEP, false)))))))
  }
  const view = (x: store.Trashed) => {
    const v = dialog([head(versionTitle(x)), versionLines(x), h('div', { class: 'btns' },
      btn(t('restoreNote'), async () => {
        const there = store.folders.some(f => f.id === x.folder)
        if ((x.sealed || store.isPrivate(x.folder)) && !await openPrivate()) return
        v.close()
        // a private note whose folder is gone stays private
        const n: Note = { id: x.id, name: x.name, text: x.text, excluded: x.excluded, updated: Date.now(), folder: there ? x.folder : x.sealed ? privateFolder().id : '' }
        store.saveNote(n)
        showWarning()
        toast(t('noteBack', titleOf(n)))
        await fill(); after()
      }, 'main'),
      btn(t('deleteForever'), () => ask(t('confirmDelete', versionTitle(x)), t('deleteForever'), async () => { v.close(); store.forget(x.id); await fill(); after() }), 'bad'))])
  }
  const d = dialog([head(t('trash')), h('p', {}, t('trashHint')), list, h('div', { class: 'btns' },
    btn(t('emptyTrash'), async () => {
      const ids = (await store.trashed()).map(x => x.id)
      if (!ids.length) return
      ask(t('confirmEmpty', ids.length), t('deleteForever'), async () => { for (const id of ids) store.forget(id); await fill(); after() })
    }, 'bad'))])
  await fill()
}
// ---------- templates ----------
function openTemplates(insert = false, folder = openFolder()) {
  const at = state()
  const list = h('ul', { class: 'list' }), hint = h('p')
  const start = (x: Template) => {
    d.close()
    const text = ed.keepOrder(x.text, 0).text
    openNote({ ...createNote(text, x.name, folder), excluded: [...x.excluded] }, ed.firstGap(text))
    persist()
    ta.focus({ preventScroll: true })
  }
  const place = (x: Template) => {
    d.close()
    if (note.locked) { start(x); toast(t('madeNew')); return }
    const e = ed.insertLines(at, x.text)
    apply(e)
    if (x.excluded.length) { note.excluded = [...new Set([...note.excluded, ...x.excluded.map(i => i + e.first)])]; persist(); render() }
    ta.focus({ preventScroll: true })
  }
  const options = (x: Template) => {
    const o = dialog([head(x.name), h('div', { class: 'btns' },
      btn(t(insert ? 'newNote' : 'insertHere'), () => { o.close(); (insert ? start : place)(x) }),
      btn(t('edit'), () => { o.close(); editTemplate(x, fill) }),
      btn(t('delete'), () => { o.close(); ask(t('confirmDelete', x.name), t('delete'), () => { store.saveTemplates(store.templates.filter(y => y.id !== x.id)); showWarning(); fill() }) }, 'bad'))])
  }
  const fill = () => {
    hint.textContent = t(!store.templates.length ? 'noTemplates' : insert ? 'templatePick' : 'templateHint')
    list.replaceChildren(...store.templates.map(x => h('li', {},
      h('button', { onclick: () => (insert ? place : start)(x) }, h('span', { dir: 'auto' }, x.name), h('small', {}, h('bdi', { dir: 'ltr' }, ed.stripMarks(x.text).split('\n').filter(l => l.trim()).join(' · ')))),
      h('button', { 'aria-label': t('edit') + ': ' + x.name, html: icon('more'), onclick: () => options(x) }))))
  }
  const d = dialog([head(t('templates')), hint, h('div', { class: 'btns', style: 'margin:0 0 8px' }, btn(t('newTemplate'), () => editTemplate(null, fill), store.templates.length ? '' : 'main')), list])
  fill()
}
// ---------- comparing prices ----------
const COMPARE_UNITS = ['g', 'kg', 'ml', 'l', 'piece', 'm'] as const
interface Item { name: string; price: string; packs: string; amount: string; unit: typeof COMPARE_UNITS[number] }
const blankItem = (unit: Item['unit'] = 'kg'): Item => ({ name: '', price: '', packs: '', amount: '', unit })
/** Kept while the app is open, so that a look at the note loses nothing */
let items: Item[] = [blankItem(), blankItem()]
/** "3,5" from a phone's number keyboard is 3.5 */
const typed = (s: string) => normalize(s).replace(/\s/g, '').replace(/^(\d*),(\d{1,2})$/, '$1.$2').replace(/,/g, '')
const isNumber = (s: string) => /^(?:\d+\.?\d*|\.\d+)$/.test(s) && Number(s) > 0
/** The line for the note; empty until price and amount are there. */
function itemLine(x: Item): string {
  const price = typed(x.price), packs = typed(x.packs) || '1', amount = typed(x.amount)
  if (![price, packs, amount].every(isNumber)) return ''
  // Digits or signs in a name would become part of the sum
  const name = x.name.replace(/[^\p{L}\p{M}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  return `${name ? name + ': ' : ''}${Number(packs) === 1 ? '' : packs + ' × '}${amount} ${t(`u_${x.unit}`)} ${store.settings.lang === 'ar' ? 'ب' : 'for'} ${price}`
}
/** Only numbers to type: the quickest way in front of the shelf. */
function openCompare() {
  const at = state(), list = h('div'), outs: { row: HTMLElement; out: HTMLElement }[] = []
  const update = () => {
    const lines = items.map(itemLine), full = lines.flatMap((l, i) => l ? [i] : []), r = compute({ text: full.map(i => ed.keepOrder(lines[i], 0).text).join('\n'), excluded: [] })
    items.forEach((_, i) => {
      const x = full.includes(i) ? r.rows[full.indexOf(i)] : null, best = !!x && isBest(x)
      outs[i].row.classList.toggle('best', best)
      outs[i].out.replaceChildren(...(x?.offer ? [h('b', { dir: 'auto' }, written(x)), x.offer.over ? h('small', {}, best ? '✓ ' + t('cheapest') : t('dearer', percent(x.offer.over))) : ''] : []))
    })
    add.disabled = !full.length
  }
  const field = (x: Item, k: 'price' | 'packs' | 'amount', label: TKey, i: number) => h('label', { class: k }, h('small', {}, t(label)),
    h('input', { inputmode: 'decimal', enterkeyhint: 'next', autocomplete: 'off', dir: 'ltr', value: x[k], placeholder: k === 'packs' ? '1' : '', 'aria-label': `${t(label)} ${i + 1}`, oninput: (e: Event) => { x[k] = (e.target as HTMLInputElement).value; update() },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        // the price, the amount, then the next item
        const all = [...list.querySelectorAll<HTMLInputElement>('.price input,.amount input')], next = all[all.indexOf(e.target as HTMLInputElement) + 1]
        if (next) next.focus(); else more()
      } }))
  const fill = () => {
    outs.length = 0
    list.replaceChildren(...items.map((x, i) => {
      const out = h('div', { class: 'per' })
      const row = h('div', { class: 'item' },
        h('div', { class: 'top' }, h('input', { class: 'name', value: x.name, placeholder: `${i + 1}. ${t('itemName')}`, 'aria-label': `${t('itemName')} ${i + 1}`, autocomplete: 'off', oninput: (e: Event) => { x.name = (e.target as HTMLInputElement).value; update() } }), out),
        h('div', { class: 'cells' }, field(x, 'price', 'cPrice', i), field(x, 'packs', 'cPacks', i), field(x, 'amount', 'cAmount', i),
          h('label', { class: 'unit' }, h('small', {}, t('cUnit')), h('select', { 'aria-label': `${t('cUnit')} ${i + 1}`, onchange: (e: Event) => {
            const from = x.unit, to = (e.target as HTMLSelectElement).value as Item['unit']
            // Items not filled in yet follow along
            for (const y of items) if (y === x || (y.unit === from && !y.amount)) y.unit = to
            list.querySelectorAll<HTMLSelectElement>('select').forEach((s, j) => { s.value = items[j].unit })
            update()
          } }, ...COMPARE_UNITS.map(u => h('option', { value: u, selected: u === x.unit }, t(`u_${u}`)))))))
      outs.push({ row, out })
      return row
    }))
    update()
  }
  const focus = (i: number) => list.querySelectorAll<HTMLInputElement>('.price input')[i]?.focus()
  const more = () => { items.push(blankItem(items.at(-1)?.unit)); fill(); focus(items.length - 1) }
  const add = btn(t('toNote'), () => {
    d.close()
    addLines(at, items.map(itemLine).filter(Boolean).join('\n'))
    ta.focus({ preventScroll: true })
  }) as HTMLButtonElement
  const d = dialog([head(t('compare')), h('p', {}, t('compareHint')), list,
    h('div', { class: 'btns' }, btn(t('addItem'), more, 'main'), add, btn(t('clearAll'), () => { items = [blankItem(items[0].unit), blankItem(items[0].unit)]; fill(); focus(0) }))], 'full tries')
  fill()
  focus(Math.max(0, items.findIndex(x => !x.price)))
}

/** Lines to try, with their results; a tap adds one to the note. */
function openExamples() {
  const at = state()
  const groups = examples(store.settings.lang, new Date().getFullYear() + 1).map(g => ({ ...g, items: g.lines.map(text => ({ text, rows: compute({ text: ed.keepOrder(text, 0).text, excluded: [] }).rows })) }))
  const place = (text: string) => {
    d.close()
    const here = addLines(at, text)
    ta.focus({ preventScroll: true })
    if (here) toast(t('exampleAdded'))
  }
  const list = h('div'), search = h('input', { class: 'search', id: 'find-example', type: 'search', placeholder: t('findExample'), 'aria-label': t('findExample'), oninput: () => fill() })
  const fill = () => {
    const words = plain(search.value.trim()).split(/\s+/).filter(Boolean), has = (s: string) => words.every(w => plain(s).includes(w))
    list.replaceChildren(...groups.flatMap(g => {
      const items = has(g.title + ' ' + g.also) ? g.items : g.items.filter(x => has(x.text))
      return items.length ? [h('h3', {}, g.title), ...items.map(x => h('button', { class: 'try', type: 'button', onclick: () => place(x.text) },
        ...x.text.split('\n').map((line, i) => h('span', {}, h('bdi', { dir: 'auto' }, line), h('b', { dir: 'auto' }, x.rows[i].error ? '؟' : written(x.rows[i]))))))] : []
    }))
    if (!list.childElementCount) list.append(h('p', { style: 'margin:16px 0' }, t('noResults')))
  }
  const d = dialog([head(t('examples')), h('p', {}, t('examplesHint')), search, list], 'full tries')
  fill()
}
/** Adds or changes a template; `from` is the note it is made of. */
function editTemplate(x: Template | null, after: () => void, from?: Note) {
  const old = x ?? from, before = ed.stripMarks(old?.text ?? '').trimEnd()
  form(t(x ? 'edit' : from ? 'saveAsTemplate' : 'newTemplate'),
    [{ label: t('name'), value: x?.name ?? (from && titleOf(from) !== t('untitled') ? titleOf(from) : '') }, { label: t('text'), value: before, area: true }],
    ([rawName, rawText]) => {
      const name = rawName.trim().replace(/\s+/g, ' '), text = rawText.replace(/\r\n?/g, '\n').trimEnd()
      if (!name || !text.trim()) return t('needText')
      if (store.templates.some(y => y.id !== x?.id && y.name.toLowerCase() === name.toLowerCase())) return t('dupName')
      const kept = text.split('\n')
      const excluded = [...ed.followLines(before, text, new Set(old?.excluded ?? []), 0).excluded].filter(i => kept[i]?.trim())
      const made: Template = { id: x?.id ?? store.newId(), name, text, excluded }
      store.saveTemplates(x ? store.templates.map(y => y.id === x.id ? made : y) : [...store.templates, made])
      showWarning()
      if (!store.failed) toast(t('templateSaved', name))
      after()
    })
}

// ---------- share and print ----------
/** Has a result that the total leaves out. Without a mark the reader's own sum wouldn't match the total. */
const leftOut = (r: Row) => !!r.value && !r.aside && (!r.kind || r.kind === 'time') && !r.subtotal && (r.excluded || r.intermediate)
const trimmed = (n: Note) => n.text.trimEnd().split('\n')

/** The note with its results, for a message. */
function asText(n: Note) {
  const r = compute(n), lines = trimmed(n)
  return [...(n.name ? [n.name, ''] : []),
    ...lines.map((l, i) => ed.stripMarks(l).trimEnd() + (r.rows[i].value ? ' = ' + written(r.rows[i]) + (leftOut(r.rows[i]) ? ' *' : '') : '')),
    '', `${t('total')}: ${writtenTotal(r)}`, ...(r.rows.some(leftOut) ? ['* ' + t('leftOut')] : [])].join('\n')
}
function openShare(n: Note) {
  const text = asText(n)
  // The preview's frame refuses the phone's share sheet and printing, so they are only offered where they work
  const native = !import.meta.env.VITE_PREVIEW && typeof navigator.share === 'function'
  const share = async () => {
    try { await navigator.share({ title: titleOf(n), text }); d.close() } catch (e) { if ((e as Error).name !== 'AbortError') toast(t('shareFail')) }
  }
  const d = dialog([head(t('share')), h('div', { class: 'preview', dir: 'auto', tabindex: '0' }, text),
    h('div', { class: 'btns' },
      native && btn(t('shareVia'), share, 'main'),
      h('a', { class: native ? 'btn' : 'btn main', href: 'https://wa.me/?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener' }, t('whatsapp')),
      btn(t('copy'), () => { d.close(); copy(text) }),
      !import.meta.env.VITE_PREVIEW && btn(t('print'), () => { d.close(); printNote(n) }))])
}
function printNote(n: Note) {
  const r = compute(n), was = document.title
  const sheet = h('div', { id: 'print' }, h('h1', { dir: 'auto' }, titleOf(n)), h('p', {}, new Date().toLocaleDateString(store.settings.lang === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'long' })),
    h('table', { dir: 'ltr' }, h('tbody', {}, ...trimmed(n).map((l, i) => {
      const x = r.rows[i]
      return h('tr', { class: x.subtotal ? 'sub' : x.skipped ? 'skip' : '' }, h('td', {}, String(i + 1)), h('td', {}, l), h('td', { dir: 'auto' }, x.error ? '؟' : written(x) + (leftOut(x) ? ' *' : '')))
    }), h('tr', { class: 'sum' }, h('td'), h('td', {}, t('total')), h('td', {}, writtenTotal(r))))),
    r.rows.some(leftOut) ? h('p', {}, '* ' + t('leftOut')) : null)
  document.querySelector('#print')?.remove()
  document.body.append(sheet)
  // The title is the suggested name of the PDF
  document.title = titleOf(n)
  let opened = false
  addEventListener('beforeprint', () => { opened = true }, { once: true })
  addEventListener('afterprint', () => { sheet.remove(); document.title = was }, { once: true })
  window.print()
  setTimeout(() => { if (!opened) { sheet.remove(); document.title = was; toast(t('printFail')) } }, 1500)
}

// ---------- settings ----------
function openSettings() {
  const s = store.settings
  const change = (reopen = false) => {
    store.saveSettings(); applySettings(); showWarning()
    if (reopen) { d.close(); openSettings() }
  }
  const select = <K extends 'decimals' | 'rounding' | 'theme' | 'size' | 'lang' | 'angle' | 'align' | 'taxDecimals' | 'taxRounding' | 'weekend' | 'pad' | 'hand' | 'start'>(k: K, label: TKey, options: [string, string][]) =>
    h('label', { class: 'set' }, t(label), h('select', { id: 's-' + k, onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value
      Object.assign(s, { [k]: k === 'decimals' || k === 'taxDecimals' ? Number(v) : v })
      change(k === 'lang')
    } }, ...options.map(([v, l]) => h('option', { value: v, selected: String(s[k]) === v }, l))))
  const check = (k: 'money' | 'fixed' | 'group' | 'vibrate' | 'popup' | 'full', label: TKey) =>
    h('label', { class: 'set' }, t(label), h('input', { type: 'checkbox', id: 's-' + k, checked: s[k], onchange: (e: Event) => { s[k] = (e.target as HTMLInputElement).checked; change(); if (k === 'full') fullScreen() } }))
  const file = h('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true, onchange: async () => {
    const f = file.files?.[0]
    file.value = ''
    if (f) restore(await f.text())
  } })
  const restore = async (text: string): Promise<string | void> => {
    // new notes may belong in a private folder
    if (store.vault && !await openPrivate()) return t('enterCode')
    try {
      const n = await store.importAll(text, theirKey)
      d.close()
      applySettings()
      openNote(store.notes.get(note.id) ?? note)
      showWarning()
      toast(t('restored', n))
    } catch (e) {
      if (e instanceof store.Cancelled) return t('theirCode')
      toast(t('badBackup')); return t('badBackup')
    }
  }
  const roundings: [string, string][] = [['half', t('half')], ['down', t('down')], ['up', t('up')], ['even', t('even')]]
  const places = (max: number) => Array.from({ length: max + 1 }, (_, i): [string, string] => [String(i), String(i)])
  const d = dialog([
    head(t('settings')),
    h('div', { class: 'btns' }, btn(t('examples'), () => { d.close(); openExamples() })),
    h('h3', {}, t('keypads')),
    h('div', { class: 'btns', style: 'margin-top:8px' }, btn(t('keypads'), () => { d.close(); openKeypads() }, 'main')),
    h('div', { class: 'btns', style: 'margin-top:8px' }, btn(t('constants'), () => { d.close(); openExtensions('constants') }), btn(t('actions'), () => { d.close(); openExtensions('actions') }), btn(t('ownFunctions'), () => { d.close(); openFunctions() }), btn(t('templates'), () => { d.close(); openTemplates() })),
    h('h3', {}, t('calculation')),
    select('decimals', 'decimals', places(10)), select('rounding', 'rounding', roundings),
    check('money', 'moneyPlaces'), check('fixed', 'fixed'), check('group', 'group'),
    select('align', 'align', [['left', t('alignleft')], ['right', t('alignright')]]),
    select('angle', 'angle', [['rad', t('rad')], ['deg', t('deg')]]),
    select('weekend', 'weekend', [['satsun', t('satsun')], ['frisat', t('frisat')], ['sun', t('sun')], ['fri', t('fri')]]),
    h('h3', {}, t('tax')),
    h('label', { class: 'set' }, t('taxRate'), h('input', { type: 'text', id: 's-tax', inputmode: 'decimal', dir: 'ltr', value: String(s.taxRate), onchange: (e: Event) => {
      const box = e.target as HTMLInputElement, v = Number(normalize(box.value).trim())
      if (v >= 0 && v <= 1000) { s.taxRate = v; change() }
      box.value = String(s.taxRate)
    } })),
    select('taxDecimals', 'decimals', places(4)), select('taxRounding', 'rounding', roundings),
    h('h3', {}, t('appearance')),
    select('lang', 'language', [['ar', 'العربية'], ['en', 'English']]),
    select('theme', 'theme', [['auto', t('auto')], ['light', t('light')], ['dark', t('dark')]]),
    select('size', 'fontSize', [['small', t('small')], ['medium', t('medium')], ['large', t('large')]]),
    select('pad', 'padHeight', [['small', t('padsmall')], ['medium', t('padmedium')], ['large', t('padlarge')]]),
    select('hand', 'hand', [['off', t('handoff')], ['right', t('handright')], ['left', t('handleft')]]),
    select('start', 'start', [['blank', t('startblank')], ['last', t('startlast')]]),
    check('vibrate', 'vibrate'), check('popup', 'popup'), ...(document.fullscreenEnabled ? [check('full', 'full')] : []),
    h('h3', {}, t('secret')), h('p', {}, t('secretHint')),
    h('div', { class: 'btns', style: 'margin-top:0' }, store.vault ? btn(t('changeCode'), codeChange) : btn(t('newPrivate'), async () => { if (await openPrivate()) { privateFolder(); d.close(); openMenu() } })),
    h('h3', {}, t('backup')), h('p', {}, t('backupHint')),
    h('div', { class: 'btns', style: 'margin-top:0' },
      !import.meta.env.VITE_PREVIEW && btn(t('download'), download, 'main'),
      btn(t('copyBackup'), async () => { await store.settled(); copy(store.exportAll()) }),
      btn(t('restore'), () => file.click()),
      btn(t('restoreText'), () => form(t('restoreText'), [{ label: t('pasteHere'), value: '', area: true }], ([v]) => restore(v)))),
    file,
  ])
}
async function download() {
  await store.settled()
  const now = new Date(), p = (n: number) => String(n).padStart(2, '0')
  const url = URL.createObjectURL(new Blob([store.exportAll()], { type: 'application/json' }))
  const a = h('a', { href: url, download: `satr-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json` })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

type Kind = 'constants' | 'actions'
function openExtensions(kind: Kind) {
  const list = h('ul', { class: 'list' })
  const fill = () => list.replaceChildren(...store.extensions[kind].map(x => h('li', {},
    h('button', { onclick: () => editExtension(kind, x, fill) }, h('span', { dir: 'auto' }, x.name), h('small', {}, h('bdi', { dir: 'ltr' }, x.value))))))
  dialog([head(t(kind)), h('p', {}, t(kind === 'constants' ? 'constHint' : 'actHint')),
    h('div', { class: 'btns', style: 'margin:0 0 8px' }, btn(t('add'), () => editExtension(kind, null, fill), 'main')), list])
  fill()
}
function editExtension(kind: Kind, x: Extension | null, after: () => void) {
  const all = store.extensions, isConst = kind === 'constants'
  const saved = () => { store.saveExtensions(); showWarning(); renderPad(); render(); after() }
  const d = form(x ? t('edit') : t(isConst ? 'newConst' : 'newAct'),
    [{ label: t('name'), value: x?.name ?? '' }, { label: t(isConst ? 'value' : 'text'), value: x?.value ?? '', ltr: true }],
    ([rawName, rawValue]) => {
      const name = rawName.trim().replace(/\s+/g, ' '), value = rawValue.trim()
      if (!name || !value) return t(isConst ? (name ? 'badValue' : 'badName') : 'needText')
      if (isConst && !/^[\p{L}_][\p{L}\p{M}\p{N}_]*( [\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*$/u.test(name)) return t('badName')
      if (isConst && !/^[-+]?(\d[\d,]*\.?\d*|\.\d+)$/.test(value)) return t('badValue')
      if ([...all.constants, ...all.actions, ...all.functions].some(o => o !== x && o.name.toLowerCase() === name.toLowerCase())) return t('dupName')
      if (x) Object.assign(x, { name, value }); else all[kind].push({ id: store.newId(), name, value })
      saved()
    },
    x ? [btn(t('delete'), () => { d.close(); all[kind] = all[kind].filter(o => o !== x); saved() }, 'bad')] : [])
}

/** "profit(x)", with Arabic names kept in their written order */
const signature = (f: Pick<OwnFunction, 'name' | 'params'>) => `${f.name}(${f.params.join(', ')})`
const ordered = (s: string) => ed.keepOrder(s, 0, true).text
const clean = (s: string) => ed.stripMarks(s).trim().replace(/\s+/g, ' ')
const VALID_NAME = /^[\p{L}_][\p{L}\p{M}\p{N}_]*( [\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*$/u
function openFunctions() {
  const list = h('ul', { class: 'list' }), hint = h('p', {}, h('bdi', { dir: 'ltr' }, ordered(t('functionExample'))))
  const fill = () => list.replaceChildren(...store.extensions.functions.map(x => h('li', {},
    h('button', { onclick: () => editFunction(x, fill) }, h('span', {}, h('bdi', { dir: 'ltr' }, ordered(signature(x)))), h('small', {}, h('bdi', { dir: 'ltr' }, ordered('= ' + x.body)))))))
  dialog([head(t('ownFunctions')), h('p', {}, t('functionHint')), hint,
    h('div', { class: 'btns', style: 'margin:0 0 8px' }, btn(t('newFunction'), () => editFunction(null, fill), 'main')), list])
  fill()
}
function editFunction(x: OwnFunction | null, after: () => void) {
  const all = store.extensions, others = all.functions.filter(o => o !== x)
  const saved = () => { store.saveExtensions(); showWarning(); renderPad(); render(); after() }
  const read = ([name, params, body]: string[]) => ({ name: clean(name), params: normalize(clean(params)).split(/[,;]/).map(clean), body: clean(body) })
  const problem = (f: ReturnType<typeof read>): string | null => {
    if (!VALID_NAME.test(f.name)) return t('badName')
    if (isReserved(f.name)) return t('reserved', f.name)
    if ([...all.constants, ...all.actions, ...others].some(o => o.name.toLowerCase() === f.name.toLowerCase())) return t('dupName')
    if (!f.params.every(p => VALID_NAME.test(p) && !isReserved(p)) || new Set(f.params.map(p => p.toLowerCase())).size < f.params.length) return t('badParams')
    if (!f.body) return t('needFormula')
    const bad = checkFunction(f, others, all.constants)
    return !bad ? null : 'word' in bad ? t('unknownWord', bad.word) : t(bad.error === 'cycle' ? 'functionCycle' : 'e_syntax')
  }
  const d = form(t(x ? 'edit' : 'newFunction'),
    [{ label: t('name'), value: x?.name ?? '' }, { label: t('params'), value: x?.params.join(', ') ?? 'x' }, { label: t('formula'), value: ordered(x?.body ?? ''), ltr: true }],
    v => {
      const f = read(v), bad = problem(f)
      if (bad) return bad
      if (x && x.name !== f.name && store.anySealed() && !store.unlocked()) return t('unlockFirst')
      if (x && x.name !== f.name) {
        // Words that mean nothing are ignored, so a line left with the old name would quietly give another result
        const follow = (s: string) => ed.renameCalls(s, x.name, f.name)
        for (const o of others) o.body = follow(o.body)
        const templates = store.templates.map(y => ({ ...y, text: follow(y.text) }))
        if (templates.some((y, i) => y.text !== store.templates[i].text)) store.saveTemplates(templates)
        for (const n of store.notes.values()) if (n.id !== note.id && follow(n.text) !== n.text) store.saveNote({ ...n, text: ed.keepOrder(follow(n.text), 0).text })
        const mine = follow(ta.value)
        if (mine !== ta.value) commit(mine, Math.min(ta.selectionStart, mine.length), undefined, false, true)
        for (const s of [...undoStack, ...redoStack]) s.text = follow(s.text)
      }
      if (x) Object.assign(x, f); else all.functions.push({ id: store.newId(), ...f })
      saved()
    },
    x ? [btn(t('delete'), () => ask(t('confirmDeleteFunction', x.name), t('delete'), () => { d.close(); all.functions = others; saved() }), 'bad')] : [])
  // The result of an example, worked out while typing
  const [name, params, body] = d.querySelectorAll<HTMLInputElement>('.field input')
  const example = h('div', { class: 'example', 'aria-live': 'polite' })
  d.querySelector('.formerr')!.before(example)
  const show = () => {
    const f = read([name.value, params.value, body.value])
    if (problem(f)) { example.textContent = ''; return }
    const call = `${f.name}(${f.params.map((_, i) => [100, 50, 20, 10, 5][i] ?? 1).join(', ')})`
    const r = computeLines([...note.text.split('\n'), call], new Set(), all.constants, store.settings.angle, [...others, f], today(), store.rates()).rows.at(-1)!
    example.replaceChildren(t('example'), ' ', h('bdi', { dir: 'ltr' }, ordered(`${call} = ${showValue(r) || '؟'}`)))
  }
  body.addEventListener('input', () => {
    const o = ed.keepOrder(body.value, body.selectionStart ?? 0, true)
    if (o.text !== body.value) { body.value = o.text; body.setSelectionRange(o.caret, o.caret) }
  })
  d.addEventListener('input', show)
  show()
}

// ---------- keypad ----------
interface Act { label?: string; icon?: string; aria?: TKey; run: () => void; repeat?: boolean }
const buzz = () => { if (store.settings.vibrate) try { navigator.vibrate?.(12) } catch { /* not supported */ } }

const useExt = (kind: Kind, x: Extension) => apply(kind === 'constants' ? ed.insert(state(), x.name) : ed.action(state(), x.value))
const go = (to: Parameters<typeof ed.move>[1], select = false) => {
  const e = ed.move(state(), to, select)
  ta.setSelectionRange(e.start, e.end)
  track(); reveal()
}
async function paste() {
  let s: string
  try { s = await navigator.clipboard.readText() } catch { toast(t('pasteFail')); return }
  if (s) apply(ed.insert(state(), s.replace(/\r\n?/g, '\n')))
}
function copySelection() {
  const s = state()
  copy(ed.stripMarks(s.start !== s.end ? s.text.slice(s.start, s.end) : s.text.split('\n')[currentLine()]))
}
/** Calendar: tapping a day puts it in the note. */
function pickDate() {
  const at = state()
  const now = new Date(), p = (n: number) => String(n).padStart(2, '0')
  let y = now.getFullYear(), m = now.getMonth()
  const locale = store.settings.lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en'
  const name = h('h2', { 'aria-live': 'polite' }), grid = h('div', { class: 'cal' })
  const draw = () => {
    const first = new Date(y, m, 1)
    y = first.getFullYear(); m = first.getMonth()
    name.textContent = first.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
    grid.replaceChildren(
      // 2023-01-01 was a Sunday
      ...Array.from({ length: 7 }, (_, i) => h('small', {}, new Date(2023, 0, i + 1).toLocaleDateString(locale, { weekday: store.settings.lang === 'ar' ? 'narrow' : 'short' }))),
      ...Array.from({ length: first.getDay() }, () => h('span')),
      ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => h('button', {
        type: 'button', 'aria-current': y === now.getFullYear() && m === now.getMonth() && i + 1 === now.getDate() && 'date',
        onclick: () => { d.close(); apply(ed.date(at, `${p(i + 1)}/${p(m + 1)}/${y}`)); ta.focus({ preventScroll: true }) },
      }, String(i + 1))))
  }
  const go = (by: number) => () => { m += by; draw() }
  const d = dialog([h('div', { class: 'month' }, h('button', { type: 'button', 'aria-label': t('prevMonth'), html: icon('left'), onclick: go(-1) }), name,
    h('button', { type: 'button', 'aria-label': t('nextMonth'), html: icon('right'), onclick: go(1) })), grid,
    h('div', { class: 'btns' }, btn(t('cancel'), () => d.close()))])
  draw()
}

/** Small number pad for a function's value or a line number. `inline` is for people who would rather type in the note. */
function askValue(heading: string, kind: 'one' | 'many' | 'line' | 'number', done: (v: string) => void, inline?: () => void, about?: string) {
  let v = ''
  const at = state()
  const shown = h('output', {}), help = h('p', { dir: 'auto', hidden: true }, about ?? '')
  const add = (s: string) => { v += s; buzz(); shown.textContent = v }
  const back = () => { v = v.replace(/(, |.)$/u, ''); buzz(); shown.textContent = v }
  const finish = (f: () => void) => { d.close(); ta.setSelectionRange(at.start, at.end); f(); ta.focus({ preventScroll: true }) }
  const ok = () => finish(() => v.trim() ? done(v.replace(/[\s,]+$/, '')) : inline?.())
  const keys = kind === 'line' ? ['7', '8', '9', '', '4', '5', '6', '', '1', '2', '3', '', '', '0'] : kind === 'number' ? ['7', '8', '9', '-', '4', '5', '6', '000', '1', '2', '3', '00', '0', '.'] : ['7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', kind === 'many' ? ', ' : 'π', '0', '00', '.', '$']
  const d = dialog([
    h('div', { class: 'head ask' }, h('h2', {}, h('bdi', { dir: kind === 'line' ? 'auto' : 'ltr' }, heading)),
      about ? h('button', { type: 'button', class: 'q', 'aria-label': t('help'), 'aria-expanded': 'false', onclick: (e: Event) => { help.hidden = !help.hidden; (e.currentTarget as Element).setAttribute('aria-expanded', String(!help.hidden)) } }, '?') : null),
    help,
    h('div', { class: 'shown' }, shown, h('button', { type: 'button', 'aria-label': t('backspace'), html: icon('back'), onclick: back })),
    h('div', { class: 'nums' }, ...keys.map(k => k ? h('button', { type: 'button', onclick: () => add(k) }, k === '-' ? '−' : k.trim()) : h('span'))),
    h('div', { class: 'btns' }, btn(t('ok'), ok, 'main'), inline ? btn(t('inLine'), () => finish(inline)) : '', btn(t('cancel'), () => finish(() => {}))),
  ])
  d.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) return
    if (keys.includes(e.key)) add(e.key)
    else if (e.key === ',' && kind === 'many') add(', ')
    else if (e.key === 'Backspace') back()
    else if (e.key === 'Enter' && !(e.target as Element).closest('.btns')) ok()
    else return
    e.preventDefault()
  })
}
const MANY = /^(sum|avg|min|max|round|rup|rdown|rhup|ceil|floor|nPr|nCr|gcd|lcm|median|stdev|stdevp|var)$/
const inputsOf = (name: string): string[] => {
  const named: Record<string, TKey[]> = { loan: ['pAmount', 'pRate', 'pMonths'], compound: ['pAmount', 'pRate', 'pYears'] }
  return named[name]?.map(k => t(k)) ?? (name === 'root' ? ['x', 'n'] : MANY.test(name) ? ['x', 'y'] : ['x'])
}
/** These take a condition or a time, which the number pad can't write. */
const TYPED = ['if', 'hours', 'time']
function callFunction(name: string, params = inputsOf(name), about = helpFor(name, store.settings.lang)) {
  const inline = () => apply(name === '√' ? ed.insert(state(), '√') : ed.call(state(), name))
  const s = state()
  // With a selection, or right before a value, the value is already there
  if (!store.settings.popup || TYPED.includes(name) || s.start !== s.end || /^[\p{L}\p{N}.$(√]/u.test(s.text.slice(s.end))) { inline(); return }
  askValue(name === '√' ? '√' : ordered(signature({ name, params })), params.length > 1 ? 'many' : 'one',
    v => apply(ed.insert(state(), name !== '√' ? `${name}(${v})` : /^(\$?\d+|[\d.]+|π)$/.test(v) ? '√' + v : `√(${v})`)), inline, about)
}
const callOwn = (f: OwnFunction) => callFunction(f.name, f.params, '\u2066' + ordered(`${signature(f)} = ${f.body}`) + '\u2069')
function lineRef() {
  const inline = () => apply(ed.insert(state(), '$'))
  if (!store.settings.popup || /^\d/.test(ta.value.slice(ta.selectionEnd))) { inline(); return }
  askValue(t('lineNo'), 'line', v => apply(ed.insert(state(), '$' + v)), inline, helpFor('$', store.settings.lang))
}

const COMMAND: Record<Command, Act> = {
  enter: { icon: 'enter', aria: 'enter', run: () => apply(ed.enter(state())) },
  back: { icon: 'back', aria: 'backspace', repeat: true, run: () => apply(ed.backspace(state(), [...store.extensions.constants.map(c => c.name), 'Ans', ...[...FUNCTION_NAMES, ...store.extensions.functions.flatMap(f => [f.name, f.name + ed.LRM])].map(n => n + '(')]), true) },
  clear: { icon: 'clear', aria: 'clear', run: () => commit('', 0) },
  delline: { icon: 'delline', aria: 'deletedLine', run: () => apply(ed.deleteLine(state())) },
  undo: { icon: 'undo', aria: 'undo', run: undo }, redo: { icon: 'redo', aria: 'redo', run: redo },
  copy: { icon: 'copy', aria: 'copy', run: copySelection }, paste: { icon: 'paste', aria: 'paste', run: paste },
  left: { icon: 'left', aria: 'left', repeat: true, run: () => go('left') }, right: { icon: 'right', aria: 'right', repeat: true, run: () => go('right') },
  home: { icon: 'home', aria: 'home', run: () => go('home') }, end: { icon: 'end', aria: 'end', run: () => go('end') },
  selleft: { icon: 'selleft', aria: 'selleft', run: () => go('left', true) }, selright: { icon: 'selright', aria: 'selright', run: () => go('right', true) },
  space: { icon: 'space', aria: 'space', run: () => apply(ed.insert(state(), ' ')) }, date: { icon: 'date', aria: 'date', run: pickDate },
  check: { icon: 'check', aria: 'check', run: () => apply(ed.checkbox(state())) },
  template: { icon: 'template', aria: 'template', run: () => openTemplates(true) },
  paren: { label: '( )', aria: 'paren', run: () => apply(ed.paren(state())) },
  subtotal: { label: 'ST', aria: 'subtotal', run: () => apply(ed.subtotal(state(), t('subtotalWord'))) },
}
/** What a key code shows and does; null when it is empty or its constant was deleted. */
function resolve(code: Code): Act | null {
  if (!code) return null
  const v = code.slice(2)
  if (code[0] === 'c') return COMMAND[v as Command]
  if (code[0] === 'o') return { label: ({ '*': '×', '/': '÷', '-': '−' } as Record<string, string>)[v] ?? v, run: () => apply(ed.operator(state(), v)) }
  if (code[0] === 't') {
    // the colon after a name, not the one of 14:30
    const label = v === ': ' ? t('nameColon') : v.trim()
    if (v === '√' || (v.length > 1 && v.endsWith('('))) return { label: v.replace('(', ''), run: () => callFunction(v.replace('(', '')) }
    if (v === '$') return { label, run: lineRef }
    if (v === ')') return { label, run: () => apply(ed.close(state())) }
    return { label, run: () => apply(ed.insert(state(), v), /^[\d.]+$/.test(v)) }
  }
  for (const kind of ['actions', 'constants'] as const) {
    const x = store.extensions[kind].find(e => e.id === v)
    if (x) return { label: x.name, run: () => useExt(kind, x) }
  }
  const f = store.extensions.functions.find(e => e.id === v)
  if (f) return { label: f.name, run: () => callOwn(f) }
  return null
}

function face(tag: 'b' | 'i', a: Act | null) {
  const label = a?.label ?? ''
  // Long names on the main face shrink so they fit a narrow phone
  const small = tag === 'b' && label.length > 3 ? `font-size:${Math.max(12, 78 / label.length).toFixed(1)}px` : undefined
  return a?.icon ? h(tag, { html: icon(a.icon) }) : h(tag, { style: small }, label)
}
const tip = h('div', { id: 'tip', hidden: true, 'aria-hidden': 'true' })
document.body.append(tip)
let hinted: HTMLElement | null = null
function hint(key: HTMLElement | null, text = '') {
  hinted?.classList.remove('hover')
  hinted = key
  tip.hidden = !key
  if (!key) return
  key.classList.add('hover')
  tip.textContent = text
  const r = key.getBoundingClientRect(), half = tip.offsetWidth / 2
  tip.style.left = Math.max(half + 4, Math.min(innerWidth - half - 4, r.left + r.width / 2)) + 'px'
  tip.style.top = r.top - 8 + 'px'
}
function keyButton(codes: KeyDef, i: number, split: number) {
  const [tap, up, down] = codes.map(resolve)
  const main = tap ?? { label: '', run: () => {} }
  const names = [main, up, down].map(a => a ? (a.aria ? t(a.aria) : a.label!) : '')
  const b = h('button', { class: 'key' + (i % 5 >= split ? ' o' : ''), type: 'button', 'aria-label': names[0], title: names.filter(Boolean).join(' · ') },
    face('i', up), face('b', main), face('i', down))
  // While swiping, the key shows what it is about to type
  const middle = b.querySelector('b')!
  const showFace = (a: Act) => middle.replaceChildren(...face('b', a).childNodes)
  let y = 0, x = 0, dir = 0, active = false, sideways = false, timer = 0, repeated = false
  const stop = () => { active = false; clearInterval(timer); clearTimeout(timer); showFace(main); b.classList.remove('on', 'up', 'dn') }
  b.addEventListener('pointerdown', e => {
    if (e.button) return
    try { b.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    y = e.clientY; x = e.clientX; dir = 0; active = true; repeated = false; sideways = false
    b.classList.add('on')
    if (main.repeat) timer = window.setTimeout(() => {
      timer = window.setInterval(() => { if (!dir && !sideways) { repeated = true; main.run() } }, 70)
    }, 420)
  })
  b.addEventListener('pointermove', e => {
    if (!active) return
    const dy = e.clientY - y, was = dir
    // A pen is precise: a shorter stroke is enough. Once a direction is chosen, a small wobble doesn't undo it.
    const dx = Math.abs(e.clientX - x), far = (e.pointerType === 'pen' ? 11 : 15) - (dir ? 5 : 0)
    sideways = dx > 18
    dir = Math.abs(dy) < far || Math.abs(dy) < dx * (dir ? .6 : .8) ? 0 : dy < 0 && up ? -1 : dy > 0 && down ? 1 : 0
    if (dir !== was) showFace(dir < 0 ? up! : dir > 0 ? down! : main)
    b.classList.toggle('up', dir < 0)
    b.classList.toggle('dn', dir > 0)
  })
  b.addEventListener('pointerup', e => {
    if (!active) return
    stop()
    if (repeated || isPageSwipe(e.clientX - x, e.clientY - y)) return
    buzz();
    (dir < 0 ? up! : dir > 0 ? down! : main).run()
    ta.focus({ preventScroll: true })
  })
  b.addEventListener('pointercancel', stop)
  // The pen above a key, before it touches
  b.addEventListener('pointerenter', e => { if (e.pointerType === 'pen' && !e.buttons) hint(b, [up && '↑ ' + names[1], names[0], down && '↓ ' + names[2]].filter(Boolean).join('   ')) })
  for (const ev of ['pointerleave', 'pointerdown', 'pointercancel']) b.addEventListener(ev, () => hint(null))
  // Pointer events above do the work; this is for keyboards and screen readers
  b.addEventListener('click', e => { if (e.detail === 0) main.run() })
  return b
}
pad.addEventListener('mousedown', e => { if (!(e.target as Element).closest('input,select')) e.preventDefault() }) // keep the cursor in the note

let padId = ''
const enabled = () => store.keypads.filter(p => p.on)
const padName = (p: Keypad) => p.name || t((READY as readonly string[]).includes(p.id) ? p.id as ReadyId : 'untitled')
const isPageSwipe = (dx: number, dy: number) => enabled().length > 1 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5
let swipe: { id: number; x: number; y: number } | null = null
pad.addEventListener('pointerdown', e => { swipe = { id: e.pointerId, x: e.clientX, y: e.clientY } })
pad.addEventListener('pointercancel', () => { swipe = null; slide(0) })
/** The keypad follows the finger, and resists where there is no further keypad. */
function slide(dx: number) {
  const page = pad.querySelector<HTMLElement>('#page')
  if (page) page.style.transform = dx ? `translateX(${dx}px)` : ''
}
pad.addEventListener('pointermove', e => {
  if (!swipe || e.pointerId !== swipe.id) return
  const dx = e.clientX - swipe.x, list = enabled(), i = list.findIndex(p => p.id === padId)
  const moving = list.length > 1 && Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(e.clientY - swipe.y) * 1.5
  slide(moving ? (list[i + (dx < 0 ? 1 : -1)] ? dx : dx / 5) : 0)
})
pad.addEventListener('pointerup', e => {
  const from = swipe
  if (from?.id !== e.pointerId) return // another finger, while typing with two thumbs
  swipe = null
  slide(0)
  const dx = e.clientX - from.x, dy = e.clientY - from.y
  if (Math.hypot(dx, dy) < 10) {
    // Browsers drop the click of a tap that comes right after a swipe: supply it if it doesn't arrive
    const b = (e.target as Element).closest<HTMLButtonElement>('button:not(.key)')
    if (!b) return
    const timer = window.setTimeout(() => { b.removeEventListener('click', came); if (b.isConnected) b.click() }, 60)
    const came = () => clearTimeout(timer)
    b.addEventListener('click', came, { once: true })
    return
  }
  if (!isPageSwipe(dx, dy)) return
  const list = enabled(), i = list.findIndex(p => p.id === padId) + (e.clientX < from.x ? 1 : -1)
  if (list[i]) { padId = list[i].id; renderPad(); pad.querySelector('#page')!.className = dx < 0 ? 'next' : 'prev' }
})

function renderPad() {
  hint(null)
  pad.hidden = mode !== 'keys'
  const list = enabled(), p = list.find(x => x.id === padId) ?? list[0]
  padId = p.id
  const page = h('div', { id: 'page' }, p.kind === 'units' ? unitsPage() : p.kind === 'ext' ? extPage()
    : h('div', { class: 'keys' }, ...p.keys.map((k, i) => keyButton(k, i, p.split))))
  pad.replaceChildren(page, ...(list.length > 1 ? [h('div', { id: 'dots' }, ...list.map(x =>
    h('button', { 'aria-label': padName(x), title: padName(x), 'aria-current': String(x === p), onclick: () => { padId = x.id; renderPad() } })))] : []))
}
function extPage() {
  const one = (kind: Kind) => store.extensions[kind].map(x => h('button', { onclick: () => { buzz(); useExt(kind, x); ta.focus({ preventScroll: true }) } }, h('span', { dir: 'auto' }, x.name), h('small', { dir: 'ltr' }, x.value)))
  return h('div', { class: 'mine' }, ...one('constants'), ...one('actions'),
    ...store.extensions.functions.map(x => h('button', { onclick: () => { buzz(); callOwn(x); if (!document.querySelector('dialog')) ta.focus({ preventScroll: true }) } }, h('span', { dir: 'ltr' }, ordered(signature(x))), h('small', { dir: 'ltr' }, ordered(x.body)))),
    h('button', { class: 'add', onclick: () => editExtension('constants', null, () => {}) }, t('newConst')),
    h('button', { class: 'add', onclick: () => editExtension('actions', null, () => {}) }, t('newAct')),
    h('button', { class: 'add', onclick: () => editFunction(null, () => {}) }, t('newFunction')))
}

let unitGroup: Group = 'length'
const unitFrom: Partial<Record<Group, string>> = {}
/** Starts from the result of the current line; tapping a row puts that value in the note. */
const GROUP_ICON: Record<Group, string> = { currency: 'money', length: 'ruler', area: 'area', volume: 'cube', weight: 'weight', temperature: 'thermo', time: 'clock', speed: 'gauge', fuel: 'fuel', pressure: 'press', energy: 'bolt' }
function unitsPage() {
  const row = result?.rows[currentLine()], here = row?.kind === 'date' || row?.kind === 'time' ? null : row?.value
  let v = here ? format(here, { decimals: 10, rounding: 'half', fixed: false, group: false }) : '1'
  // Our own number pad: the phone's keyboard would cover this page
  const input = h('button', { id: 'u-value', dir: 'ltr', 'aria-label': t('value'), onclick: () => askValue(unit.value, 'number', x => { v = x; fill() }) })
  const unit = h('select', { id: 'u-unit', dir: 'ltr', 'aria-label': t('unit'), onchange: () => { unitFrom[unitGroup] = unit.value; fill() } })
  const list = h('div', { class: 'conv' })
  const put = (s: string) => { buzz(); apply(ed.insert(state(), s)); ta.focus({ preventScroll: true }) }
  const fill = () => {
    const ok = /^-?(\d+\.?\d*|\.\d+)$/.test(v)
    input.textContent = v
    list.replaceChildren(...UNITS[unitGroup].filter(([u]) => u !== unit.value).map(([u]) => {
      const r = ok ? convert(v, unitGroup, unit.value, u) : ''
      const [int, frac] = r.split('.')
      const shown = int.replace(/\B(?=(\d{3})+$)/g, ',') + (frac ? '.' + frac : '')
      return h('div', {},
        h('button', { disabled: !r, title: t('insert'), onclick: () => put(r) }, h('b', {}, shown || '—'), h('span', {}, u)),
        h('button', { class: 'fx', disabled: !r, title: t('insertFormula'), 'aria-label': `${t('insertFormula')}: ${u}`, onclick: () => {
          const f = formula(v, unitGroup, unit.value, u), s = state()
          const alone = !s.text.slice(s.text.lastIndexOf('\n', s.start - 1) + 1, s.start).trim()
          put(alone ? f : `(${f})`)
        } }, 'ƒ'))
    }))
    list.scrollTop = 0
  }
  const quotes = h('div', { class: 'quotes', hidden: true })
  const showQuotes = () => {
    const day = store.quotes.date.split('-').reverse().join('/')
    quotes.replaceChildren(h('span', {}, t('ratesOf', day)), h('button', { onclick: () => ownRate(unit.value, () => pick('currency')) }, t('ownRate')),
      ...(import.meta.env.VITE_PREVIEW ? [] : [h('button', { onclick: async () => { if (await updateRates()) pick('currency') } }, t('updateRates'))]))
  }
  const groups = h('div', { class: 'groups', role: 'group', dir: document.documentElement.dir }, ...GROUPS.map(x => h('button', { 'data-g': x, onclick: () => pick(x) }, h('i', { html: icon(GROUP_ICON[x]) }), t(x))))
  const show = () => {
    const b = groups.querySelector<HTMLElement>('[aria-pressed=true]')
    if (b) groups.scrollLeft += b.getBoundingClientRect().left + b.offsetWidth / 2 - groups.getBoundingClientRect().left - groups.clientWidth / 2
  }
  const pick = (g: Group) => {
    unitGroup = g
    quotes.hidden = g !== 'currency'
    if (g === 'currency') { setRates(store.rates()); showQuotes() }
    for (const b of groups.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.g === g))
    unit.replaceChildren(...UNITS[g].map(([u]) => h('option', { value: u, selected: u === unitFrom[g] }, u)))
    fill()
    show()
  }
  pick(unitGroup)
  requestAnimationFrame(show)
  const command = (c: 'back' | 'enter') => h('button', { class: 'cmd', 'aria-label': t(COMMAND[c].aria!), title: t(COMMAND[c].aria!), html: icon(c), onclick: () => { buzz(); COMMAND[c].run(); ta.focus({ preventScroll: true }) } })
  return h('div', { class: 'units' }, groups, h('div', { class: 'from' }, input, unit, command('back'), command('enter')), quotes, list)
}
async function updateRates() {
  try {
    store.saveRates(await fetchQuotes(), store.ownRates)
    showWarning(); render(); toast(t('updated'))
    return true
  } catch { toast(t('updateFail')); return false }
}
/** The market's rate can differ from the published one. */
function ownRate(code: string, done: () => void) {
  const others = CODES.filter(c => c !== 'USD')
  const which = h('select', { id: 'r-code', dir: 'ltr', onchange: () => { value.value = store.ownRates[which.value] ?? ''; value.placeholder = store.quotes.rates[which.value] } }, ...others.map(c => h('option', { value: c, selected: c === (code === 'USD' ? 'LBP' : code) }, c)))
  const value = h('input', { id: 'r-value', inputmode: 'decimal', dir: 'ltr', autocomplete: 'off', value: store.ownRates[which.value] ?? '', placeholder: store.quotes.rates[which.value] })
  const err = h('div', { class: 'formerr', role: 'alert' })
  const d = dialog([h('h2', {}, t('ownRate')), h('form', { onsubmit: (e: Event) => {
    e.preventDefault()
    const v = normalize(value.value).replace(/[\s,]/g, ''), own = { ...store.ownRates }
    if (!v) delete own[which.value]
    else if (/^(\d+\.?\d*|\.\d+)$/.test(v) && Number(v) > 0) own[which.value] = v
    else { err.textContent = t('badValue'); return }
    store.saveRates(store.quotes, own)
    showWarning(); render(); d.close(); done()
  } }, h('label', { class: 'field' }, t('whichCurrency'), which), h('label', { class: 'field' }, t('oneDollar'), value), h('p', {}, t('ownRateHint')), err,
  h('div', { class: 'btns' }, h('button', { class: 'btn main' }, t('save')), btn(t('cancel'), () => d.close())))])
}

// ---------- keypad manager and editor ----------
function openKeypads() {
  const list = h('ul', { class: 'list pads' })
  const save = (next: Keypad[]) => { store.saveKeypads(next); showWarning(); renderPad(); fill() }
  const replace = (p: Keypad) => save(store.keypads.some(x => x.id === p.id) ? store.keypads.map(x => x.id === p.id ? p : x) : [...store.keypads, p])
  const fill = () => list.replaceChildren(...store.keypads.map((p, i) => h('li', {},
    h('button', { style: 'order:1', onclick: () => p.kind === 'keys' ? editKeypad(p, replace) : options(p) }, h('span', { dir: 'auto' }, padName(p))),
    h('input', { type: 'checkbox', id: 'pad-' + p.id, checked: p.on, 'aria-label': padName(p), onchange: (e: Event) => {
      const on = (e.target as HTMLInputElement).checked
      if (!on && enabled().length === 1) { (e.target as HTMLInputElement).checked = true; toast(t('lastPad')); return }
      save(store.keypads.map(x => x === p ? { ...p, on } : x))
    } }),
    h('button', { class: 'ico', style: `order:2${i ? '' : ';visibility:hidden'}`, 'aria-label': t('moveUp') + ': ' + padName(p), html: icon('up'), onclick: () => {
      const next = [...store.keypads]
      next.splice(i - 1, 2, p, next[i - 1])
      save(next)
    } }),
    h('button', { class: 'ico', style: 'order:3', 'aria-label': t('edit') + ': ' + padName(p), html: icon('more'), onclick: () => options(p) }))))
  const options = (p: Keypad) => {
    const ready = readyKeypads().find(r => r.id === p.id)
    const d = dialog([head(padName(p)), h('div', { class: 'btns' },
      p.kind === 'keys' && btn(t('editPad'), () => { d.close(); editKeypad(p, replace) }, 'main'),
      p.kind === 'keys' && btn(t('duplicate'), () => { d.close(); replace({ ...p, id: store.newId(), name: t('padCopy', padName(p)), on: true }) }),
      !!ready && p.kind === 'keys' && btn(t('reset'), () => { d.close(); ask(t('confirmReset', padName(p)), t('reset'), () => replace({ ...ready, on: p.on })) }),
      !ready && btn(t('delete'), () => { d.close(); ask(t('confirmDelete', padName(p)), t('delete'), () => {
        const rest = store.keypads.filter(x => x.id !== p.id)
        save(rest.some(x => x.on) ? rest : rest.map(x => x.id === 'mine' ? { ...x, on: true } : x))
      }) }, 'bad'))])
  }
  dialog([head(t('keypads')), h('p', {}, t('keypadsHint')), list,
    h('div', { class: 'btns' }, btn(t('newPad'), () => editKeypad({ ...readyKeypads()[1], id: store.newId(), name: '', on: true }, replace), 'main'))])
  fill()
}

function editKeypad(original: Keypad, save: (p: Keypad) => void) {
  const p: Keypad = structuredClone(original)
  let at = -1, dirty = false
  const ready = (READY as readonly string[]).includes(p.id)
  const name = h('input', { id: 'pad-name', value: p.name || (ready ? padName(p) : ''), dir: 'auto', autocomplete: 'off', oninput: () => { dirty = true } })
  const slots = h('div', { class: 'slots' }), grid = h('div', { class: 'keys' })
  const range = h('input', { type: 'range', id: 'pad-split', min: 0, max: 5, step: 1, value: String(p.split), oninput: () => { p.split = Number(range.value); dirty = true; draw() } })
  const draw = () => {
    slots.replaceChildren(...([[1, 'swipeUp'], [0, 'tap'], [2, 'swipeDown']] as [0 | 1 | 2, TKey][]).map(([slot, label]) =>
      h('button', { type: 'button', disabled: at < 0, onclick: () => pickCode(p.keys[at][slot], c => { p.keys[at][slot] = c; dirty = true; draw() }) },
        h('small', {}, t(label)), face('b', at < 0 ? null : resolve(p.keys[at][slot])))))
    grid.replaceChildren(...p.keys.map((k, i) => {
      const [tap, up, down] = k.map(resolve)
      return h('button', { type: 'button', class: 'key' + (i % 5 >= p.split ? ' o' : '') + (i === at ? ' sel' : ''), 'aria-pressed': String(i === at), 'aria-label': (tap?.aria ? t(tap.aria) : tap?.label) || t('none'), onclick: () => { at = i; draw() } },
        face('i', up), face('b', tap), face('i', down))
    }))
  }
  const leave = () => { if (dirty) ask(t('discard'), t('discardYes'), () => d.close()); else d.close() }
  const d = dialog([
    h('label', { class: 'field' }, t('padName'), name), h('p', { style: 'margin-bottom:8px' }, t('pickKey')), slots,
    h('label', { class: 'range' }, h('span', {}, t('split')), range), h('div', { class: 'edit' }, grid),
    h('div', { class: 'btns' }, btn(t('save'), () => {
      const n = name.value.trim()
      p.name = ready && n === t(p.id as ReadyId) ? '' : n || (ready ? '' : t('newPad'))
      d.close()
      save(p)
    }, 'main'), btn(t('cancel'), leave)),
  ], 'full')
  d.addEventListener('cancel', e => { e.preventDefault(); leave() })
  draw()
}

/** Chooser for what one slot of a key does. */
function pickCode(current: Code, done: (c: Code) => void) {
  const pick = (c: Code) => { d.close(); done(c) }
  const option = (c: Code) => {
    const a = resolve(c)
    return h('button', { type: 'button', 'aria-pressed': String(c === current), onclick: () => pick(c) }, a?.icon ? h('span', { html: icon(a.icon) }) : null, a ? (a.icon ? t(a.aria!) : a.label!) : t('none'))
  }
  // Signs that look alike or say little by themselves come with what they are for
  const explained = (label: TKey, codes: string[]) => [h('h3', {}, t(label)), h('div', { class: 'pick notes' }, ...codes.map(c => {
    const b = option(c), note = noteFor(c, store.settings.lang)
    if (note) b.append(h('small', { dir: 'auto' }, note))
    return b
  }))]
  const group = (label: TKey, codes: Code[]) => codes.length ? [h('h3', {}, t(label)), h('div', { class: 'pick' }, ...codes.map(option))] : []
  const own = h('input', { id: 'own', dir: 'ltr', autocomplete: 'off', autocapitalize: 'off', 'aria-label': t('custom'), value: current?.startsWith('t:') ? current.slice(2) : '' })
  const d = dialog([
    head(t('use')), h('div', { class: 'pick' }, option(null)),
    ...group('actions', store.extensions.actions.map(x => 'x:' + x.id)), ...group('constants', store.extensions.constants.map(x => 'x:' + x.id)), ...group('ownFunctions', store.extensions.functions.map(x => 'x:' + x.id)),
    ...group('commands', COMMANDS.map(c => 'c:' + c)), ...explained('symbols', TEXT_CHOICES.symbols),
    ...group('numbers', TEXT_CHOICES.numbers), ...explained('functions', TEXT_CHOICES.functions),
    h('h3', {}, t('custom')), h('form', { class: 'own', onsubmit: (e: Event) => { e.preventDefault(); if (own.value.trim()) pick('t:' + own.value) } }, own, h('button', { class: 'btn main' }, t('use'))),
  ])
}
function setMode(m: typeof mode) {
  if (m === 'abc' && locked()) return
  mode = m
  // The phone only re-reads inputmode when the field is focused again
  ta.blur()
  ta.inputMode = m === 'abc' ? 'text' : 'none'
  renderBar(); renderPad(); keyboardSwitch()
  if (m !== 'hidden') ta.focus({ preventScroll: true })
  reveal()
}
function renderBar() {
  const tab = (m: typeof mode, label: string) => h('button', { 'aria-pressed': String(mode === m), onclick: () => setMode(m) }, label)
  bar.replaceChildren(tab('keys', '123'), tab('abc', 'ABC'),
    h('button', { 'aria-label': t(mode === 'hidden' ? 'show' : 'hide'), title: t(mode === 'hidden' ? 'show' : 'hide'), html: icon('down'), onclick: () => setMode(mode === 'hidden' ? 'keys' : 'hidden') }), totalEl)
}

// ---------- start ----------
// ---------- room for the phone's keyboard ----------
// Our keypad is as tall as the phone's keyboard, so switching between 123 and ABC moves nothing.
// Inside another app's frame the page is not told about the keyboard at all; there we assume a usual height,
// until a resize shows that the page is told after all.
// A page may only go full screen at a tap, and leaves it whenever the phone switches apps, so every tap checks.
// Not while a dialog is open: the page would cover it.
function fullScreen() {
  if (!store.settings.full) { if (document.fullscreenElement) document.exitFullscreen().catch(() => { /* already left */ }); return }
  // Nor while the phone's keyboard is open or on its way: the phone then brings it back over our keypad
  if (document.fullscreenElement || !document.fullscreenEnabled || document.querySelector('dialog[open]') || mode === 'abc' || switching || phoneKeyboard()) return
  // The field is let go of meanwhile, for the same reason
  const typing = document.activeElement === ta
  if (typing) ta.blur()
  const back = () => { if (typing && !document.querySelector('dialog[open]')) ta.focus({ preventScroll: true }) }
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* refused; the next tap tries again */ }).then(() => setTimeout(back, 150))
}
window.addEventListener('click', () => { if (store.settings.full) fullScreen() })
document.addEventListener('fullscreenchange', () => { if (visible() > screen.height * .7) tallest = visible(); resized() })

const vv = window.visualViewport
const FRAMED = (!!import.meta.env.VITE_PREVIEW || window.parent !== window) && matchMedia('(pointer: coarse)').matches
const COARSE = matchMedia('(pointer: coarse)').matches
const visible = () => Math.round(vv ? vv.height * vv.scale : innerHeight)
let told = !FRAMED, tallest = visible(), wide = innerWidth
const phoneKeyboard = () => tallest - visible() > 120
let stray = false, strayTimer = 0, strayTries = 0
/**
 * The phone's keyboard over our keypad hides the note. Asks the phone to close it;
 * if it stays, our keypad makes way.
 */
function strayKeyboard() {
  clearTimeout(strayTimer)
  const wrong = () => mode !== 'abc' && COARSE && phoneKeyboard() && !document.querySelector('dialog[open]')
  if (!wrong()) { stray = false; strayTries = 0; return }
  // Keep everything in place while it is being closed
  stray = strayTries < 2
  strayTimer = window.setTimeout(() => {
    if (!wrong()) { strayKeyboard(); layout(); return }
    if (strayTries++ < 2) {
      ta.blur()
      ta.inputMode = 'none'
      strayTimer = window.setTimeout(() => { if (!document.querySelector('dialog[open]')) ta.focus({ preventScroll: true }); strayKeyboard() }, 350)
      return
    }
    stray = false; strayTries = 0
    mode = 'abc'; ta.inputMode = 'text'
    renderBar(); renderPad(); layout(); reveal()
  }, switching ? 950 : 350)
}
let switching = false, switchTimer = 0, learnTimer = 0, dialogTimer = 0
const setVar = (name: string, px: number) => document.documentElement.style.setProperty(name, px + 'px')
function keyboardHeight() {
  const k = store.keyboard, h = !told ? screen.height * .454 : k?.width === innerWidth ? k.height : 0
  return h && Math.round(Math.max(200, Math.min(h, tallest * .6)))
}
function layout() {
  const now = visible(), k = keyboardHeight()
  // While the keyboard comes or goes, keep the place it has or will have
  setVar('--vh', mode === 'keys' && (switching || stray) ? tallest : now)
  const room = mode !== 'abc' ? 0 : !told ? k : switching ? Math.max(0, k - (tallest - now)) : 0
  setVar('--room', room)
  // Large leaves the note where it is when switching between 123 and ABC; the others leave it more room
  const size = store.settings.pad
  if (size !== 'large') setVar('--pad', Math.round(Math.min(size === 'small' ? 244 : 304, Math.max(tallest, now) * .5)))
  else if (k) setVar('--pad', k); else document.documentElement.style.removeProperty('--pad')
  under.hidden = !room
  under.textContent = told ? '' : t('showKeyboard')
}
function keyboardSwitch() {
  switching = true
  clearTimeout(switchTimer)
  switchTimer = window.setTimeout(() => { switching = false; layout(); reveal() }, 900)
  layout()
}
/** Lifts a dialog with a text field above the keyboard. Waits a moment, so that nothing moves away under a tap still going on. */
function keyboardRoom() {
  clearTimeout(dialogTimer)
  dialogTimer = window.setTimeout(() => setVar('--kb', !told && document.querySelector('dialog[open][data-typing]') ? keyboardHeight() : 0), 200)
}
document.addEventListener('focusin', e => {
  const x = e.target as Element, d = x.closest('dialog')
  if (d && x.matches('textarea,input:not([type=checkbox],[type=file])')) { d.setAttribute('data-typing', ''); keyboardRoom() }
})
function resized() {
  if (innerWidth !== wide) { wide = innerWidth; tallest = 0 }
  tallest = Math.max(tallest, visible())
  if (phoneKeyboard()) told = true
  strayKeyboard()
  clearTimeout(learnTimer)
  learnTimer = window.setTimeout(() => {
    const height = tallest - visible()
    if (mode === 'abc' && height > 120 && !document.querySelector('dialog[open]')) { store.saveKeyboard({ width: innerWidth, height }); layout() }
  }, 300)
  layout()
  keyboardRoom()
  window.scrollTo(0, 0)
  reveal()
}
vv?.addEventListener('resize', resized)
window.addEventListener('resize', resized)
window.addEventListener('resize', () => render())

window.addEventListener('storage', e => {
  const id = store.reloadNote(e.key)
  if (id !== note.id) return
  const n = store.notes.get(id)
  if (n && (n.text !== note.text || n.name !== note.name || String(n.excluded) !== String(note.excluded) || !!n.locked !== !!note.locked)) openNote(n, Math.min(ta.selectionStart, n.text.length))
})

layout()
applySettings()
const last = store.lastOpen()
tidy()
// Reloading for an update, or a page the phone had put to sleep, goes on where it was; only a real start is blank
const HERE = 'satr:here'
let going = false
try { going = !!sessionStorage.getItem(HERE); sessionStorage.setItem(HERE, '1') } catch { /* not allowed */ }
const blankStart = store.settings.start === 'blank', found = last ? store.notes.get(last) : undefined, kept = found && !store.isPrivate(found.folder) ? found : undefined
openNote(!last && !store.notes.size && !store.anySealed() ? createNote(ed.keepOrder(t('sample'), 0).text)
  : blankStart && !(going && kept) ? createNote()
    : kept ?? (last && store.wasSealed(last) ? undefined : store.sorted()[0]) ?? createNote())
// An installed app stays open in the background, so coming back after half an hour is a start as well
let left = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { left = Date.now(); return }
  if (left && Date.now() - left > 18e5 && store.settings.start === 'blank' && store.notes.has(note.id) && !document.querySelector('dialog[open]')) openNote(createNote())
})
showWarning()
ta.focus({ preventScroll: true })

if (import.meta.env.PROD && !import.meta.env.VITE_PREVIEW) {
  const sw = navigator.serviceWorker, updating = !!sw?.controller
  let used = false, ready = false
  for (const ev of ['pointerdown', 'keydown', 'input']) window.addEventListener(ev, () => { used = true }, { once: true, capture: true })
  // A new version shows at once if nothing was touched yet, otherwise when the app is out of sight. Notes are saved at every key.
  const renew = () => { if (ready && (!used || document.hidden)) { ready = false; void store.settled().then(() => location.reload()) } }
  sw?.addEventListener('controllerchange', () => { ready = updating; renew() })
  sw?.register('./sw.js').then(reg => (reg.update().catch(() => { /* offline */ }), document.addEventListener('visibilitychange', () => {
    // An installed app can stay open for days
    if (document.hidden) renew(); else reg.update().catch(() => { /* offline */ })
  }))).catch(() => { /* works online without it */ })
  navigator.storage?.persist?.().catch(() => { /* optional */ })
}
