import assert from 'node:assert/strict'
import test from 'node:test'
import { createVisitor, createWeather, loadGround } from '../tools/net-rig.ts'
import { createHost } from '../src/net/host.ts'
import type { Seat } from '../src/net/host.ts'
import { readOutfit, readText } from '../src/net/messages.ts'
import { createMirror } from '../src/net/mirror.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createArena, enter } from '../src/sim/arena.ts'
import type { Outfit } from '../src/sim/fittings.ts'
import { needOf } from '../src/sim/ladder.ts'
import { LOADOUT, specOf, WEAPONS } from '../src/sim/weapons.ts'

const ground = loadGround()
const nobody = (): void => undefined
const sent = (outfit: Outfit | undefined): Outfit => readOutfit(JSON.parse(JSON.stringify(outfit ?? null)))

test('a person carries what their level allows, and the page counts with the same numbers', () => {
  const weather = createWeather({ rtt: 0.08, jitter: 0.01, loss: 0 })
  const host = createHost(ground, 4)
  const outfit: Outfit = {
    carbine: { optic: 'meridian', grip: 'crowngrip', magazine: 'mainspring', muzzle: 'hush' },
    sniper: { optic: 'observatory' },
  }
  const seat = host.enter('Ana', 3, nobody, { points: needOf(8), outfit })
  assert.deepEqual(seat.actor.outfit, {
    carbine: { optic: 'meridian', grip: 'crowngrip', magazine: 'mainspring' },
  })
  const ana = createVisitor(host, weather, 3, seat)
  ana.mirror.wear(sent(seat.actor.outfit))
  const { player } = ana.mirror.world
  for (const arm of LOADOUT) assert.deepEqual(specOf(player, arm), specOf(seat.actor, arm))
  assert.equal(specOf(player, 'carbine').mag, 45)
  assert.equal(specOf(player, 'sniper').zoom, WEAPONS.sniper.zoom)
  let most = 0
  for (let i = 0; i < 60 * 25; i++) {
    weather.pass()
    host.step()
    ana.step()
    most = Math.max(most, player.guns.find((g) => g.id === 'carbine')?.ammo ?? 0)
  }
  assert.ok(most > WEAPONS.carbine.mag, `${most} rounds in the long magazine`)
  assert.ok(ana.mirror.mended < 12, `${ana.mirror.mended} corrections`)
})

test('a change waits until the hands are free, and a new level brings what was asked for', () => {
  const told: Seat[] = []
  const host = createHost(ground, 4, (seat) => void told.push(seat))
  const seat = host.enter('Ana', 1, nobody)
  const { actor } = seat
  const calm = (): void =>
    void Object.assign(actor, { health: 1, trigger: false, reload: -1, cycle: -1, cool: 0, aim: 0 })
  seat.wish = { carbine: { optic: 'meridian' } }
  calm()
  host.step()
  assert.deepEqual(actor.outfit, {})
  seat.points = needOf(2)
  Object.assign(actor, { reload: 0.1, health: 1 })
  host.step()
  assert.deepEqual(actor.outfit, {})
  calm()
  host.step()
  assert.deepEqual(actor.outfit, { carbine: { optic: 'meridian' } })
  calm()
  host.step()
  assert.deepEqual(told, [seat])
  seat.wish = {}
  Object.assign(actor, { alive: false, reload: 0.1 })
  host.step()
  assert.deepEqual(actor.outfit, {})
  assert.equal(specOf(actor, 'carbine'), WEAPONS.carbine)
})

test('without a word about parts everybody carries the plain weapons', () => {
  const { actor } = createHost(ground, 4).enter('Ana', 1, nobody, { points: needOf(12) })
  const { player } = createMirror(ground, () => 0, nobody).world
  for (const arm of LOADOUT) {
    assert.equal(specOf(actor, arm), WEAPONS[arm])
    assert.equal(specOf(player, arm), WEAPONS[arm])
  }
})

test('a match that answers nothing after a cut leaves the plain weapons', () => {
  const mirror = createMirror(ground, () => 0, nobody)
  mirror.wear({ carbine: { magazine: 'mainspring' } })
  assert.equal(specOf(mirror.world.player, 'carbine').mag, 45)
  mirror.restart()
  assert.equal(specOf(mirror.world.player, 'carbine'), WEAPONS.carbine)
})

test('an answer that comes while the page reloads does not break the reload off', () => {
  const mirror = createMirror(ground, () => 0, nobody)
  const { player } = mirror.world
  player.reload = 0.4
  mirror.wear({ carbine: { optic: 'meridian' } })
  assert.equal(player.reload, 0.4)
  assert.deepEqual(player.outfit, { carbine: { optic: 'meridian' } })
})

test('only parts that exist and fit are read', () => {
  const made: unknown = JSON.parse(
    '{"carbine":{"optic":"observatory","muzzle":"brake","grip":7,"junk":"hush"},"pistol":"second","sniper":[],"rocket":{"optic":"meridian"},"__proto__":{"optic":"meridian"}}',
  )
  assert.deepEqual(readOutfit(made), { carbine: { muzzle: 'brake' } })
  for (const bad of [null, 5, 'x', [], [{}], undefined]) assert.deepEqual(readOutfit(bad), {})
  assert.deepEqual(readText(JSON.stringify({ t: 'wear', outfit: { pistol: { optic: 'second' } } })), {
    t: 'wear',
    outfit: { pistol: { optic: 'second' } },
  })
  assert.deepEqual(readText('{"t":"wear"}'), { t: 'wear', outfit: {} })
})

test('a silenced shot is heard as one, and a page that does not know it still sees a carbine', () => {
  const w = createArena(ground, 2)
  const ana = enter(w, 'Ana', 9)
  const heard = (quiet: boolean): unknown => {
    const shot = { type: 'shot', id: ana.id, weapon: 'carbine', bullet: 7, at: ana.pos, dir: [0, 0, 1] } as const
    const event = { ...shot, dir: [...shot.dir] as [number, number, number], ...(quiet && { quiet }) }
    const [news] =
      readSnapshot(writeSnapshot(w, writeScene(w, [{ tick: w.tick, event }]), ana, 0, []))?.scene.news ?? []
    return news.event.type === 'shot' && [news.event.weapon, news.event.quiet]
  }
  assert.deepEqual(heard(true), ['carbine', true])
  assert.deepEqual(heard(false), ['carbine', undefined])
})
