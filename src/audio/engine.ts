import type { GadgetId, WeaponId } from '../sim/kinds.ts'
import type { Surface, Vec3 } from '../sim/level.ts'
import type { Bank } from './bank.ts'
import type { Cue, Ear } from './contract.ts'
import { lobbed } from './lobs.ts'
import { carve, fireName, isKnown, reloadRate, strikes } from './gadgets.ts'
import { BOLT, GUNS, partName, SPECS } from './mix.ts'
import type { Stage } from './mix.ts'
import { Mixer } from './mixer.ts'
import type { Bed, Voice } from './mixer.ts'
import { Spree } from './spree.ts'
import { Whine } from './whine.ts'
import { airCut, clamp, cleanEar, finite, mix, place, seeded, slowRate, smooth, travel } from './space.ts'

export interface EngineOptions {
  seed?: number
  ambience?: boolean
}

const db = (g: number): number => 20 * Math.log10(Math.max(1e-4, g))
const DRY: readonly Surface[] = ['water', 'cloth', 'flesh']
const HANDS_SLOW = 0.62
const TICKS_FROM = 1.5
const TICK = 1
const AHEAD = 0.15
const FUSE = 0.055
const TEETH = 4
const BRAKE = 0.66
const HUSHED = 2600

export class Engine {
  readonly mixer: Mixer
  private beds: Record<string, Bed | null> = {}
  private started = false
  private heard = false
  private weapon: WeaponId = 'carbine'
  private hands: Voice[] = []
  private held: Voice | null = null
  private tick: Voice | null = null
  private nextTick = Infinity
  private pendingBolt = false
  private piercedAt = -10
  private cinema: Voice | null = null
  private filming = false
  private filmSince = 0
  private nextBeat = 0
  private nextThunder = 0
  private lastShot = -10
  private burst = 0
  private shock = 0
  private shockAt = 0
  private foot = 1
  private teeth = 0
  private ambience: boolean
  private spree: Spree
  private whine: Whine
  private loading: Voice | null = null
  private gadget: GadgetId | null = null

  constructor(ctx: BaseAudioContext, bank: Bank, options: EngineOptions = {}) {
    this.mixer = new Mixer(ctx, bank, seeded(options.seed ?? 1977))
    this.ambience = options.ambience ?? true
    this.whine = new Whine(this.mixer)
    this.spree = new Spree(this.mixer, options.seed ?? 1977)
  }

  start(t: number): void {
    if (this.started) return
    this.started = true
    const m = this.mixer
    m.now = t
    for (const name of ['rain', 'wind', 'storm', 'roof', 'room', 'hum', 'music', 'slow.drone', 'cinema.hold'])
      this.beds[name] = this.ambience || name.includes('.') ? m.bed(name) : null
    this.spree.start()
    this.nextThunder = t + 6 + m.rand() * 8
    this.apply(true)
  }

  private get ear(): Ear {
    return this.mixer.ear
  }

  listen(ear: Ear, t: number): void {
    const m = this.mixer
    this.advance(t)
    m.follow(cleanEar(ear, m.ear))
    if (this.started) this.whine.follow(m.ear, ear.blades ?? [])
    this.apply(!this.heard)
    this.heard = true
  }

  advance(t: number): void {
    const m = this.mixer
    if (t > m.now) m.now = t
    if (!this.started) return
    m.tidy()
    this.whine.tidy()
    const { slow, health, shelter } = this.ear
    const low = 1 - smooth(0.1, 0.5, health)
    if (m.now >= this.nextTick - AHEAD) {
      const due = Math.max(this.nextTick, m.now)
      this.tick = slow > 0.5 ? m.play('slow.tick', { delay: due - m.now }) : null
      this.nextTick = due + TICK
    }
    if (low > 0.05 && m.now >= this.nextBeat) {
      const calm = slow * (1 - low * 0.5)
      m.play('heart', { more: db(0.35 + 0.65 * low), rate: mix(1, 0.8, calm) })
      this.nextBeat = m.now + mix(mix(0.85, 0.55, low), 1.5, calm)
    }
    if (this.ambience && m.now >= this.nextThunder) {
      m.play('thunder', { more: -5 * shelter, cut: mix(16000, 500, shelter) })
      this.nextThunder = m.now + 22 + m.rand() * 30
    }
    if (this.filming && m.now - this.filmSince > 12) this.film(false)
  }

