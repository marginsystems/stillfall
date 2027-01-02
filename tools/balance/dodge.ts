import { obey } from '../../src/sim/arena.ts'
import { eyeOf, partAt } from '../../src/sim/body.ts'
import { LIVE_SAW, stepThrown, toss } from '../../src/sim/gadgets.ts'
import { idle } from '../../src/sim/player.ts'
import { len, norm, scale, sub } from '../../src/sim/vec.ts'
import { createWorld, STEP } from '../../src/sim/world.ts'
import { field, RULES, stand } from './stage.ts'

export const REACTION = 0.25
const SPEEDS = [28, LIVE_SAW, 34, 62]
const AWAY = [8, 12, 15, 25, 40]

export function escapes(away: number, after: number, speed = LIVE_SAW): boolean {
  const w = createWorld(field(), 1, RULES)
  w.actors = []
  const [by, target] = [away / 2, -away / 2].map(
    (z, i) => stand(w, { arm: { id: i ? 'carbine' : 'saw' }, gait: 'stand', skill: 'sharp' }, i + 1, z).a,
  )
  target.yaw = Math.PI
  const t = toss(w, by, 'saw', norm(sub(partAt(target, 'chest'), eyeOf(by))), 0)
  t.vel = scale(t.vel, speed / len(t.vel))
  for (let i = 0; i * STEP < (away + 5) / speed; i++) {
    obey(w, target, { ...idle(target.yaw), right: i * STEP >= after ? 1 : 0 })
    stepThrown(w, STEP)
    if (t.struck.length) return false
  }
  return true
}

export function latest(away: number, speed = LIVE_SAW): number {
  let steps = 0
  if (!escapes(away, 0, speed)) return -1
  while (escapes(away, (steps + 1) * STEP, speed)) steps++
  return steps * STEP
}

if (import.meta.main) {
  console.log(
    `The latest step aside that still works, in seconds after the throw (a person needs ${REACTION} and the line)`,
  )
  for (const speed of SPEEDS)
    console.log(`${speed} m/s`, AWAY.map((m) => `${m} m ${latest(m, speed).toFixed(2)}`).join('  '))
}
