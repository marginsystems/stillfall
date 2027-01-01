import { idle } from './sim/player.ts'
import type { Controls } from './sim/types.ts'

const MOVE: Record<string, [number, number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
}
const USED = new Set([
  ...Object.keys(MOVE),
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyC',
  'ControlLeft',
  'KeyR',
  'KeyQ',
  'KeyF',
  'KeyE',
  'Digit1',
  'Digit2',
  'Digit3',
  'Tab',
  'KeyX',
  'KeyG',
])

export interface Input {
  yaw: number
  pitch: number
  sensitivity: number
  press(code: string): boolean
  release(code: string): void
  look(dx: number, dy: number, zoom: number): void
  wheel(dir: number): void
  held(code: string): boolean
  takeLook(): [number, number]
  face(yaw: number, pitch: number): void
  read(): Controls
  clear(): void
}

export function createInput(): Input {
  const down = new Set<string>()
  const tapped = new Set<string>()
  let lx = 0
  let ly = 0
  let swap = 0
  let crouch = false
  const take = (...codes: string[]): boolean => {
    let hit = false
    for (const c of codes) if (tapped.delete(c)) hit = true
    return hit
  }
  const any = (...codes: string[]): boolean => codes.some((c) => down.has(c))
  const input: Input = {
    yaw: 0,
    pitch: 0,
    sensitivity: 1,
    press(code) {
      if (!USED.has(code) && !code.startsWith('Mouse')) return false
      if (!down.has(code)) {
        tapped.add(code)
        if (code === 'KeyC') crouch = !crouch
        if (code === 'Space' || code === 'ShiftLeft') crouch = false
      }
      down.add(code)
      return true
    },
    release: (code) => void down.delete(code),
    look(dx, dy, zoom) {
      const k = (0.0022 * input.sensitivity) / zoom
      const mx = Math.max(-400, Math.min(400, dx)) * k
      const my = Math.max(-400, Math.min(400, dy)) * k
      input.yaw -= mx
      input.pitch = Math.max(-1.45, Math.min(1.45, input.pitch - my))
      lx -= mx
      ly -= my
    },
    wheel(dir) {
      swap = Math.sign(dir)
    },
    held: (code) => down.has(code),
    takeLook() {
      const out: [number, number] = [lx, ly]
      lx = ly = 0
      return out
    },
    face(yaw, pitch) {
      input.yaw = yaw
      input.pitch = pitch
      crouch = false
    },
    read() {
      const c = idle(input.yaw, input.pitch)
      for (const code of down) {
        const m = MOVE[code]
        if (m) {
          c.forward += m[0]
          c.right += m[1]
        }
      }
      c.forward = Math.max(-1, Math.min(1, c.forward))
      c.right = Math.max(-1, Math.min(1, c.right))
      const clicked = take('Mouse0')
      c.fire = down.has('Mouse0') || clicked
      c.aim = down.has('Mouse2')
      const shift = any('ShiftLeft', 'ShiftRight')
      c.sprint = shift && !c.aim
      c.hold = shift && c.aim
      c.crouch = crouch || down.has('ControlLeft')
      c.jump = take('Space')
      c.reload = take('KeyR')
      c.slow = take('KeyQ', 'KeyF', 'KeyE', 'Mouse1')
      c.slot = take('Digit1') ? 0 : take('Digit2') ? 1 : take('Digit3') ? 2 : -1
      c.swap = take('KeyX', 'KeyG') ? 1 : swap
      swap = 0
      tapped.clear()
      return c
    },
    clear() {
      down.clear()
      tapped.clear()
      swap = 0
    },
  }
  return input
}
