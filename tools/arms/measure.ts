import { Vector3 } from 'three'
import { HELD } from '../../src/view/arms/feel.ts'
import { frame, isMesh, paint } from './raster.ts'
import { hold, holding, loadRig } from './rig.ts'

const W = 320,
  H = 180
const rig = await loadRig()

function cover(): { share: number; wide: number; tall: number } {
  const f = frame(W, H)
  rig.shown.root.traverse((o) => {
    if (isMesh(o)) paint(f, o, rig.camera, () => 1)
  })
  const grid = f.ids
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
