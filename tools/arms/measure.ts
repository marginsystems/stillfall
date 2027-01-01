import { Mesh, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { HELD } from '../../src/view/arms/feel.ts'
import { hold, holding, loadRig } from './rig.ts'

const W = 320,
  H = 180
const rig = await loadRig()
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3()

function cover(): { share: number; wide: number; tall: number } {
  const grid = new Uint8Array(W * H)
  const to = (v: Vector3): Vector3 => {
    v.applyMatrix4(rig.camera.projectionMatrix)
    return v.set((v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H, v.z)
  }
  rig.shown.root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = o.geometry as BufferGeometry
    const at = g.getAttribute('position'),
      index = g.getIndex()
    const n = index ? index.count : at.count
    const get = (i: number, v: Vector3): Vector3 =>
      v.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld)
    for (let i = 0; i < n; i += 3) {
      get(i, a)
      get(i + 1, b)
      get(i + 2, c)
      if (a.z > -0.02 || b.z > -0.02 || c.z > -0.02) continue
      to(a)
      to(b)
      to(c)
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x))),
        y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
        y1 = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
      if (Math.abs(area) < 1e-9) continue
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5,
            py = y + 0.5
          const u = ((b.x - px) * (c.y - py) - (c.x - px) * (b.y - py)) / area,
            v = ((c.x - px) * (a.y - py) - (a.x - px) * (c.y - py)) / area
          if (u >= 0 && v >= 0 && u + v <= 1) grid[y * W + x] = 1
        }
    }
  })
  let sum = 0,
    wide = 0,
    tall = 0
  for (let y = 0; y < H; y++) {
    let row = 0
    for (let x = 0; x < W; x++) row += grid[y * W + x]
    sum += row
    wide = Math.max(wide, row)
  }
  for (let x = 0; x < W; x++) {
    let col = 0
    for (let y = 0; y < H; y++) col += grid[y * W + x]
    tall = Math.max(tall, col)
  }
  return { share: (100 * sum) / (W * H), wide: (100 * wide) / W, tall: (100 * tall) / H }
}

const pct = (v: number): string => v.toFixed(1)
for (const id of HELD) {
  hold(rig, holding(id))
  const hip = cover()
  const m = rig.shown.root.matrix
  const way = new Vector3(0, 0, -1).transformDirection(m),
    eye = new Vector3().setFromMatrixPosition(m)
  const far = eye.length()
  const side = ((Math.atan2(eye.x, -eye.z) - Math.atan2(way.x, -way.z)) * 180) / Math.PI
  const tip = rig.shown.mark('muzzle').clone().applyMatrix4(m).project(rig.camera)
  hold(rig, holding(id, { aim: id === 'sniper' ? 0.8 : 1 }))
  const aim = cover()
  console.log(
    `${id}: fov ${rig.camera.fov.toFixed(1)} aimed, grip ${far.toFixed(3)} m, side seen at ${pct(side)} deg, ` +
      `hip covers ${pct(hip.share)}% (row ${pct(hip.wide)}%, column ${pct(hip.tall)}%), ` +
      `muzzle ${tip.x.toFixed(2)} ${tip.y.toFixed(2)}, aimed covers ${pct(aim.share)}% (row ${pct(aim.wide)}%)`,
  )
}
