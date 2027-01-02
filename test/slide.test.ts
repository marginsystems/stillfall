import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrders } from '../src/game/carry.ts'
import { createSkids } from '../src/game/skids.ts'
import { createInput } from '../src/input.ts'
import { adopt, differs, keep } from '../src/net/own.ts'
import { eyeOf, partAt, rayBody } from '../src/sim/body.ts'
import type { Level, Vec3 } from '../src/sim/level.ts'
import { asSeen, remember } from '../src/sim/past.ts'
import { idle } from '../src/sim/player.ts'
import { SLIDE } from '../src/sim/slide.ts'
import type { Controls, SimEvent, World } from '../src/sim/types.ts'
import { flat } from '../src/sim/vec.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const orders = createOrders()
const ground = prepare(yard())
const LANE: Vec3 = [12, 0, 58]
const RUN = 7

function alone(at: Vec3 = LANE): World {
  const w = createWorld(ground, 3, { allies: 0, foes: 0, god: true })
  deploy(w)
  const p = w.player
  p.pos = [...at]
  p.prev = [...at]
  p.slot = 1
  p.draw = 1
  p.cool = 0
  return w
}

const pace = (w: World): number => Math.hypot(w.player.vel[0], w.player.vel[2])
const run = (extra: Partial<Controls> = {}): Controls => ({ ...idle(), forward: 1, sprint: true, ...extra })

function go(w: World, seconds: number, c: Controls | ((t: number) => Controls)): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < Math.round(seconds / STEP); i++) out.push(...step(w, typeof c === 'function' ? c(i * STEP) : c))
  return out
}

function until(w: World, c: Controls, done: () => boolean): number {
  let steps = 0
  while (!done()) {
    assert.ok(steps < 240, 'it never ends')
    step(w, c)
    steps++
  }
  return steps
}

function slid(at?: Vec3, seconds = 0.2): World {
  const w = alone(at)
  go(w, 0.6, run())
  go(w, seconds, run({ crouch: true }))
  return w
}

test('crouch on the run slides, faster than the run, and ends in a run', () => {
  const w = alone()
  go(w, 0.6, run())
  const before = pace(w)
  step(w, run({ crouch: true }))
  assert.ok(w.player.slide > 0)
  go(w, 0.12, run({ crouch: true }))
  assert.ok(pace(w) > before * 1.15 && pace(w) < before * 1.3)
  assert.equal(w.player.crouch, 1)
  assert.equal(w.player.low, 1)
  const seconds = 0.12 + until(w, run({ crouch: true }), () => w.player.slide <= 0) * STEP
  assert.ok(seconds > 0.65 && seconds < 0.95, `${seconds}`)
  go(w, 0.5, run({ crouch: true }))
  assert.equal(w.player.crouch, 0)
  assert.ok(pace(w) > RUN * 0.95)
})

test('without the run key it ends in a crouch', () => {
  const w = slid()
  go(w, 1.2, { ...idle(), forward: 1, crouch: true })
  assert.equal(w.player.slide, 0)
  assert.equal(w.player.crouch, 1)
  assert.equal(w.player.low, 0)
})

test('standing or walking, crouch stays a crouch', () => {
  for (const forward of [0, 1]) {
    const w = alone()
    go(w, 0.5, { ...idle(), forward })
    go(w, 0.4, { ...idle(), forward, crouch: true })
    assert.equal(w.player.slide, 0)
    assert.equal(w.player.crouch, 1)
    assert.ok(pace(w) < 2.4)
  }
})

test('pressed just before the run is fast enough, or in the air, it slides as soon as it can', () => {
  const w = alone()
  go(w, 0.4, run({ crouch: true }))
  assert.ok(w.player.slide > 0)
  const v = alone()
  go(v, 0.6, run())
  step(v, run({ jump: true }))
  go(v, 0.3, run({ crouch: true }))
  assert.equal(v.player.slide, 0)
  assert.equal(v.player.grounded, false)
  go(v, 0.6, run({ crouch: true }))
  assert.ok(v.player.slide > 0)
})

test('a jump leaves the slide and keeps the speed', () => {
  const w = slid(undefined, 0.12)
  const before = pace(w)
  step(w, run({ jump: true }))
  assert.equal(w.player.grounded, false)
  go(w, 0.4, run())
  assert.equal(w.player.grounded, false)
  assert.ok(pace(w) > before * 0.85 && pace(w) > RUN)
  assert.ok(w.player.sprint < 0.5)
  go(w, 0.5, run())
  assert.equal(w.player.slide, 0)
  assert.equal(w.player.crouch, 0)
})

test('crouch again stands up at once', () => {
  const w = slid()
  step(w, run())
  assert.equal(w.player.slide, 0)
  go(w, 0.2, run())
  assert.ok(w.player.crouch === 0 && w.player.low === 0)
  assert.ok(pace(w) > 5)
})