  private hold(on: boolean, delay = 0): void {
    const m = this.mixer
    m.stop(this.held, on ? 0.1 : 0.15)
    m.stop(this.tick, 0.05)
    this.tick = null
    this.held = on ? m.play('slow.on', { delay }) : null
    this.nextTick = on ? m.now + delay + TICKS_FROM : Infinity
  }

  rest(t: number): void {
    this.advance(t)
    this.dropHands()
    this.whine.rest()
    this.hold(false)
    this.spree.rest()
    this.shock = 0
    if (this.filming) this.film(false, true)
    this.mixer.ear = { ...this.ear, slow: 0, health: 1 }
    this.apply(false)
  }

  private halt(what: 'called' | 'begun' | 'ended', seconds: number): void {
    const m = this.mixer
    if (what === 'begun') return
    if (what === 'ended') {
      this.hold(false)
      m.play('slow.off')
      return
    }
    m.play('kill.tower', { more: 3, rate: 0.75 })
    m.play('kill.tower', { more: -3, rate: 1.5, delay: 0.02 })
    m.duck(5, 1)
    this.hold(true, Math.max(0, seconds - BRAKE))
    this.nextBeat = Math.max(this.nextBeat, m.now + seconds + 0.6)
  }

  private shockNow(): number {
    return this.shock * Math.exp(-Math.max(0, this.mixer.now - this.shockAt) / 0.8)
  }

  private apply(snap: boolean): void {
    const m = this.mixer
    if (!this.started) return
    const { slow, shelter, health } = this.ear
    const low = 1 - smooth(0.1, 0.45, health)
    const shock = this.shockNow()
    m.setShelter(shelter, snap)
    m.setSlow(slow, Math.max(low * 0.45, shock < 0.03 ? 0 : shock, (this.ear.deaf ?? 0) * 0.95), snap)
    const tau = snap ? 0.08 : 0.25
    const b = this.beds
    const outside = 1 - shelter
    m.fade(b.rain, outside * (1 - 0.4 * slow), tau)
    m.fade(b.wind, outside, tau)
    m.fade(b.storm, 1 - 0.6 * shelter, tau)
    m.fade(b.roof, shelter, tau)
    m.fade(b.room, shelter, tau)
    m.fade(b.hum, 0.8 + 0.4 * shelter, tau)
    m.fade(b.music, 1 - 0.6 * slow, tau)
    m.fade(b['slow.drone'], this.filming ? slow * 0.5 : slow, snap ? 0.05 : slow > 0.5 ? 0.12 : 0.08)
  }

  private readonly skids = new Map<number, Voice>()

  private dropHands(): void {
    for (const v of this.hands) if (v.start > this.mixer.now) this.mixer.stop(v)
    this.hands = []
    this.mixer.stop(this.loading, 0.08)
    this.loading = null
  }

  private handle(kind: GadgetId, what: 'fire' | 'draw' | 'reload', variant: number, seconds: number): void {
    if (!isKnown(kind)) return
    const m = this.mixer
    this.dropHands()
    this.gadget = kind
    if (what === 'fire') {
      m.play(fireName(kind, variant))
      if (kind === 'saw') m.duck(4, 0.3)
    } else if (what === 'draw') m.play(`${kind}.draw`)
    else {
      const stretch = Math.pow(slowRate(this.ear.slow), 0.35) / mix(1, HANDS_SLOW, this.ear.slow)
      this.loading = m.play(`${kind}.reload`, { rate: reloadRate(kind, seconds, stretch) })
    }
  }

  private clank(kind: GadgetId, variant: number, at: Vec3, surface: Surface, power: number): void {
    if (!isKnown(kind)) return
    for (const s of strikes(kind, variant, surface, power)) this.mixer.play(s.name, { at, more: s.more, rate: s.rate })
  }

