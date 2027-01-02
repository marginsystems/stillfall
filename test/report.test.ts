import assert from 'node:assert/strict'
import test from 'node:test'
import { createVisit } from '../src/game/report.ts'
import type { Vec3 } from '../src/sim/level.ts'
import type { Cause, SimEvent } from '../src/sim/types.ts'

const ME = 3
const at: Vec3 = [0, 0, 0]
const shot = (id: number, weapon: 'sniper' | 'carbine'): SimEvent => ({
  type: 'shot',
  id,
  weapon,
  at,
  dir: at,
  bullet: 1,
})
const hit = (by: number, id = 9): SimEvent => ({
  type: 'hit',
  id,
  by,
  part: 'chest',
  at,
  dir: at,
  damage: 10,
  killed: false,
})
const kill = (by: number, cause: Cause, victim = 9): SimEvent => ({
  type: 'kill',
  kill: {
    by,
    victim,
    byName: 'Ann',
    victimName: 'Bob',
    byTeam: 0,
    victimTeam: 1,
    cause,
    head: false,
    distance: 10,
    glass: false,
    slowed: false,
  },
})
const death = (id: number): SimEvent => ({
  type: 'death',
  id,
  part: 'chest',
  dir: at,
  force: 1,
  filmed: false,
  through: false,
})
const halt = (what: 'called' | 'begun' | 'ended', own: boolean): SimEvent => ({
  type: 'halt',
  what,
  by: 'Ann',
  own,
  at,
  seconds: 3,
})
const pace = (id: number): SimEvent => ({ type: 'step', id, at, surface: 'stone', loud: 1 })

test('a visit counts only what the player did', () => {
  const visit = createVisit()
  for (const e of [
    shot(ME, 'sniper'),
    shot(5, 'sniper'),
    hit(ME),
    hit(5),
    hit(ME, ME),
    kill(ME, 'sniper'),
    kill(5, 'carbine'),
    kill(ME, 'blast', ME),
    death(ME),
    death(5),
    shot(ME, 'carbine'),
    shot(ME, 'carbine'),
    kill(ME, 'blast'),
    halt('called', true),
    halt('begun', true),
    halt('ended', true),
    halt('begun', false),
  ])
    visit.hear(e, ME)
  visit.pass(12.4, 'online', 'sniper')
  visit.pass(3, 'match', 'carbine')
  visit.pass(2, 'title')
  const log = visit.read()
  assert.deepEqual(log.w, { sniper: [12, 1, 1, 1], carbine: [3, 2, 0, 0], blast: [0, 0, 0, 1] })
  assert.deepEqual(log.t, { title: 2, match: 3, online: 12 })
  assert.equal(log.n.deaths, 1)
  assert.equal(log.n.stops, 1)
  assert.ok(!JSON.stringify(log).includes('Ann'), 'a name left the game')
})

test('the first time of a step stays, in seconds of the open page', () => {
  const visit = createVisit()
  visit.beat(9.7)
  visit.mark('ready')
  visit.beat(4)
  visit.hear(pace(ME), ME)
  visit.beat(5)
  visit.hear(pace(ME), ME)
  visit.beat(50000)
  const log = visit.read()
  assert.deepEqual(log.steps, { ready: 9, move: 13 })
  assert.equal(log.s, 48, 'a sleeping computer does not count as play')
})

test('the frame rate is the middle second, not the average', () => {
  const visit = createVisit()
  assert.equal(visit.read().n.fps, undefined)
  const play = (rate: number, seconds: number): void => {
    for (let i = 0; i < rate * seconds; i++) visit.drawn(1.0001 / rate, 0.8)
  }
  play(60, 7)
  play(10, 3)
  assert.equal(visit.read().n.fps, 60)
  assert.equal(visit.read().n.quality, 80)
})

test('points and levels of a visit leave out what the match server already knew', () => {
  const visit = createVisit()
  visit.grow(1, 0)
  visit.grow(2, 150)
  visit.grow(6, 5150, true)
  visit.grow(7, 5400)
  const { level0, level1, points0, points1 } = visit.read().n
  assert.deepEqual([level0, level1, points0, points1], [5, 7, 5000, 5400])
})

test('an early Deploy counts with the seconds until the match, unless it is taken back', () => {
  const visit = createVisit()
  visit.beat(4)
  visit.early(true)
  visit.beat(2)
  visit.early(false)
  visit.beat(1)
  visit.early(true)
  visit.beat(9)
  visit.mark('play')
  visit.beat(60)
  visit.mark('play')
  assert.deepEqual([visit.read().steps, visit.read().n.lead], [{ early: 4, play: 16 }, 9])
  const back = createVisit()
  back.early(true)
  back.early(false)
  back.beat(20)
  back.mark('play')
  assert.equal(back.read().n.lead, undefined)
})

test('parts and the sign-up offer are fixed words and ones', () => {
  const visit = createVisit()
  visit.wear({ carbine: { optic: 'meridian', grip: 'crowngrip' }, sniper: {} })
  visit.offer(false)
  assert.deepEqual(visit.read().p, { carbine: ['meridian', 'crowngrip'], sniper: [] })
  assert.equal(visit.read().n.signup, undefined)
  visit.offer(true)
  assert.equal(visit.read().n.signup, 1)
})