test('aiming and firing go on during the slide', () => {
  const w = slid(undefined, 0.15)
  const shots = go(w, 0.4, { ...idle(), forward: 1, crouch: true, aim: true, fire: true }).filter(
    (e) => e.type === 'shot',
  )
  assert.ok(w.player.slide > 0)
  assert.ok(w.player.aim > 0.9)
  assert.ok(shots.length >= 3)
})

test('no way to chain slides beats running by more than a hundredth', () => {
  const far = (c: (t: number, w: World) => Controls): number => {
    const w = alone()
    go(w, 1, run())
    let sum = 0
    for (let i = 0; i < 24 / STEP; i++) {
      w.player.pos = [...LANE]
      step(w, c(i * STEP, w))
      sum += flat(w.player.pos, LANE)
    }
    return sum / 24
  }
  const plain = far(() => run())
  let best = 0
  for (const every of [0.4, 0.8, 1.2, 1.6, 2, 2.6, 3.2, 4, 5.33, 8])
    for (const held of [0.05, 0.12, 0.25, 0.4, 0.9])
      for (const jump of [false, true]) {
        if (held >= every) continue
        const got = far((t) => {
          const u = t % every
          const out = u >= held
          return run({ crouch: !out, jump: jump && out && u - held < STEP })
        })
        best = Math.max(best, got)
      }
  assert.ok(best <= plain * 1.01, `${best} ${plain}`)
})

test('a slide soon after another gets less push', () => {
  const w = slid(undefined, 0.3)
  go(w, 0.5, run())
  const before = pace(w)
  step(w, run({ crouch: true }))
  assert.ok(w.player.slide > 0)
  assert.ok(pace(w) < before * 1.04)
  assert.ok(pace(w) < RUN * SLIDE.push * 0.9)
})

test('a wall ends it and the body stays outside', () => {
  const w = alone([0, 0, 8])
  go(w, 0.45, run())
  go(w, 0.5, { ...idle(), forward: 1, crouch: true })
  assert.equal(w.player.slide, 0)
  assert.ok(w.player.pos[2] >= 3.34)
})

test('over an edge the body falls on with its speed', () => {
  const w = alone([-1, 3, 2.4])
  go(w, 0.45, { ...run(), yaw: 0 })
  assert.ok(w.player.pos[1] > 2.9)
  go(w, 0.25, run({ crouch: true }))
  until(w, run({ crouch: true }), () => !w.player.grounded)
  const before = pace(w)
  go(w, 0.2, run({ crouch: true }))
  assert.equal(w.player.grounded, false)
  assert.ok(pace(w) > before * 0.9)
  go(w, 1, run({ crouch: true }))
  assert.equal(w.player.pos[1], 0)
})

test('it steers a little and only a little', () => {
  const w = slid(undefined, 0.05)
  go(w, 0.5, { ...idle(-Math.PI / 2), forward: 1, crouch: true })
  go(w, 0, idle())
  const way = Math.atan2(w.player.vel[0], -w.player.vel[2])
  assert.ok(way >= 0 && way < 0.5, `${way}`)
  const v = slid(undefined, 0.05)
  go(v, 0.5, run({ crouch: true, right: 1 }))
  const aside = Math.atan2(v.player.vel[0], -v.player.vel[2])
  assert.ok(aside > 0.25 && aside < 0.5, `${aside}`)
})

test('a slowed slide covers the same way in more time', () => {
  const ways = [0, 1].map((slow) => {
    const w = alone()
    go(w, 0.6, run())
    w.slow = slow
    w.slowing = slow > 0
    w.charge = 1
    const from: Vec3 = [...w.player.pos]
    step(w, run({ crouch: true }))
    const steps = until(w, run({ crouch: true }), () => w.player.slide <= 0)
    return [flat(w.player.pos, from), steps]
  })
  assert.ok(Math.abs(ways[0][0] - ways[1][0]) < 0.3)
  assert.ok(ways[1][1] > ways[0][1] * 1.3)
})

test('the hit zones lie as low as the body', () => {
  const w = slid(undefined, 0.3)
  const p = w.player
  assert.ok(eyeOf(p)[1] < 1)
  assert.ok(partAt(p, 'head')[1] < 1)
  const over: Vec3 = [p.pos[0], 1.2, p.pos[2] - 6]
  assert.equal(rayBody(p, over, [0, 0, 1], 20), null)
  const shin: Vec3 = [p.pos[0] - 3, 0.24, p.pos[2] - 0.45]
  assert.equal(rayBody(p, shin, [1, 0, 0], 20)?.part, 'leg')
})

