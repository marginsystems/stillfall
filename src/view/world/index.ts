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
import { parseLevel } from '../../sim/parse.ts'
import { UNMIRRORED_LAYER } from '../assets.ts'
import type { LoadWorld } from '../contract.ts'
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

const LIFT: Partial<Record<MeshInfo['kind'], Record<string, number>>> = {
  far: { paint: 2, trim: 4 },
  glow: { paint: 2 },
}

function geometry(info: MeshInfo, buf: ArrayBuffer, remap: Uint8Array, names: readonly string[]): BufferGeometry {
  const n = info.vertices
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(buf, info.pos, n * 3), 3))
  g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, info.nor, n * 4), 4, true))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(buf, info.uv, n * 2), 2))
  g.setAttribute('aTint', new BufferAttribute(new Uint8Array(buf, info.tint, n * 4), 4, true))
  const data = new Uint8Array(buf.slice(info.info, info.info + n * 4))
  for (let i = 0; i < n; i++) data[i * 4 + 3] = LIFT[info.kind]?.[names[data[i * 4]]] ?? 0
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

const MOVING = -8
const MOVING_GLSL = `#include <dithering_fragment>
#ifdef OPAQUE
gl_FragColor.a=wSwitch.w;
#endif`

const flat = (t: Texture): Texture => {
  t.generateMipmaps = false
  t.minFilter = LinearFilter
  return t
}

