import './style.css'
import { compute, format, type Result } from './engine'
import * as ed from './edit'
import { icon } from './icons'
import { translator, type Key as TKey } from './i18n'
import * as store from './store'
import type { Extension, Note } from './store'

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
let mode: 'keys' | 'mine' | 'abc' | 'hidden' = 'keys'

// ---------- layout ----------
const app = document.getElementById('app')!
const title = h('button', { class: 'title', onclick: () => renameNote(note) })
const warn = h('div', { class: 'warn', role: 'alert', hidden: true })
const rowsEl = h('div')
const ta = h('textarea', { id: 'ta', inputmode: 'none', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', dir: 'ltr' })
const scroll = h('div', { id: 'scroll' }, h('div', { id: 'sheet' }, rowsEl, ta))
const totalEl = h('button', { id: 'total', onclick: showTotal })
const bar = h('div', { id: 'bar' })
const pad = h('div', { id: 'pad' })
const toastEl = h('div', { id: 'toast', role: 'status', popover: 'manual' })
const header = h('header')
app.append(header, warn, scroll, bar, pad)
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
  document.title = t('app')
  ta.setAttribute('aria-label', t('editor'))
  header.replaceChildren(iconBtn('menu', 'menu', openMenu), title, iconBtn('plus', 'newNote', () => { openNote(createNote()); ta.focus() }), iconBtn('gear', 'settings', openSettings))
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
  return l.split('//').slice(1).join('//').trim() || l
}
const titleOf = (n: Note) => n.name || firstLine(n) || t('untitled')

function createNote(text = '', name = ''): Note {
  return { id: store.newId(), name, text, excluded: [], updated: Date.now() }
}
function openNote(n: Note, caret = n.text.length) {
  note = n
  store.setOpen(n.id)
  undoStack = []; redoStack = []; lastEdit = 0
  ta.value = n.text
  ta.setSelectionRange(caret, caret)
  render()
  reveal()
}
function persist() {
  note.updated = Date.now()
  store.saveNote(note)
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

/** Every text change ends up here, from the keypad and from the phone's keyboard. */
function commit(text: string, caret: number, end = caret, group = false) {
  if (text === note.text) { ta.setSelectionRange(caret, end); track(); return }
  const now = Date.now()
  if (!group || now - lastEdit > 700) undoStack.push(snapshot())
  if (undoStack.length > 300) undoStack.shift()
  lastEdit = group ? now : 0
  redoStack = []
  const f = ed.followLines(note.text, text, new Set(note.excluded), caret)
  const k = ed.keepOrder(f.text, f.caret)
  note.text = k.text
  note.excluded = [...f.excluded]
  if (ta.value !== k.text) ta.value = k.text
  if (k.text !== text || ta.selectionStart !== k.caret) { caret = k.caret; end = caret }
  ta.setSelectionRange(caret, end)
  persist()
  render()
  reveal()
}
function travel(from: Snapshot[], to: Snapshot[]) {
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

const currentLine = () => ta.value.slice(0, ta.selectionStart).split('\n').length - 1
function track() {
  lastCaret = ta.selectionStart
  const i = currentLine()
  rowsEl.querySelector('.cur')?.classList.remove('cur')
  rowsEl.children[i]?.classList.add('cur')
}
document.addEventListener('selectionchange', () => { if (document.activeElement === ta) track() })
function reveal() { rowsEl.children[currentLine()]?.scrollIntoView({ block: 'nearest' }) }

// ---------- rendering ----------
/** Shrinks a number until all its digits fit: a cut-off result would be a wrong result. */
const fitText = (s: string, room: number, size: number) => `font-size:${Math.min(size, room / (s.length * .64)).toFixed(1)}px`
function render() {
  const lines = note.text.split('\n')
  result = compute(lines, new Set(note.excluded), store.extensions.constants)
  const fs = parseFloat(getComputedStyle(scroll).fontSize), room = scroll.clientWidth * .36 - 21
  rowsEl.replaceChildren(...lines.map((line, i) => {
    const r = result.rows[i]
    const c = h('div', { class: 'c', 'aria-hidden': 'true' })
    let at = 0
    for (const s of r.spans) {
      if (s.start > at) c.append(line.slice(at, s.start))
      c.append(h('span', { class: s.kind }, line.slice(s.start, s.end)))
      at = s.end
    }
    c.append(line.slice(at) || (at ? '' : '\u200b'))
    const shown = r.error ? '؟' : r.value ? format(r.value, store.settings) : ''
    return h('div', { class: 'row' + (r.subtotal ? ' sub' : '') },
      h('button', { class: 'n', tabindex: '-1', 'aria-label': t('insertRef', '$' + (i + 1)), onclick: () => { apply(ed.insert(state(), '$' + (i + 1))); ta.focus({ preventScroll: true }) } }, String(i + 1)),
      c,
      shown ? h('button', { style: fitText(shown, room, fs), class: 'r' + (r.error ? ' err' : r.excluded && !r.subtotal ? ' out' : ''), 'data-i': i }, shown) : h('div', { class: 'r' }))
  }))
  const digits = String(lines.length).length
  document.documentElement.style.setProperty('--num', Math.max(36, 16 + digits * 13) + 'px')
  title.replaceChildren(h('bdi', {}, titleOf(note)))
  title.setAttribute('aria-label', `${t('rename')}: ${titleOf(note)}`)
  const total = format(result.total, store.settings)
  totalEl.replaceChildren(h('small', {}, t('total')), h('b', { style: fitText(total, bar.clientWidth - 232, 24) }, total))
  track()
}

// Tap a result for its options, hold it to copy.
let holdTimer = 0, held = false
rowsEl.addEventListener('pointerdown', e => {
  const b = (e.target as Element).closest<HTMLElement>('.r[data-i]')
  held = false
  clearTimeout(holdTimer)
  if (b) holdTimer = window.setTimeout(() => {
    held = true
    const v = result.rows[Number(b.dataset.i)]?.value
    if (v) { buzz(); copy(format(v, { ...store.settings, group: false })) }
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
  d.addEventListener('click', e => { if (e.target === d) d.close() })
  d.addEventListener('close', () => d.remove())
  document.body.append(d)
  d.showModal()
  return d
}
const btn = (label: string, onclick: () => void, cls = '') => h('button', { class: 'btn ' + cls, type: 'button', onclick }, label)
const head = (text: string) => h('div', { class: 'head' }, h('h2', {}, text), h('button', { 'aria-label': t('done'), html: icon('close'), onclick: (e: Event) => (e.currentTarget as Element).closest('dialog')!.close() }))

function showResult(i: number) {
  const r = result.rows[i], ref = '$' + (i + 1)
  if (r.error) { toast(t(`e_${r.error}`)); return }
  if (!r.value) return
  const shown = format(r.value, store.settings), full = r.value.toString()
  const d = dialog([
    head(t('result', i + 1)),
    h('div', { class: 'big' }, shown),
    ...(full !== shown.replace(/,/g, '') ? [h('p', {}, t('exact') + ': ', h('bdi', { dir: 'ltr' }, full))] : []),
    h('div', { class: 'btns' },
      btn(t('copy'), () => { d.close(); copy(format(r.value!, { ...store.settings, group: false })) }, 'main'),
      btn(t('insertRef', ref), () => { d.close(); apply(ed.insert(state(), ref)); ta.focus() }),
      !r.subtotal && btn(t(r.excluded ? 'include' : 'exclude'), () => { d.close(); toggle(i) })),
  ])
}
function toggle(i: number) {
  undoStack.push(snapshot()); redoStack = []; lastEdit = 0
  note.excluded = note.excluded.includes(i) ? note.excluded.filter(x => x !== i) : [...note.excluded, i]
  persist(); render()
}
function showTotal() {
  const avg = result.count ? result.total.div(result.count) : result.total
  const line = (k: TKey, v: string) => h('div', { class: 'set' }, h('span', {}, t(k)), h('b', { dir: 'ltr' }, v))
  const d = dialog([
    head(t('total')), h('div', { class: 'big' }, format(result.total, store.settings)),
    line('average', format(avg, store.settings)), line('count', String(result.count)),
    h('div', { class: 'btns' }, btn(t('copy'), () => { d.close(); copy(format(result.total, { ...store.settings, group: false })) }, 'main')),
  ])
}

/** Form in a dialog; `submit` returns an error message, or nothing to close. */
function form(heading: string, fields: { label: string; value: string; ltr?: boolean; area?: boolean }[], submit: (v: string[]) => string | void, more: Node[] = []) {
  const inputs = fields.map((f, i) => f.area
    ? h('textarea', { id: 'f' + i, rows: 6, value: f.value, dir: 'ltr' })
    : h('input', { id: 'f' + i, value: f.value, dir: f.ltr ? 'ltr' : 'auto', autocomplete: 'off', autocapitalize: 'off' }))
  const err = h('div', { class: 'formerr', role: 'alert' })
  const f = h('form', { onsubmit: (e: Event) => {
    e.preventDefault()
    const m = submit(inputs.map(x => x.value))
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

function openMenu() {
  const list = h('ul', { class: 'list' })
  const search = h('input', { class: 'search', id: 'search', type: 'search', placeholder: t('search'), 'aria-label': t('search'), oninput: () => fill() })
  const fill = () => {
    const q = ed.stripMarks(search.value).trim().toLowerCase()
    const items = store.sorted().flatMap(n => {
      if (!q) return [{ n, at: -1, sub: new Date(n.updated).toLocaleDateString(store.settings.lang === 'ar' ? 'ar-u-nu-latn' : 'en', { dateStyle: 'medium' }) }]
      const lines = n.text.split('\n'), i = lines.findIndex(l => ed.stripMarks(l).toLowerCase().includes(q))
      if (i < 0 && !titleOf(n).toLowerCase().includes(q)) return []
      return [{ n, at: i, sub: i < 0 ? '' : ed.stripMarks(lines[i]) }]
    })
    list.replaceChildren(...items.map(({ n, at, sub }) => h('li', { class: n.id === note.id ? 'now' : '' },
      h('button', { onclick: () => {
        d.close()
        openNote(n, at < 0 ? undefined : n.text.split('\n').slice(0, at + 1).join('\n').length)
      } }, h('span', { dir: 'auto' }, titleOf(n)), h('small', { dir: 'auto' }, sub)),
      h('button', { 'aria-label': t('edit') + ': ' + titleOf(n), html: icon('more'), onclick: () => noteOptions(n, fill) }))))
    if (!items.length) list.append(h('li', {}, h('p', { style: 'margin:16px 0' }, t('noResults'))))
  }
  const d = dialog([
    head(t('notes')),
    h('div', { class: 'btns', style: 'margin:0 0 12px' }, btn(t('newNote'), () => { d.close(); openNote(createNote()); ta.focus() }, 'main')),
    search, list,
  ], 'side')
  fill()
}
function noteOptions(n: Note, refresh: () => void) {
  const d = dialog([head(titleOf(n)), h('div', { class: 'btns' },
    btn(t('rename'), () => { d.close(); renameNote(n, refresh) }),
    btn(t('duplicate'), () => { d.close(); store.saveNote({ ...n, id: store.newId(), updated: Date.now() }); refresh() }),
    btn(t('copy'), () => { d.close(); copy(asText(n)) }),
    btn(t('delete'), () => { d.close(); ask(t('confirmDelete', titleOf(n)), t('delete'), () => {
      store.removeNote(n.id)
      if (n.id === note.id) openNote(store.sorted()[0] ?? createNote())
      refresh()
    }) }, 'bad'))])
}
/** The note with its results, for pasting into a message. */
function asText(n: Note) {
  const lines = n.text.split('\n'), r = compute(lines, new Set(n.excluded), store.extensions.constants)
  return lines.map((l, i) => ed.stripMarks(l) + (r.rows[i].value ? ' = ' + format(r.rows[i].value!, store.settings) : '')).join('\n').trimEnd()
    + `\n${t('total')}: ${format(r.total, store.settings)}`
}

// ---------- settings ----------
function openSettings() {
  const s = store.settings
  const change = (reopen = false) => {
    store.saveSettings(); applySettings(); showWarning()
    if (reopen) { d.close(); openSettings() }
  }
  const select = <K extends 'decimals' | 'rounding' | 'theme' | 'size' | 'lang'>(k: K, label: TKey, options: [string, string][]) =>
    h('label', { class: 'set' }, t(label), h('select', { id: 's-' + k, onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value
      Object.assign(s, { [k]: k === 'decimals' ? Number(v) : v })
      change(k === 'lang')
    } }, ...options.map(([v, l]) => h('option', { value: v, selected: String(s[k]) === v }, l))))
  const check = (k: 'fixed' | 'group' | 'vibrate', label: TKey) =>
    h('label', { class: 'set' }, t(label), h('input', { type: 'checkbox', id: 's-' + k, checked: s[k], onchange: (e: Event) => { s[k] = (e.target as HTMLInputElement).checked; change() } }))
  const file = h('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true, onchange: async () => {
    const f = file.files?.[0]
    file.value = ''
    if (f) restore(await f.text())
  } })
  const restore = (text: string): string | void => {
    try {
      const n = store.importAll(text)
      d.close()
      applySettings()
      openNote(store.notes.get(note.id) ?? note)
      showWarning()
      toast(t('restored', n))
    } catch { toast(t('badBackup')); return t('badBackup') }
  }
  const d = dialog([
    head(t('settings')),
    h('h3', {}, t('mine')),
    h('div', { class: 'btns', style: 'margin-top:8px' }, btn(t('constants'), () => { d.close(); openExtensions('constants') }), btn(t('actions'), () => { d.close(); openExtensions('actions') })),
    h('h3', {}, t('calculation')),
    select('decimals', 'decimals', Array.from({ length: 11 }, (_, i) => [String(i), String(i)])),
    select('rounding', 'rounding', [['half', t('half')], ['down', t('down')], ['up', t('up')]]),
    check('fixed', 'fixed'), check('group', 'group'),
    h('h3', {}, t('appearance')),
    select('lang', 'language', [['ar', 'العربية'], ['en', 'English']]),
    select('theme', 'theme', [['auto', t('auto')], ['light', t('light')], ['dark', t('dark')]]),
    select('size', 'fontSize', [['small', t('small')], ['medium', t('medium')], ['large', t('large')]]),
    check('vibrate', 'vibrate'),
    h('h3', {}, t('backup')), h('p', {}, t('backupHint')),
    h('div', { class: 'btns', style: 'margin-top:0' },
      !import.meta.env.VITE_PREVIEW && btn(t('download'), download, 'main'),
      btn(t('copyBackup'), () => copy(store.exportAll())),
      btn(t('restore'), () => file.click()),
      btn(t('restoreText'), () => form(t('restoreText'), [{ label: t('pasteHere'), value: '', area: true }], ([v]) => restore(v)))),
    file,
  ])
}
function download() {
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
      if ([...all.constants, ...all.actions].some(o => o !== x && o.name.toLowerCase() === name.toLowerCase())) return t('dupName')
      if (x) Object.assign(x, { name, value }); else all[kind].push({ id: store.newId(), name, value })
      saved()
    },
    x ? [btn(t('delete'), () => { d.close(); all[kind] = all[kind].filter(o => o !== x); saved() }, 'bad')] : [])
}

// ---------- keypad ----------
interface Act { label?: string; icon?: string; aria?: TKey; run: () => void; repeat?: boolean }
const buzz = () => { if (store.settings.vibrate) try { navigator.vibrate?.(12) } catch { /* not supported */ } }

const type = (s: string, label = s): Act => ({ label, run: () => apply(ed.insert(state(), s), /^[\d.]+$/.test(s)) })
const op = (s: string, label = s): Act => ({ label, run: () => apply(ed.operator(state(), s)) })
const act = (name: string, aria: TKey, run: () => void, repeat = false): Act => ({ icon: name, aria, run, repeat })
const useExt = (kind: Kind, x: Extension) => apply(kind === 'constants' ? ed.insert(state(), x.name) : ed.action(state(), x.value))
const user = (id: string): Act | null => {
  for (const kind of ['actions', 'constants'] as const) {
    const x = store.extensions[kind].find(e => e.id === id)
    if (x) return { label: x.name, run: () => useExt(kind, x) }
  }
  return null
}
function moveLeft() {
  const s = state()
  let c = s.start !== s.end ? s.start : Math.max(0, s.start - 1)
  while (c > 0 && s.text[c] === ed.LRM) c--
  ta.setSelectionRange(c, c)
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
const today = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}` }

/** Rows of [tap, swipe up, swipe down], in the order the user keeps them in. */
const layout = (): [Act, Act | null, Act | null][] => {
  const un = act('undo', 'undo', undo), re = act('redo', 'redo', redo)
  return [
    [type('7'), user('septuple'), user('seventh')], [type('8'), user('octa'), user('eighth')], [type('9'), user('ninet'), user('nineth')],
    [act('left', 'left', moveLeft, true), { label: 'ST', aria: 'subtotalWord', run: () => apply(ed.subtotal(state(), t('subtotalWord'))) }, type(' = ', '=')],
    [act('back', 'backspace', () => apply(ed.backspace(state(), store.extensions.constants.map(c => c.name)), true), true),
      act('clear', 'clear', () => commit('', 0)), act('delline', 'deletedLine', () => apply(ed.deleteLine(state())))],
    [type('4'), user('quad'), user('quarter')], [type('5'), user('quint'), user('fifth')], [type('6'), user('sixtuple'), user('sixth')],
    [op('*', '×'), user('drate'), act('space', 'space', () => apply(ed.insert(state(), ' ')))], [op('/', '÷'), type(' mod ', 'mod'), type('%')],
    [type('1'), null, null], [type('2'), user('twice'), user('half')], [type('3'), user('triple'), user('third')],
    [op('+'), un, re], [op('-', '−'), act('copy', 'copy', copySelection), act('paste', 'paste', paste)],
    [type('000'), null, null], [type('0'), user('tenfold'), type('^')], [type('.'), type('$'), act('date', 'date', () => apply(ed.insert(state(), today())))],
    [act('enter', 'enter', () => apply(ed.insert(state(), '\n'))), un, re],
    [{ label: '( )', run: () => apply(ed.paren(state())) }, type('lkm_kml('  , 'lkm_kml'), type('; ', ';')],
  ]
}

function face(tag: 'b' | 'i', a: Act | null) {
  return a?.icon ? h(tag, { html: icon(a.icon) }) : h(tag, {}, a?.label ?? '')
}
function keyButton([main, up, down]: [Act, Act | null, Act | null], i: number) {
  const names = [main, up, down].map(a => a ? (a.aria ? t(a.aria) : a.label!) : '')
  const b = h('button', { class: 'key' + (i % 5 > 2 ? ' o' : ''), type: 'button', 'aria-label': names[0], title: names.filter(Boolean).join(' · ') },
    face('i', up), face('b', main), face('i', down))
  let y = 0, x = 0, dir = 0, active = false, timer = 0, repeated = false
  const stop = () => { active = false; clearInterval(timer); clearTimeout(timer); b.classList.remove('on', 'up', 'dn') }
  b.addEventListener('pointerdown', e => {
    if (e.button) return
    try { b.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    y = e.clientY; x = e.clientX; dir = 0; active = true; repeated = false
    b.classList.add('on')
    if (main.repeat) timer = window.setTimeout(() => {
      timer = window.setInterval(() => { if (!dir) { repeated = true; main.run() } }, 70)
    }, 420)
  })
  b.addEventListener('pointermove', e => {
    if (!active) return
    const dy = e.clientY - y
    dir = Math.abs(dy) < 18 || Math.abs(dy) < Math.abs(e.clientX - x) ? 0 : dy < 0 && up ? -1 : dy > 0 && down ? 1 : 0
    b.classList.toggle('up', dir < 0)
    b.classList.toggle('dn', dir > 0)
  })
  b.addEventListener('pointerup', () => {
    if (!active) return
    stop()
    if (repeated) return
    buzz();
    (dir < 0 ? up! : dir > 0 ? down! : main).run()
    ta.focus({ preventScroll: true })
  })
  b.addEventListener('pointercancel', stop)
  // Pointer events above do the work; this is for keyboards and screen readers
  b.addEventListener('click', e => { if (e.detail === 0) main.run() })
  return b
}
pad.addEventListener('mousedown', e => e.preventDefault()) // keep the cursor in the note

function renderPad() {
  pad.hidden = mode === 'abc' || mode === 'hidden'
  if (mode === 'mine') {
    const one = (kind: Kind) => store.extensions[kind].map(x => h('button', { onclick: () => { buzz(); useExt(kind, x); ta.focus({ preventScroll: true }) } }, h('span', { dir: 'auto' }, x.name), h('small', { dir: 'ltr' }, x.value)))
    pad.replaceChildren(h('div', { class: 'mine' }, ...one('constants'), ...one('actions'),
      h('button', { class: 'add', onclick: () => editExtension('constants', null, () => {}) }, t('newConst')),
      h('button', { class: 'add', onclick: () => editExtension('actions', null, () => {}) }, t('newAct'))))
  } else pad.replaceChildren(h('div', { class: 'keys' }, ...layout().map(keyButton)))
}
function setMode(m: typeof mode) {
  mode = m
  // The phone only re-reads inputmode when the field is focused again
  ta.blur()
  ta.inputMode = m === 'abc' ? 'text' : 'none'
  renderBar(); renderPad()
  if (m !== 'hidden') ta.focus({ preventScroll: true })
  reveal()
}
function renderBar() {
  const tab = (m: typeof mode, label: string, aria: string, html?: string) =>
    h('button', { 'aria-pressed': String(mode === m), 'aria-label': aria, title: aria, ...(html ? { html } : {}), onclick: () => setMode(m) }, ...(html ? [] : [label]))
  bar.replaceChildren(tab('keys', '123', '123'), tab('mine', '', t('mine'), icon('star')), tab('abc', 'ABC', 'ABC'),
    h('button', { 'aria-label': t(mode === 'hidden' ? 'show' : 'hide'), title: t(mode === 'hidden' ? 'show' : 'hide'), html: icon('down'), onclick: () => setMode(mode === 'hidden' ? 'keys' : 'hidden') }), totalEl)
}

// ---------- start ----------
// iOS draws its keyboard over the page: size the app to what is visible
const vv = window.visualViewport
const fit = () => { if (vv) { document.documentElement.style.setProperty('--vh', vv.height + 'px'); window.scrollTo(0, 0); reveal() } }
vv?.addEventListener('resize', fit)
window.addEventListener('resize', () => render())

window.addEventListener('storage', e => {
  const id = store.reloadNote(e.key)
  if (id !== note.id) return
  const n = store.notes.get(id)
  if (n && (n.text !== note.text || n.name !== note.name || String(n.excluded) !== String(note.excluded))) openNote(n, Math.min(ta.selectionStart, n.text.length))
})

applySettings()
const last = store.lastOpen()
let first = (last && store.notes.get(last)) || store.sorted()[0]
if (!first) {
  first = createNote(ed.keepOrder(t('sample'), 0).text)
  first.excluded = [0]
}
openNote(first)
showWarning()
ta.focus({ preventScroll: true })

if (import.meta.env.PROD && !import.meta.env.VITE_PREVIEW) {
  navigator.serviceWorker?.register('./sw.js').catch(() => { /* works online without it */ })
  navigator.storage?.persist?.().catch(() => { /* optional */ })
}
