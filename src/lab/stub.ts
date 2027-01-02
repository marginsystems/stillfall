import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { Level } from '../sim/level.ts'
import type { Frame, WorldView } from '../view/contract.ts'

export const STUB_LEVEL: Level = {
  half: 60,
  sun: [0.6, 0.35, 0.72],
  solids: [
    { c: [0, 1.5, -12], h: [4, 1.5, 0.15], yaw: 0, surface: 'concrete' },
    { c: [6, 3, -4], h: [3, 0.15, 3], yaw: 0, surface: 'concrete' },
    { c: [-3, 0.5, -5], h: [0.6, 0.5, 0.6], yaw: 0.4, surface: 'wood' },
  ],
  panes: [{ c: [-6, 1.6, -8], w: 1.6, h: 1.4, yaw: 0 }],
  hazards: [{ at: [3, 0, -8], kind: 'barrel', r: 0.3, h: 0.9 }],
  rooms: [{ name: 'shed', min: [3, 0, -7], max: [9, 3, -1] }],
  spawns: [],
  spots: [],
  puddles: [{ x: 0, z: -4, rx: 3, rz: 2 }],
  lamps: [],
  opening: { at: [0, 0, 0], yaw: 0, team: 0 },
  boss: { at: [0, 0, -20], yaw: Math.PI, team: 1 },
}

export function stubWorld(scene: Scene, renderer: WebGLRenderer): WorldView {
  const toSun = new Vector3(...STUB_LEVEL.sun).normalize()
  const sun = new DirectionalLight(0xffc890, 4)
  sun.position.copy(toSun).multiplyScalar(30)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.02
  const box = sun.shadow.camera
  box.left = box.bottom = -15
  box.right = box.top = 15
  box.far = 80
  sun.layers.enableAll()
  const fill = new HemisphereLight(0x9fb4d0, 0x5a4636, 0.6)
  fill.layers.enableAll()
  const ground = new Mesh(new PlaneGeometry(200, 200), new MeshStandardMaterial({ color: 0x6b5646, roughness: 0.8 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(sun, sun.target, fill, ground)
  for (const s of STUB_LEVEL.solids) {
    const mesh = new Mesh(
      new BoxGeometry(s.h[0] * 2, s.h[1] * 2, s.h[2] * 2),
      new MeshStandardMaterial({ color: s.surface === 'wood' ? 0x7a5a3a : 0x9a8f84, roughness: 0.9 }),
    )
    mesh.position.set(...s.c)
    mesh.rotation.y = s.yaw
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  }
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.5
  scene.background = new Color(0x8a96a8)
  return {
    level: STUB_LEVEL,
    sun,
    toSun,
    sunColor: new Color(1, 0.72, 0.45),
    skyColor: new Color(0.45, 0.55, 0.7),
    groundColor: new Color(0.3, 0.22, 0.16),
    light(object) {
      object.traverse((o) => {
        if (o instanceof Mesh) o.castShadow = o.receiveShadow = true
      })
    },
    ambient: (_at, out) => out.setRGB(0.3, 0.32, 0.36),
    shelter: (at) =>
      STUB_LEVEL.rooms.some((r) => at.x > r.min[0] && at.x < r.max[0] && at.z > r.min[2] && at.z < r.max[2]) ? 1 : 0,
    setPane() {},
    setHazard() {},
    refine: () => Promise.resolve(),
    prepare() {},
    toggle() {},
  }
}

export interface StubStage {
  renderer: WebGLRenderer
  scene: Scene
  frame: Frame
  world: WorldView
  step(dt: number, slow?: number): Frame
}

export function stubStage(canvas: HTMLCanvasElement): StubStage {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(innerWidth, innerHeight, false)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  const scene = new Scene()
  const camera = new PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 500)
  camera.position.set(0, 1.65, 4)
  camera.layers.enableAll()
  const frame: Frame = { dt: 0, real: 0, time: 0, slow: 0, camera }
  return {
    renderer,
    scene,
    frame,
    world: stubWorld(scene, renderer),
    step(dt, slow = 0) {
      frame.real = dt
      frame.dt = dt * (1 - slow * 0.9)
      frame.time += frame.dt
      frame.slow = slow
      return frame
    },
  }
}
