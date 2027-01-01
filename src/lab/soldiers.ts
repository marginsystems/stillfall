import {
  CanvasTexture,
  GridHelper,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from 'three'
import type { Part } from '../sim/kinds.ts'
import { hasLocal } from '../view/assets.ts'
import type { SoldierPose } from '../view/contract.ts'
import { jointOf, kill, makeAnimator } from '../view/soldiers/animator.ts'
import type { Animator } from '../view/soldiers/animator.ts'
import { createSoldiers } from '../view/soldiers/index.ts'
import { advance, drive, measureFlow, measureHead, measureSlide, stand, walk } from '../view/soldiers/measure.ts'
import { DEATHS } from '../view/soldiers/react.ts'
import type { DeathName } from '../view/soldiers/react.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'

interface Cell {
  eye: Vector3
  at: Vector3
  fov?: number
}

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
const O = V(0, 0, 6)

function put(p: SoldierPose, x = 0, z = 0, yaw = Math.PI): SoldierPose {
  p.pos = [O.x + x, 0, O.z + z]
  p.yaw = yaw
  return p
}

runBench(async (canvas) => {
  const stage = stubStage(canvas)
  const { renderer, scene, frame } = stage
  const cam = frame.camera
  const params = new URLSearchParams(location.search)
  const local = hasLocal() && params.get('set') !== 'b'
  const view = await createSoldiers(scene, stage.world, local)
  const info: Record<string, unknown> = { set: view.lib.motion.set }

  const tile = document.createElement('canvas')
  tile.width = tile.height = 128
  const g = tile.getContext('2d')
  if (g) {
    g.fillStyle = '#8a7462'
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = '#7c6756'
    g.fillRect(0, 0, 64, 64)
    g.fillRect(64, 64, 64, 64)
  }
  const tex = new CanvasTexture(tile)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(200, 200)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  for (const o of scene.children)
    if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.geometry instanceof PlaneGeometry) {
      o.material.color.set(0xffffff)
      o.material.map = tex
      o.material.needsUpdate = true
    }
  const grid = new GridHelper(40, 80, 0x000000, 0x000000)
  grid.material.transparent = true
  grid.material.opacity = 0.12
  grid.position.set(O.x, 0.002, O.z)
  scene.add(grid)

  let poses: SoldierPose[] = []
  let live: (() => void) | null = null
  const W = innerWidth
  const H = innerHeight

  const step = (seconds: number, dt = 1 / 60): void => {
    const n = Math.max(1, Math.round(seconds / dt))
    for (let i = 0; i < n; i++) {
      for (const p of poses) if (p.alive) advance(p, seconds / n)
      view.update(poses, stage.step(seconds / n))
    }
  }
  const reset = (...ps: SoldierPose[]): void => {
    view.clear()
    poses = ps
    view.update(poses, stage.step(0))
  }
  const anim = (id: number): Animator => {
    const a = view.find(id)
    if (!a) throw Error(`no soldier ${id}`)
    return a
  }
  const draw = (c: Cell, x = 0, y = 0, w = W, h = H): void => {
    cam.fov = c.fov ?? 35
    cam.aspect = w / h
    cam.position.copy(c.eye)
    cam.lookAt(c.at)
    cam.updateProjectionMatrix()
    renderer.setViewport(x, y, w, h)
    renderer.setScissor(x, y, w, h)
    renderer.setScissorTest(true)
    renderer.render(scene, cam)
  }
  const orbit = (at: Vector3, angle: number, dist: number, up = 0.2, fov = 35): Cell => ({
    at,
    eye: V(at.x + Math.sin(angle) * dist, at.y + up, at.z + Math.cos(angle) * dist),
    fov,
  })
  const strip = (cols: number, rows: number, each: (i: number) => Cell): void => {
    const w = Math.floor(W / cols)
    const h = Math.floor(H / rows)
    for (let i = 0; i < cols * rows; i++) draw(each(i), (i % cols) * w, H - (Math.floor(i / cols) + 1) * h, w, h)
  }
  const centre = (p: SoldierPose, y = 0.95): Vector3 => V(p.pos[0], y, p.pos[2])

  const lineup = (angle: number, aim = 0): void => {
    const kinds: [SoldierPose['kind'], SoldierPose['team'], SoldierPose['weapon']][] = [
      ['rifleman', 0, 'carbine'],
      ['marksman', 0, 'sniper'],
      ['rifleman', 1, 'carbine'],
      ['marksman', 1, 'sniper'],
      ['warden', 1, 'heavy'],
    ]
    reset(
      ...kinds.map(([k, t, w], i) => {
        const p = put(stand(i + 1, k, t, w), (i - 2) * 1.5, 0, Math.PI + angle)
        p.aim = aim
        return p
      }),
    )
    step(0.5, 1 / 30)
    draw({ eye: V(O.x, 1.4, O.z + 8.2), at: V(O.x, 1.05, O.z), fov: 30 })
  }

  const mover = (speed: number, angle: number, view_: number, extra: Partial<SoldierPose> = {}, span = 1): void => {
    const p = walk(Object.assign(put(stand(3)), extra), speed, angle)
    reset(p)
    step(1.5, 1 / 30)
    const a = anim(3)
    const cycle = span
    strip(4, 2, () => {
      step(cycle / 8, 1 / 60)
      return orbit(centre(p, extra.crouch ? 0.7 : 0.95), view_, 4.6, 0.3, 30)
    })
    info.last = { phase: a.gait.phase, miss: a.held.miss }
  }

  const shots: Record<string, () => void> = {
    'lineup-front': () => lineup(0),
    'lineup-side': () => lineup(Math.PI / 2),
    'lineup-back': () => lineup(Math.PI),
    'lineup-aim': () => lineup(0.6, 1),
    portrait: () => {
      const list: [SoldierPose['kind'], SoldierPose['team'], SoldierPose['weapon']][] = [
        ['rifleman', 0, 'carbine'],
        ['rifleman', 1, 'carbine'],
        ['marksman', 0, 'sniper'],
        ['marksman', 1, 'sniper'],
        ['warden', 1, 'heavy'],
      ]
      strip(5, 1, (i) => {
        const [k, t, w] = list[i]
        const p = put(stand(i + 1, k, t, w))
        p.aim = 1
        reset(p)
        step(0.3, 1 / 30)
        const s = k === 'warden' ? 1.2 : 1
        return orbit(centre(p, 1.25 * s), 0.5, 3.6 * s, 0.2, 30)
      })
    },
    grip: () => {
      const guns: SoldierPose['weapon'][] = ['carbine', 'sniper', 'pistol', 'heavy']
      strip(4, 2, (i) => {
        const w = guns[i % 4]
        const p = put(stand(1, w === 'heavy' ? 'warden' : 'rifleman', 1, w))
        p.aim = 1
        reset(p)
        step(0.3, 1 / 30)
        const a = anim(1)
        const at = V(0, 0, w === 'pistol' ? 0 : 0.12)
          .applyQuaternion(a.held.q)
          .add(a.held.pos)
          .applyMatrix4(a.world)
        return orbit(at, i < 4 ? -1.2 : 1.0, w === 'pistol' ? 0.9 : 1.7, i < 4 ? 0.25 : 0.1, 30)
      })
    },
    'walk-side': () => mover(1.6, 0, Math.PI / 2, {}, 1.1),
    'walk-front': () => mover(1.6, 0, 0.5, { aim: 1 }, 1.1),
    'run-side': () => mover(4.2, 0, Math.PI / 2, {}, 0.55),
    'run-front': () => mover(4.2, 0, 0.6, { aim: 1 }, 0.55),
    'sprint-side': () => mover(5.8, 0, Math.PI / 2, { sprint: true }, 0.55),
    'strafe-left': () => mover(2.5, Math.PI / 2, 0.3, { aim: 1 }, 0.8),
    'strafe-right': () => mover(2.5, -Math.PI / 2, -0.3, { aim: 1 }, 0.8),
    'walk-back': () => mover(1.6, Math.PI, 1.2, { aim: 1 }, 1.1),
    'crouch-walk': () => mover(1.4, 0, 1.2, { crouch: 1, aim: 1 }, 1.3),
    'warden-walk': () => mover(2.5, 0, 1.0, { kind: 'warden', team: 1, weapon: 'heavy', aim: 1 }, 1),
    aim: () => {
      const cases: [number, number, number][] = [
        [0.7, 1, 0],
        [0, 1, 0],
        [-0.7, 1, 0],
        [0, 0, 0],
        [0.4, 1, 1],
        [0, 0, 1],
      ]
      strip(6, 1, (i) => {
        const p = put(stand(1))
        ;[p.pitch, p.aim, p.crouch] = cases[i]
        reset(p)
        step(0.4, 1 / 30)
        return orbit(centre(p), -1.4, 5.6, 0.3, 30)
      })
    },
    twist: () => {
      strip(6, 1, (i) => {
        const p = put(stand(1))
        p.aim = 1
        reset(p)
        p.yaw += [-0.9, -0.45, 0.45, 0.9, 0, 0][i]
        if (i === 4) p.weapon = 'pistol'
        if (i === 5) Object.assign(p, { kind: 'warden', team: 1, weapon: 'heavy', pitch: 0.4 })
        step(0.4, 1 / 30)
        return orbit(centre(p), 0.2, 5.4, 0.8, 30)
      })
    },
    turn: () => {
      const p = put(stand(1))
      p.aim = 1
      reset(p)
      p.yaw += 1.6
      strip(6, 1, () => {
        step(0.16)
        return orbit(centre(p), 0.8, 5.2, 0.5, 30)
      })
    },
    reload: () => {
      const p = put(stand(1))
      reset(p)
      strip(6, 1, (i) => {
        p.reload = 0.1 + i * 0.16
        step(0.3, 1 / 30)
        return orbit(centre(p, 1.15), -0.5, 4.2, 0.3, 30)
      })
    },
    hits: () => {
      const parts: [Part, [number, number, number]][] = [
        ['head', [0, 0, -1]],
        ['chest', [0, 0, -1]],
        ['gut', [0, 0, -1]],
        ['arm', [1, 0, 0]],
        ['leg', [0, 0, -1]],
        ['chest', [0, 0, 1]],
      ]
      strip(6, 1, (i) => {
        const p = put(stand(1))
        p.aim = 1
        reset(p)
        view.hit(1, parts[i][0], parts[i][1], 1.5)
        step(0.12)
        return orbit(centre(p), -1.2, 5.6, 0.3, 30)
      })
    },
    fire: () => {
      const p = put(stand(1, 'marksman', 1, 'sniper'))
      p.aim = 1
      reset(p)
      view.fire(1)
      strip(4, 1, () => {
        step(0.03)
        return orbit(centre(p, 1.3), -1.4, 3, 0.1, 30)
      })
    },
  }
  for (const name of DEATHS)
    shots[name] = () => {
      const p = put(stand(1, 'rifleman', 1))
      p.aim = 1
      if (name === 'die_crouch') p.crouch = 1
      reset(p)
      step(0.2, 1 / 30)
      const a = anim(1)
      kill(a, 'chest', [0, 0, -1], 1, name)
      p.alive = false
      const d = a.death
      if (!d) return
      const times = [0.08, 0.2, 0.35, 0.5, 0.7, 1.05]
      const fall = d.clip.fall
      strip(3, 2, (i) => {
        step(Math.max(1 / 60, times[i] * d.clip.duration - d.t), 1 / 30)
        const at = a.rig.wp[0].clone().applyMatrix4(a.world)
        at.y = 0.6
        return orbit(at, fall + 1.3, 4.6, 1.0, 35)
      })
      const end = a.rig.wp[0].clone().applyMatrix4(a.world)
      info[name] = { hips: +end.y.toFixed(3), lift: +d.lift.toFixed(3) }
    }
  shots['die-warden'] = () => {
    const p = put(stand(1, 'warden', 1, 'heavy'))
    reset(p)
    view.die(1, 'pack', [0, 0, -1], 2.5)
    p.alive = false
    strip(3, 1, (i) => {
      step([0.5, 0.8, 3][i], 1 / 30)
      const at = anim(1).rig.wp[0].clone().applyMatrix4(anim(1).world)
      at.y = 0.7
      return orbit(at, 1.3, 6, 1.2, 40)
    })
  }
  const glide = (p: SoldierPose, seconds: number, speed: number, angle = 0, turn = 0): void => {
    const n = Math.max(1, Math.round(seconds * 60))
    for (let i = 0; i < n; i++) {
      p.yaw += (turn * seconds) / n
      drive(p, speed, angle, seconds / n)
      advance(p, seconds / n)
      view.update(poses, stage.step(seconds / n))
    }
  }
  shots['go-start'] = () => {
    const p = put(stand(3))
    reset(p)
    step(0.5, 1 / 30)
    strip(4, 2, (i) => {
      glide(p, i ? 0.09 : 0.04, 4.2)
      return orbit(centre(p), 1.4, 4.6, 0.3, 30)
    })
  }
  shots['go-stop'] = () => {
    const p = walk(put(stand(3)), 4.2, 0)
    reset(p)
    step(1.5, 1 / 30)
    strip(4, 2, (i) => {
      glide(p, i ? 0.12 : 0.05, 0)
      return orbit(centre(p), 1.4, 4.6, 0.3, 30)
    })
  }
  shots['go-curve'] = () => {
    const p = walk(put(stand(3)), 4.2, 0)
    reset(p)
    step(1.5, 1 / 30)
    glide(p, 0.5, 4.2, 0, 2)
    strip(4, 1, () => {
      glide(p, 0.15, 4.2, 0, 2)
      return orbit(centre(p), p.yaw - Math.PI, 4.8, 0.3, 30)
    })
  }
  shots['go-reverse'] = () => {
    const p = walk(put(stand(3)), 2, Math.PI / 2)
    p.aim = 1
    reset(p)
    step(1.5, 1 / 30)
    strip(4, 2, (i) => {
      glide(p, i ? 0.1 : 0.05, 2, -Math.PI / 2)
      return orbit(centre(p), 0.3, 4.6, 0.3, 30)
    })
  }
  shots['go-impact'] = () => {
    const p = put(stand(3, 'rifleman', 1))
    p.aim = 1
    reset(p)
    step(0.3, 1 / 30)
    view.hit(3, 'chest', [0, 0, -1], 1.2)
    strip(4, 2, (i) => {
      if (i === 4) {
        reset(p)
        step(0.3, 1 / 30)
        kill(anim(3), 'chest', [0, 0, -1], 2.5, 'die_front')
        p.alive = false
      }
      step(i % 4 ? 0.07 : 0.04)
      return orbit(centre(p, 1.05), -1.4, 4.4, 0.3, 30)
    })
  }
  shots['go-brisk'] = () => {
    const p = put(stand(3, 'rifleman', 1))
    p.aim = 1
    reset(p)
    step(0.3, 1 / 30)
    const a = anim(3)
    const at = jointOf(a, 'head', new Vector3())
    kill(a, 'head', [0, 0, -1], 2.5, undefined, undefined, true)
    p.alive = false
    const times = [0.02, 0.06, 0.11, 0.25, 0.4, 0.55, 0.75, 1]
    let t = 0
    strip(4, 2, (i) => {
      step(times[i] - t, 1 / 120)
      t = times[i]
      if (i === 2) info.brisk = Math.round(jointOf(a, 'head', new Vector3()).distanceTo(at) * 1000)
      return i < 3 ? orbit(at, -1.3, 1.6, 0.05, 30) : orbit(centre(p, 0.8), -1.3, 5.4, 0.6, 30)
    })
  }
  for (const name of view.lib.motion.clips.keys())
    if (name.startsWith('die_') && name.includes('@'))
      shots[name.replace('@', '-v')] = () => {
        const p = put(stand(1, 'rifleman', 1))
        p.aim = 1
        if (name.startsWith('die_crouch')) p.crouch = 1
        reset(p)
        step(0.2, 1 / 30)
        const a = anim(1)
        kill(a, 'chest', [0, 0, -1], 1, name as DeathName)
        p.alive = false
        const d = a.death
        if (!d) return
        const times = [0.08, 0.2, 0.35, 0.5, 0.7, 1.05]
        strip(3, 2, (i) => {
          step(Math.max(1 / 60, times[i] * d.clip.duration - d.t), 1 / 30)
          const at = a.rig.wp[0].clone().applyMatrix4(a.world)
          at.y = 0.6
          return orbit(at, d.clip.fall + 1.3, 4.6, 1.0, 35)
        })
      }
  shots.flow = () => {
    const base = stand(1)
    reset(base)
    const src = anim(1)
    const make = (p: SoldierPose): Animator => makeAnimator(view.lib, src.build, src.spec, src.hands, p)
    const p = stand(1)
    p.aim = 1
    info.flow = measureFlow(make(p), p)
    const cases: [string, number, number, Partial<SoldierPose>][] = [
      ['idle', 0, 0, {}],
      ['aim', 0, 0, { aim: 1 }],
      ['walk', 1.6, 0, {}],
      ['strafe', 2, Math.PI / 2, { aim: 1 }],
      ['run', 4.2, 0, {}],
      ['run-aim', 4.2, 0, { aim: 1 }],
      ['sprint', 5.6, 0, { sprint: true }],
      ['crouch', 0, 0, { crouch: 1, aim: 1 }],
      ['crouch-walk', 1.4, 0, { crouch: 1, aim: 1 }],
    ]
    info.head = Object.fromEntries(
      cases.map(([n, sp, an, ex]) => {
        const q = walk(Object.assign(stand(1), ex), sp, an)
        return [n, measureHead(make(q), q)]
      }),
    )
    draw({ eye: V(O.x, 2, O.z + 5), at: V(O.x, 1, O.z) })
  }
  shots.game = () => {
    const ps = [0, 1, 2, 3, 4, 5].map((i) => {
      const p = put(
        stand(i + 10, i === 5 ? 'warden' : i % 3 ? 'rifleman' : 'marksman', i < 2 ? 0 : 1),
        (i - 2.5) * 2.2,
        -i * 2.5,
        i < 2 ? 0 : Math.PI,
      )
      p.aim = 1
      if (i === 5) p.weapon = 'heavy'
      if (i === 3) walk(p, 2.5, Math.PI / 2)
      if (i === 4) p.crouch = 1
      return p
    })
    reset(...ps)
    step(1, 1 / 30)
    draw({ eye: V(O.x - 1, 1.65, O.z + 5), at: V(O.x, 1.2, O.z - 6), fov: 62 })
  }
  shots.measure = () => {
    const out: Record<string, unknown> = {}
    const cases: [string, number, number, Partial<SoldierPose>][] = [
      ['walk', 1.6, 0, {}],
      ['walk-diag', 1.6, 0.4, {}],
      ['walk-left', 1.6, Math.PI / 2, {}],
      ['walk-back', 1.6, Math.PI, {}],
      ['strafe', 2.5, Math.PI / 2, { aim: 1 }],
      ['strafe-r', 2.5, -Math.PI / 2, { aim: 1 }],
      ['run', 4.2, 0, {}],
      ['run-back', 4.2, Math.PI, {}],
      ['sprint', 5.8, 0, { sprint: true }],
      ['crouch', 1.4, 0, { crouch: 1 }],
      ['crouch-left', 1.4, Math.PI / 2, { crouch: 1 }],
    ]
    for (const kind of ['rifleman', 'warden'] as const) {
      const base = stand(1, kind, 1, kind === 'warden' ? 'heavy' : 'carbine')
      reset(base)
      const src = anim(1)
      for (const [name, speed, angle, extra] of cases) {
        if (kind === 'warden' && !['walk', 'strafe', 'run'].includes(name)) continue
        const p = walk(Object.assign(stand(1, kind, 1, base.weapon), extra), speed * src.build.pace, angle)
        out[`${kind} ${name}`] = measureSlide(makeAnimator(view.lib, src.build, src.spec, src.hands, p), p)
      }
    }
    info.slide = out
    info.speeds = Object.fromEntries(
      [...view.lib.motion.clips.values()].filter((c) => c.speed).map((c) => [c.name, [c.speed, c.duration, c.slide]]),
    )
    draw({ eye: V(O.x, 2, O.z + 5), at: V(O.x, 1, O.z) })
  }

  return {
    shots: Object.keys(shots),
    show(name) {
      const s = shots[name] ?? shots['lineup-front']
      s()
      live = () => {
        const p = poses[0]
        if (p) draw(orbit(centre(p), performance.now() / 4000, 5, 0.6))
      }
    },
    advance(dt) {
      step(dt, dt)
      live?.()
    },
    info: () => info,
  }
})
