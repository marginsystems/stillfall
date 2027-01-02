import { ACTIONS, defaultBinds } from './binds.ts'
import type { Action, AimMode, Binds } from './binds.ts'
import { idle } from './sim/player.ts'
import type { LobId } from './sim/kinds.ts'
import type { Controls } from './sim/types.ts'
import { mix } from './sim/vec.ts'

export interface Input {
  yaw: number
  pitch: number
  sensitivity: number
  aimSensitivity: number
  aimMode: AimMode
  wheelSwap: boolean
  readonly second: LobId
  bind(b: Binds): void
  press(code: string): boolean
  release(code: string): void
  look(dx: number, dy: number, zoom: number, aim?: number): void
  wheel(dir: number): void
  held(a: Action): boolean
  means(code: string, a: Action): boolean
  lower(): void
  rise(): void
  takeLook(): [number, number]
  face(yaw: number, pitch: number): void
  read(): Controls
  clear(): void
}

const SLOT_KEYS: Action[] = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6']

export function createInput(): Input {
  const down = new Set<string>()
  const tapped = new Set<Action>()
  let map = new Map<string, Action>()
  let lx = 0
  let ly = 0
  let swap = 0
  let crouch = false
  let latched = false
  let second: LobId = 'flash'
  const toggles = (code: string): boolean =>
    input.aimMode === 'toggle' || (input.aimMode === 'keys' && !code.startsWith('Mouse'))
  const aiming = (): boolean => {
    if (latched) return true
    for (const c of down) if (map.get(c) === 'aim' && !toggles(c)) return true
    return false
  }
  const held = (a: Action): boolean => {
    for (const c of down) if (map.get(c) === a) return true
    return false
  }
  const take = (a: Action): boolean => tapped.delete(a)
  const input: Input = {
    yaw: 0,
    pitch: 0,
    sensitivity: 1,
    aimSensitivity: 1,
    aimMode: 'keys',
    wheelSwap: true,
    get second() {
      return second
    },
    bind(b) {
      map = new Map()
      for (const [a] of ACTIONS) for (const c of b[a]) if (c) map.set(c, a)
      input.clear()
    },
    press(code) {
      const a = map.get(code)
      if (!a) return false
      if (!down.has(code)) {
        tapped.add(a)
        if (a === 'crouch') crouch = !crouch
        if (a === 'jump' || (a === 'sprint' && !aiming())) crouch = false
        if (a === 'aim' && toggles(code)) latched = !latched
        if (a === 'change') second = second === 'flash' ? 'smoke' : 'flash'
        if (a === 'frag' || a === 'second') latched = false
        if (a.startsWith('slot') || a === 'swap' || a === 'reload' || a === 'melee') latched = false
      }
      down.add(code)
      return true
    },
    release: (code) => void down.delete(code),
    look(dx, dy, zoom, aim = 0) {
      const k = (0.0022 * input.sensitivity * mix(1, input.aimSensitivity, aim)) / zoom
      const mx = dx * k
      const my = dy * k
      input.yaw -= mx
      input.pitch = Math.max(-1.45, Math.min(1.45, input.pitch - my))
      lx -= mx
      ly -= my
    },
    wheel(dir) {
      if (!input.wheelSwap) return
      swap = Math.sign(dir)
      latched = false
    },
    held,
    means: (code, a) => map.get(code) === a,
    lower() {
      latched = false
    },
    rise() {
      crouch = false
    },
    takeLook() {
      const out: [number, number] = [lx, ly]
      lx = ly = 0
      return out
    },
    face(yaw, pitch) {
      input.yaw = yaw
      input.pitch = pitch
      crouch = false
      latched = false
    },
    read() {
      const c = idle(input.yaw, input.pitch)
      c.forward = Number(held('forward')) - Number(held('back'))
      c.right = Number(held('right')) - Number(held('left'))
      const clicked = take('fire')
      c.fire = held('fire') || clicked
      c.aim = aiming()
      const shift = held('sprint')
      c.sprint = shift && !c.aim
      c.hold = shift && c.aim
      c.crouch = crouch
      c.jump = take('jump')
      c.reload = take('reload')
      c.melee = take('melee')
      const [frag, other] = [take('frag'), take('second')]
      c.lob = held('frag') || frag ? 'frag' : held('second') || other ? second : null
      c.slow = take('slow')
      c.stop = take('stop')
      c.slot = SLOT_KEYS.findIndex(take)
      c.swap = take('swap') ? 1 : swap
      swap = 0
      tapped.clear()
      return c
    },
    clear() {
      down.clear()
      tapped.clear()
      swap = 0
      latched = false
    },
  }
  input.bind(defaultBinds())
  return input
}
