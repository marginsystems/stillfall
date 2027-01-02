import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { IUniform, Material, Object3D, Texture } from 'three'
import type { Level } from '../../sim/level.ts'
import type { Loader } from './load.ts'
import { loadWolves } from '../wolves.ts'
import { createGrove } from './grove.ts'
import { parseLevel } from '../../sim/parse.ts'
import { UNMIRRORED_LAYER } from '../assets.ts'
import type { LoadWorld, WorldView } from '../contract.ts'
import type { LightInfo, MeshInfo, PropLibrary, SceneInfo, SkyInfo, SurfaceInfo } from './format.ts'
import { createClocks } from './clock.ts'
import { CORE_FOOT, trimCrown } from './core.ts'
import { createDress, liftPlates } from './dress.ts'
import { sweep } from './dress-stone.ts'
import { createGround, groundMaps, nearGround } from './ground.ts'
import { createHorizon, loadStorm } from './horizon.ts'
import { drawAllInView } from './in-view.ts'
import { straighten } from './lanes.ts'
import { createLoader, pictureLater } from './load.ts'
import { createMirror } from './mirror.ts'
import { createPanes } from './panes.ts'
import { createProbes } from './probes.ts'
import { loadProps } from './props.ts'
import { patch } from './shade.ts'
import { createSky } from './sky.ts'
import { createSlabs } from './slabs.ts'
import {
  BLOCKS,
  decalMaterial,
  farMaterial,
  FOUND,
  glowMaterial,
  leafMaterial,
  loadSurfaces,
  mappedMaterial,
  probedMaterial,
} from './surfaces.ts'

const LOOK = { outdoor: 1.0, indoor: 1.1, floor: 0.004 }
const CANTEEN = 4
const CLOCKWORK = ['brass', 'enamel']
const BODY = `{
  vec3 bv=normalize(vViewPosition);
  float rim=pow(1.-clamp(dot(normal,bv),0.,1.),3.);
  float top=wN.y*.5+.5;
  if(inside>.5){
    float l=max(wLum(irradiance),1e-4);
    vec3 tint=mix(vec3(1.),irradiance/l,.8);
    float lifted=l*1.6+.3*(.3+.7*top);
    irradiance=tint*lifted+wKeyLight*PI*rim*1.4*clamp(dot(wN,wKey)*.6+.5,0.,1.);
  }else{
    vec3 fill=max(irradiance,wOpen(vec3(0.,1.,0.))*PI*.55);
    irradiance=fill*1.35+wSky*PI*rim*(.5+top)*1.6;
  }
}`

function geometry(info: MeshInfo, buf: ArrayBuffer, remap: Uint8Array): BufferGeometry {
  const n = info.vertices
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(buf, info.pos, n * 3), 3))
  g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, info.nor, n * 4), 4, true))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(buf, info.uv, n * 2), 2))
  g.setAttribute('aTint', new BufferAttribute(new Uint8Array(buf, info.tint, n * 4), 4, true))
  const data = new Uint8Array(buf.slice(info.info, info.info + n * 4))
  if (info.kind === 'map' || info.kind === 'probe' || info.kind === 'far')
    for (let i = 0; i < n; i++) data[i * 4] = remap[data[i * 4]]
  g.setAttribute('aInfo', new BufferAttribute(data, 4))
  if (info.lm >= 0) g.setAttribute('aLm', new BufferAttribute(new Uint16Array(buf, info.lm, n * 2), 2, true))
  g.setIndex(
    new BufferAttribute(
      n < 65536 ? new Uint16Array(buf, info.idx, info.count) : new Uint32Array(buf, info.idx, info.count),
      1,
    ),
  )
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return g
}

const flat = (t: Texture): Texture => {
  t.generateMipmaps = false
  t.minFilter = LinearFilter
  return t
}

async function chart(load: Loader, wood: boolean) {
  const path = wood ? 'blackbriar/' : ''
  const [level, info, lightInfo] = await Promise.all([
    load.json<unknown>(path + 'level.json').then(parseLevel),
    load.json<SceneInfo>(path + 'scene.json'),
    load.json<LightInfo>(path + 'light.json'),
  ])
  if (!!level.blackbriar !== wood || lightInfo.stamp !== info.stamp)
    throw Error('World does not match the requested map and bake')
  return { path, level, info, lightInfo }
}

