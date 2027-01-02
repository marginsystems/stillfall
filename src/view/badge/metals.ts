import { AdditiveBlending, Color, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Vector2 } from 'three'
import type { Material, Texture } from 'three'
import { dialFace, guilloche, halo } from './dial.ts'
import type { Metal } from './emblems.ts'

export const WELL = 0.6
export const FACE = 0.875

type Kit = Record<Metal | 'brass' | 'black' | 'glass' | 'pit' | 'cream' | 'night', Material>

const glare = (r: number, g: number, b: number, map: Texture): MeshBasicMaterial =>
  new MeshBasicMaterial({
    color: new Color(r, g, b),
    map,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  })

export function metals(): Kit {
  const metal = (r: number, g: number, b: number, roughness: number): MeshStandardMaterial =>
    new MeshStandardMaterial({ color: new Color(r, g, b), metalness: 1, roughness })
  const lit = (r: number, g: number, b: number): MeshStandardMaterial =>
    new MeshStandardMaterial({ color: new Color(0.02, 0.02, 0.02), emissive: new Color(r, g, b), roughness: 0.4 })
  const enamel = (ground: string, ink: string): MeshPhysicalMaterial =>
    new MeshPhysicalMaterial({
      map: dialFace({ size: 1024, inner: WELL / FACE, numerals: 0.825, height: 0.145, ground, ink }),
      roughness: 0.5,
      clearcoat: 0.8,
      clearcoatRoughness: 0.08,
      envMapIntensity: 0.55,
    })
  const spot = halo(128, [
    [0, 'rgba(255,255,255,1)'],
    [0.12, 'rgba(255,255,255,0.42)'],
    [0.35, 'rgba(255,255,255,0.1)'],
    [0.7, 'rgba(255,255,255,0.02)'],
    [1, 'rgba(255,255,255,0)'],
  ])
  return {
    steel: metal(0.79, 0.8, 0.82, 0.24),
    silver: new MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.27 }),
    gold: metal(1, 0.71, 0.3, 0.2),
    brass: metal(0.83, 0.56, 0.24, 0.3),
    copper: metal(0.95, 0.5, 0.3, 0.2),
    blued: metal(0.055, 0.16, 0.6, 0.24),
    ruby: new MeshPhysicalMaterial({
      color: new Color(0.5, 0.002, 0.014),
      emissive: new Color(0.55, 0.014, 0.004),
      emissiveIntensity: 0.7,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    ember: lit(6, 2.1, 0.3),
    cold: lit(0.9, 4.6, 6),
    shine: glare(1.9, 0.6, 0.08, spot),
    chill: glare(0.25, 1.5, 2.1, spot),
    black: new MeshPhysicalMaterial({
      color: new Color(0.006, 0.007, 0.01),
      roughness: 0.42,
      metalness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      normalMap: guilloche(512),
      normalScale: new Vector2(0.9, 0.9),
    }),
    pit: new MeshStandardMaterial({ color: new Color(0.003, 0.003, 0.003), roughness: 0.7 }),
    cream: enamel('#efe4c8', '#17130d'),
    night: enamel('#0b0d12', '#e9b45c'),
    glass: new MeshPhysicalMaterial({
      color: new Color(0, 0, 0),
      roughness: 0.03,
      metalness: 0,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    }),
  }
}
