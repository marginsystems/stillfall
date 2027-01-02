export const ACTIONS = [
  ['aim', 'Aim'],
  ['fire', 'Fire'],
  ['slow', 'Time bubble'],
  ['stop', 'Full Stop'],
  ['forward', 'Move forward'],
  ['back', 'Move back'],
  ['left', 'Move left'],
  ['right', 'Move right'],
  ['sprint', 'Sprint / hold breath'],
  ['jump', 'Jump / skip'],
  ['crouch', 'Crouch'],
  ['reload', 'Reload'],
  ['melee', 'Knife strike'],
  ['frag', 'Throw grenade'],
  ['second', 'Throw flash or smoke'],
  ['change', 'Switch flash and smoke'],
  ['slot1', 'Sniper rifle'],
  ['slot2', 'Carbine'],
  ['slot3', 'Hand cannon'],
  ['slot4', 'Saw launcher'],
  ['slot5', 'Toolbox'],
  ['slot6', 'Knife'],
  ['swap', 'Next weapon'],
  ['board', 'Scoreboard'],
] as const

export type Action = (typeof ACTIONS)[number][0]
export type Binds = Record<Action, string[]>

const SLOTS = 2

export type AimMode = 'keys' | 'hold' | 'toggle'
export const aimMode = (v: unknown): AimMode => (v === 'hold' || v === 'toggle' ? v : 'keys')

const DEFAULTS: Binds = {
  aim: ['Mouse2', 'KeyZ'],
  fire: ['Mouse0', ''],
  slow: ['KeyQ', ''],
  stop: ['KeyT', ''],
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space', ''],
  crouch: ['KeyC', 'ControlLeft'],
  reload: ['KeyR', ''],
  melee: ['KeyV', 'KeyF'],
  frag: ['KeyG', ''],
  second: ['KeyE', ''],
  change: ['KeyB', ''],
  slot1: ['Digit1', ''],
  slot2: ['Digit2', ''],
  slot3: ['Digit3', ''],
  slot4: ['Digit4', ''],
  slot5: ['Digit5', ''],
  slot6: ['Digit6', ''],
  swap: ['KeyX', ''],
  board: ['Tab', ''],
}

const FORMER: readonly [Action, string][] = [
  ['slow', 'KeyE'],
  ['swap', 'KeyG'],
]

const RESERVED = new Set([
  'Escape',
  'KeyP',
  'KeyM',
  'MetaLeft',
  'MetaRight',
  'AltLeft',
  'AltRight',
  'OSLeft',
  'OSRight',
])

export const bindable = (code: string): boolean =>
  /^[A-Za-z0-9]{1,24}$/.test(code) && !RESERVED.has(code) && !/^F\d+$/.test(code)

export function defaultBinds(): Binds {
  const out = { ...DEFAULTS }
  for (const [a] of ACTIONS) out[a] = [...DEFAULTS[a]]
  return out
}

export function readBinds(v: unknown): Binds {
  const out = defaultBinds()
  if (typeof v !== 'object' || v === null) return out
  const seen = new Set<string>()
  const saved = new Map<string, unknown>(Object.entries(v))
  for (const [a] of ACTIONS) {
    const list = saved.get(a)
    if (!Array.isArray(list)) continue
    out[a] = Array.from({ length: SLOTS }, (_, i) => {
      const c: unknown = list[i]
      return typeof c === 'string' && bindable(c) ? c : ''
    })
  }
  if (!saved.has('frag')) for (const [a, code] of FORMER) if (out[a][1] === code) out[a][1] = ''
  const order = [...ACTIONS.filter(([a]) => saved.has(a)), ...ACTIONS.filter(([a]) => !saved.has(a))]
  for (const [a] of order)
    out[a] = out[a].map((c) => {
      if (!c || seen.has(c)) return ''
      seen.add(c)
      return c
    })
  return out
}

export function rebind(b: Binds, action: Action, slot: number, code: string): Binds {
  const out = { ...b }
  const old = b[action][slot] ?? ''
  for (const [a] of ACTIONS) out[a] = b[a].map((c) => (code && c === code ? old : c))
  out[action][slot] = code
  return out
}

export const isBound = (b: Binds, code: string): boolean => ACTIONS.some(([a]) => b[a].includes(code))

const NAMES: Record<string, string> = {
  Mouse0: 'Left click',
  Mouse1: 'Middle click',
  Mouse2: 'Right click',
  Mouse3: 'Mouse 4',
  Mouse4: 'Mouse 5',
  ShiftLeft: 'Shift',
  ShiftRight: 'R Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'R Ctrl',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  CapsLock: 'Caps',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
}

const LAYOUTS: readonly Readonly<Record<string, string>>[] = [
  { KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyZ: 'W', KeyM: ',', Semicolon: 'M' },
  { KeyY: 'Z', KeyZ: 'Y' },
]
const printed = new Map<string, string>()

const SIGNS = new Set(['Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash'])
for (const code of ['Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'IntlBackslash']) SIGNS.add(code)

export function learnKey(code: string, key: string, shifted = false): boolean {
  if (!/^Key[A-Z]$/.test(code) && !SIGNS.has(code)) return false
  if (!/^[!-~\u00c0-\u024f]$/.test(key) || (shifted && !/\p{L}/u.test(key))) return false
  const upper = key.toUpperCase()
  const name = upper.length === 1 ? upper : key
  if (keyName(code) === name) return false
  if (code === `Key${name}`) {
    printed.clear()
    return true
  }
  const layout = LAYOUTS.find((l) => l[code] === name)
  for (const [c, n] of Object.entries(layout ?? { [code]: name })) printed.set(c, n)
  return true
}

export function keyName(code: string): string {
  if (!code) return '-'
  return (
    printed.get(code) ??
    NAMES[code] ??
    code
      .replace(/^Key|^Digit/, '')
      .replace(/^Numpad/, 'Num ')
      .replace(/^Intl/, '')
  )
}

export function keysFor(b: Binds, a: Action): string {
  return b[a].filter(Boolean).map(keyName).join(' / ') || 'Unbound'
}

export function firstKey(b: Binds, a: Action): string {
  const c = b[a].find(Boolean)
  return c ? keyName(c) : 'Unbound'
}
