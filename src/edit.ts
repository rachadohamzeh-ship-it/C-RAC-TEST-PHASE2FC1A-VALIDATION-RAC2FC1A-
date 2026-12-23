// Pure text-editing operations shared by the keypad and the keyboard. No DOM access.
export const LRM = '\u200e'

export interface Edit { text: string; start: number; end: number }

/** A mark between Arabic digits that belong together, as in ٢٢/١٢/٢٠٢٦ */
export const INSIDE = /(?<=[٠-٩۰-۹])\u200e(?=[/:.,٫٬،][٠-٩۰-۹])/g
/**
 * Arabic words flip the visual order of the numbers after them ("rent - 10" would read "10 - rent").
 * An invisible left-to-right mark after the word keeps the sum in its written order,
 * and "3 آلاف و500" from reading as 500 thousand and 3.
 */
export function keepOrder(text: string, caret: number, always = false): { text: string; caret: number } {
  let shift = 0, base = 0
  const out = text.split('\n').map(line => {
    const at = base
    base += line.length + 1
    if (!always && !/[\d$٠-٩۰-۹]/.test(line)) return line
    // no mark inside a number, date or time
    return line.replace(INSIDE, (_, off: number) => { if (at + off + 1 < caret) shift--; return '' }).replace(/[\u0600-\u06ff\u0750-\u077f]+(?![/:.,][٠-٩۰-۹])(?=[ \t]*(?:[^\u0600-\u06ff\u0750-\u077f\s\u200e]|و\u200e?[ \t]*[\d٠-٩۰-۹]))/g, (m, off: number) => {
      if (at + off + m.length <= caret) shift++
      return m + LRM
    })
  }).join('\n')
  return { text: out, caret: caret + shift }
}

/** Follows a function to its new name, wherever it is called. */
export function renameCalls(text: string, from: string, to: string): string {
  const name = from.split(' ').map(w => w.replace(/[^\p{L}\p{M}\p{N}_]/gu, '\\$&')).join('[ \\u200e]+')
  return text.replace(new RegExp(`(?<![\\p{L}\\p{M}_]\\p{N}*)${name}(?=[ \\u200e]*\\()`, 'giu'), () => to)
}

export const stripMarks = (s: string) => s.replaceAll(LRM, '')

/**
 * After lines were added or removed, keep "$n" references and excluded lines attached to the
 * lines they meant. `was` is the edited line as it was before typing in it. A reference to a deleted line becomes "$0", which shows as an error.
 */
export function followLines(before: string, after: string, excluded: ReadonlySet<number>, caret: number, was?: string) {
  if (!after.trim()) return { text: after, excluded: new Set<number>(), caret }
  const a = before.split('\n'), b = after.split('\n')
  let pre = 0
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++
  let suf = 0
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++
  const delta = b.length - a.length
  if (!delta) return { text: after, excluded: new Set(excluded), caret }

  const midA = a.slice(pre, a.length - suf), midB = b.slice(pre, b.length - suf)
  // A new line typed in front of an old one, then Enter: the old line is the second half
  const second = delta === 1 && midA.length === 1 && midB.length === 2 && !!was?.trim() && midB[1] === was && midB.join('') === midA[0]
  const map = (k: number) =>
    k < pre ? k
      : second && k === pre ? k + 1
      : k >= a.length - suf ? k + delta
        : midB.length ? pre + Math.min(k - pre, midB.length - 1) : -1
  const sameContent = midA.join('') === midB.join('') // a line was split or joined
  let base = 0, shift = 0
  const text = b.map((line, i) => {
    const at = base
    base += line.length + 1
    if (i >= pre && i < b.length - suf && !sameContent) return line
    return line.replace(/\$(\d+)/g, (m, n: string, off: number) => {
      const k = Number(n) - 1
      if (k < 0) return m
      // "$55" was 55 dollars as long as there was no line 55; "55$" always is
      if (k >= a.length) {
        if (k >= b.length || line[off + m.length] === '.' || line[off + m.length] === ',') return m
        return n + '$'
      }
      const r = '$' + (map(k) + 1)
      if (at + off + m.length <= caret) shift += r.length - m.length
      return r
    })
  }).join('\n')
  const next = new Set<number>()
  for (const k of excluded) { const n = k >= pre && k < a.length - suf && !sameContent ? -1 : map(k); if (n >= 0) next.add(n) }
  return { text, excluded: next, caret: caret + shift }
}

const splice = (e: Edit, s: string, start = e.start, end = e.end): Edit => {
  const c = start + s.length
  return { text: e.text.slice(0, start) + s + e.text.slice(end), start: c, end: c }
}
const lineStart = (e: Edit) => e.text.lastIndexOf('\n', e.start - 1) + 1
const lineEnd = (e: Edit, from = e.end) => { const i = e.text.indexOf('\n', from); return i < 0 ? e.text.length : i }
const before = (e: Edit) => e.text.slice(lineStart(e), e.start)

export const insert = (e: Edit, s: string) => splice(e, s)

