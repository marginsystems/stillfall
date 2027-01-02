import { Quaternion, Vector3 } from 'three'
import type { Group } from 'three'
import type { WeaponId } from '../../sim/kinds.ts'
import type { Vec3 } from '../../sim/level.ts'
import type { Frame, Round } from '../contract.ts'
import type { Air } from './light.ts'
import { bulletRings, lathe, metal } from './metal.ts'
import { overlay, Pool, strip } from './pool.ts'
import { TUNNELS } from './rain.ts'
import type { Rain } from './rain.ts'
import type { Books } from './textures.ts'
import type { Town } from './town.ts'
import { clamp, smooth } from './util.ts'
import { TRAIL_F, TRAIL_V, WAKE_F, WAKE_V, wakeShape } from './wake.ts'

interface Caliber {
  size: number
  tracer: number
  width: number
  wake: number
  reach: number
  tunnel: number
  power: number
}

const BRIEF = 0.6
const CALIBER: Record<WeaponId, Caliber> = {
  pistol: { size: 0.03, tracer: 2.5, width: 0.006, wake: 0.035, reach: 3, tunnel: 0.14, power: 0.6 },
  carbine: { size: 0.042, tracer: 5, width: 0.008, wake: 0.05, reach: 4.5, tunnel: 0.2, power: 1 },
  repeater: { size: 0.038, tracer: 5.5, width: 0.007, wake: 0.045, reach: 4.5, tunnel: 0.18, power: 0.9 },
  sniper: { size: 0.052, tracer: 9, width: 0.011, wake: 0.075, reach: 8, tunnel: 0.28, power: 1.4 },
  heavy: { size: 0.075, tracer: 8, width: 0.016, wake: 0.09, reach: 5.5, tunnel: 0.3, power: 1.5 },
}

interface Track {
  id: number
  weapon: WeaponId
  foe: number
  own: boolean
  hero: boolean
  calm: number
  live: boolean
  head: Vector3
  from: Vector3
  dir: Vector3
  speed: number
  flown: number
  gone: number
  spin: number
  lit: number
  amb: Vector3
  probe: number
  seed: number
  far: number
}

const MAX = 48
const LINGER = 0.35
const Z = new Vector3(0, 0, 1)
const COPPER: [number, number, number] = [0.84, 0.47, 0.32]

export class Rounds {
  readonly trails: Pool
  readonly wakes: Pool
  readonly heroWake: Pool
  readonly slugs: Pool
  readonly heroSlug: Pool
  heroOn = false
  heroDist = 0
  hush = 0
  bending = false
  private readonly air: Air
  private readonly rain: Rain
  private readonly tracks: Track[] = []
  private readonly order: Track[] = []
  private readonly q = new Quaternion()
  private readonly roll = new Quaternion()
  private readonly shots: Vector3[] = Array.from({ length: 8 }, () => new Vector3(1e9, 0, 0))
  private shotAt = 0

  constructor(air: Air, rain: Rain, books: Books, town: Town, group: Group) {
    this.air = air
    this.rain = rain
    for (let i = 0; i < MAX; i++)
      this.tracks.push({
        id: -1,
        weapon: 'carbine',
        foe: 0,
        own: false,
        hero: false,
        calm: 1,
        live: false,
        head: new Vector3(),
        from: new Vector3(),
        dir: new Vector3(),
        speed: 0,
        flown: 0,
        gone: Infinity,
        spin: 0,
        lit: 1,
        amb: new Vector3(),
        probe: 0,
        seed: 0,
        far: 0,
      })
    this.trails = new Pool(MAX, 5, strip(48), overlay(air.u, TRAIL_V, TRAIL_F), {
      name: 'trails',
      order: 24,
      mirrored: true,
    })
    const shared = { ...air.u, tWisp: { value: books.solid }, tWispLit: { value: books.litA } }
    const wake = overlay(shared, WAKE_V, WAKE_F)
    this.wakes = new Pool(10, 5, wakeShape(2, 24, 40), wake, { name: 'wakes', order: 25 })
    this.heroWake = new Pool(1, 5, wakeShape(3, 100, 128), wake, { name: 'hero wake', order: 26 })
    const copper = metal(town.with(air.u), COPPER, 0)
    this.slugs = new Pool(MAX, 4, lathe(bulletRings(8), 16), copper, { name: 'rounds', order: 0 })
    this.heroSlug = new Pool(1, 4, lathe(bulletRings(48), 128), copper, { name: 'hero round', order: 0 })
    group.add(this.trails.mesh, this.wakes.mesh, this.heroWake.mesh, this.slugs.mesh, this.heroSlug.mesh)
  }

  fired(at: Vec3): void {
    this.shots[this.shotAt].set(at[0], at[1], at[2])
    this.shotAt = (this.shotAt + 1) % this.shots.length
  }

