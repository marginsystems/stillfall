import assert from 'node:assert/strict'
import test from 'node:test'
import { closestFirst } from '../src/game/closest.ts'

test('full pictures come for the weapon in the hand first, then the ground, and for everything else last', () => {
  const order: string[] = []
  closestFirst(['arms/sniper.glb', 'arms/arms.glb'], {
    sharpen: (folder = 'the rest') => void order.push(folder),
    refine: (ground) => void order.push(ground ? 'ground' : 'town'),
  })
  assert.deepEqual(order, [
    'arms/sniper.glb',
    'arms/arms.glb',
    'world/decals',
    'world/leaves',
    'ground',
    'arms/',
    'town',
    'soldiers/',
    'the rest',
  ])
})
