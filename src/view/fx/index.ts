import { Group, HalfFloatType, PerspectiveCamera, Vector2, WebGLRenderTarget } from 'three'
import type { Frame, LoadEffects } from '../contract.ts'
import { Bits } from './bits.ts'
import { Bubbles } from './bubbles.ts'
import { Blasts, clash, footSplash, muzzle, shatter } from './bursts.ts'
import { Clouds } from './clouds.ts'
import { Curls } from './curls.ts'
import { Debris } from './debris.ts'
import { Flashes } from './flash.ts'
import { Glass } from './glass.ts'
import { Grab } from './grab.ts'
import { impact } from './impacts.ts'
import type { Kit } from './kit.ts'
import { Air } from './light.ts'
import { Lobs } from './lobs.ts'
import { Marks } from './marks.ts'
import { pierce } from './pierce.ts'
import { Rain } from './rain.ts'
import { Regulators } from './regulator.ts'
import { Rehearsal } from './rehearsal.ts'
import { Rounds } from './rounds.ts'
import { Sheets } from './sheets.ts'
import { skid } from './skid.ts'
import { Smoke } from './smoke.ts'
import { loadBooks } from './textures.ts'
import { Town } from './town.ts'
import { Wave } from './wave.ts'

export const loadEffects: LoadEffects = async (renderer, scene, coming) => {
  const books = await loadBooks(renderer)
  const world = await coming
  const group = new Group()
  group.name = 'fx'
  scene.add(group)
  const air = new Air(world, group)
  const grab = new Grab(air.u)
  const rain = new Rain(air, group)
  const town = new Town(world.level)
  const kit: Kit = {
    air,
    dice: air.dice,
    smoke: new Smoke(air, books, group, 420, false),
    blast: new Smoke(air, books, group, 360, true),
    bits: new Bits(air, group),
    flashes: new Flashes(air, group),
    sheets: new Sheets(air, books.liquid, group),
    marks: new Marks(air, group),
    debris: new Debris(air, town, group),
    glass: new Glass(air, group),
    curls: new Curls(air, group),
  }
  const rounds = new Rounds(air, rain, books, town, group)
  const blasts = new Blasts(kit)
  const regulators = new Regulators(kit, town, group)
  const bubbles = new Bubbles(air, group)
  const wave = new Wave(air, group)
  const clouds = new Clouds(air, group)
  const lobs = new Lobs(kit, group)
  const pools = [kit.bits.pool, kit.flashes.pool, kit.flashes.bends, kit.sheets.pool, kit.marks.pool, kit.curls.pool]
  for (const m of [
    kit.flashes.bends.mesh,
    rounds.trails.mesh,
    rounds.wakes.mesh,
    rounds.heroWake.mesh,
    rain.meshes[0],
    regulators.pane,
  ])
    grab.attach(m)
  const rehearsal = new Rehearsal(group)
  const size = new Vector2()
  const warm = new WebGLRenderTarget(4, 4, { type: HalfFloatType })
  const held = renderer.getRenderTarget()
  const probe = new PerspectiveCamera()
  probe.layers.enableAll()
  scene.remove(group)
  renderer.setRenderTarget(warm)
  let ready: Promise<unknown>
  try {
    ready = renderer.compileAsync(group, probe, scene).catch(() => undefined)
  } catch {
    ready = Promise.resolve()
  } finally {
    renderer.setRenderTarget(held)
    scene.add(group)
  }
  await ready
  warm.dispose()
  const sync = (frame: Frame, dt: number, real: number): void => {
    if (rounds.heroOn) {
      air.slow = 1
      air.u.uSlow.value = 1
      air.u.uShut.value = 0.03
    }
    air.u.uFocus.value = rounds.heroOn ? rounds.heroDist : 0
    air.u.uHush.value = rounds.hush
    rounds.draw(dt)
    rain.update(dt, real)
    clouds.look(frame.camera)
    grab.camera = frame.camera
    grab.wanted = rounds.bending || air.slow > 0.3 || kit.flashes.bends.mesh.visible
  }

  return {
    shot(weapon, at, dir, own) {
      if (own) rounds.fired(at)
      muzzle(kit, weapon, at, dir, own)
    },
    impact: (at, normal, dir, surface, power) => impact(kit, at, normal, dir, surface, power),
    shatter(i, at, dir) {
      const pane = world.level.panes[i]
      if (pane) shatter(kit, pane, at, dir)
    },
    explode(at, radius) {
      blasts.explode(at, radius)
      rain.gust(at[0], at[1], at[2], radius * 0.3, radius)
    },
    casing: (weapon, at, vel, floor) => kit.debris.casing(weapon, at[0], at[1], at[2], vel[0], vel[1], vel[2], floor),
    skid: (at, way, surface, power, near) => skid(kit, at, way, surface, power, near),
    splash: (at, power) => footSplash(kit, at, power),
    clash: (at) => clash(kit, at),
    pierce: (entry, exit, dir, held, clear) => pierce(kit, entry, exit, dir, held, clear),
    regulator(at, facing, dir, boss) {
      regulators.burst(at, facing, dir, boss)
      rain.gust(at[0], at[1], at[2], boss ? 0.7 : 0.4, boss ? 1.3 : 0.8)
    },
    bubbles: (list) => bubbles.set(list),
    wave: (at, back) => wave.run(at, back),
    lob(kind, at) {
      if (kind === 'flash') lobs.flash(at)
      if (kind === 'smoke') lobs.pop(at)
    },
    clouds: (list) => clouds.set(list),
    lobs: (arc, level, hung) => lobs.show(arc, level, hung),
    rounds(list, frame) {
      frame.camera.updateMatrixWorld()
      rounds.set(list, frame)
      sync(frame, 0, 0)
    },
    update(frame: Frame) {
      const dt = Math.min(Math.max(frame.dt, 0), 0.1)
      rehearsal.end()
      renderer.getDrawingBufferSize(size)
      town.look(renderer, scene, group)
      air.update(frame, dt, size.y)
      blasts.update(dt)
      regulators.update(dt, Math.min(Math.max(frame.real, 0), 0.1))
      wave.update(Math.min(Math.max(frame.real, 0), 0.1))
      kit.debris.update(dt, rounds.heroOn || rounds.hush > 0 ? dt : Math.max(dt, Math.min(frame.real, 0.1) * 0.55))
      kit.glass.update(dt)
      kit.smoke.flush(Math.max(0, Math.min(frame.real, 0.1) - dt))
      kit.blast.flush()
      for (const p of pools) p.flush(air.now)
      sync(frame, dt, frame.real)
      if (rehearsal.begin()) grab.wanted = true
    },
    clear() {
      if (air.ground.level !== world.level) {
        air.move()
        town.move(world.level)
        rain.move()
      }
      rain.clear()
      blasts.clear()
      rounds.clear()
      regulators.clear()
      bubbles.clear()
      wave.clear()
      clouds.clear()
      lobs.clear()
      kit.smoke.clear()
      kit.blast.clear()
      kit.debris.clear()
      kit.glass.clear()
      for (const p of pools) p.clear()
      air.clear()
    },
  }
}