  private isOwn(r: Round, eye: Vector3): boolean {
    if (r.team !== 0) return false
    for (const s of this.shots) if (Math.hypot(s.x - r.from[0], s.y - r.from[1], s.z - r.from[2]) < 1.5) return true
    return Math.hypot(eye.x - r.from[0], eye.y - r.from[1], eye.z - r.from[2]) < 1.6
  }

  private claim(r: Round, eye: Vector3): Track | null {
    let pick: Track | null = null
    let far: Track | null = null
    for (const t of this.tracks) {
      if (t.id === r.id && t.live) return t
      if (!t.live && (!pick || t.gone > pick.gone)) pick = t
      if (!far || t.head.distanceToSquared(eye) > far.head.distanceToSquared(eye)) far = t
    }
    if (!pick && r.hero) pick = far
    if (!pick) return null
    pick.id = r.id
    pick.weapon = r.weapon
    pick.foe = r.team === 1 ? 1 : 0
    pick.own = this.isOwn(r, eye)
    pick.live = true
    pick.gone = 0
    pick.from.set(r.from[0], r.from[1], r.from[2])
    pick.seed = this.air.dice.next()
    pick.spin = pick.seed * 6.28
    pick.probe = -1
    return pick
  }

  set(list: readonly Round[], frame: Frame): void {
    const eye = this.air.eye.setFromMatrixPosition(frame.camera.matrixWorld)
    this.heroOn = false
    for (const t of this.tracks) {
      if (!t.live || list.some((r) => r.id === t.id)) continue
      t.live = false
      t.gone = 0
    }
    for (const r of list) if (r.hero) this.claim(r, eye)
    for (const r of list) {
      const t = this.claim(r, eye)
      if (!t) continue
      t.hero = r.hero
      t.calm = r.calm ? 0.3 : 1
      if (r.calm) t.from.set(r.from[0], r.from[1], r.from[2])
      t.head.set(r.pos[0], r.pos[1], r.pos[2])
      t.dir.set(r.vel[0], r.vel[1], r.vel[2])
      t.speed = t.dir.length()
      if (t.speed > 1e-3) t.dir.divideScalar(t.speed)
      else t.dir.set(0, 0, -1)
      t.flown = Math.max(
        0,
        (t.head.x - t.from.x) * t.dir.x + (t.head.y - t.from.y) * t.dir.y + (t.head.z - t.from.z) * t.dir.z,
      )
      const turn = Math.min(frame.dt * 2400, Math.max(frame.real, 0) * 14)
      if (frame.dt > 0) t.spin = (t.spin + turn) % 628.318
      if (r.hero) {
        this.heroOn = true
        this.heroDist = t.head.distanceTo(eye)
      }
    }
    if (this.heroOn) this.hush = 1
    else this.hush = Math.max(0, this.hush - frame.real / (frame.slow > 0.99 ? 2.2 : 0.35))
  }

