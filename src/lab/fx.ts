import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import type { Texture, WebGLRenderer } from 'three'
import type { WeaponId } from '../sim/kinds.ts'
import type { Surface, Team, Vec3 } from '../sim/level.ts'
import type { Round } from '../view/contract.ts'
import { loadEffects } from '../view/fx/index.ts'
import { noiseTexture, smoothTexture } from '../view/fx/textures.ts'
import { runBench } from './bench.ts'
import { stubStage } from './stub.ts'

const QUAD_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'

interface Pipe {
  main: WebGLRenderTarget
  finish(x?: number, y?: number, w?: number, h?: number): void
}

function post(width: number, height: number, renderer: WebGLRenderer): Pipe {
  const make = (w: number, h: number, samples = 0): WebGLRenderTarget =>
    new WebGLRenderTarget(w, h, { type: HalfFloatType, samples, depthBuffer: samples > 0 })
  const main = make(width, height, 4)
  const a = make(width >> 2, height >> 2)
  const b = make(width >> 2, height >> 2)
  const c = make(width >> 3, height >> 3)
  const e = make(width >> 3, height >> 3)
  const cam = new OrthographicCamera()
  const scene = new Scene()
  const src: { value: Texture | null } = { value: null }
  const step = new Vector2()
  const blur = new ShaderMaterial({
    uniforms: { t: src, dir: { value: step }, cut: { value: 0 } },
    vertexShader: QUAD_V,
    fragmentShader: `uniform sampler2D t; uniform vec2 dir; uniform float cut; varying vec2 vUv;
      vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o).rgb, vec3(40.)); return max(c - cut, 0.); }
      void main(){ vec3 c = s(vec2(0.)) * .227 + (s(dir * 1.38) + s(-dir * 1.38)) * .316 + (s(dir * 3.23) + s(-dir * 3.23)) * .07; gl_FragColor = vec4(c, 1.); }`,
    depthTest: false,
  })
  const final = new ShaderMaterial({
    uniforms: { t: { value: main.texture }, g1: { value: b.texture }, g2: { value: e.texture } },
    vertexShader: QUAD_V,
    fragmentShader: `uniform sampler2D t, g1, g2; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb + (texture2D(g1, vUv).rgb * .5 + texture2D(g2, vUv).rgb * .6) * .35;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    depthTest: false,
  })
  const card = new Mesh(new PlaneGeometry(2, 2), blur)
  card.frustumCulled = false
  scene.add(card)
  const pass = (from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number, cut: number): void => {
    card.material = blur
    src.value = from.texture
    step.set(x / to.width, y / to.height)
    blur.uniforms.cut.value = cut
    renderer.setRenderTarget(to)
    renderer.render(scene, cam)
  }
  return {
    main,
    finish(x = 0, y = 0, w = width, h = height) {
      pass(main, a, 1, 0, 1.2)
      pass(a, b, 0, 1, 0)
      pass(b, c, 1.5, 0, 0)
      pass(c, e, 0, 1.5, 0)
      card.material = final
      renderer.setRenderTarget(null)
      renderer.setViewport(x, y, w, h)
      renderer.setScissor(x, y, w, h)
      renderer.setScissorTest(true)
      renderer.render(scene, cam)
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, width, height)
    },
  }
}

interface Shot {
  run: () => void
}

runBench(async (canvas) => {
  const stage = stubStage(canvas)
  const { renderer, scene, frame, world } = stage
  const cam = frame.camera
  const W = innerWidth
  const H = innerHeight
  const params = new URLSearchParams(location.search)

  if (!params.has('plain')) {
    const sky = new Mesh(
      new SphereGeometry(400, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: { toSun: { value: world.toSun }, tN: { value: noiseTexture() } },
        vertexShader:
          'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
        fragmentShader: `uniform vec3 toSun; uniform sampler2D tN; varying vec3 vD;
          void main(){ vec3 d = normalize(vD); float s = max(dot(d, toSun), 0.);
          vec3 c = mix(vec3(.36, .39, .44), vec3(.09, .11, .15), smoothstep(0., .6, d.y));
          vec2 q = d.xz / (max(d.y, 0.) + .12);
          float n = texture2D(tN, q * .08).r * .65 + texture2D(tN, q * .3).a * .35;
          c *= mix(1., .45 + 1.1 * n, smoothstep(0., .25, d.y));
          c += vec3(1., .62, .32) * (pow(s, 6.) * .35 + pow(s, 64.) * 1.2 + smoothstep(.9993, .9997, s) * 20.);
          c = mix(c, vec3(.1, .08, .07), (1. - smoothstep(-.05, 0., d.y)));
          gl_FragColor = vec4(c, 1.); }`,
      }),
    )
    sky.frustumCulled = false
    sky.renderOrder = -10
    scene.add(sky)
    const src = noiseTexture().image.data as Uint8Array
    const grey = new Uint8Array(src.length)
    for (let i = 0; i < src.length; i += 4) {
      const v = 160 + (src[i] - 128) * 0.3 + (src[i + 2] - 128) * 0.5
      grey[i] = grey[i + 1] = grey[i + 2] = Math.max(0, Math.min(255, v))
      grey[i + 3] = 255
    }
    const grain = smoothTexture(grey, 256, 256, true)
    grain.repeat.set(30, 30)
    grain.anisotropy = 8
    for (const o of scene.children) {
      if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) continue
      if (o.geometry instanceof PlaneGeometry) {
        o.material.map = grain
        o.material.color.setRGB(0.2, 0.16, 0.13)
        o.material.roughness = 0.7
      } else o.material.color.multiplyScalar(0.6)
    }
    const pd = world.level.puddles[0]
    const water = new Mesh(
      new CircleGeometry(1, 48),
      new MeshStandardMaterial({ color: 0x30343a, roughness: 0.12, metalness: 0.5 }),
    )
    water.rotation.x = -Math.PI / 2
    water.scale.set(pd.rx, pd.rz, 1)
    water.position.set(pd.x, 0.004, pd.z)
    scene.add(water)
  }
  const pane = world.level.panes[0]
  const frameMat = new MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.6 })
  for (const [x, y, w, h] of [
    [0, pane.h / 2, pane.w + 0.1, 0.06],
    [0, -pane.h / 2, pane.w + 0.1, 0.06],
    [-pane.w / 2, 0, 0.06, pane.h],
    [pane.w / 2, 0, 0.06, pane.h],
    [-pane.w / 2, -1.25, 0.06, 0.9],
    [pane.w / 2, -1.25, 0.06, 0.9],
  ]) {
    const bar = new Mesh(new BoxGeometry(w, h, 0.06), frameMat)
    bar.position.set(pane.c[0] + x, pane.c[1] + y, pane.c[2])
    scene.add(bar)
  }
  const target = new Mesh(new BoxGeometry(0.5, 1.8, 0.3), new MeshStandardMaterial({ color: 0x4a4440, roughness: 0.9 }))
  target.visible = false
  scene.add(target)
  const gun = new Mesh(new BoxGeometry(0.05, 0.07, 0.6), new MeshBasicMaterial({ color: 0x111111 }))
  gun.visible = false
  scene.add(gun)

  const t0 = performance.now()
  const fx = await loadEffects(renderer, scene, world)
  const loadMs = performance.now() - t0
  const pipe = post(W, H, renderer)

  let live: Round[] = []
  let follow: ((r: Round) => void) | null = null
  let nextId = 1
  let cpu = 0
  let ticks = 0
  let calls = 0
  let tris = 0

  const look = (from: Vec3, to: Vec3, fov = 60): void => {
    cam.position.set(...from)
    cam.fov = fov
    cam.aspect = W / H
    cam.updateProjectionMatrix()
    cam.lookAt(...to)
    cam.updateMatrixWorld()
    fx.rounds(live, frame)
  }
  const tick = (dt: number, slow: number, real = 1 / 60): void => {
    frame.dt = dt
    frame.real = real
    frame.time += dt
    frame.slow = slow
    for (const r of live) {
      r.age += dt
      for (let i = 0; i < 3; i++) r.pos[i] += r.vel[i] * dt
    }
    if (follow && live[0]) follow(live[0])
    const s = performance.now()
    fx.rounds(live, frame)
    fx.update(frame)
    cpu += performance.now() - s
    ticks++
  }
  const run = (seconds: number, slow = 0, step = 1 / 60): void => {
    const n = Math.max(1, Math.ceil(seconds / step))
    for (let i = 0; i < n; i++) tick(seconds / n, slow)
  }
  const fire = (
    weapon: WeaponId,
    team: Team,
    from: Vec3,
    to: Vec3,
    speed: number,
    gone: number,
    hero = false,
  ): Round => {
    const d = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize()
    const r: Round = {
      id: nextId++,
      weapon,
      team,
      from,
      pos: [from[0] + d.x * gone, from[1] + d.y * gone, from[2] + d.z * gone],
      vel: [d.x * speed, d.y * speed, d.z * speed],
      age: gone / speed,
      hero,
    }
    live.push(r)
    return r
  }
  const draw = (): void => {
    renderer.info.autoReset = false
    renderer.info.reset()
    renderer.setRenderTarget(pipe.main)
    renderer.render(scene, cam)
    calls = renderer.info.render.calls
    tris = renderer.info.render.triangles
    renderer.info.autoReset = true
  }
  const reset = (): void => {
    live = []
    follow = null
    target.visible = gun.visible = false
    fx.clear()
    fx.rounds(live, frame)
  }
  const single = (setup: () => void): Shot => ({
    run: () => {
      reset()
      setup()
      draw()
      pipe.finish()
    },
  })
  const sheet = (ages: number[], setup: () => void, slow = 0): Shot => ({
    run: () => {
      reset()
      setup()
      cam.aspect = W / H
      let now = 0
      ages.forEach((age, i) => {
        run(age - now, slow, slow ? 1 / 240 : 1 / 60)
        now = age
        draw()
        pipe.finish((i % 2) * (W / 2), (1 - Math.floor(i / 2)) * (H / 2), W / 2, H / 2)
      })
    },
  })

  const sun = world.toSun
  const flat = new Vector3(sun.x, 0, sun.z).normalize()
  const toward = (k: number, up = 0.12): void => {
    const e: Vec3 = [-14, 1.65, 6]
    look(e, [e[0] + flat.x * k * 10, e[1] + up * 10, e[2] + flat.z * k * 10])
  }
  const shots: Record<string, Shot> = {}
  shots['rain-fast-sun'] = single(() => {
    toward(1)
    run(0.5)
  })
  shots['rain-fast-away'] = single(() => {
    look([2, 1.65, 4], [-4, 2.2, -8])
    run(0.5)
  })
  shots['rain-slow-sun'] = single(() => {
    toward(1)
    run(0.2, 1)
  })
  shots['rain-slow-away'] = single(() => {
    look([2, 1.65, 4], [-4, 2.2, -8])
    run(0.2, 1)
  })
  shots['rain-ground'] = single(() => {
    look([1, 1.2, -0.5], [0, 0, -4])
    run(0.5, 0.6)
  })
  shots['rain-roof'] = single(() => {
    look([7.5, 1.6, -5.5], [3, 1.8, -1])
    run(0.5)
  })
  shots['rain-tunnel'] = single(() => {
    const e = new Vector3(-14, 1.7, 6)
    const f = new Vector3(flat.x * 0.8 - flat.z * 0.6, 0, flat.z * 0.8 + flat.x * 0.6).normalize()
    const s = new Vector3(-f.z, 0, f.x)
    const l = e.clone().addScaledVector(f, 10)
    look([e.x, e.y, e.z], [l.x, 1.9, l.z])
    const a = e.clone().addScaledVector(s, 0.35).addScaledVector(f, -3)
    const b = a.clone().addScaledVector(f, 40).addScaledVector(s, 3)
    fire('sniper', 0, [a.x, 1.6, a.z], [b.x, 1.8, b.z], 800, 12)
    run(0.004, 1, 0.0005)
  })
  shots['rain-tunnel-side'] = single(() => {
    look([-10, 1.6, 6], [-10, 1.6, 0])
    fire('sniper', 0, [-30, 1.6, 3.5], [10, 1.6, 3.5], 800, 21)
    run(0.004, 1, 0.0005)
  })

  const hero = (back: number, aside: number, up: number, ahead: number, turnSun: number): Shot =>
    single(() => {
      const a = Math.atan2(flat.z, flat.x) + turnSun
      const d = new Vector3(Math.cos(a), 0.02, Math.sin(a)).normalize()
      const s = new Vector3().crossVectors(d, new Vector3(0, 1, 0)).normalize()
      const from: Vec3 = [-20 - d.x * 10, 1.6, 15 - d.z * 10]
      fire('sniper', 0, from, [from[0] + d.x * 50, from[1] + d.y * 50, from[2] + d.z * 50], 800, 10, true)
      follow = (r) => {
        const p = new Vector3(...r.pos)
        const e = p.clone().addScaledVector(d, -back).addScaledVector(s, aside)
        e.y += up
        const l = p.clone().addScaledVector(d, ahead)
        look([e.x, e.y, e.z], [l.x, l.y, l.z], 55)
      }
      run(0.004, 1, 0.0005)
    })
  shots['hero-behind'] = hero(0.3, 0.08, 0.05, 0.05, 1.9)
  shots['hero-chase'] = hero(0.3, 0.02, 0.03, 0.5, 2.6)
  shots['hero-beside'] = hero(0.1, -0.36, 0.06, -0.07, 1.6)
  shots['hero-quarter'] = hero(0.45, -0.3, 0.12, -0.1, 1.0)
  shots['hero-front'] = hero(-0.25, 0.25, 0.05, -0.05, 2.5)

  shots['enemy-slow'] = single(() => {
    look([0, 1.65, 4], [0, 1.5, -10])
    fire('carbine', 1, [3, 1.5, -30], [0.6, 1.6, 4], 600, 30)
    fire('carbine', 1, [-6, 1.4, -30], [-0.8, 1.4, 4], 600, 24)
    fire('heavy', 1, [8, 1.8, -25], [1.5, 1.2, 4], 500, 18)
    fire('carbine', 0, [-4, 1.4, 6], [2, 1.5, -30], 600, 9)
    run(0.003, 1, 0.0005)
  })
  shots['enemy-side'] = single(() => {
    look([-10, 1.6, 8], [-10, 1.5, 0])
    fire('carbine', 1, [-30, 1.9, 3], [10, 1.7, 3], 600, 22)
    fire('carbine', 0, [-30, 1.1, 2], [10, 1.2, 2], 600, 22)
    run(0.003, 1, 0.0005)
  })
  shots['tracer-fast'] = single(() => {
    look([0, 1.65, 4], [0, 1.5, -10])
    fire('carbine', 0, [0.3, 1.4, 3.4], [-1, 1.8, -40], 600, 9)
    fire('carbine', 1, [-15, 1.5, -12], [15, 1.8, -8], 600, 16)
    fire('sniper', 1, [20, 4.5, -20], [-20, 4, -16], 800, 22)
    run(0.004)
  })

  const ages = [0.03, 0.12, 0.35, 1.2]
  const wallHit = (s: Surface, power = 1): Shot =>
    sheet(ages, () => {
      look([1.5, 1.6, -10.3], [0, 1.4, -11.6], 50)
      fx.impact([0, 1.5, -11.85], [0, 0, 1], [-0.3, -0.05, -1], s, power)
    })
  const groundHit = (s: Surface, x = -8, z = 0): Shot =>
    sheet(ages, () => {
      look([x + 1.7, 1.1, z + 1.7], [x, 0.45, z], 50)
      fx.impact([x, 0, z], [0, 1, 0], [-0.5, -0.6, -0.6], s, 1)
    })
  const bodyHit = (s: Surface): Shot =>
    sheet(
      [0.02, 0.06, 0.15, 0.4],
      () => {
        target.visible = true
        target.position.set(-8, 0.9, 0)
        target.rotation.y = Math.PI / 2
        look([-8, 1.45, 1.7], [-8, 1.3, 0], 50)
        fx.impact([-8.15, 1.35, 0], [-1, 0, 0], [1, 0, 0], s, 1)
      },
      1,
    )
  for (const s of ['concrete', 'plaster', 'brick', 'stone', 'metal', 'wood', 'cloth'] as Surface[])
    shots[`hit-${s}`] = wallHit(s)
  shots['hit-concrete-sniper'] = wallHit('concrete', 2.5)
  shots['hit-dirt'] = groundHit('dirt')
  shots['hit-sand'] = groundHit('sand')
  shots['hit-water'] = groundHit('water', 0, -4)
  shots['hit-flesh'] = bodyHit('flesh')
  shots['hit-armor'] = bodyHit('armor')
  shots['hit-glass'] = bodyHit('glass')
  shots['marks'] = single(() => {
    look([0, 1.5, -10.6], [0, 1.5, -12], 50)
    const list: Surface[] = ['concrete', 'concrete', 'plaster', 'brick', 'stone', 'metal', 'wood', 'dirt']
    list.forEach((s, i) =>
      fx.impact([-0.6 + (i % 4) * 0.4, 1.7 - Math.floor(i / 4) * 0.4, -11.85], [0, 0, 1], [0, 0, -1], s, 1),
    )
    run(5, 0, 0.05)
  })

  const glass = (): void => {
    look([-3.6, 1.7, -6.2], [-6, 1.4, -8.4], 55)
    fx.shatter(0, [-6.1, 1.7, -8], [0.2, -0.05, -1])
  }
  shots['glass-seq'] = sheet([0.02, 0.08, 0.25, 2.5], glass, 1)
  shots['glass-mid'] = single(() => {
    glass()
    run(0.12, 1, 1 / 240)
  })
  shots['glass-early'] = single(() => {
    glass()
    run(0.04, 1, 1 / 240)
  })

  const boom = (): void => {
    look([-4, 2.2, 6], [3, 3, -8], 60)
    fx.explode([3, 0.5, -8], 6)
  }
  shots['boom-seq'] = sheet([0.05, 0.25, 0.8, 3], boom)
  shots['boom-fire'] = single(() => {
    boom()
    run(0.3)
  })
  shots['boom-smoke'] = single(() => {
    boom()
    run(4, 0, 1 / 30)
  })

  shots['muzzle-side'] = single(() => {
    look([-8, 1.6, 1.6], [-8, 1.5, 0], 50)
    gun.visible = true
    gun.position.set(-8.5, 1.5, 0)
    gun.rotation.set(0, Math.PI / 2, 0)
    tick(0, 0)
    fx.shot('carbine', [-8.2, 1.5, 0], [1, 0, 0], false)
    tick(0.008, 0)
  })
  shots['muzzle-front'] = single(() => {
    look([-8, 1.6, 3], [-8, 1.5, 0], 50)
    tick(0, 0)
    fx.shot('sniper', [-8, 1.5, 0], [0.5, 0, 1], false)
    tick(0.008, 0)
  })
  shots['muzzle-own'] = single(() => {
    look([-8, 1.65, 2], [-8, 1.6, -10])
    gun.visible = true
    gun.position.set(-7.85, 1.48, 1.75)
    gun.rotation.set(0, 0, 0)
    tick(0, 0)
    fx.shot('carbine', [-7.85, 1.5, 1.45], [-0.02, 0.01, -1], true)
    tick(0.008, 0)
  })
  shots['muzzle-smoke'] = sheet([0.05, 0.3, 0.8, 1.6], () => {
    look([-8, 1.7, 2], [-7.8, 1.6, 0], 50)
    for (let i = 0; i < 3; i++) {
      fx.shot('carbine', [-8.3, 1.5, 0], [1, 0, 0], false)
      run(0.08)
    }
  })
  shots['casings'] = sheet([0.1, 0.3, 0.6, 2], () => {
    look([-7.5, 0.75, 0.9], [-7.9, 0.25, 0.1], 60)
    for (let i = 0; i < 6; i++)
      fx.casing(i % 2 ? 'sniper' : 'carbine', [-8.1, 0.6, i * 0.04], [0.5 + i * 0.08, 0.8, 0.1], 0)
  })
  shots['splash'] = sheet(ages, () => {
    look([1, 1, -2.6], [0, 0.1, -4], 50)
    fx.splash([0, 0, -4], 1.5)
  })
  shots['clash'] = sheet(
    [0.01, 0.04, 0.1, 0.3],
    () => {
      look([-8, 1.6, 2.5], [-8, 1.5, 0], 55)
      tick(0, 1)
      fx.clash([-8, 1.5, 0])
    },
    1,
  )
  shots['stress'] = single(() => {
    look([0, 1.65, 6], [0, 1.5, -10])
    fx.explode([3, 0.5, -8], 6)
    fx.explode([-3, 0.5, -9], 6)
    fx.shatter(0, [-6, 1.6, -8], [0, 0, -1])
    for (let i = 0; i < 20; i++) {
      fx.impact([-3 + i * 0.3, 1 + (i % 3) * 0.5, -11.85], [0, 0, 1], [0, 0, -1], i % 2 ? 'metal' : 'concrete', 1)
      fire('carbine', 1, [i - 10, 1.5, -30], [i * 0.1 - 1, 1.5, 6], 600, 15 + i)
    }
    run(0.3, 1, 0.01)
  })

  const clock = (far: number, aside: number, dir: Vec3, boss = false): (() => void) => {
    const f = new Vector3(flat.x * 0.6 - flat.z * 0.8, 0, flat.z * 0.6 + flat.x * 0.8).normalize()
    return () => {
      target.visible = true
      target.position.set(-8 - f.x * 0.25, 0.9, -f.z * 0.25)
      target.rotation.y = Math.atan2(f.x, f.z)
      look([-8 + f.x * far - f.z * aside, 1.62, f.z * far + f.x * aside], [-8, 1.3, 0], 50)
      fx.regulator?.(
        [-8, 1.35, 0],
        [f.x, 0, f.z],
        [f.x * dir[2] - f.z * dir[0], dir[1], f.z * dir[2] + f.x * dir[0]],
        boss,
      )
    }
  }
  const held = (age: number, setup: () => void): Shot =>
    single(() => {
      run(0.4, 1)
      setup()
      run(age, 1, 1 / 360)
    })
  shots['clock-near'] = held(0.1, clock(1.5, 0.4, [0, 0, -1]))
  shots['clock-hang'] = held(0.24, clock(2.2, -0.6, [0, 0, -1]))
  shots['clock-back'] = held(0.2, clock(3, 0.8, [0, 0, 1]))
  shots['clock-boss'] = held(0.24, clock(4.5, 1, [0, 0, -1], true))
  shots['clock-slow'] = sheet([0.01, 0.03, 0.08, 0.3], clock(3.5, 0.5, [0, 0, -1]), 1)
  shots['clock-fast'] = sheet([0.017, 0.05, 0.2, 0.9], clock(4, 0.5, [0, 0, -1]))
  shots['clock-rest'] = single(() => {
    clock(2.4, 0.5, [0, 0, -1])()
    run(3, 0)
    look([-7, 1.1, 1.6], [-8, 0, 0], 50)
  })

  let current = ''
  let idle = 0
  return {
    shots: Object.keys(shots),
    show(name) {
      current = name
      const shot = shots[name] ?? shots['rain-fast-sun']
      shot.run()
    },
    advance(seconds) {
      idle += seconds
      if (idle > 4) {
        idle = 0
        shots[current]?.run()
      }
      tick(seconds * (1 - frame.slow * 0.95), frame.slow, seconds)
      draw()
      pipe.finish()
    },
    info: () => ({
      loadMs: Math.round(loadMs),
      cpuMs: +(cpu / Math.max(ticks, 1)).toFixed(3),
      calls,
      tris,
      programs: renderer.info.programs?.length,
    }),
  }
})
