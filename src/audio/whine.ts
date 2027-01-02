import type { Vec3 } from '../sim/level.ts'
import type { Ear } from './contract.ts'
import type { Mixer } from './mixer.ts'
import { clamp, gainOf, mix, place, seeded, slowRate } from './space.ts'

export interface Blade {
  id: number
  pos: Vec3
  vel: Vec3
}

const VOICES = 3
const EARSHOT = 45
const PITCH = 410
const CHOP = 28
const QUIET = -34
const LOUD = -7
const AWAY = -9
const FOLLOW = 0.04
const STALE = 0.4

interface Tone {
  db: number
  rate: number
  pan: number
}

export function toneOf(ear: Ear, blade: Blade): Tone {
  const { distance, pan } = place(ear, blade.pos)
  const near = 1 - clamp(distance / EARSHOT, 0, 1)
  const speed = Math.hypot(...blade.vel) || 1
  const to = [ear.pos[0] - blade.pos[0], ear.pos[1] - blade.pos[1], ear.pos[2] - blade.pos[2]]
  const along = (to[0] * blade.vel[0] + to[1] * blade.vel[1] + to[2] * blade.vel[2]) / (speed * Math.max(distance, 1))
  const coming = clamp(along, -1, 1) * 0.5 + 0.5
  return {
    db: mix(QUIET, LOUD, near) + mix(AWAY, 0, coming),
    rate: mix(0.8, 1.45, near * near) * mix(0.85, 1.05, coming) * slowRate(ear.slow),
    pan,
  }
}

export function ring(rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(rate)
  const dice = seeded(9)
  const parts = [1, 2, 3, 4, 5, 7].map((n) => [PITCH * n, 0.6 / n, dice() * 6.283])
  for (let i = 0; i < 9; i++) parts.push([Math.round(2100 + dice() * 2600), 0.05, dice() * 6.283])
  parts.push([PITCH + 3, 0.45, 1], [PITCH * 2 + 5, 0.25, 2])
  let peak = 0
  for (let i = 0; i < rate; i++) {
    const t = (i / rate) * 2 * Math.PI
    let v = 0
    for (const [hz, loud, phase] of parts) v += Math.sin(t * hz + phase) * loud
    out[i] = v * (0.62 + 0.38 * Math.cos(t * CHOP))
    peak = Math.max(peak, Math.abs(out[i]))
  }
  for (let i = 0; i < rate; i++) out[i] /= peak
  return out
}

interface Voice {
  src: AudioBufferSourceNode
  gain: GainNode
  panner: StereoPannerNode
}

export class Whine {
  private readonly mixer: Mixer
  private readonly voices = new Map<number, Voice>()
  private buffer: AudioBuffer | null = null
  private turned = -1

  constructor(mixer: Mixer) {
    this.mixer = mixer
  }

  get count(): number {
    return this.voices.size
  }

  follow(ear: Ear, blades: readonly Blade[]): void {
    const { now } = this.mixer
    if (now - this.turned < 0.025 && blades.length === this.voices.size) return
    this.turned = now
    const heard = blades
      .map((blade) => ({ blade, tone: toneOf(ear, blade) }))
      .sort((a, b) => b.tone.db - a.tone.db)
      .slice(0, VOICES)
    for (const [id, voice] of this.voices) if (!heard.some(({ blade }) => blade.id === id)) this.end(id, voice)
    for (const { blade, tone } of heard) {
      const voice = this.voices.get(blade.id) ?? this.begin(blade.id, tone)
      voice.gain.gain.setTargetAtTime(gainOf(tone.db), now, FOLLOW)
      voice.src.playbackRate.setTargetAtTime(tone.rate, now, FOLLOW)
      voice.panner.pan.setTargetAtTime(tone.pan, now, FOLLOW)
    }
  }

  tidy(): void {
    if (this.voices.size && this.mixer.now - this.turned > STALE) this.rest()
  }

  rest(): void {
    for (const [id, voice] of this.voices) this.end(id, voice)
  }

  private begin(id: number, tone: Tone): Voice {
    const { ctx, now, buses } = this.mixer
    if (!this.buffer) {
      const wave = ring(ctx.sampleRate)
      this.buffer = ctx.createBuffer(1, wave.length, ctx.sampleRate)
      this.buffer.copyToChannel(wave, 0)
    }
    const src = ctx.createBufferSource()
    const gain = ctx.createGain()
    const panner = ctx.createStereoPanner()
    src.buffer = this.buffer
    src.loop = true
    src.playbackRate.value = tone.rate
    gain.gain.value = 0
    panner.pan.value = tone.pan
    src.connect(gain).connect(panner).connect(buses.world)
    src.start(now)
    const voice = { src, gain, panner }
    this.voices.set(id, voice)
    return voice
  }

  private end(id: number, { src, gain, panner }: Voice): void {
    const { now } = this.mixer
    gain.gain.setTargetAtTime(0, now, FOLLOW)
    src.onended = () => panner.disconnect()
    src.stop(now + FOLLOW * 8)
    this.voices.delete(id)
  }
}
