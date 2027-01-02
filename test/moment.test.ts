import assert from 'node:assert/strict'
import test from 'node:test'
import { beats, createJudge, worthOf } from '../src/moment/judge.ts'
import type { Chain, Deed } from '../src/moment/judge.ts'
import { planOf } from '../src/moment/pace.ts'
import { createReel, RATE, ROOM } from '../src/moment/reel.ts'
import { CHAIN, PACE, TAPE, TIMES } from '../src/moment/script.ts'
import { detailFor, wordsFor } from '../src/moment/words.ts'
import type { Entry } from '../src/net/messages.ts'
import { onlooker } from '../src/net/onlooker.ts'
import { createHost } from '../src/net/host.ts'
import { readSnapshot } from '../src/net/scene.ts'
import type { Fighter, Scene } from '../src/net/scene.ts'
import { BOARD } from '../src/sim/arena.ts'
import type { Kill } from '../src/sim/types.ts'
import { loadGround } from '../tools/net-rig.ts'

const ground = loadGround()
const BUDGET = TIMES.over - TIMES.alone - TIMES.leave

const killed = (by: number, victim: number, more: Partial<Kill> = {}): Kill => ({
  by,
  victim,
  byName: '',
  victimName: '',
  byTeam: 1,
  victimTeam: 1,
  cause: 'carbine',
  head: false,
  distance: 12,
  glass: false,
  slowed: false,
  ...more,
})

const deed = (seconds: number, kill: Partial<Kill> = {}, more: Partial<Deed> = {}): Deed => ({
  tick: 1000 + seconds * RATE,
  kill: killed(1, 2, kill),
  person: false,
  stop: false,
  ended: 0,
  ...more,
})

const fighter = (id: number, more: Partial<Fighter> = {}): Fighter => ({
  id,
  life: 1,
  alive: true,
  human: false,
  away: false,
  sharp: false,
  grounded: true,
  sprint: false,
  shield: false,
  pos: [id, 0, 0],
  vel: [0, 0, 0],
  yaw: 0,
  pitch: 0,
  crouch: 0,
  low: 0,
  aim: 0,
  slow: 0,
  reload: -1,
  weapon: 'carbine',
  strike: -1,
  blow: 'slash',
  ...more,
})

const scene = (tick: number, kills: readonly Kill[], more: Partial<Scene> = {}): Scene => ({
  tick,
  round: 1,
  over: false,
  since: tick / RATE,
  panes: [],
  hazards: [],
  fighters: [fighter(1, { human: true }), fighter(2), fighter(3), fighter(4, { human: true })],
  news: kills.map((kill) => ({ tick, event: { type: 'kill', kill } })),
  ...more,
})

const entry = (id: number, name: string): Entry => ({
  id,
  name,
  human: true,
  away: false,
  kills: 0,
  deaths: 0,
  points: 0,
  level: 1,
  look: null,
})

test('kills close together are worth more than anything else about them', () => {
  const quick = worthOf([deed(0), deed(0.5)])
  const slow = worthOf([deed(0), deed(3.5)])
  assert.ok(quick > slow * 1.5, `${quick} against ${slow}`)
  const three = worthOf([deed(0), deed(1), deed(2)])
  const fancy = worthOf([deed(0, { head: true, distance: 70 }), deed(2, { head: true, distance: 70 })])
  assert.ok(three > fancy, `${three} against ${fancy}`)
  assert.ok(worthOf([deed(0), deed(1), deed(2), deed(3)]) > three * 1.4)
})

test('a head, a long way, the knife, a Full Stop, a streak and a person each count for something', () => {
  const plain = worthOf([deed(0), deed(1)])
  for (const [what, better] of Object.entries({
    head: deed(1, { head: true }),
    far: deed(1, { distance: 60 }),
    knife: deed(1, { cause: 'knife' }),
    stop: deed(1, {}, { stop: true }),
    streak: deed(1, {}, { ended: 6 }),
    person: deed(1, {}, { person: true }),
  }))
    assert.ok(worthOf([deed(0), better]) > plain, what)
  const blade = worthOf([deed(0), deed(1, { cause: 'knife' })])
  assert.ok(worthOf([deed(0), deed(1, { cause: 'knife', behind: true })]) > blade)
})

test('a person beats a bot, whatever the bot did', () => {
  const chain = (human: boolean, points: number): Chain => ({ by: 1, human, born: 0, deeds: [], points })
  assert.ok(beats(chain(true, 10), chain(false, 900)))
  assert.ok(!beats(chain(false, 900), chain(true, 10)))
  assert.ok(beats(chain(true, 11), chain(true, 10)))
  assert.ok(!beats(chain(true, 10), chain(true, 10)))
  assert.ok(beats(chain(false, 1), null))
})

