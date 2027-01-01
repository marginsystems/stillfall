import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { bankRoot, parseManifest, syncShift } from '../src/audio/bank.ts'
import type { Ear } from '../src/audio/contract.ts'
import { loadSound } from '../src/audio/index.ts'
import { BOLT, GUNS, SPECS, SURFACES, WEAPON_IDS } from '../src/audio/mix.ts'
import { ceiling, impulse } from '../src/audio/rooms.ts'
import { airCut, cleanEar, falloff, place, slowCut, slowRate, travel } from '../src/audio/space.ts'

const ear: Ear = { pos: [0, 1.6, 0], yaw: 0, slow: 0, shelter: 0, health: 1 }
const manifest = parseManifest(JSON.parse(readFileSync('public/audio/bank.json', 'utf8')))

test('panning follows yaw', () => {
  assert.ok(place(ear, [10, 1.6, 0]).pan > 0.5)
  assert.ok(place(ear, [-10, 1.6, 0]).pan < -0.5)
  assert.ok(Math.abs(place(ear, [0, 1.6, -10]).pan) < 1e-9)
  assert.ok(place(ear, [0, 1.6, 10]).behind > 0.9)
  const left: Ear = { ...ear, yaw: Math.PI / 2 }
  assert.ok(Math.abs(place(left, [-10, 1.6, 0]).pan) < 1e-9)
  assert.ok(place(left, [0, 1.6, -10]).pan > 0.5)
})

test('distance quietens, dulls and delays', () => {
  assert.equal(falloff(2, 5, 1) + 0, 0)
  assert.ok(falloff(50, 5, 1) < falloff(20, 5, 1))
  assert.ok(airCut(80) < airCut(20))
  assert.equal(travel(5), 0)
  assert.ok(Math.abs(travel(108) - 100 / 343) < 1e-9)
})

test('bullet time lowers pitch and cutoff', () => {
  assert.equal(slowRate(0), 1)
  assert.ok(slowRate(1) < 0.7 && slowRate(1) > 0.4)
  assert.ok(slowCut(1) < 2000)
})

test('bad ear values are cleaned', () => {
  const e = cleanEar({ pos: [NaN, 2, 0], yaw: Infinity, slow: 4, shelter: -1, health: NaN }, ear)
  assert.deepEqual(e, { pos: [0, 2, 0], yaw: 0, slow: 1, shelter: 0, health: 1 })
})

test('every sound in the mix is in the bank', () => {
  for (const name of SPECS.keys()) assert.ok(manifest.sounds[name]?.length, `${name} missing`)
  for (const name of Object.keys(manifest.sounds)) assert.ok(SPECS.has(name), `${name} unused`)
  for (const s of SURFACES) assert.ok(SPECS.has(`impact.${s}`) && SPECS.has(`step.${s}`))
})

test('shipped audio fits the budget', () => {
  const total = readdirSync('public/audio').reduce((n, f) => n + statSync(`public/audio/${f}`).size, 0)
  assert.ok(total < 12e6, `${total} bytes`)
})

test('reloads and the bolt cycle fit their time', () => {
  assert.equal(BOLT.length, 4)
  for (const stages of [BOLT, ...WEAPON_IDS.map((w) => GUNS[w].reload)])
    stages.forEach(([, share], i) => {
      assert.ok(share > 0 && share < 1)
      if (i) assert.ok(share > stages[i - 1][1])
    })
})

test('rooms and ceiling are finite and bounded', () => {
  for (const kind of ['indoor', 'outdoor'] as const)
    for (const x of impulse(kind, 22050)) assert.ok(x.every(Number.isFinite) && x.some((v) => v !== 0))
  const c = ceiling(0.89, 0.6, 4)
  assert.ok(c.every((v) => Math.abs(v) <= 0.9))
})

test('decoder delay is found from the sync mark', () => {
  const rate = 48000
  const x = new Float32Array(rate)
  for (let i = 0; i < 960; i++)
    x[12000 + 1105 + i] = Math.sin((2 * Math.PI * 1000 * i) / rate) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 960))
  assert.ok(Math.abs(syncShift(x, rate, 0.25) - 1105 / rate) < 0.0005)
})

test('asset root works from the game and from lab pages', () => {
  assert.equal(bankRoot('./', 'https://a.b/b/1/index.html?x#y'), 'https://a.b/b/1/audio/')
  assert.equal(bankRoot('./', 'http://h/lab/audio.html?hold'), 'http://h/audio/')
  assert.equal(bankRoot('/', 'http://h/lab/audio.html'), 'http://h/audio/')
})

test('loadSound resolves to silence without Web Audio', async () => {
  const s = await loadSound()
  s.resume()
  s.mute(false)
  s.listen(ear, 0.016)
  s.play({ type: 'bolt' })
})

test('the pierce impact bypasses bullet time', () => {
  const spec = SPECS.get('pierce')
  assert.equal(spec?.bus, 'self')
  assert.ok(spec && spec.level > (SPECS.get('kill')?.level ?? 0))
})
