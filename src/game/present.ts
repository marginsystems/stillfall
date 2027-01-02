import { Vector3 } from 'three'
import type { Cue, Ear, Sound } from '../audio/contract.ts'
import { eyeOf, gunOf, partAt } from '../sim/body.ts'
import { BOARD, outcome, PATIENCE } from '../sim/arena.ts'
import { awardsFor } from '../sim/awards.ts'
import type { LookId } from '../sim/cast.ts'
import { bodyRate, BUBBLE } from '../sim/bubble.ts'
import { crossing } from '../sim/collateral.ts'
import { cast } from '../sim/collide.ts'
import { actorById } from '../sim/combat.ts'
import { nextTool } from '../sim/gadgets.ts'
import { isBlade, isGadget } from '../sim/kinds.ts'
import type { HeldId, Part, WeaponId } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { personOf } from '../sim/person.ts'
import { LINGER, lingerOf, SLOW_SELF } from '../sim/player.ts'
import type { Actor, SimEvent, World } from '../sim/types.ts'
import { add, clamp, damp, dist, heading, lerp3, mix, norm, rightOf, sub, up, wrap, yawOf } from '../sim/vec.ts'
import { lastMinute } from '../sim/world.ts'
import type { Badge } from '../view/badge/index.ts'
import { createRig } from '../view/camera.ts'
import type { Rig } from '../view/camera.ts'
import { createHandover } from '../view/handover.ts'
import type {
  Arms,
  ArmsState,
  Bubble,
  Effects,
  Flyer,
  Frame,
  Gadgets,
  Round,
  SoldierPose,
  Soldiers,
  Stage,
  WorldView,
} from '../view/contract.ts'
import type { Hud } from '../view/hud/hud.ts'
import { whiteOf } from '../view/hud/pouch.ts'
import { scopeMask } from '../view/scope.ts'
import { callouts, gunFor, swingOf } from './carry.ts'
import { AGAIN } from './killcam.ts'
import type { Joints } from './killcam.ts'
import { createLobView, tossOf } from './lobs.ts'
import type { Film } from './replay.ts'
import { standIns } from './standin.ts'
import { createSkids } from './skids.ts'
import { createSwap } from './swap.ts'

export interface Parts {
  stage: Stage
  world: WorldView
  soldiers: Soldiers
  arms: Arms
  gadgets?: Gadgets
  fx: Effects
  hud: Hud
  sound: Sound
  badge: Badge
}

export interface View {
  yaw: number
  pitch: number
  turnX: number
  turnY: number
  steady: boolean
  board: boolean
  asked: boolean
  free: FreeCam | null
  film: Film | null
  look: LookId
  stand: Vec3 | null
}

export interface FreeCam {
  pos: Vec3
  at: Vec3
  fov: number
}

export interface Presenter {
  rig: Rig
  frame: Frame
  joints: Joints
  handle(events: SimEvent[], w: World): void
  behind(events: SimEvent[], w: World): void
  roll(film: Film): void
  cutBack(w: World): void
  draw(w: World, alpha: number, dt: number, view: View, render?: boolean): void
  reset(w: World): void
  reveal(): void
  rehearse(on: boolean): void
}

interface Exit {
  id: number
  weapon: WeaponId
  from: Vec3
  dir: Vec3
  gone: number
  reach: number
  t: number
}

interface Later {
  t: number
  run: () => void
}

const SHUT = 0.3
const ALONE = 3.2
const LIES = 10
const MOST_BODIES = 8
const HEARD = 0.75
const BLURRED = 0.12
const SHARP = { blur: 0.2, sway: 0.5, exposure: 1.14 } as const
const held = (id: WeaponId): HeldId => (id === 'heavy' ? 'carbine' : id)
const KEEPS: ReadonlySet<SimEvent['type']> = new Set(['impact', 'cut', 'death', 'kill', 'score', 'chain'])
const arr = (v: Vector3): Vec3 => [v.x, v.y, v.z]