test('a chain needs two kills within four seconds and holds no more than six', () => {
  const judge = createJudge()
  assert.equal(judge.see(scene(100, [killed(1, 2)])), null)
  assert.equal(judge.see(scene(100 + CHAIN.gap * RATE + 2, [killed(1, 3)])), null, 'too far apart')
  const two = judge.see(scene(460, [killed(1, 2)]))
  assert.equal(two?.deeds.length, 2)
  let last = two
  for (let t = 560; t < 1400; t += 100) last = judge.see(scene(t, [killed(1, 2)])) ?? last
  const span = (last?.deeds.at(-1)?.tick ?? 0) - (last?.deeds[0].tick ?? 0)
  assert.ok(span <= CHAIN.span * RATE, `${span} steps`)
})

test('a new life, the next round and a kill of oneself begin no chain', () => {
  const judge = createJudge()
  judge.see(scene(100, [killed(1, 2)]))
  const again = [fighter(1, { life: 2 }), fighter(2), fighter(3)]
  assert.equal(judge.see(scene(160, [killed(1, 3)], { fighters: again })), null)
  judge.see(scene(200, [killed(2, 3)]))
  assert.equal(judge.see(scene(220, [killed(2, 1)], { round: 2 })), null)
  assert.equal(judge.see(scene(240, [killed(3, 3), killed(3, 3)], { round: 2 })), null)
  assert.equal(judge.see(scene(250, [killed(2, 3)], { round: 2, over: true, since: 3 })), null)
})

test('ending a streak counts the kills of that life only', () => {
  const judge = createJudge()
  for (let i = 0; i < 6; i++) judge.see(scene(100 + i * 300, [killed(4, 2)]))
  judge.see(scene(1900, [killed(1, 2)]))
  const chain = judge.see(scene(1960, [killed(1, 4)]))
  assert.equal(chain?.deeds[1].ended, 6)
  const down = scene(1970, [], { fighters: [fighter(1, { human: true }), fighter(4, { alive: false, human: true })] })
  judge.see(down)
  judge.see(scene(2000, [killed(1, 2)]))
  assert.equal(judge.see(scene(2020, [killed(1, 4)]))?.deeds.at(-1)?.ended, 0)
})

test('a kill during the own Full Stop is marked, one during a stop of somebody else is not', () => {
  const kills = (by: number): Chain | null => {
    const judge = createJudge()
    const halt = { by, begin: 90, end: 400 }
    judge.see(scene(100, [killed(1, 2)], { halt }))
    return judge.see(scene(150, [killed(1, 3)], { halt }))
  }
  assert.ok(kills(1)?.deeds.every((d) => d.stop))
  assert.ok(kills(4)?.deeds.every((d) => !d.stop))
})

test('the caption says how many in how long and the one thing that stands out', () => {
  assert.equal(wordsFor([deed(0), deed(2), deed(4), deed(6)]), 'FOUR IN SIX SECONDS')
  assert.equal(wordsFor([deed(0), deed(0.4)]), 'TWO IN ONE SECOND')
  assert.equal(wordsFor([deed(0, { cause: 'sniper' }), deed(0, { cause: 'sniper' })]), 'TWO WITH ONE ROUND')
  assert.equal(wordsFor([deed(0, { cause: 'blast' }), deed(0, { cause: 'blast' })]), 'TWO WITH ONE BLAST')
  assert.equal(wordsFor([0, 0, 0].map((t) => deed(t, { cause: 'frag' }))), 'THREE WITH ONE GRENADE')
  assert.equal(detailFor([deed(0), deed(1)]), '')
  assert.equal(detailFor([deed(0, { head: true }), deed(1, { head: true })]), 'ALL HEADSHOTS')
  assert.equal(detailFor([deed(0, { head: true }), deed(1, { head: true }), deed(2)]), 'TWO HEADSHOTS')
  assert.equal(detailFor([deed(0, { cause: 'knife' }), deed(1)]), 'ONE WITH THE KNIFE')
  assert.equal(detailFor([deed(0), deed(1, { distance: 71 })]), 'FROM 71 METRES')
  assert.equal(detailFor([deed(0), deed(1, {}, { ended: 7 })]), 'ENDED A STREAK OF SEVEN')
  assert.equal(detailFor([deed(0, {}, { stop: true }), deed(1, { head: true })]), 'DURING A FULL STOP')
})

