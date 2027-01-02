import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { Announcer, chainLine, LINES, linesFor, QUIET } from '../src/audio/announcer.ts'
import type { Line, Spoken } from '../src/audio/announcer.ts'
import { bankRoot, parseManifest, syncShift } from '../src/audio/bank.ts'
import type { Bank, Take } from '../src/audio/bank.ts'
import {
  BEDS,
  Chain,
  CHIME,
  confirmFor,
  envelope,
  hypeFor,
  hypeLeft,
  peal,
  RUBY,
  TITLE,
  TOP,
  UNISON,
  WINDOW,
} from '../src/audio/chain.ts'
import type { Callout, Cue, Ear } from '../src/audio/contract.ts'
import { Engine } from '../src/audio/engine.ts'
import { carve, fireName, reloadRate, strikes, TOOL_COUNT, toolOf } from '../src/audio/gadgets.ts'
import { loadSound } from '../src/audio/index.ts'
import { BOLT, GUNS, SPECS, SURFACES, WEAPON_IDS } from '../src/audio/mix.ts'
import type { Voice } from '../src/audio/mixer.ts'
import { ceiling, impulse } from '../src/audio/rooms.ts'
import { airCut, cleanEar, falloff, joined, place, seeded, slowCut, slowRate, travel } from '../src/audio/space.ts'
import { AWARDS, chainAward } from '../src/sim/awards.ts'
import { CHAIN } from '../src/sim/combat.ts'

const ear: Ear = { pos: [0, 1.6, 0], yaw: 0, slow: 0, shelter: 0, health: 1 }
const manifest = parseManifest(JSON.parse(readFileSync('public/audio/bank.json', 'utf8')))

const bank: Bank = new Map<string, Take[]>(
  Object.entries(manifest.sounds).map(([name, takes]) => [
    name,
    takes.map(([, start, length, loud, mark]) => {
      const buffer = { numberOfChannels: 2 } as AudioBuffer
      return { buffer, start, length, loud, mark }
    }),
  ]),
)

const fake = (kept: Record<PropertyKey, unknown> = {}): object =>
  new Proxy(() => undefined, {
    get: (_, key) => (key in kept ? kept[key] : fake()),
    set: (_, key, value: unknown) => {
      kept[key] = value
      return true
    },
    apply: () => fake(),
  })

interface Heard {
  name: string
  take: number
  voice: Voice
}

const rig = (): { engine: Engine; heard: Heard[] } => {
  const engine = new Engine(fake({ sampleRate: 8000, currentTime: 0 }) as BaseAudioContext, bank, { ambience: false })
  const heard: Heard[] = []
  const play = engine.mixer.play.bind(engine.mixer)
  engine.mixer.play = (name, options) => {
    const voice = play(name, options)
    const take = bank.get(name)?.findIndex((t) => t.buffer === voice?.src.buffer) ?? -1
    if (voice) heard.push({ name, take, voice })
    return voice
  }
  engine.start(0)
  return { engine, heard }
}

test('panning follows yaw', () => {
  assert.ok(place(ear, [10, 1.6, 0]).pan > 0.5)
  assert.ok(place(ear, [-10, 1.6, 0]).pan < -0.5)
  assert.ok(Math.abs(place(ear, [0, 1.6, -10]).pan) < 1e-9)
  assert.ok(place(ear, [0, 1.6, 10]).behind > 0.9)
  const left: Ear = { ...ear, yaw: Math.PI / 2 }
  assert.ok(Math.abs(place(left, [-10, 1.6, 0]).pan) < 1e-9)
  assert.ok(place(left, [0, 1.6, -10]).pan > 0.5)
})

test('a quiet shot carries less far and leaves no echo in the street', () => {
  const names = (at: number, quiet: boolean): string[] => {
    const { engine, heard } = rig()
    engine.play({ type: 'shot', weapon: 'carbine', at: [0, 1.6, -at], own: false, quiet }, 1)
    return heard.map((h) => h.name)
  }
  assert.ok(names(60, false).includes('far.carbine'))
  assert.deepEqual(names(60, true), [])
  assert.deepEqual(names(10, true), ['shot.carbine'])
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
  assert.deepEqual(e, { pos: [0, 2, 0], yaw: 0, slow: 1, shelter: 0, health: 1, deaf: 0 })
})

test('every sound in the mix is in the bank', () => {
  for (const name of SPECS.keys())
    if (!name.startsWith('vo.')) assert.ok(manifest.sounds[name]?.length, `${name} missing`)
  for (const name of Object.keys(manifest.sounds)) assert.ok(SPECS.has(name), `${name} unused`)
  for (const s of SURFACES) assert.ok(SPECS.has(`impact.${s}`) && SPECS.has(`step.${s}`))
})