test('the same orders from a kept state give the same slide', () => {
  const w = slid(undefined, 0.1)
  const kept = keep(w, w.player)
  const keys = (t: number): Controls => run({ crouch: t < 0.25 || t > 0.6, jump: t > 0.3 && t < 0.32 })
  go(w, 1.2, keys)
  const after = keep(w, w.player)
  adopt(w, w.player, kept)
  assert.ok(differs(keep(w, w.player), after))
  go(w, 1.2, keys)
  assert.equal(differs(keep(w, w.player), after), false)
})

test('the crouch key slides every time it is pressed on the run, also on another key', () => {
  const w = alone()
  const input = createInput()
  let slides = 0
  let was = 0
  const live = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      step(w, orders(input, w.player))
      if (w.player.slide > 0 && was <= 0) slides++
      was = w.player.slide
      w.player.pos = [...LANE]
    }
  }
  const tap = (code: string): void => {
    input.press(code)
    input.release(code)
  }
  input.press('KeyW')
  input.press('ShiftLeft')
  live(0.6)
  for (let i = 1; i <= 3; i++) {
    tap('KeyC')
    live(1.6)
    assert.equal(slides, i)
    assert.equal(w.player.crouch, 0)
  }
  tap('KeyC')
  live(0.2)
  tap('KeyC')
  live(0.3)
  assert.equal(w.player.slide, 0)
  assert.equal(w.player.crouch, 0)
  tap('KeyC')
  live(0.1)
  assert.equal(slides, 5)
  input.release('ShiftLeft')
  live(1.5)
  assert.equal(w.player.crouch, 1)
  tap('KeyC')
  live(0.4)
  assert.equal(w.player.crouch, 0)
  assert.equal(slides, 5)
})

test('a late shot meets the body as low as the shooter saw it', () => {
  const w = alone()
  const p = w.player
  w.tick = 40
  p.low = 0
  remember(w)
  w.tick = 41
  p.low = 1
  remember(w)
  assert.equal(asSeen(w, p, 1).low, 0)
  assert.equal(asSeen(w, p, 0.5).low, 0.5)
  assert.equal(asSeen(w, p, 0).low, 1)
})

test('the scrape is heard once, also from a slide that comes near', () => {
  const w = slid()
  const heard: string[] = []
  const skids = createSkids({}, (c) => {
    if (c.type === 'skid') heard.push(c.on ? 'on' : 'off')
  })
  const p = w.player
  w.player = { ...p, id: -7 }
  skids.step(w, STEP, [p.pos[0], 1, p.pos[2] - 50])
  assert.deepEqual(heard, [])
  skids.step(w, STEP, [p.pos[0], 1, p.pos[2] - 5])
  skids.step(w, STEP, [p.pos[0], 1, p.pos[2] - 5])
  assert.deepEqual(heard, ['on'])
  p.low = 0
  skids.step(w, STEP, [p.pos[0], 1, p.pos[2] - 5])
  assert.deepEqual(heard, ['on', 'off'])
})

test('a big body slides with big hit zones', () => {
  const p = slid().player
  p.low = 1
  const above = (kind: typeof p.kind): number => partAt({ ...p, kind }, 'head')[1] - p.pos[1]
  assert.ok(above('warden') > above('rifleman') * 1.2)
})

test('the open ground is wet in the rain and a room is dry', () => {
  const w = slid()
  const heard: boolean[] = []
  const skids = createSkids({}, (c) => {
    if (c.type === 'skid' && c.on) heard.push(c.wet)
  })
  skids.step(w, STEP, w.player.pos)
  skids.clear()
  const [x, , z] = w.player.pos
  const room: Level = { ...yard(), rooms: [{ name: 'hall', min: [x - 4, -1, z - 4], max: [x + 4, 4, z + 4] }] }
  skids.step({ ...w, level: room }, STEP, w.player.pos)
  assert.deepEqual(heard, [true, false])
})

test('no step is heard while the body is still down', () => {
  const heard = (low: number): boolean => {
    const w = slid()
    Object.assign(w.player, { slide: 0, low, stride: 5, grounded: true })
    return step(w, { ...idle(), crouch: true, forward: 1 }).some((e) => e.type === 'step' && e.id === w.player.id)
  }
  assert.equal(heard(0.8), false)
  assert.equal(heard(0), true)
})

test('crouch stays down when the run has just ended', () => {
  const down = (forward: number): boolean => {
    const w = slid()
    Object.assign(w.player, { slide: 0, sprint: 0.9, ducked: true, grounded: true })
    let up = false
    const input = {
      read: () => ({ ...idle(), sprint: true, crouch: true, forward }),
      lower: () => undefined,
      rise: () => {
        up = true
      },
    }
    orders(input, w.player)
    return !up
  }
  assert.equal(down(0), true)
  assert.equal(down(1), false)
})