type Chart = Awaited<ReturnType<typeof chart>>

export const loadWorld: LoadWorld = async (renderer, scene, { progress, arrived, exchange, blackbriar = false }) => {
  const load = createLoader(progress, arrived)
  const slabs = createSlabs(renderer, exchange ?? null, (path) => load.bitmap(path), pictureLater)
  progress(0)
  const [plan, skyInfo, surfaces, library] = await Promise.all([
    chart(load, blackbriar),
    load.json<SkyInfo>('sky.json'),
    load.json<Record<string, SurfaceInfo>>('surfaces.json'),
    load.json<PropLibrary>('props.json'),
  ])
  const skins = [...plan.info.layers, ...CLOCKWORK]
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy())
  const common: Record<string, IUniform> = {}
  const toSun = new Vector3(...skyInfo.sun).normalize()
  const sunColor = new Color(...skyInfo.sunColor)
  const skyColor = new Color(...skyInfo.skyRadiance)
  const groundColor = new Color(0.17, 0.11, 0.075)
  const switches = new Vector4(1, 1, 1, 1)
  const time = { value: 0 }
  Object.assign(common, {
    wSwitch: { value: switches },
    wSky: { value: skyColor },
    wGroundLight: { value: groundColor },
    wToSun: { value: toSun },
    wSunLight: { value: sunColor.clone().multiplyScalar(skyInfo.sunEnergy) },
    wTime: time,

    wCore: { value: new Vector3(...plan.info.core) },
    wHaze: { value: new Color(...skyInfo.haze) },
  })
  const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  blank.needsUpdate = true
  const art = Promise.all([
    load.texture('sky.webp', false, true),
    load.hdr('sky.hdr'),
    load.texture('decals.webp', true),
    load.texture('leaves.webp', true),
    nearGround(slabs, aniso),
    groundMaps(slabs, ['asphalt', 'dirt', 'paving'], surfaces, aniso),
    loadSurfaces(slabs, skins, surfaces, aniso),
    loadProps(load, slabs, library, aniso),
    groundMaps(slabs, ['rock', 'steppe'], surfaces, 4),
    load.texture('dial_c.webp', true),
    load.texture('dial_d.jpg', false),
    load.texture('litter.webp', true),
    loadStorm(load),
  ]).then(([photo, env, decals, leaves, near, gmaps, set, place, fmaps, face, faceData, litter, storm]) => {
    const sky = createSky(renderer, scene, skyInfo, photo, env, common)
    decals.anisotropy = leaves.anisotropy = face.anisotropy = aniso
    return { sky, decals, leaves, near, gmaps, set, place, fmaps, face, faceData, litter, storm }
  })

  async function assemble(source: Loader, { path, level, info, lightInfo }: Chart) {
    const wood = !!level.blackbriar
    const root = new Group()
    root.name = 'world'
    const pending = Promise.all([
      source.packed(path + 'scene.bin').then(straighten),
      source.packed(path + 'ground.bin'),
      source.packed(path + 'probes.bin'),
      source.texture(path + 'light.webp', false),
      source.texture(path + 'groundlight.webp', false),
      wood ? loadWolves(root) : null,
      art,
    ])
    source.listed()
    const [
      buf,
      mask,
      probeData,
      atlas,
      groundLight,
      pack,
      { sky, decals, leaves, near, gmaps, set, place, face, faceData, litter },
    ] = await pending
    const hidden: Object3D[] = []
    const mirror = createMirror(level.puddles, hidden, blank, () => sky.shaded())
    const probes = createProbes(lightInfo, probeData, info.zones)
    const blocks = info.groups.slice(0, BLOCKS).map((b) => new Vector4(b[0], b[2], b[3], b[5]))
    while (blocks.length < BLOCKS) blocks.push(new Vector4(1e5, 1e5, 1e5, 1e5))
    const shared: Record<string, IUniform> = {
      ...common,
      ...mirror.uniforms,
      ...probes.uniforms,
      wLight: { value: flat(atlas) },
      wRange: { value: new Vector2(lightInfo.range, lightInfo.power) },
      wBlocks: { value: blocks },
    }
    const gain = shared.wGain.value as Vector4
    gain.set(LOOK.outdoor, LOOK.indoor, lightInfo.open, LOOK.floor)
    const grove = wood ? await createGrove(renderer, level, { ...shared }, mask) : null
    const props = place(info.props, shared)
    const probed = probedMaterial(shared, set)
    const mats: Record<MeshInfo['kind'], Material> = {
      map: mappedMaterial(shared, set),
      probe: probed,
      far: farMaterial(shared, set),
      glow: glowMaterial(shared),
      decal: decalMaterial(shared, decals),
      leaf: leafMaterial(shared, leaves),
    }
    const stones = new Map<string, [number, number]>()
    const interiors = new Map<number, Object3D[]>()
    const keepInside = (g: number, o: Object3D): void => {
      interiors.set(g, [...(interiors.get(g) ?? []), o])
      hidden.push(o)
    }
    for (const m of info.meshes) {
      const mesh = new Mesh(geometry(m, buf, set.remap), mats[m.kind])
      if (m.kind === 'far' || m.kind === 'glow') trimCrown(mesh.geometry, info.core, CORE_FOOT)
      if (!wood && m.kind === 'probe' && m.group < 0) sweep(mesh.geometry, stones)
      if (!wood && m.kind === 'probe' && m.group === CANTEEN) liftPlates(mesh.geometry)
      mesh.name = `${m.kind}${m.group}`
      mesh.matrixAutoUpdate = false
      mesh.castShadow = m.kind === 'map' || (m.kind === 'probe' && m.group > -100)
      mesh.receiveShadow = m.kind !== 'far' && m.kind !== 'glow'
      if (m.kind === 'far') mesh.frustumCulled = false
      if (m.kind === 'decal' || m.kind === 'leaf') mesh.layers.set(UNMIRRORED_LAYER)
      if (m.kind === 'decal') mesh.renderOrder = 1
      if (m.group >= 0) keepInside(m.group, mesh)
      root.add(mesh)
    }
    for (const [g, o] of props.indoor) keepInside(g, o)
    root.add(props.group)
    const clocks = wood
      ? null
      : createClocks({
          shared,
          body: probed,
          layer: (name) => set.remap[skins.indexOf(name)],
          face,
          data: faceData,
          groups: info.groups,
          zoneAt: (x, y, z) => probes.zoneAt(x, y, z),
        })
    if (clocks) {
      for (const [g, o] of clocks.indoor) keepInside(g, o)
      root.add(clocks.group)
    }

    const dress = wood
      ? null
      : createDress({
          shared,
          body: probed,
          leaves: mats.leaf,
          decals: mats.decal,
          litter,
          layer: (name) => set.remap[skins.indexOf(name)],
          panes: level.panes,
          stones,
          zoneAt: (x, y, z) => probes.zoneAt(x, y, z),
        })
    if (dress) {
      root.add(dress.group, dress.board)
      keepInside(CANTEEN, dress.board)
    }

    const ground = createGround(
      shared,
      gmaps,
      surfaces,
      mask,
      info.ground.half,
      info.ground.size,
      flat(groundLight),
      info.groups,
      near,
      grove?.ground,
    )
    const panes = createPanes(level.panes, shared)
    root.add(ground, panes.mesh)
    if (grove) root.add(grove.group)

    return { root, shared, level, mirror, probes, gain, panes, props, grove, pack, info, interiors, clocks, dress }
  }

  const first = await assemble(load, plan)
  const { sky, gmaps, fmaps, storm } = await art
  let active = first
  let second: typeof first | undefined
  let loading: Promise<Level> | undefined
  const lights: Record<string, IUniform> = {}
  for (const key of Object.keys(first.shared))
    lights[key] = common[key] ?? {
      get value(): unknown {
        return active.shared[key].value as unknown
      },
    }
  const horizon = createHorizon(lights, { ...fmaps, g_dirt_c: gmaps.g_dirt_c }, plan.info.ground.half, storm)
  const finish = (root: Group): void => {
    horizon.plant(root)
    root.updateMatrixWorld(true)
    drawAllInView(root)
  }
  finish(first.root)
  scene.add(first.root, horizon.group)
  const lit = new WeakSet<Material>()
  const dynamic = (m: MeshStandardMaterial): void => {
    if (lit.has(m)) return
    lit.add(m)
    const body = m.userData.body === true
    patch(m, lights, {
      key: body ? 'body' : 'dynamic',
      swap: [[FOUND[0], body ? `${FOUND[1]}\n${BODY}` : FOUND[1]]],
    })
  }

  const eye = new Vector3()
  const ahead = new Vector3()

  progress(1)
  return {
    get level() {
      return active.level
    },
    other() {
      if (!loading) {
        const source = createLoader(() => undefined)
        loading = chart(source, !blackbriar)
          .then((layout) => assemble(source, layout))
          .then((next) => {
            finish(next.root)
            second = next
            return next.level
          })
          .catch((error: unknown) => {
            loading = undefined
            throw error
          })
      }
      return loading
    },
    select(wood) {
      const next = wood === blackbriar ? first : second
      if (!next) throw Error('Alternate world has not finished loading')
      if (next === active) return
      next.mirror.enabled = active.mirror.enabled
      next.mirror.share = active.mirror.share
      scene.remove(active.root)
      active = next
      scene.add(active.root)
    },
    wolves(this: WorldView, states, alpha) {
      active.pack?.(states, alpha, this)
    },
    sun: sky.sun,
    toSun: sky.toSun,
    sunColor,
    skyColor,
    groundColor,
    light(object) {
      object.traverse((o) => {
        if (!(o instanceof Mesh)) return
        o.castShadow = true
        o.receiveShadow = true
        const list = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
        for (const m of list) if (m instanceof MeshStandardMaterial) dynamic(m)
      })
    },
    ambient(at, out) {
      const { probes, gain } = active
      probes.average(at.x, at.y, at.z, out)
      const inside = probes.zoneAt(at.x, at.y, at.z) >= 0
      if (!inside) return out.multiplyScalar(gain.x)
      out.multiplyScalar(gain.y)
      out.r += gain.w
      out.g += gain.w * 0.93
      out.b += gain.w * 0.85
      return out
    },
    shelter(at) {
      let best = 0
      for (const r of active.level.rooms) {
        if (at.y < r.min[1] - 0.5 || at.y > r.max[1] + 0.3) continue
        const d = Math.min(at.x - r.min[0], r.max[0] - at.x, at.z - r.min[2], r.max[2] - at.z)
        best = Math.max(best, Math.min(1, Math.max(0, (d + 0.3) / 0.6)))
      }
      return best
    },
    setPane: (i, whole) => active.panes.set(i, whole),
    setHazard(i, whole) {
      const h = active.props.hazards.get(i)
      if (h) h.visible = whole
    },
    refine: () => slabs.refine(),
    prepare(r, frame) {
      exchange?.step(frame.real)
      const { info, interiors, clocks, dress, grove, mirror } = active
      time.value = frame.time
      frame.camera.updateMatrixWorld()
      grove?.update(frame.camera, frame.time)
      eye.setFromMatrixPosition(frame.camera.matrixWorld)
      frame.camera.getWorldDirection(ahead)
      sky.follow(eye, ahead)
      horizon.update(frame)
      const reach = frame.camera.fov < 30 ? 2.5 : 1
      for (const [g, list] of interiors) {
        const b = info.groups[g]
        const d = Math.hypot(Math.max(b[0] - eye.x, 0, eye.x - b[3]), Math.max(b[2] - eye.z, 0, eye.z - b[5])) / reach
        clocks?.show(g, d < 50)
        for (const o of list) {
          o.visible = d < 50
          o.traverse((c) => {
            if (c.userData.caster === undefined) c.userData.caster = c.castShadow
            c.castShadow = c.userData.caster === true && d < 15
            if (c.userData.detail === true) c.visible = d < 22
          })
        }
      }
      clocks?.update(frame.real, frame.slow)
      dress?.update(eye.z, reach)
      scene.updateMatrixWorld()
      const auto = scene.matrixWorldAutoUpdate
      scene.matrixWorldAutoUpdate = false
      try {
        mirror.render(r, scene, frame.camera)
      } finally {
        scene.matrixWorldAutoUpdate = auto
      }
    },
    fit(shadow, share) {
      sky.sharpen(shadow)
      active.mirror.share = share
    },
    toggle(layer, on) {
      if (layer === 'baked') switches.x = on ? 1 : 0
      else if (layer === 'probes') switches.y = on ? 1 : 0
      else if (layer === 'shadows') sky.sun.shadow.intensity = on ? 1 : 0
      else active.mirror.enabled = on
    },
  }
}
