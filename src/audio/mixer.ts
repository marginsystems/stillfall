import type { Vec3 } from '../sim/level.ts'
import type { Bank, Take } from './bank.ts'
import type { Ear } from './contract.ts'
import { SPECS } from './mix.ts'
import type { Bus, Spec } from './mix.ts'
import { ceiling, impulse } from './rooms.ts'
import { airCut, clamp, falloff, gainOf, joined, OPEN, place, slowCut, slowRate } from './space.ts'
import type { Rand, Span } from './space.ts'

interface Play {
  at?: Vec3
  more?: number
  rate?: number
  delay?: number
  cut?: number
  pan?: number
  align?: boolean
  send?: number
  stretch?: boolean
  take?: number
}

export interface Voice {
  src: AudioBufferSourceNode
  gain: GainNode
  out: AudioNode
  panner: StereoPannerNode | null
  bus: Bus
  kin: string
  worth: number
  start: number
  end: number
  pitch: number
  at: Vec3 | null
  dead: boolean
}

export interface Bed {
  gain: GainNode
  src: AudioBufferSourceNode
  base: number
  bus: Bus
  level: number
}

const MAX_VOICES = 40
const SILENT_DB = -62
const MASTER = 1.0
const RANGE = 4
const THRESHOLD = -12
const RATIO = 5

export class Mixer {
  readonly ctx: BaseAudioContext
  readonly bank: Bank
  readonly rand: Rand
  readonly out: GainNode
  readonly buses: Record<Bus, GainNode>
  now = 0
  ear: Ear = { pos: [0, 1.6, 0], yaw: 0, slow: 0, shelter: 0, health: 1 }
  slow = 0
  played = 0
  dropped = 0
  private voices: Voice[] = []
  private beds: Bed[] = []
  private last = new Map<string, number>()
  private lastAt = new Map<string, number>()
  private tone: BiquadFilterNode
  private handsTone: BiquadFilterNode
  private send: GainNode
  private indoor: GainNode
  private outdoor: GainNode
  private dip: GainNode
  private under: GainNode
  private groove: GainNode
  private dipUntil = -1
  private dipBy = 0
  private shelter = -1
  private pannedAt = -1
  private top: number
  private cutNow = OPEN
  private tidiedAt = 0

  constructor(ctx: BaseAudioContext, bank: Bank, rand: Rand) {
    this.ctx = ctx
    this.bank = bank
    this.rand = rand
    this.top = Math.min(OPEN, ctx.sampleRate * 0.45)

    const sum = this.gain(MASTER)
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = THRESHOLD
    comp.knee.value = 8
    comp.ratio.value = RATIO
    comp.attack.value = 0.003
    comp.release.value = 0.2
    const makeup = -0.6 * (THRESHOLD - THRESHOLD / RATIO)
    const trim = this.gain(gainOf(-makeup + 4) / RANGE)
    const shaper = ctx.createWaveShaper()
    shaper.curve = ceiling(0.89, 0.6, RANGE)
    this.out = this.gain(1)
    sum.connect(comp).connect(trim).connect(shaper).connect(this.out).connect(ctx.destination)

    this.tone = this.lowpass(this.top)
    this.handsTone = this.lowpass(this.top)
    this.buses = { world: this.gain(1), hands: this.gain(1), air: this.gain(1), self: this.gain(1) }
    this.dip = this.gain(1)
    this.under = this.gain(1)
    this.groove = this.gain(1)
    this.groove.connect(this.buses.self)
    this.buses.world.connect(this.tone).connect(this.under).connect(sum)
    this.buses.air.connect(this.dip).connect(this.buses.world)
    this.buses.hands.connect(this.handsTone).connect(sum)
    this.buses.self.connect(sum)

    this.send = this.gain(1)
    this.indoor = this.room('indoor', 0.8)
    this.outdoor = this.room('outdoor', 0.3)
    this.setShelter(0, true)
  }

  private gain(v: number): GainNode {
    const g = this.ctx.createGain()
    g.gain.value = v
    return g
  }

  private lowpass(hz: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = Math.min(hz, this.top)
    f.Q.value = -3
    return f
  }