  private blade(cue: Extract<Cue, { type: 'knife' }>): void {
    const m = this.mixer
    if (cue.what === 'draw') {
      this.dropHands()
      m.play('knife.draw')
      return
    }
    if (cue.own) this.dropHands()
    const heavy = cue.blow === 'stab' || cue.blow === 'hack'
    m.play('knife.swing', { at: cue.own ? undefined : cue.at, rate: heavy ? 0.84 : 1, more: heavy ? 1 : 0 })
  }

  private lob(cue: Extract<Cue, { type: 'lob' }>): void {
    const m = this.mixer
    for (const s of lobbed(cue)) {
      const at = cue.what === 'ready' || (cue.what === 'throw' && cue.own) ? undefined : cue.at
      const far = at ? travel(place(this.ear, at).distance) : 0
      const v = m.play(s.name, { at, more: s.more, rate: s.rate, delay: s.wait + (cue.what === 'burst' ? far : 0) })
      if (v && cue.what === 'ready') this.hands.push(v)
    }
    if (cue.what === 'burst' && cue.kind === 'flash') m.duck(5, 0.8)
  }

  private sequence(w: WeaponId, stages: readonly Stage[], seconds: number, more = 0): void {
    this.dropHands()
    const stretch = 1 / mix(1, HANDS_SLOW, this.ear.slow)
    for (const [part, share, extra, rate = 1] of stages) {
      const v = this.mixer.play(partName(w, part), {
        delay: share * seconds * stretch,
        more: more + extra,
        rate,
        align: part !== 'cloth',
      })
      if (v) this.hands.push(v)
    }
  }

  private film(on: boolean, quiet = false): void {
    const m = this.mixer
    if (on === this.filming) return
    this.filming = on
    const bed = this.beds['cinema.hold'] ?? null
    if (on) {
      this.filmSince = m.now
      if (this.weapon === 'sniper' && this.hands.some((v) => v.start > m.now)) this.pendingBolt = true
      this.dropHands()
      this.cinema = m.play('cinema.on')
      if (bed) {
        bed.gain.gain.cancelScheduledValues(m.now)
        bed.gain.gain.setTargetAtTime(bed.base, m.now + 1.2, 0.5)
        bed.level = 1
      }
      return
    }
    m.stop(this.cinema, 0.25)
    this.cinema = null
    if (bed) {
      bed.gain.gain.cancelScheduledValues(m.now)
      bed.gain.gain.setTargetAtTime(0, m.now, 0.1)
      bed.level = 0
    }
    if (!quiet) {
      m.play('cinema.off')
      if (this.pendingBolt) this.sequence('sniper', BOLT, 1.05, 1)
    }
    this.pendingBolt = false
  }

  private pierce(at: Vec3): void {
    const m = this.mixer
    const pan = place(this.ear, at).pan * 0.4
    if (!m.play('pierce', { pan })) return
    this.piercedAt = m.now
    m.hush(['head', 'marker', 'impact'], 0.05)
    this.spree.pierce()
    m.duck(8, 1)
    if (!this.filming) return
    m.stop(this.cinema, 0.3)
    this.cinema = null
    const bed = this.beds['cinema.hold'] ?? null
    if (bed) {
      bed.gain.gain.cancelScheduledValues(m.now)
      bed.gain.gain.setTargetAtTime(bed.base * 0.25, m.now, 0.15)
      bed.level = 0.25
    }
  }

