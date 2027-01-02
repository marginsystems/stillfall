import { writeFileSync } from 'node:fs'
import { FINISHES } from '../../src/sim/finishes.ts'
import { openLab } from '../bench.ts'

const [out = 'public/armory/finishes.webp'] = process.argv.slice(2)
const PICTURE = '3440x1936'
const CUT = { x: 2104, y: 798, width: 174, height: 116 }
const TILE = { width: 132, height: 88 }

async function join({ cuts, width, height }: { cuts: string[]; width: number; height: number }): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = width * cuts.length
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) return ''
  g.imageSmoothingQuality = 'high'
  for (const [i, cut] of cuts.entries()) {
    const image = new Image()
    image.src = `data:image/png;base64,${cut}`
    await image.decode()
    g.drawImage(image, i * width, 0, width, height)
  }
  return canvas.toDataURL('image/webp', 0.88).split(',')[1]
}

const { page, close } = await openLab('armory', PICTURE)
try {
  const cuts: string[] = []
  for (const end of ['', ...FINISHES.map((f) => `-${f.id}`)]) {
    await page.evaluate((shot) => window.bench?.show(shot), `carbine-finish${end}`)
    cuts.push((await page.screenshot({ type: 'png', clip: CUT })).toString('base64'))
  }
  const strip = Buffer.from(await page.evaluate(join, { cuts, ...TILE }), 'base64')
  writeFileSync(out, strip)
  console.log(out, strip.length)
} finally {
  await close()
}