export const loadWorld: LoadWorld = async (renderer, scene, { progress, arrived, exchange }) => {
  const load = createLoader(progress, arrived)
  const slabs = createSlabs(renderer, exchange ?? null, (path) => load.bitmap(path), pictureLater)
  progress(0)
  const [level, info, skyInfo, lightInfo, surfaces, library] = await Promise.all([
    load.json<unknown>('level.json').then(parseLevel),
    load.json<SceneInfo>('scene.json'),
    load.json<SkyInfo>('sky.json'),
    load.json<LightInfo>('light.json'),
    load.json<Record<string, SurfaceInfo>>('surfaces.json'),
    load.json<PropLibrary>('props.json'),
  ])
  if (lightInfo.stamp !== info.stamp)
    console.warn(`world light ${lightInfo.stamp} was baked for another scene than ${info.stamp}`)
  const skins = [...info.layers, ...CLOCKWORK]
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())

  const shared: Record<string, IUniform> = {}
  const toSun = new Vector3(...skyInfo.sun).normalize()
  const sunColor = new Color(...skyInfo.sunColor)
  const skyColor = new Color(...skyInfo.skyRadiance)
  const groundColor = new Color(0.17, 0.11, 0.075)
  const switches = new Vector4(1, 1, 1, 1)
  const time = { value: 0 }
  Object.assign(shared, {
    wSwitch: { value: switches },
    wSky: { value: skyColor },
    wGroundLight: { value: groundColor },
    wToSun: { value: toSun },
    wSunLight: { value: sunColor.clone().multiplyScalar(skyInfo.sunEnergy) },
    wTime: time,
    wRange: { value: new Vector2(lightInfo.range, lightInfo.power) },
    wCore: { value: new Vector3(...info.core) },
    wHaze: { value: new Color(...skyInfo.haze) },
    wBlocks: { value: info.groups.slice(0, BLOCKS).map((b) => new Vector4(b[0], b[2], b[3], b[5])) },
  })

  const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  blank.needsUpdate = true
  const hidden: Object3D[] = []
  const holder: { ready: () => boolean } = { ready: () => false }
  const mirror = createMirror(level.puddles, hidden, blank, () => holder.ready())
  Object.assign(shared, mirror.uniforms)

  const pending = Promise.all([
    load.packed('scene.bin').then(straighten),
    load.packed('ground.bin'),
    load.packed('probes.bin'),
    load.texture('light.webp', false),
    load.texture('groundlight.webp', false),
    load.texture('sky.webp', false, true),
    load.hdr('sky.hdr'),
    load.texture('decals.webp', true),
    load.texture('leaves.webp', true),
    Promise.all([
      nearGround(slabs, aniso),
      groundMaps(slabs, ['asphalt', 'dirt', 'paving'], surfaces, aniso),
      loadSurfaces(slabs, skins, surfaces, aniso),
      loadProps(load, slabs, library, info.props, shared, aniso),
      groundMaps(slabs, ['rock', 'steppe'], surfaces, 4),
    ]),
    Promise.all([
      load.texture('dial_c.webp', true),
      load.texture('dial_d.jpg', false),
      load.texture('litter.webp', true),
    ]),
    loadStorm(load),
  ])
  load.listed()
  const [buf, mask, probeData, atlas, groundLight, photo, env, decals, leaves, laid, close, storm] = await pending
  const [near, gmaps, set, props, fmaps] = laid
  const [face, faceData, litter] = close
  const probes = createProbes(lightInfo, probeData, info.zones)
  Object.assign(shared, probes.uniforms, { wLight: { value: flat(atlas) } })
  ;(shared.wGain.value as Vector4).set(LOOK.outdoor, LOOK.indoor, lightInfo.open, LOOK.floor)

  const sky = createSky(renderer, scene, skyInfo, photo, env, shared)
  holder.ready = () => sky.shaded()

  const root = new Group()
  root.name = 'world'
  decals.anisotropy = leaves.anisotropy = face.anisotropy = aniso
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
    const mesh = new Mesh(geometry(m, buf, set.remap, info.layers), mats[m.kind])
    if (m.kind === 'far' || m.kind === 'glow') trimCrown(mesh.geometry, info.core, CORE_FOOT)
    if (m.kind === 'probe' && m.group < 0) sweep(mesh.geometry, stones)
    if (m.kind === 'probe' && m.group === CANTEEN) liftPlates(mesh.geometry)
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
  const clocks = createClocks({
    shared,
    body: probed,
    layer: (name) => set.remap[skins.indexOf(name)],
    face,
    data: faceData,
    groups: info.groups,
    zoneAt: (x, y, z) => probes.zoneAt(x, y, z),
  })
  for (const [g, o] of clocks.indoor) keepInside(g, o)
  root.add(clocks.group)

  const dress = createDress({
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
  root.add(dress.group, dress.board)
  keepInside(CANTEEN, dress.board)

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
  )
  const horizon = createHorizon(shared, { ...fmaps, g_dirt_c: gmaps.g_dirt_c }, info.ground.half, storm, root)
  const panes = createPanes(level.panes, shared)
  root.add(ground, horizon.group, panes.mesh)
  scene.add(root)
  root.updateMatrixWorld(true)
  drawAllInView(root)

  const lit = new WeakSet<Material>()
  const dynamic = (m: MeshStandardMaterial): void => {
    if (lit.has(m)) return
    lit.add(m)
    const body = m.userData.body === true
    patch(m, shared, {
      key: body ? 'body' : 'dynamic',
      swap: [
        [FOUND[0], body ? `${FOUND[1]}\n${BODY}` : FOUND[1]],
        ['#include <dithering_fragment>', MOVING_GLSL],
      ],
    })
  }

  const eye = new Vector3()
  const ahead = new Vector3()
  const gain = shared.wGain.value as Vector4
  progress(1)

  return {
    level,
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
      for (const r of level.rooms) {
        if (at.y < r.min[1] - 0.5 || at.y > r.max[1] + 0.3) continue
        const d = Math.min(at.x - r.min[0], r.max[0] - at.x, at.z - r.min[2], r.max[2] - at.z)
        best = Math.max(best, Math.min(1, Math.max(0, (d + 0.3) / 0.6)))
      }
      return best
    },
    setPane: (i, whole) => panes.set(i, whole),
    setHazard(i, whole) {
      const h = props.hazards.get(i)
      if (h) h.visible = whole
    },
    refine: () => slabs.refine(),
    prepare(r, frame) {
      exchange?.step(frame.real)
      time.value = frame.time
      frame.camera.updateMatrixWorld()
      eye.setFromMatrixPosition(frame.camera.matrixWorld)
      frame.camera.getWorldDirection(ahead)
      sky.follow(eye, ahead)
      horizon.update(frame)
      const reach = frame.camera.fov < 30 ? 2.5 : 1
      for (const [g, list] of interiors) {
        const b = info.groups[g]
        const d = Math.hypot(Math.max(b[0] - eye.x, 0, eye.x - b[3]), Math.max(b[2] - eye.z, 0, eye.z - b[5])) / reach
        clocks.show(g, d < 50)
        for (const o of list) {
          o.visible = d < 50
          o.traverse((c) => {
            if (c.userData.caster === undefined) c.userData.caster = c.castShadow
            c.castShadow = c.userData.caster === true && d < 15
            if (c.userData.detail === true) c.visible = d < 22
          })
        }
      }
      clocks.update(frame.real, frame.slow)
      dress.update(eye.z, reach)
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
      mirror.share = share
    },
    toggle(layer, on) {
      if (layer === 'baked') switches.x = on ? 1 : 0
      else if (layer === 'probes') switches.y = on ? 1 : 0
      else if (layer === 'moving') switches.w = on ? MOVING : 1
      else if (layer === 'shadows') sky.sun.shadow.intensity = on ? 1 : 0
      else mirror.enabled = on
    },
  }
}