  private shot(w: WeaponId, at: Vec3, own: boolean, quiet = false): void {
    const m = this.mixer
    const g = GUNS[w]
    if (!g) return
    const inside = this.ear.shelter
    const room = g.room - (SPECS.get('tail.room')?.level ?? -24)
    if (own) {
      this.weapon = w
      this.gadget = null
      this.dropHands()
      this.burst = m.now - this.lastShot < (w === 'pistol' ? 0.45 : 0.2) ? Math.min(1, this.burst + 0.25) : 0
      this.lastShot = m.now
      const ease = -2.5 * this.burst
      if (quiet) {
        m.play(`shot.${w}`, { more: ease - 7, cut: HUSHED })
        if (inside > 0.05) m.play('tail.room', { more: room + ease - 12 + db(inside) })
        return
      }
      m.play(`shot.${w}`, { more: ease })
      const tail = ease - 4 * this.burst
      const big = w === 'sniper' || w === 'pistol'
      if (inside < 0.95) m.play(`tail.${w}`, { more: tail + db(1 - inside * (big ? 0.7 : 1)) })
      else if (big) m.play(`tail.${w}`, { more: -10 })
      if (inside > 0.05) m.play('tail.room', { more: room + tail + db(inside) })
      m.duck(g.duck, w === 'sniper' ? 0.6 : w === 'pistol' ? 0.45 : 0.25)
      return
    }
    const d = place(this.ear, at).distance
    const delay = travel(d)
    if (quiet) {
      if (d < 40) m.play(`shot.${w}`, { at, delay, cut: HUSHED, more: -18 - 4 * inside })
      return
    }
    const farness = smooth(12, 45, d)
    const wall = inside * smooth(10, 25, d)
    const cut = Math.min(airCut(d * 1.3), mix(20000, 1800, wall))
    const more = -3 - 4 * wall
    if (farness < 0.97) m.play(`shot.${w}`, { at, delay, cut, more: more + db(Math.sqrt(1 - farness)) })
    if (farness > 0.03)
      m.play(`far.${w}`, { at, delay, cut: Math.max(cut * 1.5, 1400), more: more + db(Math.sqrt(farness)) })
    const tail = more + 4 * farness
    if (inside < 0.95) m.play(`tail.${w}`, { at, delay, more: tail + db(1 - inside) })
    if (inside > 0.05) m.play('tail.room', { at, delay, more: room + more + db(inside) })
    if (d < 25) m.duck(g.duck * 0.5, 0.2)
  }