const poseOf = (a: Actor, alpha: number): SoldierPose => ({
  id: a.id,
  team: a.team,
  kind: a.kind,
  weapon: gunFor(gunOf(a).id),
  pos: lerp3(a.prev, a.pos, alpha),
  vel: a.vel,
  yaw: a.prevYaw + wrap(a.yaw - a.prevYaw) * alpha,
  pitch: a.pitch,
  crouch: a.crouch,
  low: a.low,
  aim: a.aim,
  sprint: a.sprint > 0.5,
  reload: a.reload,
  alive: a.alive,
  look: a.look ?? undefined,
  swing: swingOf(a),
  blade: isBlade(gunOf(a).id),
})

function inTheWay(at: Vec3, view: View): boolean {
  if (!view.stand || !view.free) return false
  const way = sub(view.stand, view.free.pos)
  const t = clamp(
    ((at[0] - view.free.pos[0]) * way[0] + (at[2] - view.free.pos[2]) * way[2]) / (way[0] ** 2 + way[2] ** 2),
    0,
    1,
  )
  const near = add(view.free.pos, way, t)
  return Math.hypot(at[0] - near[0], at[2] - near[2]) < ALONE
}

const closing = (w: World, asked: boolean): boolean =>
  !!w.rules.free &&
  (w.over ? w.overFor > BOARD - SHUT : !w.player.alive && (asked || w.player.deadFor > PATIENCE - SHUT))

function bubblesOf(w: World, alpha: number): Bubble[] {
  if (!w.rules.free) return []
  const out: Bubble[] = []
  for (const a of w.actors) {
    const open = a.human && a.alive ? personOf(w, a).slow : 0
    if (open < 0.02) continue
    const at = lerp3(a.prev, a.pos, alpha)
    out.push({ at: up(at, 1), floor: at[1], open: open * open * (3 - 2 * open), reach: BUBBLE })
  }
  return out
}

