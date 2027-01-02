import {
  CapsuleGeometry,
  Color,
  DepthTexture,
  Group,
  HalfFloatType,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UNMIRRORED_LAYER } from '../view/assets.ts'
import { createLoader } from '../view/world/load.ts'
import type { Frame } from '../view/contract.ts'
import { createExchange } from '../view/exchange.ts'
import type { SceneInfo } from '../view/world/format.ts'
import { loadWorld } from '../view/world/index.ts'
import { runBench } from './bench.ts'

const POST = `
uniform sampler2D color,depth;uniform mat4 unproject,toWorld;uniform vec3 eye,toSun,haze,glow;uniform float exposure,fog;
varying vec2 vUv;
vec3 aces(vec3 x){
  x*=exposure/.6;
  x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;
  x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);
}
void main(){
  vec3 c=texture2D(color,vUv).rgb;
  float z=texture2D(depth,vUv).x;
  vec4 v=unproject*vec4(vUv*2.-1.,z*2.-1.,1.);v/=v.w;
  vec3 w=(toWorld*v).xyz;vec3 d=w-eye;float l=length(d);d/=l;
  float s=max(dot(d,toSun),0.);
  vec3 air=haze+glow*(pow(s,8.)*.25+pow(s,60.)*.4);
  if(z<1.){
    float h=exp(-max(w.y,0.)/160.);
    float f=1.-exp(-l*fog*(.3+.7*h));
    c=mix(c,air,min(f,.7));
  }
  c=aces(c);
  gl_FragColor=vec4(mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)),1.);
}`

runBench(async (canvas) => {
  const params = new URLSearchParams(location.search)
  const renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true })
  renderer.setSize(innerWidth, innerHeight, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.info.autoReset = false
  const scene = new Scene()
  const camera = new PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 3000)
  camera.layers.enable(UNMIRRORED_LAYER)
  const frame: Frame = { dt: 0.016, real: 0.016, time: 12, slow: 0, camera }
  const start = performance.now()
  const world = await loadWorld(renderer, scene, {
    progress: () => {},
    exchange: params.has('quick') ? createExchange(renderer) : undefined,
  })
  const loadMs = Math.round(performance.now() - start)
  if (params.has('noclocks')) scene.getObjectByName('clocks')?.removeFromParent()
  const info = await createLoader(() => {}).json<SceneInfo>('scene.json')

  const target = new WebGLRenderTarget(innerWidth, innerHeight, {
    type: HalfFloatType,
    samples: 4,
    depthTexture: new DepthTexture(innerWidth, innerHeight),
  })
  const post = new ShaderMaterial({
    uniforms: {
      color: { value: target.texture },
      depth: { value: target.depthTexture },
      unproject: { value: new Matrix4() },
      toWorld: { value: new Matrix4() },
      eye: { value: new Vector3() },
      toSun: { value: world.toSun },
      haze: { value: world.skyColor.clone().multiplyScalar(0.75) },
      glow: { value: world.sunColor.clone().multiplyScalar(0.8) },
      exposure: { value: 1 },
      fog: { value: params.has('nofog') ? 0 : 0.0007 },
    },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: POST,
    depthTest: false,
  })
  const quad = new FullScreenQuad(post)

  const dummies = new Group()
  const body = new MeshStandardMaterial({ color: 0x8a8070, roughness: 0.7 })
  const chrome = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 1 })
  for (const [x, mat] of [
    [-0.6, body],
    [0.6, chrome],
  ] as const) {
    const m = new Mesh(mat === body ? new CapsuleGeometry(0.3, 1.1, 8, 16) : new SphereGeometry(0.35, 32, 16), mat)
    m.position.set(x, mat === body ? 0.85 : 1.2, 0)
    dummies.add(m)
  }
  world.light(dummies)
  scene.add(dummies)

  const stats: Record<string, string> = {}
  let current = ''
  const tmp = new Color()
  const draw = (): void => {
    renderer.setRenderTarget(target)
    world.prepare(renderer, frame)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    const u = post.uniforms
    ;(u.unproject.value as Matrix4).copy(camera.projectionMatrixInverse)
    ;(u.toWorld.value as Matrix4).copy(camera.matrixWorld)
    ;(u.eye.value as Vector3).copy(camera.position)
    quad.render(renderer)
  }
  const size = new Vector2()
  return {
    shots: info.shots.map((s) => s.name),
    show(name) {
      const s = info.shots.find((q) => q.name === name) ?? info.shots[0]
      current = s.name
      for (const l of ['baked', 'probes', 'shadows', 'mirror'] as const) world.toggle(l, s.off !== l)
      camera.position.set(...s.at)
      camera.lookAt(...s.look)
      camera.updateMatrixWorld()
      const dir = camera.getWorldDirection(new Vector3()).setY(0).normalize()
      dummies.visible = params.has('dummies') || s.name.startsWith('probes')
      dummies.position
        .copy(camera.position)
        .addScaledVector(dir, 4)
        .add(new Vector3(-dir.z, 0, dir.x).multiplyScalar(1.2))
      dummies.position.y = s.at[1] - 1.65
      dummies.rotation.y = Math.atan2(dir.x, dir.z)
      post.uniforms.exposure.value = Number(
        params.get('exposure') ?? (world.shelter(camera.position) > 0.5 ? 1.6 : 1.0),
      )
      draw()
      const r = renderer.info.render
      renderer.info.reset()
      renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.shadowMap.autoUpdate = true
      const view = `view ${r.calls} calls ${(r.triangles / 1e6).toFixed(2)}M`
      renderer.info.reset()
      const t = performance.now()
      draw()
      renderer.getContext().finish()
      const a = world.ambient(camera.position, tmp)
      stats[current] =
        `${view}; frame ${r.calls} calls ${(r.triangles / 1e6).toFixed(2)}M ${Math.round(performance.now() - t)}ms amb ${a.r.toFixed(3)}`
    },
    advance(seconds) {
      frame.time += seconds
      if (params.has('walk')) {
        camera.translateZ(-seconds * 2)
        camera.rotateY(Math.sin(frame.time * 0.5) * seconds * 0.3)
      }
      renderer.getDrawingBufferSize(size)
      draw()
    },
    sharpen: () => world.refine(),
    info: () => ({ loadMs, shadowMap: world.sun.shadow.map?.width ?? 0, ...stats }),
  }
})
