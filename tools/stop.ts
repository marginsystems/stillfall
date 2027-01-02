import { writeFileSync } from 'node:fs'
import { harness } from './harness.ts'

const [out = 'shots/stop', size = '793x446', view = 'owner', every = '6', seed = '5', warm = '9', length = '5.4'] =
  process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const still = every === '1'
const READY = 0.6
const LOUD = 9
const kit = await harness(out, width, height)

const SETUP = `
  const host = h.live(${seed}, ${!still})
  const w = host.arena
  const me = [...host.seats][0].actor
  const film = { w, me, call: false, last: null }
  const keep = host.step
  window.film = film
  host.step = () => {
    if (me.alive) Object.assign(me, { health: me.maxHealth, shield: 0 })
    if (${still}) for (const a of w.actors) if (!a.human && !a.full && w.halt?.by !== a.side) Object.assign(a, { alive: false, deadFor: 0 })
    return keep()
  }
  g.driver = (_, c) => ({ ...c, stop: film.call, slow: false })
`
const CALL =
  view === 'owner'
    ? 'window.film.call = true'
    : `
  const { w, me } = window.film
  const far = (a) => Math.hypot(a.pos[0] - me.pos[0], a.pos[2] - me.pos[2])
  const bot = w.actors.filter((a) => !a.human && (a.alive || ${still})).sort((a, b) => far(a) - far(b))[0]
  Object.assign(bot, { full: 1, alive: true, health: 100 })
  bot.brain.target = me.id
  w.halt = { by: bot.side, begin: w.tick + 48, end: w.tick + 228 }
`
const DIFFERENCE = `
  const c = document.createElement('canvas')
  const [wide, high] = [132, 74]
  Object.assign(c, { width: wide, height: high })
  const pen = c.getContext('2d', { willReadFrequently: true })
  h.advance(1 / 60)
  pen.drawImage(g.parts.stage.renderer.domElement, 0, 0, wide, high)
  pen.drawImage(g.parts.hud.canvas, 0, 0, wide, high)
  const now = pen.getImageData(0, 0, wide, high).data
  const before = window.film.last
  window.film.last = now
  if (!before) return [g.world.tick, 0]
  let sum = 0
  for (let i = 0; i < now.length; i++) if (i % 4 < 3) sum += Math.abs(now[i] - before[i])
  return [g.world.tick, +(sum / (wide * high * 3)).toFixed(2), +(g.world.hush ?? 0).toFixed(2)]
`

const STATE = `
  const w = g.world
  return [w.tick, w.hush, w.left, w.scale, w.bullets.length, w.player.alive].map((v) => typeof v === 'number' ? +v.toFixed(3) : v)
`

try {
  await kit.run(SETUP)
  await kit.run(`h.advance(${warm})`)
  await kit.run('h.settle(4); h.record()')
  if (view === 'owner') await kit.run('window.film.me.full = 1')
  const frames = Math.round((Number(length) * 60) / Number(every))
  const trace: number[][] = []
  for (let i = 0; i < frames; i++) {
    if (i === Math.round((READY * 60) / Number(every))) await kit.run(CALL)
    if (i === Math.round((READY * 60 + 30) / Number(every))) await kit.run('window.film.call = false')
    if (still) trace.push(await kit.run<number[]>(DIFFERENCE))
    else {
      await kit.shot(`${view}-${String(i).padStart(3, '0')}`, 60 / Number(every))
      trace.push(await kit.run<number[]>(STATE))
    }
  }
  writeFileSync(`${out}/${view}.wav`, Buffer.from(await kit.run<string>('return h.audio()'), 'base64'))
  console.log(view, JSON.stringify(trace))
  if (still) console.log(`${trace.filter(([, by]) => by > LOUD).length} jumps`)
} finally {
  await kit.close()
}
console.log(kit.problems.join('\n'))
if (kit.problems.length) process.exitCode = 1
