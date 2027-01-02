import { Group, PerspectiveCamera } from 'three'
import type { Vector3 } from 'three'
import type { Cue } from '../src/audio/contract.ts'
import { SILENT } from '../src/game/game.ts'
import type { Parts } from '../src/game/present.ts'
import type { Level } from '../src/sim/level.ts'
import type { Badge } from '../src/view/badge/index.ts'
import type { Arms, Effects, Look, Soldiers, Stage, WorldView } from '../src/view/contract.ts'
import type { Hud } from '../src/view/hud/hud.ts'

function hollow<T extends object>(own: Partial<T>): T {
  return new Proxy(own, { get: (o, key) => (key in o ? (Reflect.get(o, key) as unknown) : () => undefined) }) as T
}

const SEEDS = [2, 3, 4, 5, 6, 7, 8, 9]

export function firstOf<T>(what: string, play: (seed: number) => T | null): T {
  for (const seed of SEEDS) {
    const found = play(seed)
    if (found !== null) return found
  }
  throw Error(`${what} in none of ${SEEDS.length} matches`)
}

export function hollowParts(level: Level, hear: (cue: Cue) => void): Parts {
  const look: Look = {
    slow: 0,
    hurt: 0,
    flash: 0,
    scope: 0,
    starry: 0,
    focus: 0,
    blur: 0,
    cinema: 0,
    shake: 0,
    fade: 0,
    exposure: 1,
  }
  const same = (v: Vector3): Vector3 => v
  return {
    stage: hollow<Stage>({ camera: new PerspectiveCamera(60, 16 / 9, 0.05, 3000), look }),
    world: hollow<WorldView>({ level, shelter: () => 0 }),
    soldiers: hollow<Soldiers>({ parade: undefined, joint: () => false, muzzle: () => false }),
    arms: hollow<Arms>({ root: new Group(), kick: (v) => v.set(0, 0, 0), muzzle: same, eject: same }),
    fx: hollow<Effects>({}),
    hud: hollow<Hud>({ moment: null, visible: true }),
    badge: hollow<Badge>({ live: false }),
    sound: { ...SILENT, play: hear },
  }
}
