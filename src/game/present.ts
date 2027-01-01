import { Vector3 } from 'three'
import type { Cue, Ear, Sound } from '../audio/contract.ts'
import { gunOf, partAt } from '../sim/body.ts'
import { cast } from '../sim/collide.ts'
import type { HeldId, Part, WeaponId } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { LINGER, SLOW_SELF } from '../sim/player.ts'
import type { Actor, SimEvent, World } from '../sim/types.ts'
import { add, clamp, damp, dist, heading, lerp3, mix, norm, rightOf, sub, wrap, yawOf } from '../sim/vec.ts'
import { createRig } from '../view/camera.ts'
import type { Rig } from '../view/camera.ts'
import type { Arms, Effects, Frame, Round, SoldierPose, Soldiers, Stage, WorldView } from '../view/contract.ts'
import type { Hud } from '../view/hud/hud.ts'

export interface Parts {
  stage: Stage
  world: WorldView
  soldiers: Soldiers
  arms: Arms
  fx: Effects
  hud: Hud
  sound: Sound
}

export interface View {
  yaw: number
  pitch: number
  turnX: number
  turnY: number
  steady: boolean
  board: boolean
  free: FreeCam | null
}

export interface FreeCam {
  pos: Vec3
  at: Vec3
  fov: number
}