export function operator(e: Edit, op: string): Edit {
  const b = before(e)
  if (op === '-' && /(^|[(*/^,;=])\s*$/.test(b)) return splice(e, '-')
  const prev = / *[-+*/] *$/.exec(b)
  // a second operator replaces the first one
  if (prev && b.slice(0, prev.index).trim()) return splice(e, ` ${op} `, e.start - prev[0].length)
  return splice(e, (/(^|\s)$/.test(b) ? '' : ' ') + op + ' ')
}

/** User-defined action: types its text; "*2" gets a space before it. */
export function action(e: Edit, value: string): Edit {
  return splice(e, /^[-+*/]/.test(value) && /\S$/.test(before(e)) ? ' ' + value : value)
}

const after = (e: Edit) => e.text.slice(e.end, lineEnd(e))

/** Types "name()" with the cursor inside; a selection becomes the argument. */
export function call(e: Edit, name: string): Edit {
  if (e.start !== e.end) {
    const inside = e.text.slice(e.start, e.end)
    if (!inside.includes('\n')) return splice(e, `${name}(${inside})`)
  }
  if (/^[\p{L}\p{N}.$(√]/u.test(after(e))) return splice(e, name + '(')
  const r = splice(e, name + '()')
  return { ...r, start: r.start - 1, end: r.end - 1 }
}

/** A date at the start of a line becomes its label: "22/12/2026: " */
export const date = (e: Edit, d: string): Edit => splice(e, !before(e).trim() && !after(e).includes(':') ? d + ': ' : d)

/** ")" steps over a bracket that is already there. */
export function close(e: Edit): Edit {
  const line = before(e) + after(e)
  if (e.start === e.end && after(e)[0] === ')' && line.split('(').length <= line.split(')').length) return { ...e, start: e.end + 1, end: e.end + 1 }
  return splice(e, ')')
}

/** New line; from inside the last brackets it goes after them instead of splitting them. */
export const enter = (e: Edit): Edit => {
  const rest = after(e)
  return e.start === e.end && /^\)+\s*$/.test(rest) ? splice(e, '\n', e.end + rest.length, e.end + rest.length) : splice(e, '\n')
}

export function paren(e: Edit): Edit {
  const b = before(e)
  const open = b.split('(').length - b.split(')').length
  return open > 0 && !/[-+*/^(,;]\s*$/.test(b) ? close(e) : splice(e, '(')
}

export function backspace(e: Edit, names: string[]): Edit {
  if (e.start !== e.end) return splice(e, '')
  if (!e.start) return e
  const b = before(e)
  const op = / [-+*/] $/.exec(b)
  if (op) return splice(e, '', e.start - op[0].length)
  const name = names.find(n => n && b.endsWith(n) && !/[\p{L}_]$/u.test(b.slice(0, -n.length)))
  // "sqrt(" goes together with the bracket that was typed for it
  if (name) return splice(e, '', e.start - name.length, e.start + (name.endsWith('(') && after(e)[0] === ')' ? 1 : 0))
  let n = 1
  while (e.text[e.start - n] === LRM && n < e.start) n++
  const low = e.text.charCodeAt(e.start - n)
  if (low >= 0xdc00 && low <= 0xdfff) n++
  return splice(e, '', e.start - n)
}

/** The cursor stays at the start of the same line, so the last line is emptied rather than removed. */
export function deleteLine(e: Edit): Edit {
  const s = lineStart(e), end = lineEnd(e)
  if (end < e.text.length) return { ...splice(e, '', s, end + 1), start: s, end: s }
  return splice(e, '', s, end)
}

/**
 * Puts whole lines into the note: on the current line if it is blank, otherwise below it.
 * "$n" inside them means a line of the inserted text, so it moves along. `first` is where they start.
 */
export function insertLines(e: Edit, lines: string): Edit & { first: number } {
  const s = lineStart(e), end = lineEnd(e), blank = !e.text.slice(s, end).trim()
  const first = e.text.slice(0, blank ? s : end).split('\n').length - (blank ? 1 : 0)
  const moved = lines.replace(/\$(\d+)/g, (m, n: string) => Number(n) ? '$' + (Number(n) + first) : m)
  return { ...(blank ? splice(e, moved, s, end) : splice(e, '\n' + moved, end, end)), first }
}

/** Where to start typing in a filled-in template: after the first label with nothing behind it, else at the end. */
export function firstGap(text: string): number {
  const m = /^[^\n]*[:=][^\S\n]*$/m.exec(text)
  return m ? m.index + m[0].length : text.length
}

export function subtotal(e: Edit, word: string): Edit {
  if (!before(e).trim() && !e.text.slice(e.end, lineEnd(e)).trim()) return splice(e, word + '\n')
  const end = lineEnd(e)
  return splice(e, '\n' + word + '\n', end, end)
}

/** Adds a ticked box to the current line, or flips the one it has. */
export function checkbox(e: Edit): Edit {
  const s = lineStart(e), c = e.text[s]
  if (c === '☑' || c === '☐') return { ...e, text: e.text.slice(0, s) + (c === '☑' ? '☐' : '☑') + e.text.slice(s + 1) }
  return { text: e.text.slice(0, s) + '☑ ' + e.text.slice(s), start: e.start + 2, end: e.end + 2 }
}

/** Moves the cursor, or stretches the selection when `select` is set. */
export function move(e: Edit, to: 'left' | 'right' | 'home' | 'end', select = false): Edit {
  let c = to === 'home' ? lineStart(e) : to === 'end' ? lineEnd(e)
    : to === 'left' ? (e.start !== e.end && !select ? e.start : Math.max(0, e.start - 1))
      : e.start !== e.end && !select ? e.end : Math.min(e.text.length, e.end + 1)
  if (to === 'left') while (c > 0 && e.text[c] === LRM) c--
  if (to === 'right') while (e.text[c] === LRM) c++
  if (!select) return { ...e, start: c, end: c }
  return to === 'left' || to === 'home' ? { ...e, start: c } : { ...e, end: c }
}