  private room(kind: 'indoor' | 'outdoor', level: number): GainNode {
    const [l, r] = impulse(kind, this.ctx.sampleRate)
    const buffer = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate)
    buffer.copyToChannel(l, 0)
    buffer.copyToChannel(r, 1)
    const conv = this.ctx.createConvolver()
    conv.normalize = false
    conv.buffer = buffer
    const input = this.gain(0)
    this.send.connect(input).connect(conv).connect(this.gain(level)).connect(this.buses.world)
    return input
  }

  private rateOf(bus: Bus): number {
    if (bus === 'world') return slowRate(this.slow)
    if (bus === 'air') return Math.pow(slowRate(this.slow), 0.7)
    if (bus === 'hands') return Math.pow(slowRate(this.slow), 0.35)
    return 1
  }

  private levelOf(take: Take, spec: Spec): number {
    return gainOf(spec.level - take.loud) * (take.buffer.numberOfChannels === 1 ? Math.SQRT2 : 1)
  }

  setShelter(v: number, snap = false): void {
    if (!snap && Math.abs(v - this.shelter) < 0.02) return
    this.shelter = v
    this.turn(this.indoor.gain, v, snap ? 0 : 0.15)
    this.turn(this.outdoor.gain, 1 - v, snap ? 0 : 0.15)
  }

  turn(p: AudioParam, v: number, tau: number, at = this.now): void {
    if (tau <= 0) p.setValueAtTime(v, at)
    else p.setTargetAtTime(v, at, tau)
  }

  setSlow(v: number, muffle: number, snap = false): void {
    const tau = snap ? 0 : v > this.slow ? 0.05 : 0.08
    const before = this.slow
    const changed = Math.abs(v - before) > 0.01 || (v !== before && (v === 0 || v === 1))
    const cut = Math.min(this.top, slowCut(Math.max(v, muffle)))
    if (Math.abs(Math.log(cut / this.cutNow)) > 0.03 || snap) {
      this.cutNow = cut
      this.turn(this.tone.frequency, cut, tau)
    }
    if (!changed) return
    const old: Record<Bus, number> = {
      world: this.rateOf('world'),
      air: this.rateOf('air'),
      hands: this.rateOf('hands'),
      self: 1,
    }
    this.slow = v
    this.turn(this.handsTone.frequency, Math.min(this.top, slowCut(v * 0.4)), tau)
    this.turn(this.buses.world.gain, 1 - 0.25 * v, tau)
    for (const voice of this.voices) {
      if (voice.dead || voice.bus === 'self' || voice.end <= this.now) continue
      const k = this.rateOf(voice.bus)
      this.turn(voice.src.playbackRate, voice.pitch * k, tau)
      const from = Math.max(this.now, voice.start)
      voice.end = from + ((voice.end - from) * old[voice.bus]) / k
    }
    for (const bed of this.beds) if (bed.bus !== 'self') this.turn(bed.src.playbackRate, this.rateOf(bed.bus), tau)
  }

  bed(name: string, under = false): Bed | null {
    const take = this.bank.get(name)?.[0]
    const spec = SPECS.get(name)
    if (!take || !spec) return null
    const src = this.ctx.createBufferSource()
    src.buffer = take.buffer
    src.loop = true
    src.loopStart = take.start
    src.loopEnd = take.start + take.length
    src.playbackRate.value = this.rateOf(spec.bus)
    const gain = this.gain(0)
    src.connect(gain).connect(under ? this.groove : this.buses[spec.bus])
    src.start(this.now, take.start)
    const bed = { gain, src, base: this.levelOf(take, spec), bus: spec.bus, level: 0 }
    this.beds.push(bed)
    return bed
  }

  fade(bed: Bed | null, level: number, tau: number, at = this.now): void {
    if (!bed || (Math.abs(level - bed.level) < 0.01 && !(level === 0 && bed.level !== 0))) return
    bed.level = level
    this.turn(bed.gain.gain, bed.base * level, tau, at)
  }

  duck(by: number, hold: number): void {
    if (by <= 0 || (this.now < this.dipUntil && by < this.dipBy)) return
    const p = this.dip.gain
    p.cancelScheduledValues(this.now)
    p.setTargetAtTime(gainOf(-by), this.now, 0.01)
    p.setTargetAtTime(1, this.now + hold, 0.4)
    this.dipBy = by
    this.dipUntil = this.now + hold
  }

  yieldTo(spans: readonly Span[], by: number): void {
    const quiet = joined(spans, 0.3)
    for (const [node, depth] of [
      [this.under, by],
      [this.groove, by * 1.5],
    ] as const) {
      const p = node.gain
      p.cancelScheduledValues(this.now)
      p.setTargetAtTime(1, this.now, 0.15)
      for (const [from, to] of quiet) {
        p.setTargetAtTime(gainOf(-depth), Math.max(this.now, from - 0.05), 0.04)
        p.setTargetAtTime(1, Math.max(this.now, to), 0.2)
      }
    }
  }

  private pick(name: string, takes: readonly Take[]): Take {
    const n = takes.length
    if (n === 1) return takes[0]
    const prev = this.last.get(name)
    const i = prev === undefined ? Math.floor(this.rand() * n) : (prev + 1 + Math.floor(this.rand() * (n - 1))) % n
    this.last.set(name, i)
    return takes[i]
  }

  play(name: string, o: Play = {}): Voice | null {
    const spec = SPECS.get(name)
    const takes = this.bank.get(name)
    if (!spec || !takes?.length) return null
    const t = this.now
    const where = o.at ? place(this.ear, o.at) : null
    const lost = where ? falloff(where.distance, spec.near, spec.fall) : 0
    const loud = spec.level + (o.more ?? 0) + lost
    if (!(loud > SILENT_DB) || t - (this.lastAt.get(name) ?? -1e9) < spec.gap || !this.admit(spec, loud + spec.rank)) {
      this.dropped++
      return null
    }
    this.lastAt.set(name, t)
    const take = (o.take === undefined ? undefined : takes[o.take]) ?? this.pick(name, takes)
    const k = this.rateOf(spec.bus)
    const pitch = (o.rate ?? 1) * (1 + (this.rand() * 2 - 1) * spec.bend)
    const vary = (this.rand() * 2 - 1) * spec.vary
    const delay = (o.delay ?? 0) / (o.stretch ? k : 1) - (o.align ? take.mark / (pitch * k) : 0)
    const start = t + Math.max(0, delay)

    const src = this.ctx.createBufferSource()
    src.buffer = take.buffer
    src.playbackRate.setValueAtTime(pitch * k, t)
    const gain = this.gain(this.levelOf(take, spec) * gainOf((o.more ?? 0) + lost + vary))
    src.connect(gain)
    let node: AudioNode = gain
    const cut = Math.min(o.cut ?? OPEN, where ? airCut(where.distance) * (1 - 0.6 * where.behind) : OPEN)
    if (cut < 16000) {
      const f = this.lowpass(Math.max(200, cut))
      node.connect(f)
      node = f
    }
    const send = o.send ?? spec.send
    if (send > 0) node.connect(this.gain(send * (where ? gainOf(-lost * 0.5) : 1))).connect(this.send)
    let panner: StereoPannerNode | null = null
    if (take.buffer.numberOfChannels === 1 || where || o.pan !== undefined) {
      panner = this.ctx.createStereoPanner()
      panner.pan.value = where ? where.pan * (take.buffer.numberOfChannels === 1 ? 1 : 0.6) : (o.pan ?? 0)
      node.connect(panner)
      node = panner
    }
    node.connect(this.buses[spec.bus])
    src.start(start, take.start, take.length)
    const voice: Voice = {
      src,
      gain,
      out: node,
      panner,
      bus: spec.bus,
      kin: spec.kin,
      worth: loud + spec.rank,
      start,
      end: start + take.length / (pitch * k),
      pitch,
      at: o.at ?? null,
      dead: false,
    }
    this.voices.push(voice)
    this.played++
    return voice
  }

  private admit(spec: Spec, worth: number): boolean {
    const t = this.now
    let same = 0
    let weakest: Voice | null = null
    let weakestSame: Voice | null = null
    let low = Infinity
    let lowSame = Infinity
    for (const v of this.voices) {
      if (v.dead || v.end <= t) continue
      const w = v.worth - 20 * clamp((t - v.start) / Math.max(0.01, v.end - v.start), 0, 1)
      if (w < low) [low, weakest] = [w, v]
      if (v.kin !== spec.kin) continue
      same++
      if (w < lowSame) [lowSame, weakestSame] = [w, v]
    }
    const full = same >= spec.max
    if (!full && this.count < MAX_VOICES) return true
    const victim = full ? weakestSame : weakest
    if (!victim || (full ? lowSame : low) > worth + 3) return false
    this.stop(victim, 0.03)
    return true
  }

  get count(): number {
    let n = 0
    for (const v of this.voices) if (!v.dead && v.end > this.now) n++
    return n
  }

  stop(v: Voice | null, over = 0.05): void {
    if (!v || v.dead || v.end <= this.now) return
    v.dead = true
    if (v.start > this.now) {
      v.gain.gain.setValueAtTime(0, this.now)
      v.src.stop(this.now)
      v.end = this.now
      return
    }
    v.gain.gain.setTargetAtTime(0, this.now, over / 4)
    v.src.stop(this.now + over * 1.5)
    v.end = this.now + over * 1.5
  }

  hush(kins: readonly string[], within: number): void {
    for (const v of this.voices) if (kins.includes(v.kin) && v.start > this.now - within) this.stop(v, 0.02)
  }

  follow(ear: Ear): void {
    this.ear = ear
    if (this.now - this.pannedAt < 0.05) return
    this.pannedAt = this.now
    for (const v of this.voices)
      if (v.at && v.panner && !v.dead && v.end > this.now && v.src.buffer?.numberOfChannels === 1)
        v.panner.pan.setTargetAtTime(place(ear, v.at).pan, this.now, 0.03)
  }

  tidy(): void {
    if (this.voices.length === 0 || this.now - this.tidiedAt < 0.25) return
    this.tidiedAt = this.now
    const canFree = this.ctx.currentTime >= this.now - 0.25
    this.voices = this.voices.filter((v) => {
      if (v.end > this.now - 0.3) return true
      if (canFree) {
        v.src.disconnect()
        v.gain.disconnect()
        v.out.disconnect()
      }
      return false
    })
  }
}
