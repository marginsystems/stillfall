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
import { trimCrown } from './core.ts'
import { createGround, groundMaps } from './ground.ts'
import { createHorizon } from './horizon.ts'
import { createLoader } from './load.ts'
import { createMirror } from './mirror.ts'
import { createPanes } from './panes.ts'
import { createProbes } from './probes.ts'
import { loadProps } from './props.ts'
import { APPLY, NORMAL_W, patch } from './shade.ts'
import { createSky } from './sky.ts'
import {
  decalMaterial,
  farMaterial,
  glowMaterial,
  leafMaterial,
  loadSurfaces,
  mappedMaterial,
  probedMaterial,
} from './surfaces.ts'

const LOOK = { outdoor: 1.0, indoor: 1.1, floor: 0.004 }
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

export const loadWorld: LoadWorld = async (renderer, scene, progress) => {
  const load = createLoader(progress)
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
  load.expect(info.layers.length * 2 + 30)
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
  })

  const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  blank.needsUpdate = true
  const hidden: Object3D[] = []
  const holder: { ready: () => boolean } = { ready: () => false }
  const mirror = createMirror(level.puddles, hidden, blank, () => holder.ready())
  Object.assign(shared, mirror.uniforms)

  const pending = Promise.all([
    load.packed('scene.bin'),
    load.packed('ground.bin'),
    load.packed('probes.bin'),
    load.texture('light.webp', false),
    load.texture('groundlight.webp', false),
    load.texture('sky.jpg', true, true),
    load.hdr('sky.hdr'),
    load.texture('decals.webp', true),
    load.texture('leaves.webp', true),
    loadSurfaces(load, renderer, info.layers, surfaces, aniso),
    groundMaps(load, ['asphalt', 'dirt', 'paving'], aniso),
    groundMaps(load, ['rock', 'steppe'], 4),
  ])
  const [buf, mask, probeData, atlas, groundLight, photo, env, decals, leaves, set, gmaps, fmaps] = await pending
  const probes = createProbes(lightInfo, probeData, info.zones)
  Object.assign(shared, probes.uniforms, { wLight: { value: flat(atlas) } })
  ;(shared.wGain.value as Vector4).set(LOOK.outdoor, LOOK.indoor, lightInfo.open, LOOK.floor)
  const props = await loadProps(load, renderer, library, info.props, shared, aniso)

  const sky = createSky(renderer, scene, skyInfo, photo, env)
  holder.ready = () => sky.sun.shadow.map !== null

  const root = new Group()
  root.name = 'world'
  decals.anisotropy = leaves.anisotropy = aniso
  const mats: Record<MeshInfo['kind'], Material> = {
    map: mappedMaterial(shared, set),
    probe: probedMaterial(shared, set),
    far: farMaterial(shared, set),
    glow: glowMaterial(shared),
    decal: decalMaterial(shared, decals),
    leaf: leafMaterial(shared, leaves),
  }
  const interiors = new Map<number, Object3D[]>()
  const keepInside = (g: number, o: Object3D): void => {
    interiors.set(g, [...(interiors.get(g) ?? []), o])
    hidden.push(o)
  }
  for (const m of info.meshes) {
    const mesh = new Mesh(geometry(m, buf, set.remap), mats[m.kind])
    if (m.kind === 'far' || m.kind === 'glow') trimCrown(mesh.geometry, info.core)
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

  const ground = createGround(
    shared,
    gmaps,
    surfaces,
    mask,
    info.ground.half,
    info.ground.size,
    flat(groundLight),
    info.groups,
  )
  const horizon = createHorizon(shared, { ...fmaps, g_dirt_c: gmaps.g_dirt_c }, info.ground.half)
  const panes = createPanes(level.panes, shared)
  root.add(ground, horizon.group, panes.mesh)
  scene.add(root)
  root.updateMatrixWorld(true)

  const lit = new WeakSet<Material>()
  const dynamic = (m: MeshStandardMaterial): void => {
    if (lit.has(m)) return
    lit.add(m)
    const body = m.userData.body === true
    patch(m, shared, {
      key: body ? 'body' : 'dynamic',
      swap: [
        [
          '#include <lights_fragment_maps>',
          `${NORMAL_W}
          vec3 wG=inverseTransformDirection(nonPerturbedNormal,viewMatrix);
          int zone=wFind(wPos+wG*.15);
          float inside=zone>=0?1.:0.;
          vec3 baked=wIrradiance(wCell(wPos+wG*mix(.3,.15,inside),zone),inside,wN);
          ${APPLY('baked', 'inside', 'wSwitch.y')}
          ${body ? BODY : ''}`,
        ],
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
    prepare(r, frame) {
      time.value = frame.time
      frame.camera.updateMatrixWorld()
      eye.setFromMatrixPosition(frame.camera.matrixWorld)
      frame.camera.getWorldDirection(ahead)
      sky.follow(eye, ahead)
      horizon.update(frame.time)
      const reach = frame.camera.fov < 30 ? 2.5 : 1
      for (const [g, list] of interiors) {
        const b = info.groups[g]
        const d = Math.hypot(Math.max(b[0] - eye.x, 0, eye.x - b[3]), Math.max(b[2] - eye.z, 0, eye.z - b[5])) / reach
        for (const o of list) {
          o.visible = d < 50
          o.traverse((c) => {
            if (c.userData.caster === undefined) c.userData.caster = c.castShadow
            c.castShadow = c.userData.caster === true && d < 15
            if (c.userData.detail === true) c.visible = d < 22
          })
        }
      }
      mirror.render(r, scene, frame.camera)
    },
    toggle(layer, on) {
      if (layer === 'baked') switches.x = on ? 1 : 0
      else if (layer === 'probes') switches.y = on ? 1 : 0
      else if (layer === 'shadows') sky.sun.shadow.intensity = on ? 1 : 0
      else mirror.enabled = on
    },
  }
}
