import { Mesh, Vector3 } from 'three'
import { CAST } from '../sim/cast.ts'
import type { LookId } from '../sim/cast.ts'
import type { SoldierPose } from '../view/contract.ts'
import { createSoldiers } from '../view/soldiers/index.ts'
import { advance, stand, walk } from '../view/soldiers/measure.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
const MIDDLE = V(0, 0, 6)
const ARRIVAL_TRIES = 600
const TALL: Partial<Record<LookId, number>> = { diver: 1.66, surgeon: 1.72, engineer: 1.66, watchman: 1.6 }

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

runBench(async (canvas) => {
  const stage = stubStage(canvas)
  const { renderer, scene, frame } = stage
  const cam = frame.camera
  const view = await createSoldiers(scene, stage.world, false, true)
  const ids = CAST.map((c) => c.id)
  let poses: SoldierPose[] = []

  const step = (seconds: number): void => {
    const n = Math.max(1, Math.round(seconds * 60))
    for (let i = 0; i < n; i++) {
      for (const p of poses) if (p.alive) advance(p, seconds / n)
      const now = stage.step(seconds / n)
      view.update(poses, now)
      view.parade?.update(now)
    }
  }
  const draw = (eye: Vector3, at: Vector3, fov = 30, part = 0, parts = 1): void => {
    const wide = innerWidth / parts
    renderer.setScissorTest(parts > 1)
    renderer.setViewport(part * wide, 0, wide, innerHeight)
    renderer.setScissor(part * wide, 0, wide, innerHeight)
    cam.fov = fov
    cam.aspect = wide / innerHeight
    cam.position.copy(eye)
    cam.lookAt(at)
    cam.updateProjectionMatrix()
    renderer.render(scene, cam)
  }
  const until = async (what: string, there: () => boolean): Promise<void> => {
    for (let i = 0; i < ARRIVAL_TRIES; i++) {
      if (there()) return
      await wait(20)
    }
    throw Error(`${what} did not arrive`)
  }
  const dressed = async (looks: readonly LookId[], make: (i: number) => SoldierPose): Promise<void> => {
    view.parade?.clear()
    poses = looks.map((look, i) => Object.assign(make(i), { look }))
    view.clear()
    let turns = 0
    await until(looks.join(), () => {
      view.update(poses, stage.step(0))
      return ++turns > 20 && looks.every((l) => view.has(l))
    })
  }
  const at = (p: SoldierPose, x: number, z = 0, yaw = Math.PI): SoldierPose => {
    p.pos = [MIDDLE.x + x, 0, MIDDLE.z + z]
    p.yaw = yaw
    return p
  }
  const row = (angle: number, aim: number) => async (): Promise<void> => {
    await dressed(ids, (i) =>
      Object.assign(at(stand(i + 1, 'rifleman', 0, i % 3 === 1 ? 'sniper' : 'carbine'), (i - 3) * 1.15), {
        yaw: Math.PI + angle,
        aim,
      }),
    )
    step(1)
    draw(V(MIDDLE.x, 1.35, MIDDLE.z + 9.4), V(MIDDLE.x, 0.98, MIDDLE.z), 29)
  }
  const runner = (look: LookId) => async (): Promise<void> => {
    const places = [-3.1, -1.9, -0.7, 0.6, 1.9, 3.2]
    await dressed(
      places.map(() => look),
      (i) => {
        const p = at(stand(i + 1, 'rifleman', 0, 'carbine'), places[i])
        if (i === 0) walk(p, 1.6, 0)
        if (i === 1) walk(p, 4.2, 0)
        if (i === 2) walk(Object.assign(p, { sprint: true }), 5.8, 0)
        if (i === 3) Object.assign(p, { crouch: 1, aim: 1 })
        if (i === 4) walk(Object.assign(p, { aim: 1 }), 2.5, Math.PI / 2)
        if (i === 5) p.aim = 1
        p.yaw = Math.PI / 2
        return p
      },
    )
    const from = poses.map((p) => [...p.pos] as SoldierPose['pos'])
    for (const p of poses) {
      const turned: SoldierPose['vel'] = [p.vel[2], 0, -p.vel[0]]
      p.vel = turned
    }
    step(1.37)
    poses.forEach((p, i) => (p.pos = from[i]))
    view.update(poses, stage.step(0))
    step(1 / 60)
    draw(V(MIDDLE.x, 1.3, MIDDLE.z + 8.6), V(MIDDLE.x, 0.95, MIDDLE.z), 28)
  }
  const offCentre = (): number => {
    const copy = document.createElement('canvas')
    copy.width = copy.height = 64
    const g = copy.getContext('2d')
    if (!g) return 0
    g.drawImage(canvas, 0, 0, 64, 64)
    const { data } = g.getImageData(0, 0, 64, 30)
    let sum = 0
    let all = 0
    for (let i = 0; i < data.length; i += 4) {
      sum += ((i / 4) % 64) * data[i + 3]
      all += data[i + 3]
    }
    return all ? sum / all / 64 - 0.5 : 0
  }
  const portrait = (look: LookId) => async (): Promise<void> => {
    await show(look, 9, true)()
    for (const o of scene.children) if (o instanceof Mesh) o.visible = false
    scene.background = null
    renderer.setClearColor(0x000000, 0)
    const tall = TALL[look] ?? 1.56
    let aside = 0
    for (let i = 0; i < 2; i++) {
      draw(V(MIDDLE.x + 0.5 + aside, tall + 0.06, MIDDLE.z + 2.2), V(MIDDLE.x + aside, tall, MIDDLE.z), 20)
      aside += offCentre() * 0.8
    }
  }
  const reel = (look: LookId, from: number) => async (): Promise<void> => {
    await arrive(look)
    if (from) step(from)
    const parts = 12
    for (let i = 0; i < parts; i++) {
      step(i ? 0.5 : 0.05)
      draw(V(MIDDLE.x + 0.9, 1.35, MIDDLE.z + 4.9), V(MIDDLE.x, 1, MIDDLE.z), 27, i, parts)
    }
  }
  const arrive = async (look: LookId): Promise<void> => {
    poses = []
    view.update([], stage.step(0))
    view.parade?.clear()
    view.parade?.show(look, [MIDDLE.x, 0, MIDDLE.z], Math.PI)
    const figures = (): number => scene.getObjectByName('soldiers')?.children.length ?? 0
    const before = figures()
    await until(look, () => view.has(look) && figures() > before)
    cam.position.set(MIDDLE.x + 1, 1.6, MIDDLE.z + 4)
  }
  const show = (look: LookId, seconds: number, close: boolean) => async (): Promise<void> => {
    await arrive(look)
    step(seconds)
    if (close) draw(V(MIDDLE.x + 0.5, 1.66, MIDDLE.z + 1.7), V(MIDDLE.x, 1.52, MIDDLE.z), 34)
    else draw(V(MIDDLE.x + 1.1, 1.35, MIDDLE.z + 4.6), V(MIDDLE.x, 0.98, MIDDLE.z), 27)
  }
  const fallen = async (): Promise<void> => {
    await dressed(ids, (i) => at(stand(i + 1, 'rifleman', 0, 'carbine'), (i - 3) * 1.5))
    step(0.5)
    ids.forEach((_, i) => view.die(i + 1, i % 2 ? 'chest' : 'head', [0, 0, -1], i === 4 ? 5 : 1.2))
    for (const p of poses) p.alive = false
    step(2.6)
    draw(V(MIDDLE.x, 4.6, MIDDLE.z + 8.5), V(MIDDLE.x, 0.2, MIDDLE.z - 0.6), 36)
  }

  const skid = (side: number) => async (): Promise<void> => {
    await dressed(ids, (i) => at(stand(i + 1, 'rifleman', 0, i === 3 ? 'sniper' : 'carbine'), (i - 3) * 4))
    for (const p of poses) walk(p, 7, 0)
    step(0.5)
    for (const p of poses) p.low = p.crouch = 1
    step(0.45)
    poses.forEach((p, i) => {
      const [x, , z] = p.pos
      draw(V(x + side * 3.4, 0.8, z + 1.6), V(x, 0.45, z + 0.05), 40, i, poses.length)
    })
  }

  const shots: Record<string, () => Promise<void>> = {
    'skid-left': skid(1),
    'skid-right': skid(-1),
    'row-front': row(0, 0),
    'row-aim': row(0.9, 1),
    'row-back': row(Math.PI, 0),
    fallen,
  }
  for (const id of ids) {
    shots[`run-${id}`] = runner(id)
    shots[`full-${id}`] = show(id, 6, false)
    shots[`face-${id}`] = show(id, 6, true)
    shots[`portrait-${id}`] = portrait(id)
    shots[`reel-${id}`] = reel(id, 0)
    shots[`more-${id}`] = reel(id, 12.6)
  }
  return {
    renderer,
    shots: Object.keys(shots),
    show: (name) => shots[name]?.(),
    advance(dt) {
      step(dt)
      draw(cam.position.clone(), V(MIDDLE.x, 0.98, MIDDLE.z), cam.fov)
    },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  }
})
