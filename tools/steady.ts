import { mkdirSync, writeFileSync } from 'node:fs'
import { harness } from './harness.ts'

const [out = 'work/steady', size = '2610x1412', only = '', ways = 'before,steady', way = 'turn'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)

const SPOTS: [string, [number, number, number], number, number][] = [
  ['road-south', [0.5, 1.62, 55], 0, 0.04],
  ['road-middle', [-1, 1.62, 18], 0, 0.04],
  ['road-north', [1, 1.62, -50], 180, 0.04],
  ['square', [6, 1.62, 0], 70, 0.06],
  ['square-west', [6, 1.62, -6], -80, 0.08],
  ['square-back', [-8, 1.62, -12], 150, 0.06],
  ['spawn-south', [-25, 1.62, 62], 20, 0.06],
  ['spawn-east', [36, 1.62, 60], -25, 0.06],
  ['spawn-north', [25, 1.62, -62], 200, 0.06],
  ['west-lane', [-38, 1.62, 20], 30, 0.05],
  ['east-lane', [38, 1.62, -25], 160, 0.05],
  ['yard', [30, 1.62, 30], 100, 0.06],
  ['sky-wires', [2, 1.62, 30], 15, 0.28],
  ['hall', [-20, 1.62, 14], 140, 0],
]

interface Found {
  score: number
  share: number
  worst: [number, number, number][]
  map: string
  still: string
}

const kit = await harness(out, width, height)
mkdirSync(out, { recursive: true })
const save = (name: string, data: string): void =>
  writeFileSync(`${out}/${name}`, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
const WAYS: Record<string, { steady?: boolean; air?: boolean; mirror?: number; stays?: boolean; shadows?: boolean }> = {
  before: {},
  steady: { steady: true },
  still: { stays: true },
  'no-air': { air: false },
  'no-mirror': { mirror: 0 },
}
const lines: string[] = []
try {
  await kit.run(`h.start(5, false); h.advance(1); g.parts.hud.visible = false`)
  for (const [name, pos, yaw, pitch] of SPOTS) {
    if (only && !only.split(',').includes(name)) continue
    for (const which of ways.split(',')) {
      const { steady = false, air = true, mirror = 1, stays = false, shadows = true } = WAYS[which]
      await kit.run(`
      g.parts.world.toggle('shadows', ${shadows})
      return h.adjust({ samples: 4, shadow: 4096, mirror: ${mirror}, air: ${air}, focus: true, steady: ${steady}, brightness: 1 })`)
      const found = await kit.run<Found>(`
      const stage = g.parts.stage, gl = stage.renderer.getContext(), W = ${width}, H = ${height}, N = 11
      const pos = ${JSON.stringify(pos)}, a0 = ${(yaw * Math.PI) / 180}, step = ${stays ? 0 : 0.3} * 2 * Math.tan(Math.PI / 6) / H
      const frame = () => ({ ...g.show.frame, dt: 0, real: 0 })
      const place = (i) => {
        const a = a0 + (${way === 'turn'} ? i * step : 0), p = ${pitch} + (${way === 'turn'} ? i * step * 0.37 : 0)
        const d = [-Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p)], k = ${way === 'turn'} ? 0 : i * 0.006
        const at = [pos[0] + d[0] * k, pos[1] + Math.abs(Math.sin(i)) * 0.0008, pos[2] + d[2] * k]
        const c = stage.camera
        c.fov = 60
        c.position.set(...at)
        c.lookAt(at[0] + d[0], at[1] + d[1], at[2] + d[2])
        c.updateProjectionMatrix()
        c.updateMatrixWorld()
      }
      place(0)
      h.settle(8)
      stage.scene.traverse((o) => {
        if (['fx rain', 'fx crowns', 'fx drips', 'fx motes'].includes(o.name)) o.visible = false
      })
      for (let i = -12; i < 0; i++) {
        place(i)
        stage.draw(frame())
      }
      const size = W * H, px = new Uint8Array(size * 4), last = new Uint8Array(size), lo = new Uint8Array(size).fill(255), hi = new Uint8Array(size), way = new Uint16Array(size)
      const still = document.createElement('canvas')
      still.width = W
      still.height = H
      for (let i = 0; i < N; i++) {
        place(i)
        stage.draw(frame())
        if (i === 5) still.getContext('2d').drawImage(stage.renderer.domElement, 0, 0)
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px)
        for (let j = 0, k = 0; j < size; j++, k += 4) {
          const l = (px[k] * 54 + px[k + 1] * 183 + px[k + 2] * 19) >> 8
          if (i > 0) { const d = l - last[j]; way[j] += d > 2 ? d : d < -2 ? -d : 0 }
          last[j] = l
          if (l < lo[j]) lo[j] = l
          if (l > hi[j]) hi[j] = l
        }
      }
      const map = document.createElement('canvas')
      map.width = W
      map.height = H
      const m = map.getContext('2d'), img = m.createImageData(W, H), T = 64
      const tiles = new Float64Array(Math.ceil(W / T) * Math.ceil(H / T)), across = Math.ceil(W / T)
      let score = 0, bad = 0
      for (let j = 0; j < size; j++) {
        const over = Math.max(0, way[j] - 2 * (hi[j] - lo[j]) - 4)
        const x = j % W, y = H - 1 - ((j / W) | 0), k = (y * W + x) * 4, v = Math.min(255, over * 3)
        score += over
        if (over > 16) bad++
        tiles[((y / T) | 0) * across + ((x / T) | 0)] += over
        img.data[k] = v
        img.data[k + 1] = Math.max(0, v * 2 - 255)
        img.data[k + 2] = way[j] >> 2
        img.data[k + 3] = 255
      }
      m.putImageData(img, 0, 0)
      const worst = [...tiles].map((v, i) => [Math.round(v), (i % across) * T, ((i / across) | 0) * T]).sort((a, b) => b[0] - a[0]).slice(0, 8)
      return { score: score / size, share: bad / size, worst, map: map.toDataURL('image/png'), still: still.toDataURL('image/jpeg', 0.95) }`)
      save(`${name}-${which}-map.png`, found.map)
      save(`${name}-${which}.jpg`, found.still)
      lines.push(
        `${name.padEnd(12)} ${which.padEnd(9)} score ${found.score.toFixed(3)}  pixels ${(found.share * 1e4).toFixed(1)}/10000`,
      )
      console.log(lines.at(-1), JSON.stringify(found.worst.slice(0, which === 'before' ? 6 : 0)))
    }
  }
} finally {
  writeFileSync(`${out}/scores.txt`, `${lines.join('\n')}\n`)
  await kit.close()
}
