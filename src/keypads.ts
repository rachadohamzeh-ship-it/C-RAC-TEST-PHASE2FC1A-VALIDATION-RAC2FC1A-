// Keypad definitions. A key holds three codes (tap, swipe up, swipe down):
//   t:text  types text      o:+  operator with spacing
//   c:name  editor command  x:id the user's constant or action
export type Code = string | null
export type KeyDef = [tap: Code, up: Code, down: Code]
export interface Keypad {
  id: string
  /** empty for a ready-made keypad that keeps its translated name */
  name: string
  kind: 'keys' | 'units' | 'ext'
  on: boolean
  /** columns of number keys; the rest are operator keys */
  split: number
  keys: KeyDef[]
}
export const COMMANDS = ['enter', 'back', 'clear', 'delline', 'undo', 'redo', 'copy', 'paste', 'left', 'right', 'home', 'end', 'selleft', 'selright', 'space', 'date', 'check', 'paren', 'subtotal', 'template'] as const
export type Command = typeof COMMANDS[number]
export const READY = ['mine', 'numeric', 'math', 'units', 'ext', 'sci', 'base'] as const
export type ReadyId = typeof READY[number]

const k = (tap: Code, up: Code = null, down: Code = null): KeyDef => [tap, up, down]
const BACK = k('c:back', 'c:clear', 'c:delline')
const ENTER = k('c:enter', 't:$', 't: = ')
const LEFT = k('c:left', 'c:home', 'c:selleft'), RIGHT = k('c:right', 'c:end', 'c:selright')

/** The ready-made keypads. Only the user's own favourite is switched on at first. */
export const readyKeypads = (): Keypad[] => [
  { id: 'mine', name: '', kind: 'keys', on: true, split: 3, keys: [
    k('t:7', 'x:septuple', 'x:seventh'), k('t:8', 'x:octa', 'x:eighth'), k('t:9', 'x:ninet', 'x:nineth'), k('c:left', 'c:subtotal', 't: = '), BACK,
    k('t:4', 'x:quad', 'x:quarter'), k('t:5', 'x:quint', 'x:fifth'), k('t:6', 'x:sixtuple', 'x:sixth'), k('o:*', 'x:drate', 'c:space'), k('o:/', 't: mod ', 't:%'),
    k('t:1'), k('t:2', 'x:twice', 'x:half'), k('t:3', 'x:triple', 'x:third'), k('o:+', 'c:undo', 'c:redo'), k('o:-', 'c:copy', 'c:paste'),
    k('t:000'), k('t:0', 'x:tenfold', 't:^'), k('t:.', 't:$', 'c:date'), k('c:enter', 'c:undo', 'c:redo'), k('c:paren', 't:lkm_kml(', 't: ; '),
  ] },
  { id: 'numeric', name: '', kind: 'keys', on: false, split: 3, keys: [
    k('t:7'), k('t:8'), k('t:9'), BACK, ENTER,
    k('t:4'), k('t:5'), k('t:6'), k('o:*', 't:(', 't:)'), k('o:/', 't:%', 't: mod '),
    k('t:1'), k('t:2'), k('t:3'), k('o:+', 'c:subtotal'), k('o:-', 't:Ans'),
    k('t:0'), k('t:00'), k('t:.', 't:, '), LEFT, RIGHT,
  ] },
  { id: 'math', name: '', kind: 'keys', on: false, split: 3, keys: [
    k('t:sin(', 't:asin(', 't:sinh('), k('t:cos(', 't:acos(', 't:cosh('), k('t:tan(', 't:atan(', 't:tanh('), BACK, ENTER,
    k('t:log(', 't:log2(', 't:ln('), k('t:exp('), k('t: mod '), k('t:('), k('t:)'),
    k('t:round(', 't:rhup('), k('t:ceil(', 't:rup('), k('t:floor(', 't:rdown('), k('t:!', 't:nPr(', 't:nCr('), k('t:^', 't:^2', 't:^3'),
    k('t:abs('), k('t:√', 't:cbrt('), k('t:π'), LEFT, RIGHT,
  ] },
  { id: 'units', name: '', kind: 'units', on: false, split: 0, keys: [] },
  { id: 'ext', name: '', kind: 'ext', on: false, split: 0, keys: [] },
  { id: 'sci', name: '', kind: 'keys', on: false, split: 3, keys: [
    k('t::', 't:time(', 't:hours('), k('t:if(', 't: > ', 't: < '), k('t:e', 't:exp(', 't:ln('), BACK, ENTER,
    k('t:loan(', 't:compound('), k('t:!', 't:nPr(', 't:nCr('), k('t:%'), k('t:('), k('t:)'),
    k('t:median(', 't:stdev(', 't:stdevp('), k('t:gcd(', 't:lcm('), k('t:x', 't: = ', 't:^2'), k('t:, '), k('t:°', 't:deg(', 't:rad('),
    k('t:root(', 't:log('), k('t:cot(', 't:sec(', 't:csc('), k('t:asinh(', 't:acosh(', 't:atanh('), LEFT, RIGHT,
  ] },
  { id: 'base', name: '', kind: 'keys', on: false, split: 3, keys: [
    k('t:7', 't:A'), k('t:8', 't:B'), k('t:9', 't:C'), BACK, ENTER,
    k('t:4', 't:D'), k('t:5', 't:E'), k('t:6', 't:F'), k('t: AND '), k('t: OR '),
    k('t:1'), k('t:2'), k('t:3'), k('t: XOR '), k('t:NOT '),
    k('t:0x'), k('t:0', 'c:left', 'c:right'), k('t:0b'), k('t:hex(', 't:bin('), k('t: << ', 't: >> '),
  ] },
]

