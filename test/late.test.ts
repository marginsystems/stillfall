import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrders } from '../src/game/carry.ts'
import { createLate } from '../src/game/late.ts'
import type { Asked, Late, Piece } from '../src/game/late.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, Controls } from '../src/sim/types.ts'
import { KNIFE, WEAPONS } from '../src/sim/weapons.ts'
import { createWorld, deploy, prepare } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

interface Delivery {
  piece: Piece
  asked: number
  built: number
  arrive: () => void
  fail: () => void
}

const breath = (): Promise<void> => new Promise((go) => setImmediate(go))

function delivery(name: string, arms: Asked[], spare = false): Delivery {
  const d: Delivery = {
    asked: 0,
    built: 0,
    arrive: () => undefined,
    fail: () => undefined,
    piece: {
      name,
      folder: `${name}/`,
      arms,
      spare,
      fetch: () =>
        new Promise<void>((go, stop) => {
          d.asked++
          d.arrive = go
          d.fail = () => stop(Error('The line is down'))
        }),
      build() {
        d.built++
        return Promise.resolve({ roots: [] })
      },
    },
  }
  return d
}

interface Timer {
  waits: { ms: number; go: () => void }[]
  again: readonly number[]
  wait(ms: number): Promise<void>
}

function timer(again: readonly number[] = []): Timer {
  const waits: Timer['waits'] = []
  return { waits, again, wait: (ms) => new Promise((go) => waits.push({ ms, go })) }
}

interface Hands {
  player: Actor
  asked: Asked[]
  press: (c?: Partial<Controls>) => Controls
}

const ground = prepare(yard())
const RIFLE = 1
const PISTOL = 2

function hands(late: Late): Hands {
  const world = createWorld(ground, 3, { allies: 0, foes: 1 })
  deploy(world)
  const { player } = world
  player.slot = 0
  const asked: Asked[] = []
  const want = (id: Asked): void => {
    asked.push(id)
    late.want(id)
  }
  const orders = createOrders({ has: (id) => late.has(id), want })
  return {
    player,
    asked,
    press(c = {}) {
      const order = orders({ read: () => ({ ...idle(), ...c }), lower: () => undefined, rise: () => undefined }, player)
      if (order.slot >= 0) player.slot = order.slot
      return order
    },
  }
}

const quiet = async (work: () => Promise<void>): Promise<void> => {
  const { warn } = console
  console.warn = () => undefined
  try {
    await work()
  } finally {
    console.warn = warn
  }
}

test('a weapon that arrives late comes into the hand when it is there, after one press', async () => {
  const rifle = delivery('rifle', ['carbine'])
  const late = createLate([rifle.piece], () => undefined, timer())
  const { player, asked, press } = hands(late)
  late.begin()
  await breath()
  assert.equal(press({ slot: RIFLE }).slot, -1)
  assert.equal(press().slot, -1)
  assert.equal(player.slot, 0)
  assert.deepEqual(asked, ['carbine'])
  rifle.arrive()
  await breath()
  assert.equal(press().slot, RIFLE)
  assert.equal(press().slot, -1)
  assert.equal(rifle.asked, 1)
})

test('another press while a weapon is on its way changes the wish, and the wheel goes on from it', async () => {
  const rifle = delivery('rifle', ['carbine'])
  const pistol = delivery('pistol', ['pistol'])
  const late = createLate([rifle.piece, pistol.piece], () => undefined, timer())
  const { player, press } = hands(late)
  late.begin()
  await breath()
  press({ swap: 1 })
  press({ swap: 1 })
  pistol.arrive()
  await breath()
  press()
  assert.equal(player.slot, PISTOL)
  press({ slot: RIFLE })
  press({ slot: 0 })
  rifle.arrive()
  await breath()
  press()
  assert.equal(player.slot, 0)
})

test('a death forgets the wish', async () => {
  const rifle = delivery('rifle', ['carbine'])
  const late = createLate([rifle.piece], () => undefined, timer())
  const { player, press } = hands(late)
  late.begin()
  await breath()
  press({ slot: RIFLE })
  player.alive = false
  press()
  player.alive = true
  rifle.arrive()
  await breath()
  assert.equal(press().slot, -1)
})