test('every chain fits between the result and the next round', () => {
  let roll = 7
  const dice = (): number => (roll = (roll * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 300; i++) {
    const count = 2 + Math.floor(dice() * 6)
    const kills = Array.from({ length: count }, () => 6000 + Math.round(dice() * CHAIN.span * RATE)).sort(
      (a, b) => a - b,
    )
    const last = kills[count - 1]
    const plan = planOf(kills, kills[0] - TAPE.lead * RATE, last + TAPE.after * RATE, BUDGET)
    assert.ok(plan.seconds <= BUDGET + 0.01, `${plan.seconds} s for ${kills.join(' ')}`)
    assert.ok(plan.from <= kills[0] - TAPE.short * RATE, 'the first kill has a lead')
    assert.equal(plan.to, last + TAPE.after * RATE)
    for (let t = plan.from; t < plan.to; t++)
      assert.ok(plan.rate(t) >= PACE.slow - 1e-9 && plan.rate(t) <= PACE.fastest)
    assert.ok(Math.abs(plan.rate(last) - PACE.slow) < 1e-9, 'the last kill is slow')
  }
  assert.ok(BUDGET <= TIMES.most)
  assert.ok(TIMES.over < BOARD)
})

test('a short chain plays at its own speed and only the last kill is slow', () => {
  const plan = planOf([6000, 6060], 5000, 7000, BUDGET)
  assert.equal(plan.from, 6000 - TAPE.lead * RATE)
  assert.equal(plan.rate(plan.from), 1)
  assert.equal(plan.rate(6000), 1)
  assert.ok(Math.abs(plan.rate(6060) - 1 / 3) < 1e-9)
  assert.equal(plan.rate(plan.to), 1)
})

test('the ring keeps twelve seconds and never more than its room', () => {
  const reel = createReel()
  const long = new Uint8Array(300)
  for (let tick = 0; tick < 6000; tick += 2) reel.take(tick, long.fill(tick % 251))
  assert.equal(reel.last - reel.first, TAPE.kept * RATE)
  assert.equal(reel.size, (TAPE.kept * (RATE / 2) + 1) * 300)
  const tape = reel.cut(5601, 5700)
  assert.ok(tape)
  assert.deepEqual([tape.shots[0].tick, tape.shots.at(-1)?.tick], [5600, 5700])
  for (const { tick, bytes } of tape.shots)
    assert.ok(
      bytes.every((b) => b === tick % 251),
      `picture ${tick}`,
    )
  assert.equal(reel.cut(100, 5700), null, 'what is gone is gone')
  assert.equal(reel.cut(5700, 6100), null, 'what has not come is not there')
  for (let tick = 6000; tick < 9000; tick += 2) {
    reel.take(tick, new Uint8Array(1500))
    assert.ok(reel.size <= ROOM)
  }
  assert.equal(ROOM, 196608)
})

test('the ring holds the names of everybody who was there', () => {
  const reel = createReel()
  reel.who([entry(1, 'Ana'), entry(2, 'Bruno')])
  reel.take(0, new Uint8Array(4))
  assert.equal(reel.nameOf(1), 'Ana')
  for (let tick = 2; tick <= 400; tick += 2) reel.take(tick, new Uint8Array(4))
  reel.who([entry(1, 'Ana')])
  assert.equal(reel.nameOf(2), 'Bruno', 'left just now')
  for (let tick = 402; tick <= 1400; tick += 2) reel.take(tick, new Uint8Array(4))
  reel.who([entry(1, 'Ana')])
  assert.equal(reel.nameOf(2), null)
  assert.equal(reel.nameOf(1), 'Ana')
})

test('twelve people at twelve seconds fit into the ring, and the onlooker sees everybody', () => {
  const host = createHost(ground, 4)
  const reel = createReel()
  let count = 0
  const take = (bytes: Uint8Array): void => {
    const whole = readSnapshot(bytes)
    const seen = readSnapshot(onlooker(bytes))
    assert.ok(whole?.self && seen)
    assert.equal(seen.self, null)
    assert.deepEqual(seen.scene, whole.scene)
    reel.take(seen.scene.tick, onlooker(bytes))
    count++
  }
  host.enter('Guest 0', 1, take)
  for (let i = 1; i < 12; i++) host.enter(`Guest ${i}`, i, () => undefined)
  for (let i = 0; i < 20 * RATE; i++) host.step()
  assert.equal(count, 10 * RATE)
  assert.equal(reel.last - reel.first, TAPE.kept * RATE)
  assert.ok(reel.size < ROOM * 0.8, `${reel.size} bytes`)
})