export function createPresenter(parts: Parts): Presenter {
  const { stage, world, soldiers, arms, gadgets, fx, badge, hud } = parts
  const swap = createSwap()
  let lastHeld: HeldId = 'carbine'
  const rig = createRig()
  const bone = new Vector3()
  const facing = new Vector3()
  rig.joint = (id: number, part: Part): Vec3 | null => (soldiers.joint(id, part, bone) ? arr(bone) : null)
  const aim = new Vector3()
  rig.bore = (id) => (soldiers.bored?.(id, bone, aim) ? { at: arr(bone), dir: arr(aim) } : null)
  const handover = createHandover()
  const joints: Joints = {
    joint: rig.joint,
    muzzle: (id) => (soldiers.muzzle(id, bone) ? arr(bone) : null),
  }
  let panes: boolean[] = []
  let hazards: boolean[] = []
  let pain = 0
  let exit: Exit | null = null
  let stopped = false
  let pierced = false
  let killer = -1
  let fallen: { pose: SoldierPose; age: number }[] = []
  let struck: Vec3 | null = null
  const frame: Frame = { dt: 0, real: 0, time: 0, slow: 0, camera: stage.camera }
  const self: Frame = { ...frame }
  const air: Frame = { ...frame }
  const v = new Vector3()
  const kick = new Vector3()
  const offsets = new Map<number, Vec3>()
  let later: Later[] = []
  let hurt = 0
  let flash = 0
  let fade = 1
  let cine = 0
  let slowLook = 0
  let time = 0
  let warned = false
  let rehearsal = false
  const cue = (c: Cue): void => parts.sound.play(c)
  const skids = createSkids(fx, cue)
  const lobs = createLobView(fx, gadgets, cue)

  function casing(w: World, id: WeaponId): void {
    const p = w.player
    if (!p.alive || w.cinema?.passed) return
    const eye = arr(stage.camera.position)
    const port = arr(arms.eject(v))
    const at = add(eye, sub(port, eye), Math.max(1, 0.6 / Math.max(0.1, dist(eye, port))))
    const r = rightOf(p.yaw)
    const f = heading(p.yaw)
    const s = 2.2 + Math.random() * 0.8
    fx.casing(
      id,
      at,
      [r[0] * s + p.vel[0] + f[0] * 0.8, 1.2 + Math.random() * 0.5, r[2] * s + p.vel[2] + f[2] * 0.8],
      p.pos[1],
    )
    later.push({ t: 0.55, run: () => cue({ type: 'casing', at: [at[0], p.pos[1], at[2]] }) })
  }

  function one(e: SimEvent, w: World): void {
    const p = w.player
    const cam = arr(stage.camera.position)
    if (!KEEPS.has(e.type)) struck = null
    switch (e.type) {
      case 'shot': {
        const own = e.id === p.id
        let at = e.at
        if (own) {
          arms.fire(held(e.weapon))
          at = arr(arms.muzzle(v))
          const b = w.bullets.find((x) => x.id === e.bullet)
          if (b && !b.hero) offsets.set(b.id, sub(at, add(b.pos, norm(b.vel), -b.travelled)))
          rig.punch = e.weapon === 'sniper' ? 2.5 : e.weapon === 'pistol' ? 2 : 0.5
          rig.trauma = Math.min(1, rig.trauma + (e.weapon === 'sniper' ? 0.35 : e.weapon === 'pistol' ? 0.26 : 0.08))
          if (e.weapon === 'sniper') later.push({ t: 0.48, run: () => casing(w, 'sniper') })
          else casing(w, e.weapon)
        } else {
          soldiers.fire(e.id)
          if (soldiers.muzzle(e.id, v)) {
            at = arr(v)
            const b = w.bullets.find((x) => x.id === e.bullet)
            if (b && dist(at, e.at) < 1) offsets.set(b.id, sub(at, add(b.pos, norm(b.vel), -b.travelled)))
          }
        }
        if (dist(at, cam) < 160) fx.shot(e.weapon, at, e.dir, own)
        cue({ type: 'shot', weapon: e.weapon, at, own, quiet: e.quiet })
        break
      }
      case 'throw':
        if (e.id === p.id) {
          if (gadgets) {
            const at = arr(gadgets.muzzle(v))
            gadgets.fire(e.kind, e.variant, at, e.dir)
            offsets.set(e.thrown, sub(at, eyeOf(p)))
          }
          rig.punch = e.kind === 'saw' ? 1.8 : 1.1
          rig.trauma = Math.min(1, rig.trauma + (e.kind === 'saw' ? 0.22 : 0.1))
          cue({ type: 'gadget', kind: e.kind, what: 'fire', variant: e.variant, seconds: 0 })
        }
        break
      case 'lob':
        rig.trauma = Math.min(1, rig.trauma + lobs.handle(e, w, cam, () => arr(gadgets!.muzzle(v))))
        break
      case 'clank':
        if (dist(e.at, cam) < 120) {
          gadgets?.clank(e.kind, e.variant, e.at, e.normal, e.dir, e.surface, e.power)
          if (e.surface === 'flesh' || e.surface === 'armor' || (e.kind === 'saw' && e.power > 0.5))
            fx.impact(struck ?? e.at, e.normal, e.dir, e.surface, e.power)
        }
        struck = null
        if (dist(e.at, cam) < 50)
          cue({ type: 'clank', kind: e.kind, variant: e.variant, at: e.at, surface: e.surface, power: e.power })
        break
      case 'chain':
        cue({
          type: 'kill',
          chain: e.count,
          streak: e.streak,
          calls: callouts(e),
        })
        badge.award(awardsFor(e)[0], e.count, e.kill.slowed)
        if (soldiers.regulator?.(e.kill.victim, bone, facing)) {
          const way = w.actors.find((a) => a.id === e.kill.by)
          fx.regulator?.(arr(bone), arr(facing), way ? norm(sub(arr(bone), eyeOf(way))) : [0, 0, 0], e.boss)
        }
        break
      case 'impact': {
        const at = struck && (e.surface === 'flesh' || e.surface === 'armor') ? struck : e.at
        struck = null
        if (pierced) {
          pierced = false
          break
        }
        if (dist(at, cam) < 120 || w.cinema) fx.impact(at, e.normal, e.dir, e.surface, e.power)
        if (dist(at, cam) < 40) cue({ type: 'impact', at, surface: e.surface })
        break
      }
      case 'hit':
        pierced = false
        killer = e.killed ? e.by : -1
        if (e.id === p.id) {
          const blow = clamp(0.7 + e.damage / 25, 0.7, 1.5) * (e.part === 'head' ? 1.25 : 1)
          hurt = Math.min(1, hurt + 0.55 + e.damage / 40)
          rig.trauma = Math.min(1, rig.trauma + 0.5 * blow)
          rig.jolt.hit(e.dir, p.yaw, blow)
          rig.punch = Math.max(rig.punch, 3 * blow)
          rig.dip = Math.max(rig.dip, 0.05 * blow)
          cue({ type: 'hurt', amount: e.damage / 40 })
        } else {
          const a = w.actors.find((x) => x.id === e.id)
          const seen = rig.joint(e.id, e.part)
          if (a && seen && e.part !== 'arm' && e.part !== 'leg') {
            const off = sub(seen, partAt(a, e.part))
            if (dist(off, [0, 0, 0]) < 0.6) struck = w.cinema?.target === e.id ? add(seen, e.dir, -0.1) : add(e.at, off)
          }
          if (!e.killed) soldiers.hit(e.id, e.part, e.dir, clamp(e.damage / 40, 0.4, 1.5))
          if (e.by === p.id) cue({ type: 'marker', kill: e.killed, head: e.part === 'head' })
        }
        break
      case 'death': {
        const a = w.actors.find((x) => x.id === e.id)
        if (e.id !== p.id) {
          const filmed = e.filmed
          const clean = e.cause === 'sniper' && killer === p.id && (e.part === 'head' || (filmed && e.through))
          const next = filmed && clean ? e.next : undefined
          const beyond = next && w.actors.find((x) => x.id === next.id)
          const toward =
            next && beyond?.alive ? (rig.joint(next.id, next.part) ?? partAt(beyond, next.part)) : undefined
          const bore = clean ? soldiers.bore?.(e.id, e.part, e.dir, toward) : null
          if (bore) {
            pierced = true
            fx.pierce?.(bore.entry, bore.exit, bore.dir, filmed, !!toward)
            cue({ type: 'pierce', at: bore.entry })
            if (filmed && w.cinema && !toward) {
              const wall = cast(w.field, bore.exit, bore.dir, 30)
              exit = {
                id: -1 - w.cinema.bullet,
                weapon: 'sniper',
                from: add(bore.exit, bore.dir, -0.06),
                dir: bore.dir,
                gone: 0.03,
                reach: (wall?.t ?? 30) + 0.06,
                t: 0,
              }
            }
          }
          soldiers.die(e.id, e.part, e.dir, e.force, w.cinema?.target === e.id)
          if (a) {
            fallen.push({ pose: { ...poseOf(a, 1), alive: false }, age: 0 })
            if (fallen.length > MOST_BODIES) fallen.shift()
          }
        }
        if (a) cue({ type: 'death', at: a.pos, own: e.id === p.id })
        break
      }
      case 'shatter':
        world.setPane(e.pane, false)
        fx.shatter(e.pane, e.at, e.dir)
        cue({ type: 'shatter', at: e.at })
        break
      case 'explode': {
        world.setHazard(e.hazard, false)
        fx.explode(e.at, e.radius)
        cue({ type: 'explode', at: e.at })
        const k = clamp(1 - dist(e.at, cam) / 45, 0, 1)
        rig.trauma = Math.min(1, rig.trauma + k * 1.2)
        flash = Math.max(flash, k * 0.5)
        break
      }
      case 'restore':
        if (e.what === 'pane') world.setPane(e.index, true)
        else world.setHazard(e.index, true)
        break
      case 'clash':
        fx.clash(e.at)
        cue({ type: 'clash', at: e.at })
        cue({ type: 'kill', chain: 0, streak: p.streak, calls: ['clash'] })
        break
      case 'whiz':
        cue({ type: 'whiz', at: e.at })
        rig.trauma = Math.min(1, rig.trauma + 0.08)
        break
      case 'step':
        if (e.surface === 'water') fx.splash(e.at, 0.4 + e.loud)
        if (e.id === p.id || dist(e.at, cam) < 25)
          cue({ type: 'step', at: e.at, surface: e.surface, own: e.id === p.id, loud: e.loud })
        break
      case 'land':
        if (e.id === p.id) {
          rig.dip = 0.08 + e.loud * 0.1
          cue({ type: 'land', loud: e.loud })
        }
        break
      case 'reload':
        if (e.id !== p.id) break
        if (isGadget(e.weapon)) cue({ type: 'gadget', kind: e.weapon, what: 'reload', variant: 0, seconds: e.seconds })
        else if (!isBlade(e.weapon)) cue({ type: 'reload', weapon: e.weapon, seconds: e.seconds })
        break
      case 'cycle':
        if (e.id === p.id) cue({ type: 'bolt' })
        break
      case 'draw':
        if (e.id !== p.id) break
        if (isGadget(e.weapon))
          cue({ type: 'gadget', kind: e.weapon, what: 'draw', variant: nextTool(personOf(w, p)), seconds: 0 })
        else if (isBlade(e.weapon)) cue({ type: 'knife', what: 'draw', blow: 'slash', own: true })
        else cue({ type: 'draw', weapon: e.weapon })
        break
      case 'strike': {
        const own = e.id === p.id
        const a = actorById(w, e.id)
        if (own) gadgets?.strike(e.blow)
        if (a && (own || dist(a.pos, cam) < 25)) cue({ type: 'knife', what: 'swing', blow: e.blow, own, at: eyeOf(a) })
        break
      }
      case 'cut': {
        const own = e.id === p.id
        const body = e.surface === 'flesh' || e.surface === 'armor'
        const at = body && struck ? struck : e.at
        struck = null
        if (own) rig.trauma = Math.min(1, rig.trauma + (body ? 0.16 : 0.24))
        if (dist(at, cam) > 60) break
        gadgets?.cut(at, e.normal, e.dir, e.surface, e.power, own)
        if (body) fx.impact(at, e.normal, e.dir, e.surface, e.power)
        cue({ type: 'cut', at, surface: e.surface, blow: actorById(w, e.id)?.blow ?? 'slash', own })
        break
      }
      case 'empty':
        if (e.id === p.id) cue({ type: 'empty' })
        break
      case 'slow':
        if (e.id !== p.id) break
        cue({ type: 'slow', on: e.on })
        if (e.on) rig.punch = -4
        break
      case 'halt':
        cue({ type: 'halt', what: e.what, seconds: e.seconds })
        if (e.what === 'begun' || stopped) fx.wave?.(e.at, e.what === 'ended')
        stopped = e.what === 'begun'
        break
      case 'cinema':
        cue({ type: 'cinema', on: e.on })
        break
      case 'spawn':
        if (e.id === p.id) {
          rig.snap()
          fade = 1
          hurt = 0
          later = []
        }
        break
      case 'boss': {
        const a = w.actors.find((x) => x.id === e.id)
        if (a) cue({ type: 'boss', at: a.pos })
        break
      }
      case 'over':
        cue({ type: 'ui', name: (w.rules.free ? outcome(w) === 'won' : e.won) ? 'win' : 'lose' })
        break
      case 'round':
        fallen = []
        warned = false
        break
      case 'kill':
      case 'score':
        break
    }
  }

  function town(w: World): void {
    w.panes.forEach((s, i) => {
      if ((s === 0) !== panes[i]) world.setPane(i, (panes[i] = s === 0))
    })
    w.hazards.forEach((s, i) => {
      if (s.health > 0 !== hazards[i]) world.setHazard(i, (hazards[i] = s.health > 0))
    })
  }

  return {
    rig,
    frame,
    joints,
    handle(events, w) {
      for (const e of events) {
        hud.handle(e, w)
        one(e, w)
      }
    },
    behind(events, w) {
      for (const e of events) {
        hud.handle(e, w)
        if (e.type === 'over') one(e, w)
        if (e.type !== 'halt') continue
        cue({ type: 'halt', what: e.what, seconds: e.seconds })
        stopped = e.what === 'begun'
      }
    },
    roll(film) {
      if (film.first) {
        panes = film.live.panes.map((s) => s === 0)
        hazards = film.live.hazards.map((s) => s.health > 0)
        later = []
        cue({ type: 'slow', on: true })
      }
      if (film.risen.length) fallen = fallen.filter((f) => !film.risen.includes(f.pose.id))
      for (const e of film.events) if (e.type !== 'chain') one(e, film.world)
      town(film.world)
    },
    cutBack(w) {
      fallen = fallen.filter((f) => f.pose.id < AGAIN)
      town(w)
      fx.clear()
      handover.rest()
      rig.snap()
      rig.trauma = flash = 0
      cue({ type: 'slow', on: false })
    },
    reveal() {
      fade = 0
    },
    rehearse(on) {
      rehearsal = on
    },
    reset(w) {
      soldiers.clear()
      fallen = []
      struck = null
      exit = null
      pierced = stopped = false
      fx.clear()
      gadgets?.clear()
      swap.reset()
      skids.clear()
      hud.reset()
      badge.reset()
      offsets.clear()
      lobs.reset()
      later = []
      w.panes.forEach((s, i) => world.setPane(i, s === 0))
      w.hazards.forEach((s, i) => world.setHazard(i, s.health > 0))
      rig.snap()
      handover.rest()
      hurt = flash = cine = slowLook = pain = 0
      fade = 1
      warned = lastMinute(w)
    },
    draw(w, alpha, dt, view, render = true) {
      const p = w.player
      const cam = stage.camera
      const { film: replay } = view
      const live = replay?.live ?? w
      const shutting = closing(live, view.asked)
      if (!warned && lastMinute(live)) {
        warned = true
        cue({ type: 'ui', name: 'minute' })
        hud.minute(live)
      }
      const drag = w.rules.free ? (w.caught ?? 0) : 0
      const hush = w.hush ?? 0
      const still = Math.max(w.slow, drag, hush)
      const wdt = dt * w.scale
      time += wdt
      frame.dt = wdt
      frame.real = dt
      frame.time = time
      frame.slow = w.cinema ? 1 : still
      self.dt = w.cinema ? wdt : dt * (w.rules.free ? bodyRate(w, p) : mix(1, SLOW_SELF, w.slow))
      self.real = dt
      self.time += self.dt
      self.slow = w.slow

      for (const l of later) l.t -= self.dt
      const due = later.filter((l) => l.t <= 0)
      if (due.length) {
        later = later.filter((l) => l.t > 0)
        for (const l of due) l.run()
      }

      skids.step(w, self.dt, arr(stage.camera.position))
      for (const f of fallen) f.age += wdt
      if (fallen.length && fallen[0].age > LIES) fallen = fallen.filter((f) => f.age <= LIES)
      const poses: SoldierPose[] = []
      for (const a of w.actors) {
        if (a === p || a.life === 0 || !a.alive) continue
        const pose = poseOf(a, alpha)
        pose.hidden = inTheWay(pose.pos, view)
        if (replay) pose.pace = replay.back ? -1 : 1
        else if (w.rules.free) pose.pace = bodyRate(w, a) / Math.max(0.02, w.scale)
        poses.push(pose)
      }
      if (p.alive && p.life > 0 && p.guns.length) {
        const body = poseOf(p, alpha)
        body.ghost = true
        body.look = view.look
        body.yaw = view.yaw
        body.pitch = clamp(view.pitch, -0.35, 0.5)
        body.aim = Math.max(0.6, p.aim) * (1 - p.sprint)
        poses.push(body)
      }
      const film = w.cinema
      for (const f of fallen) {
        if (film?.passed?.some((s) => s.id === f.pose.id)) {
          const waits = film.phase === 'fly' || film.t < lingerOf(film) * 0.8
          f.pose.pace = waits ? 0.15 : 1
        } else f.pose.pace = replay?.back ? 0 : 1
        f.pose.hidden = inTheWay(f.pose.pos, view)
        poses.push(f.pose)
      }
      if (rehearsal) poses.push(...standIns(arr(stage.camera.position), arr(stage.camera.getWorldDirection(v))))
      soldiers.update(poses, frame)
      if (view.stand) soldiers.parade?.update(frame)

      arms.kick(kick)
      if (gadgets) kick.add(gadgets.kick(v))
      rig.update(w, cam, alpha, dt, view.yaw, view.pitch, kick, view.steady)
      if (view.free) {
        cam.position.set(...view.free.pos)
        cam.lookAt(...view.free.at)
        cam.fov = view.free.fov
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
      }
      if (replay) handover.lead(cam, replay.showing, replay.showing.settled, dt)
      else handover.watch(cam, dt)

      const g = p.guns.length ? gunOf(p) : null
      const hidden = !g || !p.alive || !!w.cinema || !!view.free
      const blade = !!g && isBlade(g.id)
      const gadget = g && (isGadget(g.id) || isBlade(g.id)) ? g.id : null
      const hands = swap.step(gadget, p.draw, hidden, p.blow === 'quick' ? p.strike : -1, tossOf(p))
      if (g && !isGadget(g.id) && !isBlade(g.id)) lastHeld = held(g.id)
      const state: ArmsState = {
        weapon: lastHeld,
        aim: blade ? 0 : p.aim,
        speed: Math.hypot(p.vel[0], p.vel[2]),
        sprint: p.sprint,
        crouch: p.crouch,
        low: p.low,
        grounded: p.grounded,
        turnX: view.turnX - rig.jolt.yaw * 0.6,
        turnY: view.turnY + rig.jolt.pitch * 0.6,
        reload: p.reload,
        cycle: p.cycle,
        ammo: g?.ammo ?? 0,
        charge: w.charge,
        fit: p.outfit?.[lastHeld],
        ...hands.gun,
      }
      arms.root.visible = !state.hidden
      arms.update(state, self)
      if (gadgets) {
        gadgets.hold({ ...state, ...hands.gadget, variant: nextTool(personOf(w, p)) }, self)
        gadgets.root.visible = !hands.gadget.hidden
      }

      const rounds: Round[] = w.bullets.map((b) => {
        let pos = lerp3(b.prev, b.pos, alpha)
        const off = offsets.get(b.id)
        if (off) pos = add(pos, off, clamp(1 - b.travelled / 25, 0, 1))
        if (b.hero) pos = rig.carry ?? add(pos, rig.shift)
        const round: Round = {
          id: b.id,
          weapon: b.weapon,
          team: b.team,
          pos,
          vel: b.vel,
          from: b.from,
          age: b.age,
          hero: b.hero,
        }
        const last = b.hero && rig.carry ? film?.passed?.at(-1) : undefined
        if (last) {
          const hole = rig.bore(last.id)
          round.from = hole ? hole.at : last.at
          round.calm = true
        }
        return round
      })
      if (exit) {
        exit.t += dt
        const span = (w.cinema && lingerOf(w.cinema)) || LINGER
        exit.gone += dt * mix(0.8, 14, clamp(exit.t / span, 0, 1) ** 2)
        if (!w.cinema || exit.gone > exit.reach || exit.t > span) exit = null
        else
          rounds.push({
            id: exit.id,
            weapon: exit.weapon,
            team: p.team,
            pos: add(exit.from, exit.dir, exit.gone),
            vel: [exit.dir[0] * 400, exit.dir[1] * 400, exit.dir[2] * 400],
            from: exit.from,
            age: exit.t,
            hero: true,
          })
      }
      if (offsets.size > 64)
        for (const id of offsets.keys())
          if (!w.bullets.some((b) => b.id === id) && !w.thrown.some((b) => b.id === id)) offsets.delete(id)
      air.dt = w.cinema?.through && (w.cinema.phase === 'after' || crossing(w.cinema)) ? Math.max(wdt, dt * 0.22) : wdt
      air.real = dt
      air.time += air.dt
      air.slow = frame.slow
      if (gadgets) {
        const flyers: Flyer[] = w.thrown.map((t) => {
          let pos = lerp3(t.prev, t.pos, alpha)
          const off = offsets.get(t.id)
          if (off && t.live && t.bounces === 0) pos = add(pos, off, clamp(1 - t.age / 0.18, 0, 1))
          return { id: t.id, kind: t.kind, variant: t.variant, pos, vel: t.vel, age: t.age, live: t.live, rest: t.rest }
        })
        gadgets.fly(flyers, air)
      }
      fx.bubbles?.(bubblesOf(w, alpha))
      fx.rounds(rounds, air)
      fx.update(air)

      hurt = damp(hurt, 0, 2.2, dt)
      flash = damp(flash, 0, 6, dt)
      fade = shutting ? damp(fade, 1, 15, dt) : damp(fade, 0, 5, dt)
      cine = replay ? damp(cine, shutting ? 0 : 1, 5, dt) : w.cinema ? damp(cine, 1, 14, dt) : damp(cine, 0, 10, dt)
      slowLook = damp(slowLook, w.cinema || view.stand || replay ? 0.35 : Math.max(w.slow, drag * 0.7, hush), 8, dt)
      const L = stage.look
      const low = p.alive ? clamp(1 - p.health / 60, 0, 1) * 0.7 : p.life > 0 ? 1 : 0
      L.slow = slowLook
      pain = replay ? damp(pain, 0, 5, dt) : Math.max(hurt, low)
      L.hurt = view.free ? 0 : pain
      L.flash = flash
      L.scope = !hidden && rig.raised === 'sniper' ? scopeMask(p.aim) : 0
      L.starry = p.outfit?.sniper?.optic === 'observatory' ? 1 : 0
      L.cinema = cine
      L.focus = replay ? replay.showing.focus : rig.focus
      if (view.stand && view.free) L.focus = dist(view.free.pos, up(view.stand, SHARP.sway))
      L.blur = view.stand
        ? SHARP.blur
        : w.cinema
          ? w.cinema.phase === 'fly'
            ? mix(0.3, 0.2, rig.close)
            : mix(0.12, 0.16, rig.close)
          : replay && !replay.back
            ? BLURRED * clamp(w.slow, 0, 1)
            : 0
      L.shake = rig.trauma * rig.trauma
      L.fade = fade < 0.01 ? 0 : fade
      L.exposure = view.stand ? SHARP.exposure : 1
      lobs.draw(w, alpha, dt, air, L)

      const ear: Ear = {
        pos: arr(cam.position),
        yaw: yawOf(arr(cam.getWorldDirection(v))),
        slow: replay ? HEARD : frame.slow,
        shelter: world.shelter(cam.position),
        health: p.alive ? p.health / p.maxHealth : 1,
        deaf: whiteOf(p),
      }
      parts.sound.listen(ear, dt)
      if (!rehearsal) hud.draw(live, cam, dt, view.board)
      badge.step(dt, frame.slow)
      if (!render) return
      if (replay?.back) frame.slow = -1
      stage.draw(frame)
      if (hud.visible && !view.free) badge.draw(hud.spot(), hud.canvas.width, hud.canvas.height)
    },
  }
}
