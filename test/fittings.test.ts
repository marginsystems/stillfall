import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FITTINGS, MOUNTS, fitted, fittingsFor, permitted, RIFLES } from '../src/sim/fittings.ts'
import type { FittingId, Mount, Outfit } from '../src/sim/fittings.ts'
import { LOADOUT, WEAPONS } from '../src/sim/weapons.ts'

const ids = Object.keys(FITTINGS) as FittingId[]

test('every fitting goes on a weapon somebody can carry, and is earned after the first level', () => {
  for (const id of ids) {
    const f = FITTINGS[id]
    assert.ok(f.fits.length > 0, id)
    assert.ok(
      f.fits.every((arm) => LOADOUT.includes(arm) || arm in RIFLES),
      id,
    )
    assert.ok(Number.isInteger(f.level) && f.level > 1, id)
  }
})

test('a scope is within reach before the offline levels end', () => {
  const optics = ids.filter((id) => FITTINGS[id].mount === 'optic' && FITTINGS[id].level <= 3)
  assert.ok(optics.some((id) => FITTINGS[id].fits.includes('carbine')))
  assert.ok(optics.some((id) => FITTINGS[id].fits.includes('pistol')))
})

test('a bare weapon keeps its numbers, and fitting one never changes the table', () => {
  const before = structuredClone(WEAPONS)
  for (const arm of LOADOUT) assert.deepEqual(fitted(arm, undefined), WEAPONS[arm])
  const full = fitted('carbine', { optic: 'regulator', muzzle: 'brake', grip: 'crowngrip', magazine: 'mainspring' })
  assert.equal(full.mag, 45)
  assert.equal(full.zoom, 1.6)
  assert.ok(Math.abs(full.climb - WEAPONS.carbine.climb * 0.85 * 0.72) < 1e-12)
  assert.deepEqual(WEAPONS, before)
})

test('the choices for a mount come in the order they are earned', () => {
  assert.deepEqual(fittingsFor('carbine', 'optic'), ['meridian', 'openheart', 'regulator'])
  assert.deepEqual(fittingsFor('tools', 'optic'), [])
  const full = (mount: Mount): boolean => fittingsFor('carbine', mount).length > 0
  assert.ok(MOUNTS.every(full))
  for (const mount of MOUNTS) for (const id of fittingsFor('carbine', mount)) assert.equal(FITTINGS[id].mount, mount)
})

test('a server keeps only what the level allows, on the right weapon and mount', () => {
  const wanted: Outfit = {
    carbine: { optic: 'meridian', muzzle: 'hush', grip: 'brake' },
    pistol: { optic: 'meridian' },
    sniper: { optic: 'observatory' },
  }
  assert.deepEqual(permitted(wanted, 1), {})
  assert.deepEqual(permitted(wanted, 5), { carbine: { optic: 'meridian' } })
  assert.deepEqual(permitted(wanted, 10), {
    carbine: { optic: 'meridian', muzzle: 'hush' },
    sniper: { optic: 'observatory' },
  })
  const made = JSON.parse('{"carbine":{"optic":"constructor","grip":7},"toString":{"optic":"meridian"}}') as Outfit
  assert.deepEqual(permitted(made, 99), {})
})

test('no part only gives: each costs something on the same weapon', () => {
  const better = (key: string): boolean => ['damage', 'mag', 'reserve', 'move', 'reach'].includes(key)
  for (const id of ids) {
    const { by = {}, fits, zoom } = FITTINGS[id]
    if (!fits.includes('carbine')) continue
    const costs = Object.entries(by).filter(([key, k]) => (better(key) ? k < 1 : k > 1))
    const gives = Object.entries(by).filter(([key, k]) => (better(key) ? k > 1 : k < 1))
    assert.ok(costs.length > 0 && (gives.length > 0 || zoom), id)
  }
})