test('shipped audio fits the budget', () => {
  const total = readdirSync('public/audio').reduce((n, f) => n + statSync(`public/audio/${f}`).size, 0)
  assert.ok(total < 10.4e6, `${total} bytes`)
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

const caller = (missing: readonly Line[] = []): Announcer =>
  new Announcer((line) => (missing.includes(line) ? [] : [1.2, 1.2]), seeded(7))
const names = (list: readonly Spoken[]): Line[] => list.map((s) => s.line)
const apart = (list: readonly Spoken[]): void =>
  list.forEach((s, i) => i && assert.ok(s.start >= list[i - 1].end, `${s.line} overlaps`))

test('multikill lines match the names the game shows', () => {
  const book = JSON.parse(readFileSync('tools/audio/lines.json', 'utf8')) as {
    lines: Record<string, { takes: string[] }>
  }
  const plain = (t: string): string => t.toLowerCase().replace(/[^a-z ]/g, '')
  assert.equal(chainLine(1), null)
  for (let n = 2; n <= 9; n++) {
    const line = chainLine(n)
    assert.ok(line)
    assert.equal(plain(book.lines[line].takes[0]), plain(AWARDS[chainAward(n)].title))
  }
  for (const line of LINES) assert.ok(book.lines[line], `${line} has no script`)
  for (const line of LINES) assert.ok(manifest.sounds[`vo.${line}`].length >= 2, `${line} needs two takes`)
  assert.equal(WINDOW, CHAIN)
})

test('kills pick their lines', () => {
  assert.deepEqual(linesFor(1, 1, []), [])
  assert.deepEqual(linesFor(1, 1, ['first', 'head']), ['first', 'head'])
  assert.deepEqual(linesFor(3, 5, ['head']), ['chain3', 'streak5', 'head'])
  assert.deepEqual(linesFor(1, 10, []), ['streak10'])
  assert.deepEqual(linesFor(1, 20, []), ['streak10'])
  assert.deepEqual(linesFor(1, 15, []), [])
  assert.deepEqual(linesFor(0, 5, ['clash']), ['clash'])
  assert.deepEqual(linesFor(1, 1, ['toString' as Callout]), [])
})

test('the announcer speaks one line at a time', () => {
  const a = caller()
  const turn = a.say(linesFor(3, 5, ['boss', 'head']), 10, 0.2)
  assert.deepEqual(names(turn.play), ['boss', 'streak5'])
  assert.equal(turn.play[0].start, 10.2)
  apart(a.busy(10))
  assert.deepEqual(a.say(['head'], 10.5).play, [])
  assert.deepEqual(a.busy(30), [])
})

test('only the first eligible callout is spoken', () => {
  const a = caller()
  assert.deepEqual(names(a.say(['saw', 'head'], 0).play), ['saw'])
  assert.deepEqual(names(a.say(['saw', 'head'], 8).play), ['head'])
})

test('multikills cut off lesser lines and lesser multikills', () => {
  const a = caller()
  a.say(['head'], 0)
  const two = a.say(['chain2'], 0.5)
  assert.deepEqual(names(two.cut), ['head'])
  assert.deepEqual(names(two.play), ['chain2'])
  const three = a.say(['chain3'], 0.9)
  assert.deepEqual(names(three.cut), ['chain2'])
  assert.deepEqual(names(a.busy(0.9)), ['chain3'])
  assert.deepEqual(a.say(['tools'], 1).play, [])
})

test('a cut milestone is repeated after the multikill', () => {
  const a = caller()
  a.say(['streak5'], 0)
  const turn = a.say(['chain2'], 0.3)
  assert.deepEqual(names(turn.cut), ['streak5'])
  assert.deepEqual(names(turn.play), ['chain2', 'streak5'])
  apart(turn.play)
})

test('common callouts are rate limited', () => {
  const a = caller()
  assert.equal(a.say(['head'], 0).play.length, 1)
  assert.equal(a.say(['long'], 1.2 + QUIET - 0.5).play.length, 0)
  assert.equal(a.say(['long'], 1.2 + QUIET + 0.5).play.length, 1)
  assert.equal(a.say(['head'], 15).play.length, 0)
  assert.equal(a.say(['head'], 40).play.length, 1)
  const b = caller()
  let spoken = 0
  for (let t = 0; t < 60; t += 1) spoken += b.say(['head', 'slowed', 'saw'], t).play.length
  assert.ok(spoken > 3 && spoken <= 11, `${spoken} lines in a minute`)
})

test('out of time does not repeat on every kill', () => {
  const a = caller()
  assert.deepEqual(names(a.say(linesFor(6, 6, []), 0).play), ['chain6'])
  assert.deepEqual(names(a.say(linesFor(7, 7, []), 2).play), ['chain7'])
  assert.equal(a.say(linesFor(8, 8, []), 4).play.length, 0)
  assert.deepEqual(names(a.say(linesFor(9, 9, []), 8).play), ['chain7'])
})

test('one round through two or three bodies outranks the multikill', () => {
  const a = caller()
  a.say(linesFor(2, 2, []), 0, 0.46)
  const two = a.say(linesFor(3, 3, ['split']), 0, 0.46)
  assert.deepEqual(names(two.play), ['split'])
  assert.deepEqual(names(a.say(linesFor(4, 4, ['hands']), 0, 0.46).play), ['hands'])
  assert.deepEqual(names(a.busy(0)), ['hands'])
})

test('the end of a match waits for the winning kill and then holds the floor', () => {
  const a = caller()
  a.say(['chain3'], 5, 0.2)
  const end = a.say(['win'], 5, 0.3)
  assert.deepEqual(end.cut, [])
  assert.deepEqual(names(a.busy(5)), ['chain3', 'win'])
  apart(a.busy(5))
  assert.deepEqual(a.say(['chain4'], 7).play, [])
  const b = caller()
  b.say(['head'], 0)
  assert.deepEqual(names(b.say(['lose'], 0.5).cut), ['head'])
})

test('death and a new match clear the announcer', () => {
  const a = caller()
  a.say(['chain2', 'streak5'], 0)
  assert.equal(a.clear(0.5, 100).length, 2)
  assert.deepEqual(a.busy(0.5), [])
  a.say(['head'], 20)
  a.reset(20.5)
  assert.equal(a.say(['head'], 21).play.length, 1)
})

test('takes vary and missing lines stay silent', () => {
  const a = caller(['chain2', 'saw'])
  assert.deepEqual(a.say(['chain2'], 0), { cut: [], play: [] })
  assert.deepEqual(names(a.say(['saw', 'head'], 0).play), ['head'])
  const first = a.say(['chain3'], 10).play[0].take
  assert.notEqual(a.say(['chain3'], 20).play[0].take, first)
  const mute = new Announcer(() => [], seeded(1))
  for (const line of LINES) assert.deepEqual(mute.say([line], 1), { cut: [], play: [] })
})

test('voices keep their pitch in bullet time', () => {
  for (const line of LINES) {
    const spec = SPECS.get(`vo.${line}`)
    assert.equal(spec?.bus, 'self')
    assert.equal(spec?.bend, 0)
    assert.equal(spec?.send, 0)
  }
})

const layersOf = (n: number, calls: Callout[] = [], pierced = false): string[] =>
  confirmFor(n, calls, pierced).layers.map((l) => l.name)

test('each step of a chain raises pitch, level and layers up to a cap', () => {
  const highest = (n: number): number => Math.max(...confirmFor(n).layers.map((l) => l.rate))
  for (let n = 2; n <= TOP; n++) {
    const [lo, hi] = [confirmFor(n - 1), confirmFor(n)]
    assert.ok(hi.layers.length > lo.layers.length)
    assert.ok(hi.more > lo.more)
    assert.ok(hi.layers[0].more > lo.layers[0].more)
    assert.ok(n > 4 || highest(n) > highest(n - 1))
  }
  assert.deepEqual(confirmFor(TOP + 20), confirmFor(TOP))
  assert.deepEqual(confirmFor(NaN), confirmFor(1))
  for (const l of confirmFor(TOP).layers) assert.equal(SPECS.get(l.name)?.bus, 'self')
  assert.ok(!layersOf(3, [], true).includes('kill') && layersOf(3, [], true).includes('kill.bell'))
})

test('a pierced kill loses its strike and nothing else, whichever cue comes first', () => {
  const feats: Callout[][] = [[], ['head'], ['saw'], ['tools'], ['blast'], ['slowed'], ['split'], ['hands'], ['boss']]
  for (let n = 1; n <= TOP; n++)
    for (const calls of feats) {
      const left = layersOf(n, calls).filter((name) => SPECS.get(name)?.kin !== 'kill')
      assert.deepEqual(layersOf(n, calls, true), left)
      assert.ok(left.includes('kill.works'))
    }
})

test('the title turns its flaps with every kill, never louder', () => {
  const flaps = (n: number): { delay: number; more: number } | undefined =>
    confirmFor(n).layers.find((l) => l.name === 'ui.flap')
  for (let n = 1; n <= TOP; n++) {
    assert.equal(flaps(n)?.delay, TITLE)
    assert.ok(Math.abs(flaps(n)?.more ?? 9) < 1e-9)
  }
})

test('a pierced kill keeps its badge in the mixer too, in every order of the cues', () => {
  const orders = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ]
  for (let n = 1; n <= TOP; n++)
    for (const order of orders) {
      const { engine, heard } = rig()
      const cues: Cue[] = [
        { type: 'marker', kill: true, head: true },
        { type: 'kill', chain: n, streak: n, calls: ['head'] },
        { type: 'pierce', at: [0, 1.6, -20] },
      ]
      for (const i of order) engine.play(cues[i], 5)
      const left = heard.filter((h) => !h.voice.dead && !h.name.startsWith('vo.')).map((h) => h.name)
      assert.deepEqual(left.sort(), ['pierce', ...layersOf(n, ['head'], true)].sort())
    }
})

test('hits tick and tock in turn', () => {
  const { engine, heard } = rig()
  for (let i = 0; i < 6; i++) engine.play({ type: 'marker', kill: false, head: false }, 1 + i * 0.1)
  assert.deepEqual(
    heard.map((h) => [h.name, h.take]),
    [0, 1, 2, 3, 0, 1].map((take) => ['marker', take]),
  )
})

test('stopped time ticks once a second, also after the page stood still', () => {
  const { engine, heard } = rig()
  const frames = (from: number, to: number): void => {
    for (let t = from; t < to; t += 1 / 60) engine.listen({ ...ear, slow: 1 }, t)
  }
  engine.play({ type: 'slow', on: true }, 0)
  frames(0, 4)
  frames(10, 13)
  const ticks = heard.filter((h) => h.name === 'slow.tick').map((h) => Number(h.voice.start.toFixed(3)))
  assert.deepEqual(ticks, [1.5, 2.5, 3.5, 10, 11, 12, 13])
})

test('the bell of a Full Stop tolls at once, and the brake lands on the step the clock stops', () => {
  const { engine, heard } = rig()
  const starts = (name: string): number[] =>
    heard.filter((h) => h.name === name).map((h) => Number(h.voice.start.toFixed(3)))
  engine.play({ type: 'halt', what: 'called', seconds: 0.8 }, 1)
  engine.play({ type: 'halt', what: 'begun', seconds: 3 }, 1.8)
  assert.deepEqual(starts('kill.tower'), [1, 1.02])
  assert.deepEqual(starts('slow.on'), [1.14])
  const listen = (from: number, to: number): void => {
    for (let t = from; t < to; t += 1 / 60) engine.listen({ ...ear, slow: 1 }, t)
  }
  listen(1.8, 4.8)
  const ticks = starts('slow.tick')
  assert.deepEqual(ticks, [2.64, 3.64, 4.64])
  engine.play({ type: 'halt', what: 'ended', seconds: 0 }, 4.8)
  assert.deepEqual(starts('slow.off'), [4.8])
  listen(4.8, 8)
  assert.deepEqual(starts('slow.tick'), ticks)
})

test('the fight steps back once for the badge and the line after it', () => {
  assert.deepEqual(joined([], 0.3), [])
  assert.deepEqual(
    joined(
      [
        [2, 3],
        [0.1, 0.5],
        [0.47, 1.4],
      ],
      0.3,
    ),
    [
      [0.1, 1.4],
      [2, 3],
    ],
  )
  assert.deepEqual(
    joined(
      [
        [0, 2],
        [0.5, 1],
      ],
      0,
    ),
    [[0, 2]],
  )
})

test('the chime climbs one phrase and lands on the ruby', () => {
  CHIME.forEach((note, i) => i && assert.ok(note > CHIME[i - 1]))
  assert.deepEqual(peal(1), [])
  for (let n = 2; n <= TOP; n++) {
    const bells = peal(n)
    assert.equal(bells.length, Math.min(n, CHIME.length))
    assert.equal(bells[0].delay, 0)
    assert.equal(bells.at(-1)?.delay, RUBY)
    bells.forEach((b, i) => assert.ok(Math.abs(b.rate - 2 ** (CHIME[i] / 12)) < 1e-9))
  }
})

test('the movement always runs at its own speed', () => {
  for (let n = 1; n <= TOP; n++)
    for (const l of confirmFor(n, ['head', 'saw', 'tools', 'boss']).layers)
      if (l.name !== 'kill.bell') assert.equal(l.rate, 1, l.name)
})

test('every feat has its own voice on top of the strike', () => {
  const feats: [Callout, string][] = [
    ['head', 'kill.crystal'],
    ['saw', 'kill.blade'],
    ['tools', 'kill.iron'],
    ['blast', 'kill.fuse'],
    ['boss', 'kill.cracked'],
    ['slowed', 'kill.frozen'],
  ]
  for (const [call, name] of feats) {
    assert.ok(layersOf(1, [call]).includes(name), call)
    assert.ok(layersOf(1, [call]).includes('kill'), call)
    assert.ok(layersOf(1, [call], true).includes(name), call)
  }
  const strikesOf = (calls: Callout[]): number => layersOf(3, calls).filter((l) => l === 'kill').length
  assert.deepEqual([strikesOf([]), strikesOf(['split']), strikesOf(['hands'])], [1, 2, 3])
  assert.equal(strikesOf(['split', 'hands']), 3)
  const blast = confirmFor(1, ['blast']).layers
  assert.equal(blast.find((l) => l.name === 'kill.fuse')?.delay, 0)
  for (const l of blast) if (l.name !== 'kill.fuse') assert.ok(l.delay >= 0.05)
  assert.equal(UNISON.length, 2)
})

test('the hype bed builds with the chain and fades over the window', () => {
  const sum = (n: number): number => hypeFor(n).levels.reduce((x, y) => x + y, 0)
  for (let n = 2; n <= TOP; n++) assert.ok(sum(n) > sum(n - 1))
  for (const b of BEDS) assert.ok(SPECS.has(b))
  assert.equal(hypeLeft(1), 1)
  assert.ok(hypeLeft(9) < hypeLeft(7) && hypeLeft(9) > 0)
  assert.equal(hypeLeft(WINDOW), 0)
  assert.deepEqual(envelope().at(-1), [WINDOW, 0])
})

test('the chain lives between kills and ends on death', () => {
  const c = new Chain()
  assert.equal(c.level(0), 0)
  assert.equal(c.hit(0, 1), false)
  assert.ok(c.hit(1, 1))
  assert.equal(c.level(4), 1)
  assert.ok(c.hit(2, 10))
  assert.equal(c.level(14), 1)
  assert.equal(c.level(10 + WINDOW), 0)
  c.hit(3, 15)
  c.die(16)
  assert.equal(c.level(16), 0)
  assert.equal(c.count, 0)
  assert.equal(c.hit(1, 17), false)
  assert.ok(c.hit(1, 25))
  c.die(26)
  c.reset()
  assert.ok(c.hit(1, 26.5))
})

test('gadget sounds exist for every tool and surface', () => {
  assert.equal(toolOf(7), 2)
  assert.equal(toolOf(-1), TOOL_COUNT - 1)
  assert.equal(toolOf(NaN), 0)
  assert.equal(strikes('saw', 0, 'flesh', 1)[0].name, 'saw.rip')
  assert.equal(strikes('saw', 0, 'armor', 1)[0].name, 'saw.grind')
  assert.equal(strikes('tools', 3, 'flesh', 1)[0].name, 'bonk.3')
  assert.ok(strikes('tools', 0, 'concrete', 0.2)[0].more < strikes('tools', 0, 'concrete', 1)[0].more)
  for (const kind of ['saw', 'tools'] as const)
    for (let v = 0; v < TOOL_COUNT; v++) {
      assert.ok(SPECS.has(fireName(kind, v)))
      for (const s of SURFACES)
        for (const p of [0.1, 1]) for (const hit of strikes(kind, v, s, p)) assert.ok(SPECS.has(hit.name), hit.name)
    }
  assert.equal(reloadRate('saw', 2.2, 1), 1)
  assert.equal(reloadRate('tools', 0, 1), 1)
  assert.ok(reloadRate('saw', 1.8, 1) > 1)
})

test('a blade sounds on every surface, and a stab other than a slash', () => {
  for (const s of SURFACES)
    for (const heavy of [false, true]) for (const hit of carve(s, heavy)) assert.ok(SPECS.has(hit.name), hit.name)
  assert.deepEqual(
    [carve('flesh', false), carve('flesh', true), carve('armor', false)].map(([first]) => first.name),
    ['knife.cut', 'knife.stab', 'knife.metal'],
  )
})
