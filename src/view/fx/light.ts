import { Color, DataUtils, PointLight, Vector2, Vector3, Vector4 } from 'three'
import type { Group, IUniform, Texture } from 'three'
import type { Frame, WorldView } from '../contract.ts'
import { buildCover, Ground } from './cover.ts'
import type { Cover } from './cover.ts'
import type { Uniforms } from './pool.ts'
import { coverTexture, noiseTexture } from './textures.ts'
import { clamp, Dice } from './util.ts'

export const LAMPS = 4

export interface Shared extends Uniforms {
  uNow: IUniform<number>
  uSlow: IUniform<number>
  uShut: IUniform<number>
  uPix: IUniform<number>
  uGain: IUniform<number>
  uFocus: IUniform<number>
  uHush: IUniform<number>
  uToSun: IUniform<Vector3>
  uSun: IUniform<Vector3>
  uSky: IUniform<Vector3>
  uEarth: IUniform<Vector3>
  uAmb: IUniform<Vector3>
  uWind: IUniform<Vector3>
  uFlashAt: IUniform<Vector4[]>
  uFlashCol: IUniform<Vector3[]>
  tNoise: IUniform<Texture>
  tCover: IUniform<Texture>
  uCover: IUniform<Vector2>
  tScene: IUniform<Texture>
  uGrab: IUniform<Vector4>
}

interface Lamp {
  light: PointLight
  power: number
  level: number
  fade: number
  hold: number
  flick: number
  tint: Color
}

const peak = (c: Color): number => Math.max(c.r, c.g, c.b)

function sunScale(colorPeak: number, intensity: number): number {
  if (colorPeak > 1.25) return 1
  return intensity > 0.2 ? clamp(intensity, 1, 12) : 3.5
}

export class Air {
  readonly world: WorldView
  readonly dice = new Dice(20270101)
  ground: Ground
  cover: Cover
  readonly u: Shared
  readonly eye = new Vector3()
  readonly ahead = new Vector3(0, 0, -1)
  readonly amb = new Color()
  now = 1
  slow = 0
  pace = 1
  gain = 1
  private readonly lamps: Lamp[] = []
  private readonly probe = new Vector3()
  private readonly tint = new Color()

  constructor(world: WorldView, group: Group) {
    this.world = world
    const s = world.toSun
    this.ground = new Ground(world.level)
    this.cover = this.skylight()
    const noise = noiseTexture()
    const v3 = (): IUniform<Vector3> => ({ value: new Vector3() })
    this.u = {
      uNow: { value: this.now },
      uSlow: { value: 0 },
      uShut: { value: 1 },
      uPix: { value: 0.0015 },
      uGain: { value: 1 },
      uFocus: { value: 0 },
      uHush: { value: 0 },
      uToSun: { value: s.clone().normalize() },
      uSun: v3(),
      uSky: v3(),
      uEarth: v3(),
      uAmb: v3(),
      uWind: { value: new Vector3(0.9, 0, 0.35) },
      uFlashAt: { value: Array.from({ length: LAMPS }, () => new Vector4()) },
      uFlashCol: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
      tNoise: { value: noise },
      tCover: { value: coverTexture(this.cover, (v) => DataUtils.toHalfFloat(v)) },
      uCover: { value: new Vector2(this.cover.half, 1 / (this.cover.half * 2)) },
      tScene: { value: noise },
      uGrab: { value: new Vector4(1, 1, 0, 0) },
    }
    for (let i = 0; i < LAMPS; i++) {
      const light = new PointLight(0xffffff, 0, 12, 2)
      light.name = `fx light ${i}`
      light.layers.enableAll()
      light.castShadow = false
      group.add(light)
      this.lamps.push({ light, power: 0, level: 0, fade: 10, hold: 0, flick: 0, tint: new Color() })
    }
    this.readSun()
  }

  private skylight(): Cover {
    const { level, toSun: s } = this.world
    return buildCover(level, [s.x, s.y, s.z], level.half > 90 ? 1024 : 512)
  }

