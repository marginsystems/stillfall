import { BackSide, Color, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry } from 'three'
import type { Texture, WebGLRenderer } from 'three'

interface Panel {
  at: readonly [number, number, number]
  size: readonly [number, number]
  light: readonly [number, number, number]
}

const PANELS: readonly Panel[] = [
  { at: [-3.4, 4.2, 3.2], size: [3.6, 2], light: [17, 14.6, 11.6] },
  { at: [4.6, 1.2, 2.2], size: [0.9, 5.4], light: [7, 9, 11.5] },
  { at: [-5, -1, 1.2], size: [0.5, 5], light: [6, 5, 3.6] },
  { at: [0, -4.6, 2.6], size: [6, 1.1], light: [2.6, 1.9, 1.1] },
  { at: [1.4, 5.4, -1], size: [5, 0.5], light: [12, 12, 13] },
  { at: [0.4, 0.5, 6], size: [1.1, 0.7], light: [3.2, 3, 2.8] },
]

export function studioLight(renderer: WebGLRenderer): Texture {
  const scene = new Scene()
  const room = new Mesh(
    new SphereGeometry(12, 24, 16),
    new MeshBasicMaterial({ color: new Color(0.055, 0.06, 0.07), side: BackSide }),
  )
  scene.add(room)
  const made = PANELS.map((p) => {
    const m = new Mesh(
      new PlaneGeometry(p.size[0], p.size[1]),
      new MeshBasicMaterial({ color: new Color(p.light[0], p.light[1], p.light[2]), side: 2 }),
    )
    m.position.set(p.at[0], p.at[1], p.at[2])
    m.lookAt(0, 0, 0)
    scene.add(m)
    return m
  })
  const maker = new PMREMGenerator(renderer)
  const out = maker.fromScene(scene, 0.012, 0.1, 30).texture
  maker.dispose()
  for (const m of [room, ...made]) {
    m.geometry.dispose()
    m.material.dispose()
  }
  return out
}