test('a quick strike waits for its knife and nothing else does', async () => {
  const tools = delivery('tools', ['saw', 'tools', 'knife'])
  const late = createLate([tools.piece], () => undefined, timer())
  const { asked, press } = hands(late)
  late.begin()
  await breath()
  assert.deepEqual([press({ melee: true }).melee, press({ fire: true }).fire], [false, true])
  assert.deepEqual(asked, ['knife'])
  tools.arrive()
  await breath()
  assert.equal(press({ melee: true }).melee, true)
  assert.equal(press({ slot: KNIFE }).slot, KNIFE)
})

test('a grenade stays in its pouch until it is there, and one line says so', async () => {
  const tools = delivery('tools', ['saw', 'tools', 'knife', 'lob'])
  const late = createLate([tools.piece], () => undefined, timer())
  const { player, asked, press } = hands(late)
  late.begin()
  await breath()
  assert.ok(player.pouch)
  assert.deepEqual([press({ lob: 'frag' }).lob, press({ lob: 'frag' }).lob, press({}).lob ?? null], [null, null, null])
  assert.deepEqual(asked, ['lob'])
  tools.arrive()
  await breath()
  assert.equal(press({ lob: 'frag' }).lob, 'frag')
})

test('a weapon that never arrives leaves the one in hand, and a later press asks again', () =>
  quiet(async () => {
    const rifle = delivery('rifle', ['carbine'])
    const pistol = delivery('pistol', ['pistol'])
    const time = timer([1000, 3000])
    const late = createLate([rifle.piece, pistol.piece], () => undefined, time)
    const { player, press } = hands(late)
    late.begin()
    for (const wait of time.again) {
      await breath()
      rifle.fail()
      await breath()
      assert.equal(time.waits.at(-1)?.ms, wait)
      time.waits.at(-1)?.go()
    }
    await breath()
    rifle.fail()
    pistol.arrive()
    await breath()
    assert.equal(late.done, true)
    assert.equal(rifle.asked, 3)
    press({ slot: RIFLE })
    assert.equal(player.slot, 0)
    await breath()
    assert.equal(rifle.asked, 4)
    press({ slot: PISTOL })
    assert.equal(player.slot, PISTOL)
    assert.ok(WEAPONS[player.guns[player.slot].id].name)
  }))

test('a press on Deploy before everything is there waits for what is nearly here, but not for long', async () => {
  const rifle = delivery('rifle', ['carbine'])
  const time = timer()
  const late = createLate([rifle.piece], () => undefined, time)
  const began: string[] = []
  const deploy = async (name: string): Promise<void> => {
    await late.settle(2000)
    began.push(name)
  }
  late.begin()
  await breath()
  assert.equal(late.done, false)
  void deploy('slow line')
  await breath()
  assert.deepEqual(began, [])
  assert.equal(time.waits[0].ms, 2000)
  time.waits[0].go()
  await breath()
  assert.deepEqual(began, ['slow line'])
  void deploy('nearly here')
  await breath()
  rifle.arrive()
  await breath()
  assert.deepEqual(began, ['slow line', 'nearly here'])
  assert.equal(late.done, true)
})

test('nothing is built while the first frame is made, and what comes later is drawn out of sight first', async () => {
  const early = delivery('early', ['carbine'])
  const slow = delivery('slow', ['pistol'])
  const shown: string[] = []
  const late = createLate([early.piece, slow.piece], ({ name }) => shown.push(name), timer())
  late.begin()
  await breath()
  early.arrive()
  await breath()
  assert.deepEqual(shown, ['early'])
  await late.close()
  slow.arrive()
  await breath()
  assert.equal(slow.built, 0)
  const introduced: (() => void)[] = []
  late.open(() => new Promise((go) => introduced.push(go)))
  await breath()
  assert.equal(slow.built, 1)
  assert.equal(late.has('pistol'), false)
  introduced[0]()
  await breath()
  assert.equal(introduced.length, 1)
  assert.equal(late.has('pistol'), true)
})

test('the rifle nobody chose is fetched when somebody takes it', async () => {
  const spare = delivery('spare', ['repeater'], true)
  const late = createLate([spare.piece], () => undefined, timer())
  late.begin()
  await breath()
  assert.deepEqual([spare.asked, late.done], [0, true])
  late.want('repeater')
  await breath()
  assert.equal(spare.asked, 1)
  const before = createLate([spare.piece], () => undefined, timer())
  before.want('repeater')
  before.begin()
  await breath()
  assert.equal(spare.asked, 2)
})
