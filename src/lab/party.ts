import { createRecorder } from '../moment/recorder.ts'
import type { Recorder } from '../moment/recorder.ts'
import { createHost } from '../net/host.ts'
import type { Host } from '../net/host.ts'
import { createMirror } from '../net/mirror.ts'
import type { Mirror } from '../net/mirror.ts'
import type { LookId } from '../sim/cast.ts'
import { createPilot, pilot } from '../sim/pilot.ts'
import { idle } from '../sim/player.ts'
import type { Controls } from '../sim/types.ts'
import { STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'

const RETURN = 1.6
const NEWS = 30
const SEASONED = 9000

export interface Guest {
  name: string
  look: LookId
  quiet?: boolean
}

export interface Party {
  readonly host: Host
  readonly mirror: Mirror
  readonly recorder: Recorder
  tick(own: boolean): void
}

export function createParty(ground: Ground, seed: number, guests: readonly Guest[]): Party {
  let now = 0
  const host = createHost(ground, seed)
  const recorder = createRecorder(() => now)
  const crew = guests.map(({ name, look, quiet }, i) => {
    const mind = createPilot(seed * 10 + i)
    const mirror = createMirror(
      ground,
      () => now,
      (bytes) => void host.obey(seat, bytes),
    )
    const take = (bytes: Uint8Array): void => {
      mirror.take(bytes)
      if (!i) recorder.take(bytes)
    }
    const seat = host.enter(name, seed + i, take, { points: SEASONED, look })
    const wants = (): Controls => {
      const { world } = mirror
      const { alive, deadFor, yaw } = world.player
      if (quiet) return idle(yaw, 0)
      if (!mirror.ready || !alive) return { ...idle(yaw, 0), jump: deadFor > RETURN && world.tick % 9 === 0 }
      return { ...pilot(world, mind, STEP) }
    }
    return { mirror, step: () => void mirror.step(wants()) }
  })
  return {
    host,
    mirror: crew[0].mirror,
    recorder,
    tick(own) {
      now += STEP
      host.step()
      if (host.arena.tick % NEWS === 0) {
        const list = host.roster()
        recorder.who(list)
        for (const { mirror } of crew) mirror.who(list)
      }
      for (const c of own ? crew : crew.slice(1)) c.step()
    },
  }
}
