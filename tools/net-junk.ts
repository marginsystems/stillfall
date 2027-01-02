import { createHost } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import { readKit, readOutfit, readText } from '../src/net/messages.ts'
import { readNews } from '../src/net/news.ts'
import { MOST_ORDERS, readOrders, writeOrders } from '../src/net/orders.ts'
import { readSnapshot } from '../src/net/scene.ts'
import { readTail } from '../src/net/tail.ts'
import { createReader } from '../src/net/wire.ts'
import { FITTINGS, fittingsFor, MOUNTS } from '../src/sim/fittings.ts'
import type { FittingId } from '../src/sim/fittings.ts'
import { idle } from '../src/sim/player.ts'
import { between, pick, rand } from '../src/sim/random.ts'
import type { Seeded } from '../src/sim/random.ts'
import type { Controls } from '../src/sim/types.ts'
import { STEP } from '../src/sim/world.ts'
import { loadGround } from './net-rig.ts'

interface Junk {
  faults: string[]
  orders: number
  pictures: number
  texts: number
  slowest: number
}

const LONGEST = 700
const QUARTER = Math.PI / 2
const TEXTS = [
  '{"t":"welcome","people":4,"friends":true}',
  '{"t":"friends","code":"23456789","of":"Ana","here":["Ana"],"coming":["Ben"],"fill":"anyone"}',
  '{"t":"refused","code":"busy"}',
  '{"t":"who","list":[[3,"Ana",1,4,1,900,6,"diver"],[7,"Marsh",0,2,2,0,1]]}',
  '{"t":"wear","outfit":{"carbine":{"optic":"meridian"}},"rifle":"repeater"}',
  '{"t":"ranking","list":[["Ana",2310,31,12,1]],"mine":null,"of":83}',
  '{"t":"me","points":412,"guest":true}',
]
const ODD: readonly unknown[] = [
  null,
  true,
  -1,
  1e308,
  0.1,
  '',
  'carbine',
  '__proto__',
  'constructor',
  [],
  {},
  'x'.repeat(5000),
  '\u0000\ud800',
]
const FIELDS = ['t', 'list', 'mine', 'of', 'outfit', 'rifle', 'points', 'people', 'code', 'at', 'guest', '__proto__']
const NAMES = [...Object.values(FITTINGS).flatMap((f) => f.fits), ...MOUNTS, ...Object.keys(FITTINGS), ...FIELDS]

const whole = (dice: Seeded, most: number): number => Math.floor(between(dice, 0, most + 1))

function samples(dice: Seeded): { pictures: Uint8Array[]; orders: Uint8Array[] } {
  const pictures: Uint8Array[] = []
  const orders: Uint8Array[] = []
  const host = createHost(loadGround(), 9)
  const seat = host.enter('Ana', 1, (bytes) => pictures.push(bytes))
  for (let i = 0; i < 900; i++) {
    const c: Controls = { ...idle(i / 40, 0), forward: 1, fire: i % 3 > 0, jump: i % 70 === 0, slow: i % 300 === 9 }
    if (i % 2) orders.push(writeOrders(i, host.arena.tick, [c, { ...c, slot: whole(dice, 5) }]))
    if (i % 2) host.obey(seat, orders[orders.length - 1])
    host.step()
  }
  return { pictures, orders }
}

function spoil(dice: Seeded, source: Uint8Array): Uint8Array {
  const way = whole(dice, 4)
  if (way === 0) return source.slice(0, whole(dice, source.length))
  if (way === 1) return Uint8Array.from([...source, ...noise(dice, 40)])
  const out = source.slice()
  for (let n = whole(dice, 6) + 1; n > 0; n--)
    out[whole(dice, out.length - 1)] = pick(dice, [0, 127, 128, 255, whole(dice, 255)])
  return out
}

const noise = (dice: Seeded, most: number): Uint8Array =>
  Uint8Array.from({ length: whole(dice, most) }, () => whole(dice, 255))

function value(dice: Seeded, deep = 0): unknown {
  const way = rand(dice)
  if (deep > 3 || way < 0.5) return pick(dice, ODD)
  const some = Array.from({ length: whole(dice, 5) }, () => value(dice, deep + 1))
  return way < 0.7 ? some : Object.fromEntries(some.map((v) => [pick(dice, NAMES), v]))
}