  move(): void {
    this.ground = new Ground(this.world.level)
    this.cover = this.skylight()
    this.u.tCover.value.dispose()
    this.u.tCover.value = coverTexture(this.cover, (v) => DataUtils.toHalfFloat(v))
    this.u.uCover.value.set(this.cover.half, 1 / (this.cover.half * 2))
    this.readSun()
  }

  private readSun(): void {
    const { sunColor, sun, skyColor, groundColor } = this.world
    const k = sunScale(peak(sunColor), sun.intensity) / Math.PI
    this.u.uSun.value.set(sunColor.r * k, sunColor.g * k, sunColor.b * k)
    this.u.uSky.value.set(skyColor.r, skyColor.g, skyColor.b)
    this.u.uEarth.value.set(groundColor.r, groundColor.g, groundColor.b)
    this.u.uToSun.value.copy(this.world.toSun).normalize()
    const level = peak(sunColor) * k * 0.5 + peak(skyColor)
    this.gain = clamp(level / 1.34, 0.5, 4)
    this.u.uGain.value = this.gain
  }

  ambient(x: number, y: number, z: number): Color {
    return this.world.ambient(this.probe.set(x, y, z), this.amb)
  }

  sunlit(x: number, y: number, z: number): number {
    const s = this.u.uToSun.value
    return this.ground.cast(x, y, z, s.x, s.y, s.z, 80) < Infinity ? 0 : 1
  }

  flash(
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
    power: number,
    range: number,
    fade: number,
    hold = 0,
    flick = 0,
  ): void {
    let pick = this.lamps[0]
    let worst = Infinity
    for (const l of this.lamps) {
      const near = l.light.position.distanceToSquared(this.probe.set(x, y, z)) < 1
      const worth = l.level * (l.hold > 0 ? 4 : 1) * (near && l.hold <= 0 ? 0.1 : 1)
      if (worth < worst) {
        worst = worth
        pick = l
      }
    }
    if (worst > power) return
    pick.light.position.set(x, y, z)
    pick.light.distance = range
    pick.tint.setRGB(r, g, b)
    pick.light.color.copy(pick.tint)
    pick.power = pick.level = power
    pick.fade = fade
    pick.hold = hold
    pick.flick = flick
  }

  update(frame: Frame, dt: number, height: number): void {
    this.now += dt
    this.slow = clamp(frame.slow)
    if (frame.real > 0) this.pace = clamp(dt / frame.real, 0.01, 1)
    const cam = frame.camera
    cam.updateMatrixWorld()
    this.eye.setFromMatrixPosition(cam.matrixWorld)
    cam.getWorldDirection(this.ahead)
    this.readSun()
    const u = this.u
    u.uNow.value = this.now
    u.uSlow.value = this.slow
    u.uShut.value = 0.03 + 0.97 * (1 - this.slow) ** 2
    u.uPix.value = 2 / (cam.projectionMatrix.elements[5] * Math.max(height, 1))
    const a = this.ambient(this.eye.x, this.eye.y, this.eye.z)
    u.uAmb.value.set(a.r, a.g, a.b)
    this.lamps.forEach((l, i) => {
      if (l.level > 0) {
        if (l.hold > 0) l.hold -= dt
        else l.level *= Math.exp(-l.fade * dt)
        if (l.level < l.power * 0.01) l.level = 0
      }
      const wobble = 1 - l.flick * (0.5 + 0.5 * Math.sin(this.now * 37 + i * 2.1) * Math.sin(this.now * 23.3 + i))
      const level = l.level * wobble * this.gain
      l.light.intensity = level
      u.uFlashAt.value[i].set(l.light.position.x, l.light.position.y, l.light.position.z, level)
      this.tint.copy(l.tint).multiplyScalar(level / Math.PI)
      u.uFlashCol.value[i].set(this.tint.r, this.tint.g, this.tint.b)
    })
  }

  clear(): void {
    for (const l of this.lamps) {
      l.level = l.hold = 0
      l.light.intensity = 0
    }
    for (const c of this.u.uFlashCol.value) c.set(0, 0, 0)
  }
}
