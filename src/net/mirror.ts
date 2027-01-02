import { ARENA, obey } from '../sim/arena.ts'
import { createBrain } from '../sim/bots.ts'
import { dragAt, HELD_BODY } from '../sim/bubble.ts'
import { stepBullets } from '../sim/combat.ts'
import { PLAIN } from '../sim/fittings.ts'
import type { Kit } from '../sim/fittings.ts'
import { stepThrown } from '../sim/gadgets.ts'
import { stepLobs } from '../sim/grenades.ts'
import type { Vec3 } from '../sim/level.ts'
import { createPerson, dress, personOf } from '../sim/person.ts'
import type { Actor, Bullet, Controls, Kill, SimEvent, Thrown, World } from '../sim/types.ts'
import { add, clamp, copy, damp, dist, lerp3, mix, scale, sub, up, wrap } from '../sim/vec.ts'
import { WEAPONS } from '../sim/weapons.ts'
import { actor, createWorld, STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import { createHalts } from './halts.ts'
import { createLobs } from './lobs.ts'
import type { Entry } from './messages.ts'
import type { Fresh, LobNews } from './news.ts'
import { trim, writeOrders } from './orders.ts'
import { adopt, differs, keep } from './own.ts'
import type { Own } from './own.ts'
import { EVERY, readSnapshot } from './scene.ts'
import type { Fighter, Scene, Self } from './scene.ts'
import { createTimeline } from './timeline.ts'

const OWN_IDS = 1e6
const SCENES = 64
const THROWS = 32
const NO_BARREL = 255
const WAITING = 90
const SNAP = 1.6
const CATCH_UP = 2
const LEFT = 0.06
const SPENT = 0.03
const AHEAD = 4
const BLIND_OFF = 0.15
const HELD_SCALE = 0.16
const STOPPED_TOWN = 0.04
const MENDS = 60
const MOST_NEWS = 400

interface Given {
  seq: number
  order: Controls
  after: Own
}

interface Shown {
  actor: Actor
  life: number
  fell: number
}

export interface Mirror {
  readonly world: World
  readonly ready: boolean
  readonly delay: number
  readonly mended: number
  round: number
  take(bytes: Uint8Array): void
  restart(): void
  who(list: readonly Entry[]): void
  wear(kit: Kit): void
  step(c: Controls): SimEvent[]
}

const idOf = (f: Fighter): number => f.id + (f.life + 1) * 256

export function createMirror(
  ground: Ground,
  now: () => number,
  send: (bytes: Uint8Array<ArrayBuffer>) => void,
): Mirror {
  const w = createWorld(ground, 1, { ...ARENA, mirror: true })
  const p = w.player
  w.nextId = OWN_IDS
  w.slip = [0, 0, 0]
  const time = createTimeline(now)
  const halts = createHalts()
  const lobs = createLobs(w, OWN_IDS)
  const shown = new Map<number, Shown>()
  const roster = new Map<number, Entry>()
  const behind = new Map<number, number>()
  const mine = new Set<number>()
  const broken = new Map<number, number>()
  let scenes: Scene[] = []
  let wounds: SimEvent[] = []
  let later: Fresh[] = []
  let given: Given[] = []
  let outbox: Controls[] = []
  let seq = 0
  let me = 0
  let life = -1
  let sentAt = 0
  let mended = 0

  function local(id: number): number {
    if (id === me) return p.id
    const coming = scenes.at(-1)?.fighters.find((f) => f.id === id)
    return shown.get(id)?.actor.id ?? (coming ? idOf(coming) : -1)
  }
  const nameOf = (id: number): string => roster.get(id)?.name ?? (id === me ? p.name : 'Custodian')

  function told(k: Kill): Kill {
    const team = (id: number): 0 | 1 => (id === me ? 0 : 1)
    return {
      ...k,
      by: local(k.by),
      victim: local(k.victim),
      byName: nameOf(k.by),
      victimName: nameOf(k.victim),
      byTeam: team(k.by),
      victimTeam: team(k.victim),
    }
  }

  function fall(id: number, e: Extract<SimEvent, { type: 'death' }>): void {
    if (id === me) {
      if (!p.alive) return
      p.alive = false
      p.deadFor = 0
      p.health = 0
      w.slowing = false
      w.events.push({ ...e, id: p.id })
      return
    }
    const s = shown.get(id)
    if (!s?.actor.alive) return
    s.actor.alive = false
    s.fell = s.life
    w.events.push({ ...e, id: s.actor.id })
  }

  function fly(e: Extract<SimEvent, { type: 'shot' }>): void {
    const spec = WEAPONS[e.weapon]
    const by = shown.get(e.id)
    if (!by) return
    const b: Bullet = {
      id: e.bullet,
      owner: by.actor.id,
      team: 1,
      side: by.actor.side,
      weapon: e.weapon,
      pos: copy(e.at),
      prev: copy(e.at),
      vel: scale(e.dir, spec.speed),
      from: copy(e.at),
      age: 0,
      travelled: 0,
      pierce: 0,
      passed: -1,
      glass: false,
      scoped: false,
      slowed: false,
      hero: false,
      whizzed: false,
      dead: false,
    }
    w.bullets.push(b)
    behind.set(b.id, Math.max(0, time.delay + 4))
    w.events.push({ ...e, id: by.actor.id })
  }

  function loft(e: Extract<SimEvent, { type: 'throw' }>): void {
    const by = shown.get(e.id)
    if (!by || !e.vel) return
    const t: Thrown = {
      id: e.thrown,
      kind: e.kind,
      variant: e.variant,
      owner: by.actor.id,
      team: 1,
      side: by.actor.side,
      pos: copy(e.at),
      prev: copy(e.at),
      vel: copy(e.vel),
      from: copy(e.at),
      age: 0,
      bounces: 0,
      pierce: WEAPONS[e.kind].pierce,
      struck: [],
      live: true,
      rest: 0,
      slowed: false,
      glass: false,
    }
    w.thrown.push(t)
    behind.set(t.id, Math.max(0, time.delay + 4))
    w.events.push({ ...e, id: by.actor.id })
  }

  const throwerOf = (id: number): Actor | undefined => (id === me ? p : shown.get(id)?.actor)

  function lobbed(e: LobNews): void {
    if (e.what === 'burst') return lobs.burst(e)
    const own = e.id === me
    const by = throwerOf(e.id) ?? { id: -1, side: e.id }
    lobs.threw(e, by, own, own ? given.length : Math.max(0, Math.round(time.delay) + AHEAD))
  }

  function grenades(s: Scene, blind: number): void {
    const coming = new Set(later.flatMap(({ event: e }) => (e.type === 'lob' && e.what === 'throw' ? [e.lob] : [])))
    lobs.correct(
      s.lobs ?? [],
      (f) => (f.owner === me ? given.length : AHEAD),
      (f) => (coming.has(f.id) ? null : (throwerOf(f.owner) ?? { id: -1, side: f.owner })),
    )
    lobs.drift(s.clouds ?? [])
    const left = blind - given.length * STEP
    if (left > (p.blind ?? 0) + BLIND_OFF) p.blind = left
  }

  function happen({ event: e }: Fresh): void {
    switch (e.type) {
      case 'lob':
        if (e.what === 'throw' || e.what === 'burst') lobbed(e)
        break
      case 'shot':
        fly(e)
        break
      case 'throw':
        loft(e)
        break
      case 'clank': {
        const t = w.thrown.find((x) => x.id === e.thrown)
        if (t && e.vel) {
          Object.assign(t, { pos: copy(e.at), vel: copy(e.vel), live: e.live ?? false })
          behind.delete(t.id)
        }
        w.events.push(e)
        break
      }
      case 'strike':
      case 'cut':
        w.events.push({ ...e, id: local(e.id) })
        break
      case 'hit': {
        const normal = scale(e.dir, -1)
        w.events.push({ ...e, id: local(e.id), by: local(e.by) })
        if (e.blade) break
        wounds.push({ ...e, type: 'impact', normal, surface: 'flesh', power: clamp(e.damage / 50, 0.6, 2.5) })
        break
      }
      case 'death':
        fall(e.id, e)
        break
      case 'kill': {
        const kill = told(e.kill)
        w.feed.push(kill)
        if (w.feed.length > 8) w.feed.shift()
        w.events.push({ type: 'kill', kill })
        break
      }
      case 'shatter':
        if (w.panes[e.pane] !== 0) break
        w.panes[e.pane] = 1
        w.events.push(e)
        break
      case 'chain':
        w.chain = e.count
        w.chainAt = w.real
        w.events.push({ ...e, kill: told(e.kill) })
        break
      case 'score':
        w.events.push({ ...e, id: p.id })
        break
      default:
        w.events.push(e)
    }
  }

  function sort(e: SimEvent, felled: ReadonlySet<number>): 'drop' | 'now' | 'later' {
    switch (e.type) {
      case 'throw':
        if (e.id !== me) return 'later'
        mine.add(e.thrown)
        for (const oldest of mine) if (mine.size > THROWS) mine.delete(oldest)
        return 'drop'
      case 'shot':
      case 'strike':
        return e.id === me ? 'drop' : 'later'
      case 'cut': {
        const body = e.surface === 'flesh' || e.surface === 'armor'
        return e.id !== me ? 'later' : body ? 'now' : 'drop'
      }
      case 'clank':
        return mine.has(e.thrown ?? -1) ? 'drop' : 'later'
      case 'hit':
        return e.id === me || e.by === me ? 'now' : 'later'
      case 'death':
        return e.id === me || felled.has(e.id) ? 'now' : 'later'
      case 'kill':
        return e.kill.by === me || e.kill.victim === me ? 'now' : 'later'
      case 'explode':
        return 'now'
      case 'lob':
        return e.what === 'throw' && e.id !== me ? 'later' : 'now'
      default:
        return 'later'
    }
  }

  function glass(s: Scene): void {
    s.panes.forEach((whole, i) => {
      if (!whole) {
        if (w.panes[i] === 0)
          happen({ tick: s.tick, event: { type: 'shatter', pane: i, at: copy(w.level.panes[i].c), dir: [0, 0, -1] } })
        broken.delete(i)
        return
      }
      if (w.panes[i] === 0) return
      const since = broken.get(i)
      if (since === undefined) broken.set(i, w.tick)
      if (since === undefined || w.tick - since < MENDS) return
      w.panes[i] = 0
      broken.delete(i)
      w.events.push({ type: 'restore', what: 'pane', index: i })
    })
  }

  function barrels(s: Scene): void {
    s.hazards.forEach((whole, i) => {
      const h = w.hazards[i]
      if (whole === h.health > 0) return
      h.health = whole ? 40 : 0
      if (whole) w.events.push({ type: 'restore', what: 'hazard', index: i })
    })
  }

  function begin(s: Scene): void {
    s.panes.forEach((whole, i) => (w.panes[i] = whole ? 0 : 1))
    s.hazards.forEach((whole, i) => (w.hazards[i].health = whole ? 40 : 0))
    mirror.round = s.round
  }

  function reconcile(s: Self): void {
    const born = s.life !== life
    const then = given.find((g) => g.seq === s.ack)
    given = given.filter((g) => g.seq > s.ack)
    Object.assign(p, {
      health: s.health,
      shield: s.shield,
      streak: s.streak,
      kills: s.kills,
      deaths: s.deaths,
      full: s.full,
    })
    w.points = s.points
    if (!born && s.alive === p.alive && then && !differs(then.after, s)) return
    const was = copy(p.pos)
    const held = w.slowing ? w.charge : 0
    const died = p.alive && !s.alive && !born
    const { events, bullets, thrown, lobs: flying, nextId } = w
    Object.assign(w, { events: [], bullets: [], thrown: [], lobs: [] })
    adopt(w, p, s)
    p.alive = s.alive
    p.deadFor = s.deadFor
    for (const g of given) {
      obey(w, p, g.order)
      g.after = keep(w, p)
    }
    Object.assign(w, { events, bullets, thrown, lobs: flying, nextId })
    if (held && !w.slowing)
      w.events.push({ type: 'slow', id: p.id, on: false, ...(held > LEFT && s.charge < SPENT && { broken: true }) })
    if (died)
      w.events.push({
        type: 'death',
        id: p.id,
        part: 'chest',
        dir: [0, 0, -1],
        force: 1,
        filmed: false,
        through: false,
      })
    if (born) {
      life = s.life
      p.life++
      p.yaw = p.prevYaw = s.yaw
      p.prev = copy(p.pos)
      w.slip = [0, 0, 0]
      if (s.alive) w.events.push({ type: 'spawn', id: p.id })
      return
    }
    const moved = sub(p.pos, was)
    const gap = Math.hypot(...moved)
    if (gap > 0.01) mended++
    p.prev = add(p.prev, moved)
    w.slip = gap > SNAP ? [0, 0, 0] : sub(w.slip ?? [0, 0, 0], moved)
  }

  const known = ({ event: e }: Fresh): boolean => {
    if (e.type === 'shatter') return e.pane < w.panes.length
    return e.type !== 'explode' || e.hazard < w.hazards.length || e.hazard === NO_BARREL
  }
  const ours = (s: Scene, own: readonly Fresh[]): boolean =>
    s.panes.length === w.panes.length &&
    s.hazards.length === w.hazards.length &&
    s.news.every(known) &&
    own.every(known)

  function take(bytes: Uint8Array): void {
    const got = readSnapshot(bytes)
    if (!got || !ours(got.scene, got.self?.news ?? [])) return
    const { scene, self } = got
    const last = scenes.at(-1)
    if (last && scene.tick <= last.tick) return
    if (!last) begin(scene)
    time.heard(scene.tick)
    scenes.push(scene)
    if (scenes.length > SCENES) scenes.shift()
    barrels(scene)
    halts.take(w, scene.halt, scene.tick)
    if (self) {
      if (self.id !== me) life = -1
      me = self.id
      p.id = self.id
      p.side = self.id
      p.name = nameOf(me)
    }
    if (last && last.round !== scene.round) {
      w.feed = []
      w.bullets = []
      w.thrown = []
      lobs.clear()
      mirror.round = scene.round
      w.events.push({ type: 'round', number: scene.round })
    }
    if (scene.over && !w.over) w.events.push({ type: 'over', won: false })
    w.over = scene.over
    if (scene.over) w.overFor = scene.since
    else w.clock = scene.since
    const felled = new Set<number>()
    for (const { event: e } of scene.news) if (e.type === 'kill' && e.kill.by === me) felled.add(e.kill.victim)
    for (const n of scene.news) {
      const when = sort(n.event, felled)
      if (when === 'now') happen(n)
      else if (when === 'later') later.push(n)
    }
    if (later.length > MOST_NEWS) later = later.slice(-MOST_NEWS)
    bleed()
    if (self) reconcile(self)
    grenades(scene, self?.alive ? self.blind : 0)
    if (!self) return
    for (const n of self.news) happen(n)
  }

  function bleed(): void {
    w.events.push(...wounds)
    wounds = []
  }

  function appear(f: Fighter): Shown {
    const a = actor({ nextId: 0 }, nameOf(f.id), 1, f.sharp ? 'marksman' : 'rifleman', f.human)
    a.side = f.id
    a.brain = createBrain(0)
    const known = roster.get(f.id)
    if (f.human) a.person = { ...createPerson(1), ping: known?.ping ?? 0 }
    a.look = known?.look ?? null
    const s: Shown = { actor: a, life: -1, fell: -1 }
    shown.set(f.id, s)
    w.actors.push(a)
    return s
  }

  function pose(f: Fighter, g: Fighter, u: number): void {
    const s = shown.get(f.id) ?? appear(f)
    const a = s.actor
    const fresh = s.life !== f.life
    if (fresh) {
      s.life = f.life
      s.fell = -1
      a.id = idOf(f)
      a.life++
      a.alive = false
    }
    const person = a.person
    if (person) person.away = f.away
    if (!f.alive || s.fell === f.life) {
      if (a.alive) a.alive = false
      if (person) Object.assign(person, { slow: 0, slowing: false })
      return
    }
    const to = g.alive && g.life === f.life ? g : f
    const pos = lerp3(f.pos, to.pos, u)
    const was = a.alive ? a.pos : pos
    a.prev = copy(was)
    a.prevYaw = a.alive ? a.yaw : f.yaw
    a.pos = pos
    a.vel = [mix(f.vel[0], to.vel[0], u), (pos[1] - was[1]) / STEP, mix(f.vel[2], to.vel[2], u)]
    a.yaw = f.yaw + wrap(to.yaw - f.yaw) * u
    a.pitch = mix(f.pitch, to.pitch, u)
    a.crouch = mix(f.crouch, to.crouch, u)
    a.low = mix(f.low, to.low, u)
    a.aim = mix(f.aim, to.aim, u)
    a.sprint = f.sprint ? 1 : 0
    a.shield = f.shield ? 1 : 0
    a.grounded = f.grounded
    a.reload = f.reload
    a.strike = f.strike < 0 || to.strike < f.strike || to.blow !== f.blow ? f.strike : mix(f.strike, to.strike, u)
    a.blow = f.blow
    a.guns = [{ id: f.weapon, ammo: 1, reserve: 0 }]
    if (person) {
      person.slow = mix(f.slow, to.slow, u)
      person.slowing = to.slow > 0 && to.slow >= f.slow
    }
    if (!a.alive) w.events.push({ type: 'spawn', id: a.id })
    a.alive = true
    walked(a, dist(was, pos))
  }

  function walked(a: Actor, moved: number): void {
    if (!a.grounded || a.low > 0.5) return
    a.stride += moved
    const pace = Math.hypot(a.vel[0], a.vel[2])
    if (a.stride <= (pace > 5 ? 2.1 : pace > 3 ? 1.6 : 1.1)) return
    a.stride = 0
    const loud = Math.min(1, pace / 6) * (1 - a.crouch * 0.6)
    w.events.push({ type: 'step', id: a.id, at: copy(a.pos), surface: 'stone', loud })
  }

  function stand(at: number): Scene {
    let i = scenes.length - 1
    while (i > 0 && scenes[i].tick > at) i--
    const from = scenes[i]
    const to = scenes[Math.min(i + 1, scenes.length - 1)]
    const u = to.tick > from.tick ? Math.min(1, Math.max(0, (at - from.tick) / (to.tick - from.tick))) : 0
    const next = new Map(to.fighters.map((f) => [f.id, f]))
    const here = new Set<number>()
    for (const f of from.fighters) {
      if (f.id === me) continue
      here.add(f.id)
      pose(f, next.get(f.id) ?? f, u)
    }
    for (const [id, s] of shown)
      if (!here.has(id)) {
        shown.delete(id)
        w.actors = w.actors.filter((a) => a !== s.actor)
      }
    if (i > 2) scenes = scenes.slice(i - 2)
    return from
  }

  function flights(): void {
    const before = w.events
    w.events = []
    stepBullets(w, STEP)
    stepThrown(w, STEP)
    stepLobs(w, STEP)
    lobs.step()
    hurry()
    w.events = [...before, ...w.events.filter((e) => e.type !== 'clank' || (e.thrown ?? 0) >= OWN_IDS)]
  }

  function hurry(): void {
    for (const [id, lag] of behind) {
      const b = w.bullets.find((x) => x.id === id)
      const t = b ? undefined : w.thrown.find((x) => x.id === id)
      const ahead = b
        ? dragAt(
            w,
            b.pos,
            w.actors.find((a) => a.id === b.owner),
          ) > 0.05
        : !!t?.live
      if (lag <= 0 || (!b && !t)) {
        behind.delete(id)
        continue
      }
      if (!ahead) continue
      const { bullets, thrown } = w
      for (let i = 0; i < CATCH_UP; i++) {
        if (b && !b.dead) {
          w.bullets = [b]
          stepBullets(w, STEP)
        } else if (t) {
          w.thrown = [t]
          stepThrown(w, STEP)
        }
      }
      w.bullets = bullets.filter((x) => !x.dead)
      w.thrown = thrown
      behind.set(id, lag - CATCH_UP)
    }
  }

  function order(c: Controls): void {
    if (!Number.isFinite(time.at)) return
    const o = trim(c)
    o.stop = c.stop && !!p.full
    o.lob = (p.pouch && c.lob) ?? null
    obey(w, p, o)
    given.push({ seq: ++seq, order: o, after: keep(w, p) })
    if (given.length > WAITING) given.shift()
    if (!outbox.length) sentAt = time.at
    outbox.push(o)
    if (outbox.length < EVERY) return
    send(writeOrders(seq - outbox.length + 1, Math.max(0, sentAt), outbox))
    outbox = []
  }

  const mirror: Mirror = {
    world: w,
    round: 0,
    get ready() {
      return life >= 0
    },
    get delay() {
      return time.delay
    },
    get mended() {
      return mended
    },
    take,
    restart() {
      w.halt = undefined
      scenes = []
      later = []
      given = []
      outbox = []
      seq = 0
      life = -1
      behind.clear()
      mine.clear()
      lobs.clear()
      p.pouch = undefined
      dress(p, {})
      time.restart()
    },
    who(list) {
      roster.clear()
      for (const e of list) {
        roster.set(e.id, e)
        if (e.id === me) p.name = e.name
        const a = e.id === me ? p : shown.get(e.id)?.actor
        if (a?.human) personOf(w, a).ping = e.ping ?? 0
        if (a === p) continue
        if (a) Object.assign(a, { name: e.name, kills: e.kills, deaths: e.deaths, look: e.look })
      }
    },
    wear({ outfit, rifle }) {
      const { reload } = p
      const same = rifle === (p.rifle ?? PLAIN.rifle)
      dress(p, outfit, rifle)
      if (same) p.reload = reload
    },
    step(c) {
      w.tick++
      w.real += STEP
      w.time += STEP
      p.prev = copy(p.pos)
      p.prevYaw = p.yaw
      for (const a of w.actors) {
        a.hurtAgo += STEP
        if (!a.alive) a.deadFor += STEP
      }
      if (w.over) w.overFor += STEP
      if (scenes.length) {
        const at = time.step()
        const due = later.filter((n) => n.tick <= at)
        later = later.filter((n) => n.tick > at)
        for (const n of due) if (n.event.type === 'death') happen(n)
        const from = stand(at)
        halts.step(w, at, nameOf)
        for (const n of due) if (n.event.type !== 'death') happen(n)
        bleed()
        glass(from)
      }
      order(c)
      flights()
      w.caught = p.alive ? dragAt(w, up(p.pos, 1), p) : 0
      w.scale = Math.min(mix(1, HELD_SCALE, w.slow), mix(1, HELD_BODY, w.caught), mix(1, STOPPED_TOWN, w.hush ?? 0))
      w.slip = (w.slip ?? [0, 0, 0]).map((v) => damp(v, 0, 11, STEP)) as Vec3
      const out = w.events
      w.events = []
      return out
    },
  }
  return mirror
}
