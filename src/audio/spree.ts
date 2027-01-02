import { Announcer, linesFor } from './announcer.ts'
import type { Line, Spoken } from './announcer.ts'
import { BEDS, Chain, confirmFor, envelope, hypeFor, RUBY, TOP, UNISON } from './chain.ts'
import type { Layer } from './chain.ts'
import type { Callout } from './contract.ts'
import type { Bed, Mixer, Voice } from './mixer.ts'
import { finite, seeded } from './space.ts'
import type { Span } from './space.ts'

const SAME = 0.08
const AFTER = 0.01
const LEAD = RUBY + 0.04
const RELEASE = 1.1
const YIELD = 4
const BADGE: Span = [0.08, 0.52]
const SWELL = 0.6
const isList = (calls: unknown): calls is readonly Callout[] => Array.isArray(calls)

export class Spree {
  private mixer: Mixer
  private announcer: Announcer
  private chain = new Chain()
  private voices = new Map<number, Voice>()
  private beds: (Bed | null)[] = []
  private shape: { at: number; levels: number[]; from: number[] } | null = null
  private marked: Voice[] = []
  private markedAt = -10
  private confirmedAt = -10
  private confirmed: Voice[] = []
  private calls: readonly Callout[] = []

  constructor(mixer: Mixer, seed: number) {
    this.mixer = mixer
    this.announcer = new Announcer(
      (line) => (mixer.bank.get(`vo.${line}`) ?? []).map((t) => (t.mark > 0 ? t.mark : t.length)),
      seeded(seed ^ 0x5bd1),
    )
  }

  start(): void {
    this.beds = BEDS.map((name) => this.mixer.bed(name, true))
  }

  private ring(layers: readonly Layer[]): Voice[] {
    return layers.flatMap((l) => {
      const v = this.mixer.play(l.name, { rate: l.rate, more: l.more, pan: l.pan, delay: AFTER + l.delay })
      return v ? [v] : []
    })
  }

  private confirm(chain: number, calls: readonly Callout[], pierced: boolean): Voice[] {
    const c = confirmFor(chain, calls, pierced)
    if (!pierced) this.mixer.duck(c.duck, 0.3 + 0.1 * c.step)
    return this.ring(c.layers)
  }

  mark(head: boolean): void {
    const now = this.mixer.now
    if (now - this.confirmedAt < SAME) return
    this.marked = this.confirm(1, head ? ['head'] : [], false)
    this.markedAt = now
  }

  forget(): void {
    for (const v of this.marked) this.mixer.stop(v, 0.02)
    this.marked = []
  }

  pierce(): void {
    if (this.mixer.now - this.markedAt < SAME) this.forget()
    this.mixer.hush(['kill'], SAME)
  }

  kill(chain: number, streak: number, calls: readonly Callout[], pierced: boolean): void {
    const m = this.mixer
    const now = m.now
    const count = Math.floor(finite(chain, 0))
    const list = isList(calls) ? calls : []
    if (count >= 1) {
      if (now - this.markedAt < SAME) this.forget()
      const again = now - this.confirmedAt < SAME
      if (again) for (const v of this.confirmed) m.stop(v, 0.02)
      this.calls = again ? [...new Set([...this.calls, ...list])] : list
      this.confirmed = this.confirm(count, this.calls, pierced)
      this.confirmedAt = now
      const from = this.now()
      if (this.chain.hit(count, now)) this.swell(count, from)
    }
    if (list.includes('clash')) this.ring(UNISON)
    this.make()
    this.say(linesFor(count, Math.floor(finite(streak, 0)), list), count >= TOP ? RELEASE : LEAD)
  }

  say(lines: readonly Line[], delay: number): void {
    const m = this.mixer
    const turn = this.announcer.say(lines, m.now, delay)
    if (!turn.cut.length && !turn.play.length) return
    this.silence(turn.cut)
    for (const s of turn.play) {
      const v = m.play(`vo.${s.line}`, { take: s.take, delay: s.start - m.now })
      if (v) this.voices.set(s.id, v)
    }
    this.make()
  }

  private silence(cut: readonly Spoken[]): void {
    for (const s of cut) {
      this.mixer.stop(this.voices.get(s.id) ?? null, 0.06)
      this.voices.delete(s.id)
    }
  }

  private make(): void {
    const m = this.mixer
    const busy = this.announcer.busy(m.now)
    const live = new Set(busy.map((s) => s.id))
    for (const id of this.voices.keys()) if (!live.has(id)) this.voices.delete(id)
    const speech = busy.filter((s) => this.voices.has(s.id)).map((s): Span => [s.start, s.end])
    const badge: Span = [this.confirmedAt + BADGE[0], this.confirmedAt + BADGE[1]]
    m.yieldTo(badge[1] > m.now ? [badge, ...speech] : speech, YIELD)
  }

  private now(): number[] {
    const s = this.shape
    if (!s) return BEDS.map(() => 0)
    const age = this.mixer.now - s.at
    const rise = Math.min(1, age / SWELL)
    const left = this.chain.level(this.mixer.now)
    return s.levels.map((l, i) => (s.from[i] + (l - s.from[i]) * rise) * left)
  }

  private swell(chain: number, from: number[]): void {
    const now = this.mixer.now
    const { levels, rate } = hypeFor(chain)
    this.shape = { at: now, levels, from }
    this.beds.forEach((bed, i) => {
      if (!bed) return
      const p = bed.gain.gain
      p.cancelScheduledValues(now)
      p.setValueAtTime(bed.base * from[i], now)
      p.linearRampToValueAtTime(bed.base * levels[i], now + SWELL)
      for (const [at, k] of envelope()) p.linearRampToValueAtTime(bed.base * levels[i] * k, now + at)
      bed.src.playbackRate.setTargetAtTime(rate, now, 0.2)
      bed.level = levels[i]
    })
  }

  private calm(over: number): void {
    const now = this.mixer.now
    const from = this.now()
    this.chain.stop()
    this.shape = null
    this.beds.forEach((bed, i) => {
      if (!bed) return
      const p = bed.gain.gain
      p.cancelScheduledValues(now)
      p.setValueAtTime(bed.base * from[i], now)
      p.linearRampToValueAtTime(0, now + over)
      bed.level = 0
    })
  }

  die(): void {
    this.calm(0.25)
    this.chain.die(this.mixer.now)
    this.silence(this.announcer.clear(this.mixer.now, 100))
    this.make()
  }

  end(line: Line): void {
    this.calm(0.8)
    this.say([line], 0.35)
  }

  rest(): void {
    this.calm(0.5)
  }

  reset(): void {
    this.calm(0.2)
    this.chain.reset()
    this.silence(this.announcer.reset(this.mixer.now))
    this.make()
  }
}