function text(dice: Seeded): string {
  const way = whole(dice, 3)
  if (way === 0) return JSON.stringify(value(dice))
  const source =
    way === 1
      ? JSON.stringify({ ...(value(dice) as object), t: pick(dice, ['who', 'wear', 'ranking', 'me']) })
      : pick(dice, TEXTS)
  if (way < 3) return source
  const at = whole(dice, source.length)
  return (
    source.slice(0, at) +
    pick(dice, ['', '"', '{', '[', '\u0000', '1e999', 'null', '[[[[[[[['.repeat(900)]) +
    source.slice(at + whole(dice, 9))
  )
}

const finite = (v: unknown): boolean =>
  typeof v === 'number' ? Number.isFinite(v) : !v || typeof v !== 'object' || Object.values(v).every(finite)

export function feedJunk(times: number, seed: number): Junk {
  const dice: Seeded = { seed }
  const out: Junk = { faults: [], orders: 0, pictures: 0, texts: 0, slowest: 0 }
  const { pictures, orders } = samples(dice)
  let now = 0
  const mirror = createMirror(
    loadGround(),
    () => now,
    () => undefined,
  )
  const fault = (what: string): void => void (out.faults.length < 20 && out.faults.push(what))

  function guard<T>(what: string, input: unknown, run: () => T, known?: (e: unknown) => boolean): T | null {
    const begun = performance.now()
    try {
      return run()
    } catch (e) {
      if (!known?.(e)) fault(`${what} threw ${String(e)} for ${String(input).slice(0, 200)}`)
      return null
    } finally {
      out.slowest = Math.max(out.slowest, performance.now() - begun)
    }
  }

  function order(bytes: Uint8Array): void {
    const batch = guard('readOrders', bytes, () => readOrders(bytes))
    if (!batch) return
    out.orders++
    const fine = batch.orders.every(
      (o) =>
        Math.abs(o.pitch) <= QUARTER &&
        Math.abs(o.yaw) <= Math.PI &&
        [o.forward, o.right, o.swap].every((v) => v === -1 || v === 0 || v === 1) &&
        o.slot >= -1 &&
        o.slot <= 5 &&
        o.view >= 0,
    )
    if (!fine || !batch.orders.length || batch.orders.length > MOST_ORDERS || !finite(batch))
      fault(`an impossible order came through: ${String(bytes)}`)
  }

  function picture(bytes: Uint8Array): void {
    const short = (e: unknown): boolean => e instanceof RangeError
    guard('readNews', bytes, () => readNews(createReader(bytes), 100), short)
    guard('readTail', bytes, () => readTail(createReader(bytes), 100), short)
    const got = guard('readSnapshot', bytes, () => readSnapshot(bytes))
    if (got) out.pictures++
    if (got && !finite(got)) fault(`a number that is none came through: ${String(bytes)}`)
    guard('the page', bytes, () => {
      now += STEP
      mirror.take(bytes)
      mirror.step(idle())
    })
  }

  function words(line: string): void {
    out.texts++
    guard('readText', line, () => readText(line))
    const v = value(dice)
    const kit = guard('readKit', JSON.stringify(v), () => readKit({ outfit: v, rifle: pick(dice, ODD) }))
    const fitted = guard('readOutfit', JSON.stringify(v), () => readOutfit(v))
    for (const [arm, fit] of Object.entries({ ...kit?.outfit, ...fitted }))
      for (const mount of MOUNTS) {
        const id: FittingId | undefined = fit[mount]
        if (id && !fittingsFor(arm as Parameters<typeof fittingsFor>[0], mount).includes(id))
          fault(`${arm} got a ${id}`)
      }
  }

  for (let i = 0; i < times; i++) {
    const random = noise(dice, LONGEST)
    if (random.length) random[0] = pick(dice, [1, 2, 3, random[0]])
    order(rand(dice) < 0.3 ? random : spoil(dice, pick(dice, orders)))
    picture(rand(dice) < 0.3 ? random : spoil(dice, pick(dice, pictures)))
    words(text(dice))
  }
  return out
}