export interface Presenter {
  rig: Rig
  frame: Frame
  handle(events: SimEvent[], w: World): void
  draw(w: World, alpha: number, dt: number, view: View, render?: boolean): void
  reset(w: World): void
  reveal(): void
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

const held = (id: WeaponId): HeldId => (id === 'heavy' ? 'carbine' : id)
const arr = (v: Vector3): Vec3 => [v.x, v.y, v.z]

const poseOf = (a: Actor, alpha: number): SoldierPose => ({
  id: a.id,
  team: a.team,
  kind: a.kind,
  weapon: gunOf(a).id,
  pos: lerp3(a.prev, a.pos, alpha),
  vel: a.vel,
  yaw: a.prevYaw + wrap(a.yaw - a.prevYaw) * alpha,
  pitch: a.pitch,
  crouch: a.crouch,
  aim: a.aim,
  sprint: a.sprint > 0.5,
  reload: a.reload,
  alive: a.alive,
})

export function createPresenter(parts: Parts): Presenter {
  const { stage, world, soldiers, arms, fx, hud } = parts
  const rig = createRig()
  const bone = new Vector3()
  rig.joint = (id: number, part: Part): Vec3 | null => (soldiers.joint(id, part, bone) ? arr(bone) : null)
  const aim = new Vector3()
  rig.bore = (id) => (soldiers.bored?.(id, bone, aim) ? { at: arr(bone), dir: arr(aim) } : null)
  let exit: Exit | null = null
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
  const cue = (c: Cue): void => parts.sound.play(c)

  function casing(w: World, id: WeaponId): void {
    const p = w.player
    if (!p.alive) return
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
    hud.handle(e, w)
    if (e.type !== 'impact' && e.type !== 'death' && e.type !== 'kill' && e.type !== 'score') struck = null
    switch (e.type) {
      case 'shot': {
        const own = e.id === p.id
        let at = e.at
        if (own) {
          arms.fire(held(e.weapon))
          at = arr(arms.muzzle(v))
          const b = w.bullets.find((x) => x.id === e.bullet)
          if (b && !b.hero) offsets.set(b.id, sub(at, add(b.pos, norm(b.vel), -b.travelled)))
          rig.punch = e.weapon === 'sniper' ? 2.5 : e.weapon === 'pistol' ? 0.6 : 0.5
          rig.trauma = Math.min(1, rig.trauma + (e.weapon === 'sniper' ? 0.35 : 0.08))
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
        cue({ type: 'shot', weapon: e.weapon, at, own })
        break
      }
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
          const filmed = w.cinema?.target === e.id
          const clean = e.cause === 'sniper' && killer === p.id && (e.part === 'head' || (filmed && w.cinema?.through))
          const bore = clean ? soldiers.bore?.(e.id, e.part, e.dir) : null
          if (bore) {
            pierced = true
            fx.pierce?.(bore.entry, bore.exit, bore.dir, filmed)
            cue({ type: 'pierce', at: bore.entry })
            if (filmed && w.cinema) {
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
            if (fallen.length > 8) fallen.shift()
          }
        }
        if (a) cue({ type: 'death', at: a.pos, own: e.id === p.id })
        break
      }
      case 'kill':
        if (e.kill.by === p.id && w.multi >= 2) cue({ type: 'ui', name: 'streak' })
        break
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
        if (e.id === p.id) cue({ type: 'reload', weapon: e.weapon, seconds: e.seconds })
        break
      case 'cycle':
        if (e.id === p.id) cue({ type: 'bolt' })
        break
      case 'draw':
        cue({ type: 'draw', weapon: e.weapon })
        break
      case 'empty':
        cue({ type: 'empty' })
        break
      case 'slow':
        cue({ type: 'slow', on: e.on })
        if (e.on) rig.punch = -4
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
        cue({ type: 'ui', name: e.won ? 'win' : 'lose' })
        break
      case 'score':
        break
    }
  }

  return {
    rig,
    frame,
    handle(events, w) {
      for (const e of events) one(e, w)
    },
    reveal() {
      fade = 0
    },
    reset(w) {
      soldiers.clear()
      fallen = []
      struck = null
      exit = null
      pierced = false
      fx.clear()
      hud.reset()
      offsets.clear()
      later = []
      w.panes.forEach((s, i) => world.setPane(i, s === 0))
      w.hazards.forEach((s, i) => world.setHazard(i, s.health > 0))
      rig.snap()
      hurt = flash = cine = slowLook = 0
      fade = 1
    },
    draw(w, alpha, dt, view, render = true) {
      const p = w.player
      const cam = stage.camera
      const wdt = dt * w.scale
      time += wdt
      frame.dt = wdt
      frame.real = dt
      frame.time = time
      frame.slow = w.cinema ? 1 : w.slow
      self.dt = w.cinema ? wdt : dt * mix(1, SLOW_SELF, w.slow)
      self.real = dt
      self.time += self.dt
      self.slow = w.slow

      for (const l of later) l.t -= self.dt
      const due = later.filter((l) => l.t <= 0)
      if (due.length) {
        later = later.filter((l) => l.t > 0)
        for (const l of due) l.run()
      }

      for (const f of fallen) f.age += wdt
      if (fallen.length && fallen[0].age > 30) fallen = fallen.filter((f) => f.age <= 30)
      const poses: SoldierPose[] = []
      for (const a of w.actors) if (!a.human && a.life > 0 && a.alive) poses.push(poseOf(a, alpha))
      for (const f of fallen) poses.push(f.pose)
      soldiers.update(poses, frame)

      arms.kick(kick)
      rig.update(w, cam, alpha, dt, view.yaw, view.pitch, kick, view.steady)
      if (view.free) {
        cam.position.set(...view.free.pos)
        cam.lookAt(...view.free.at)
        cam.fov = view.free.fov
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
      }

      const g = p.guns.length ? gunOf(p) : null
      const hidden = !g || !p.alive || !!w.cinema || !!view.free
      arms.root.visible = !hidden
      arms.update(
        {
          weapon: held(g?.id ?? 'carbine'),
          aim: p.aim,
          speed: Math.hypot(p.vel[0], p.vel[2]),
          sprint: p.sprint,
          crouch: p.crouch,
          grounded: p.grounded,
          turnX: view.turnX - rig.jolt.yaw * 0.6,
          turnY: view.turnY + rig.jolt.pitch * 0.6,
          reload: p.reload,
          cycle: p.cycle,
          draw: p.draw,
          ammo: g?.ammo ?? 0,
          hidden,
        },
        self,
      )

      const rounds: Round[] = w.bullets.map((b) => {
        let pos = lerp3(b.prev, b.pos, alpha)
        const off = offsets.get(b.id)
        if (off) pos = add(pos, off, clamp(1 - b.travelled / 25, 0, 1))
        if (b.hero) pos = add(pos, rig.shift)
        return { id: b.id, weapon: b.weapon, team: b.team, pos, vel: b.vel, from: b.from, age: b.age, hero: b.hero }
      })
      if (exit) {
        exit.t += dt
        exit.gone += dt * mix(0.8, 14, clamp(exit.t / LINGER, 0, 1) ** 2)
        if (!w.cinema || exit.gone > exit.reach || exit.t > LINGER) exit = null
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
        for (const id of offsets.keys()) if (!w.bullets.some((b) => b.id === id)) offsets.delete(id)
      air.dt = w.cinema?.through && w.cinema.phase === 'after' ? Math.max(wdt, dt * 0.22) : wdt
      air.real = dt
      air.time += air.dt
      air.slow = frame.slow
      fx.rounds(rounds, air)
      fx.update(air)

      hurt = damp(hurt, 0, 2.2, dt)
      flash = damp(flash, 0, 6, dt)
      fade = damp(fade, 0, 5, dt)
      cine = w.cinema ? damp(cine, 1, 14, dt) : damp(cine, 0, 10, dt)
      slowLook = damp(slowLook, w.cinema ? 0.35 : w.slow, 8, dt)
      const L = stage.look
      const low = p.alive ? clamp(1 - p.health / 60, 0, 1) * 0.7 : p.life > 0 ? 1 : 0
      L.slow = slowLook
      L.hurt = view.free ? 0 : Math.max(hurt, low)
      L.flash = flash
      L.scope = !hidden && g?.id === 'sniper' ? clamp((p.aim - 0.8) / 0.15, 0, 1) : 0
      L.cinema = cine
      L.focus = rig.focus
      L.blur = w.cinema ? (w.cinema.phase === 'fly' ? mix(0.3, 0.2, rig.close) : mix(0.12, 0.16, rig.close)) : 0
      L.shake = rig.trauma * rig.trauma
      L.fade = fade < 0.01 ? 0 : fade
      L.exposure = 1

      const ear: Ear = {
        pos: arr(cam.position),
        yaw: yawOf(arr(cam.getWorldDirection(v))),
        slow: frame.slow,
        shelter: world.shelter(cam.position),
        health: p.alive ? p.health / p.maxHealth : 1,
      }
      parts.sound.listen(ear, dt)
      hud.draw(w, cam, dt, view.board)
      if (render) stage.draw(frame)
    },
  }
}
