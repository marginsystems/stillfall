import assert from 'node:assert/strict'
import test from 'node:test'
import { createHost } from '../src/net/host.ts'
import { pilot } from '../src/sim/pilot.ts'
import { STEP } from '../src/sim/world.ts'
import { createVisitor, createWeather, loadGround } from '../tools/net-rig.ts'

function race(shape: { rtt: number; jitter: number; loss: number }, seconds: number) {
  const weather = createWeather(shape)
  const host = createHost(loadGround(), 4)
  const runner = createVisitor(host, weather, 3)
  const watcher = createVisitor(host, weather, 4)
  const seen = { mine: 0, host: 0, other: 0, jump: 0, slips: [] as number[] }
  let before = 0
  for (let i = 0; i < seconds / STEP; i++) {
    weather.pass()
    host.step()
    watcher.step()
    const { mirror, flyer, seat } = runner
    const c = { ...pilot(mirror.world, flyer, STEP), forward: 1, right: 0, sprint: true, fire: false, aim: false }
    mirror.step({ ...c, jump: !mirror.world.player.alive && i % 9 === 0, crouch: i % 120 < 50 })
    runner.slips.push(Math.hypot(...(mirror.world.slip ?? [0, 0, 0])))
    const me = mirror.world.player
    if (me.alive && me.slide > 0) seen.mine++
    if (seat.actor.alive && seat.actor.slide > 0) seen.host++
    const twin = watcher.mirror.world.actors.find((a) => a.side === seat.actor.side)
    if (!twin?.alive) continue
    if (twin.low > 0.5) seen.other++
    seen.jump = Math.max(seen.jump, Math.abs(twin.low - before))
    before = twin.low
  }
  seen.slips = runner.slips
  return { seen, runner }
}

for (const [name, shape] of [
  ['close by', { rtt: 0.03, jitter: 0.004, loss: 0 }],
  ['150 ms away with 2 percent loss', { rtt: 0.15, jitter: 0.02, loss: 0.02 }],
] as const)
  test(`a slide online is foretold right and seen by the others ${name}`, () => {
    const { seen, runner } = race(shape, 30)
    assert.ok(seen.mine > 200 && seen.host > 200, `${seen.mine} here, ${seen.host} there`)
    assert.ok(Math.abs(seen.mine - seen.host) < seen.host * 0.2, `${seen.mine} here, ${seen.host} there`)
    assert.ok(seen.other > seen.host * 0.5, `${seen.other} seen of ${seen.host}`)
    const slip = [...seen.slips].sort((a, b) => a - b)[Math.floor(seen.slips.length * 0.95)]
    assert.ok(slip < 0.08, `${slip} m off`)
    assert.ok(runner.mirror.mended < 40, `${runner.mirror.mended} corrections`)
  })