  play(cue: Cue, t: number): void {
    const m = this.mixer
    this.advance(t)
    switch (cue.type) {
      case 'shot':
        this.shot(cue.weapon, cue.at, cue.own, cue.quiet)
        break
      case 'bolt':
        this.weapon = 'sniper'
        if (this.filming) this.pendingBolt = true
        else this.sequence('sniper', BOLT, 1.05, 1)
        break
      case 'reload':
        if (!GUNS[cue.weapon]) break
        this.weapon = cue.weapon
        this.gadget = null
        this.sequence(cue.weapon, GUNS[cue.weapon].reload, clamp(finite(cue.seconds, 2), 0.3, 10))
        break
      case 'draw':
        if (!GUNS[cue.weapon]) break
        this.weapon = cue.weapon
        this.gadget = null
        this.dropHands()
        m.play(`draw.${cue.weapon}`)
        break
      case 'empty':
        if (this.gadget === 'tools') m.play('tools.draw', { more: -6 })
        else m.play(this.gadget ? 'dry.heavy' : `dry.${this.weapon}`)
        break
      case 'impact':
        if (cue.surface === 'flesh' && m.now - this.piercedAt < 0.1) break
        m.play(`impact.${cue.surface}`, { at: cue.at })
        break
      case 'whiz':
        m.play('whiz', { at: cue.at })
        break
      case 'casing':
        m.play('casing', { at: cue.at, rate: this.weapon === 'sniper' ? 0.82 : this.weapon === 'pistol' ? 0.9 : 1 })
        break
      case 'shatter':
        m.play('shatter', { at: cue.at })
        break
      case 'explode': {
        const d = place(this.ear, cue.at).distance
        const delay = travel(d)
        const near = 1 - smooth(5, 40, d)
        const boom = Math.max(delay, FUSE)
        m.play('kill.fuse', { more: -3 - 9 * (1 - near) })
        m.play('explode', { at: cue.at, delay: boom, cut: Math.max(1500, airCut(d * 0.7)) })
        m.play('tail.sniper', { at: cue.at, delay: boom, more: -4, rate: 0.8 })
        m.duck(4 + 6 * near, 1.2)
        if (near > 0.3) {
          this.shock = Math.max(0.7 * near, this.shockNow())
          this.shockAt = m.now + 0.15
        }
        break
      }
      case 'step': {
        const loud = clamp(finite(cue.loud, 0.7), 0, 1.5)
        if (loud <= 0.01) break
        const more = db(0.25 + 0.75 * loud)
        this.foot = -this.foot
        const o = cue.own ? { more: more - 6, pan: this.foot * 0.12 } : { more, at: cue.at }
        m.play(`step.${cue.surface}`, o)
        if (this.ear.shelter < 0.5 && !DRY.includes(cue.surface))
          m.play('wet', { ...o, more: o.more + db(1 - this.ear.shelter) })
        break
      }
      case 'skid': {
        m.stop(this.skids.get(cue.id) ?? null, 0.12)
        this.skids.delete(cue.id)
        if (!cue.on) break
        const o = { more: db(0.3 + 0.7 * clamp(finite(cue.loud, 1), 0, 1)), at: cue.own ? undefined : cue.at }
        const voice = m.play(`skid.${cue.wet ? 'wet' : 'dry'}`, o)
        if (voice) this.skids.set(cue.id, voice)
        break
      }
      case 'land':
        m.play('land', { more: db(0.3 + 0.7 * clamp(finite(cue.loud, 0.6), 0, 1.5)) })
        break
      case 'marker':
        if (m.now - this.piercedAt < 0.1) break
        if (cue.kill) this.spree.mark(cue.head)
        else if (cue.head) m.play('head', { delay: 0.02 })
        else m.play('marker', { delay: 0.02, take: this.teeth++ % TEETH })
        break
      case 'hurt': {
        const a = clamp(finite(cue.amount, 0.5), 0, 1.5)
        if (a > 0) m.play('hurt', { more: db(0.45 + 0.55 * Math.min(1, a * 1.5)) })
        break
      }
      case 'death':
        if (cue.own) {
          this.dropHands()
          this.spree.die()
          m.play('down')
          m.duck(8, 1.5)
          this.shock = 0.8
          this.shockAt = m.now + 0.8
        } else m.play('fall', { at: cue.at })
        break
      case 'slow':
        this.hold(cue.on)
        if (cue.on) this.nextBeat = Math.max(this.nextBeat, m.now + 0.6)
        else m.play('slow.off')
        break
      case 'halt':
        this.halt(cue.what, cue.seconds)
        break
      case 'cinema':
        this.film(cue.on)
        break
      case 'kill':
        this.spree.kill(cue.chain, cue.streak, cue.calls, m.now - this.piercedAt < 0.1)
        break
      case 'gadget':
        this.handle(cue.kind, cue.what, cue.variant, cue.seconds)
        break
      case 'clank':
        this.clank(cue.kind, cue.variant, cue.at, cue.surface, cue.power)
        break
      case 'knife':
        this.blade(cue)
        break
      case 'lob':
        if (cue.what === 'ready') this.dropHands()
        this.lob(cue)
        break
      case 'cut':
        for (const s of carve(cue.surface, cue.blow === 'stab' || cue.blow === 'hack'))
          m.play(s.name, { at: cue.own ? undefined : cue.at, more: s.more, rate: s.rate })
        break
      case 'pierce':
        this.pierce(cue.at)
        break
      case 'clash':
        m.play('clash', { at: cue.at })
        break
      case 'boss':
        m.play('boss', { at: cue.at })
        m.duck(5, 3)
        this.spree.say(['warn'], 0.9)
        break
      case 'ui':
        if (cue.name === 'start') {
          this.rest(m.now)
          this.spree.reset()
          this.spree.say(['start'], 0.45)
        } else if (cue.name === 'win' || cue.name === 'lose') this.spree.end(cue.name)
        if (cue.name === 'minute') {
          m.play('kill.tower', { more: -4 })
          this.spree.say(['minute'], 0.35)
        } else m.play(`ui.${cue.name}`, { delay: cue.name === 'streak' ? 0.15 : 0 })
        break
    }
  }
}