/** Everything the key editor offers besides commands and the user's own entries. */
export const TEXT_CHOICES = {
  numbers: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '000', '.'].map(x => 't:' + x),
  symbols: ['o:+', 'o:-', 'o:*', 'o:/', 't:%', 't:^', 't:^2', 't:^3', 't:!', 't:(', 't:)', 't:, ', 't: = ', 't: mod ', 't:$', 't:Ans', 't:@ ', 't:: ', 't::', 't: ; ', 't: > ', 't: < ', 't:°', 't:e', 't:x', 't:0x', 't:0b', 't: AND ', 't: OR ', 't: XOR ', 't:NOT ', 't: << ', 't: >> '],
  functions: ['sum', 'avg', 'min', 'max', 'round', 'rup', 'rdown', 'rhup', 'ceil', 'floor', 'abs', '√', 'cbrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log', 'log2', 'ln', 'exp', 'root', 'gcd', 'lcm', 'median', 'stdev', 'stdevp', 'var', 'hex', 'bin', 'if', 'loan', 'compound', 'hours', 'time', 'cot', 'sec', 'csc', 'asinh', 'acosh', 'atanh', 'deg', 'rad', 'nPr', 'nCr', 'lkm_kml'].map(x => `t:${x}(`).map(c => c === 't:√(' ? 't:√' : c).concat('t:π'),
}

const isCode = (c: unknown): c is Code => c === null || (typeof c === 'string' && (/^[tox]:[^]+$/.test(c) || (COMMANDS as readonly string[]).includes(c.replace(/^c:/, '')) && c.startsWith('c:')))

/** Accepts stored or imported keypads, drops what is damaged and adds missing ready-made ones. */
export function cleanKeypads(x: unknown): Keypad[] {
  const ready = readyKeypads()
  if (!Array.isArray(x)) return ready
  const out: Keypad[] = []
  for (const p of x) {
    if (typeof p !== 'object' || !p || typeof p.id !== 'string' || out.some(o => o.id === p.id)) continue
    const base = ready.find(r => r.id === p.id)
    const kind = base?.kind ?? 'keys'
    const keysOk = Array.isArray(p.keys) && p.keys.length === 20 && p.keys.every((key: unknown) => Array.isArray(key) && key.length === 3 && key.every(isCode))
    if (kind === 'keys' && !keysOk && !base) continue
    out.push({
      id: p.id, kind, name: typeof p.name === 'string' ? p.name : '', on: p.on === true,
      split: Number.isInteger(p.split) && p.split >= 0 && p.split <= 5 ? p.split : 3,
      keys: kind !== 'keys' ? [] : keysOk ? p.keys : base!.keys,
    })
  }
  out.push(...ready.filter(r => !out.some(o => o.id === r.id)).map(r => ({ ...r, on: false })))
  if (!out.some(o => o.on)) out.find(o => o.id === 'mine')!.on = true
  return out
}