  draw(dt: number): void {
    const air = this.air
    const slowAll = this.heroOn ? 1 : smooth(0.15, 0.7, air.slow)
    let trails = 0
    let slugs = 0
    let wakes = 0
    let heroes = 0
    this.order.length = 0
    for (const t of this.tracks) {
      if (!t.live) {
        if (t.gone > LINGER) continue
        t.gone += t.hero && this.heroOn ? dt * 8 : dt
        if (slowAll < 0.01) {
          t.gone = Infinity
          continue
        }
      }
      const c = CALIBER[t.weapon]
      const slow = t.hero ? 1 : slowAll
      t.far = t.head.distanceTo(air.eye)
      t.probe -= Math.abs(dt)
      if (t.probe < 0) {
        t.probe = 0.05
        t.lit = air.sunlit(t.head.x, t.head.y, t.head.z)
        const a = air.ambient(t.head.x, t.head.y, t.head.z)
        t.amb.set(a.r, a.g, a.b)
      }
      const fade = t.live ? 1 : 1 - smooth(0, LINGER, t.gone)
      if (slow > 0.01) this.order.push(t)

      const hide = t.own && !t.hero ? 1.2 * (1 - slow) : 0
      const room = t.flown - hide
      const size = t.hero
        ? Math.max(c.size, 0.05) * clamp(1.3 + (t.far - 0.5) * 0.8, 1.3, 2.4)
        : c.size * clamp(1 + t.far * 0.05, 1, t.foe ? 2.4 : 1.8)
      if (room > 0.01) {
        const hotLen = Math.min(room, c.tracer)
        const reach = c.reach * (t.foe ? 1 : 0.7)
        const coldLen = Math.min(room, t.hero ? 4 : reach + (BRIEF - reach) * this.hush)
        const len = hotLen + (coldLen - hotLen) * slow
        const P = this.trails
        const o = trails++ * 20
        const back = t.live ? size * 0.4 * slow : 0
        P.put(o, t.head.x - t.dir.x * back, t.head.y - t.dir.y * back, t.head.z - t.dir.z * back, t.flown)
        P.put(o + 4, t.dir.x, t.dir.y, t.dir.z, len)
        P.put(o + 8, slow, t.foe, c.width * 0.6, c.wake * (t.foe ? 0.85 : 0.45) * (t.hero ? 0.8 * t.calm : 1))
        const power = slow > 0.5 ? (t.hero ? 0.25 : c.power) : c.power * (t.own ? 0.6 : 0.8)
        P.put(o + 12, power, t.seed, t.lit, fade * t.calm)
        P.put(o + 16, t.speed, t.live ? 0 : t.gone, t.hero ? 1 : 0, 0)
      }
      if (!t.live || slow < 0.05) continue
      if (t.own && !t.hero && t.flown < 0.3) continue

      this.q.setFromUnitVectors(Z, t.dir).multiply(this.roll.setFromAxisAngle(Z, t.spin))
      const S = t.hero ? this.heroSlug : this.slugs
      const so = t.hero ? 0 : slugs++ * 16
      const grow = smooth(0.05, 0.5, slow)
      S.put(so, t.head.x, t.head.y, t.head.z, size * grow)
      S.put(so + 4, this.q.x, this.q.y, this.q.z, this.q.w)
      S.put(
        so + 8,
        size * grow * (t.weapon === 'pistol' ? 1.5 : 1),
        t.lit,
        t.hero ? 0.008 : t.foe ? 1.2 : 0.2,
        t.hero ? 1 : 0.4,
      )
      S.put(so + 12, t.seed, t.amb.x, t.amb.y, t.amb.z)

      if (t.hero || (wakes < 10 && t.far < 30)) {
        const W = t.hero ? this.heroWake : this.wakes
        const wo = t.hero ? 0 : wakes++ * 20
        if (t.hero) heroes = 1
        const len = Math.max(0.01, Math.min(t.flown, t.hero ? 1.8 : 1.5 + c.reach * 0.12))
        W.put(wo, t.head.x, t.head.y, t.head.z, size)
        W.put(wo + 4, t.dir.x, t.dir.y, t.dir.z, len)
        W.put(wo + 8, t.flown, t.spin, t.hero ? 0 : t.foe, t.seed)
        W.put(wo + 12, t.lit, slow * t.calm * (t.hero ? 1 : 1 - smooth(18, 30, t.far)), t.hero ? 1 : 0, t.hero ? 20 : 6)
        W.put(wo + 16, t.speed, t.hero ? 0.06 : 0.25, -0.2, t.hero ? 5 : 4)
      }
    }
    this.trails.show(trails)
    this.slugs.show(slugs)
    this.wakes.show(wakes)
    this.heroSlug.show(heroes)
    this.heroWake.show(heroes)
    this.bending = slowAll > 0.01 && trails > 0
    this.tunnels()
  }

  private tunnels(): void {
    const list = this.order
    const eye = this.air.eye
    for (const t of list) {
      const along = clamp(
        (eye.x - t.from.x) * t.dir.x + (eye.y - t.from.y) * t.dir.y + (eye.z - t.from.z) * t.dir.z,
        0,
        t.flown,
      )
      t.far =
        t.hero && t.live
          ? -1
          : Math.hypot(
              t.from.x + t.dir.x * along - eye.x,
              t.from.y + t.dir.y * along - eye.y,
              t.from.z + t.dir.z * along - eye.z,
            )
    }
    list.sort(byFar)
    let n = 0
    for (const t of list) {
      if (n >= TUNNELS || t.far > 20) break
      const c = CALIBER[t.weapon]
      const k = t.live ? 1 : 1 - smooth(0.1, LINGER, t.gone)
      this.rain.tunA[n].set(t.from.x, t.from.y, t.from.z, c.tunnel * (t.hero ? 0.6 * t.calm : 1))
      this.rain.tunB[n].set(t.head.x, t.head.y, t.head.z, k)
      const along = clamp(
        (eye.x - t.from.x) * t.dir.x + (eye.y - t.from.y) * t.dir.y + (eye.z - t.from.z) * t.dir.z,
        0,
        t.flown,
      )
      this.rain.tunC[n].set(t.speed, t.flown % 8, t.live ? 0 : t.gone, t.flown - along)
      n++
    }
    this.rain.tunnels.value = n
  }

  clear(): void {
    for (const t of this.tracks) {
      t.live = false
      t.gone = Infinity
      t.id = -1
    }
    for (const s of this.shots) s.set(1e9, 0, 0)
    this.heroOn = false
    this.hush = 0
    this.draw(0)
  }
}

const byFar = (a: Track, b: Track): number => a.far - b.far
