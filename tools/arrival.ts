import { harness } from './harness.ts'

interface Work {
  links: number
  linking: number
  buffers: number
  sent: number
  pictures: number
}

interface Row extends Work {
  when: string
  ms: number
  made: string[]
}

const [size = '640x360'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)

async function watchArrival(): Promise<Row[]> {
  const hook = window.stillfall
  if (!hook) throw Error('The build has no debug handle')
  const { game } = hook
  const { renderer } = game.parts.stage
  const gl = renderer.getContext()
  const pixel = new Uint8Array(4)
  const none = (): Work => ({ links: 0, linking: 0, buffers: 0, sent: 0, pictures: 0 })
  let work = none()
  const around = (name: string, note: (ms: number, args: unknown[]) => void): void => {
    const plain: unknown = Reflect.get(gl, name)
    if (!(plain instanceof Function)) throw Error(`The browser has no ${name}`)
    Reflect.set(gl, name, (...args: unknown[]): unknown => {
      const from = performance.now()
      const made: unknown = Reflect.apply(plain, gl, args)
      note(performance.now() - from, args)
      return made
    })
  }
  around('linkProgram', (ms) => {
    work.links++
    work.linking += ms
  })
  around('getProgramParameter', (ms) => void (work.linking += ms))
  around('bufferData', (_, [, data]) => {
    work.buffers++
    work.sent += ArrayBuffer.isView(data) ? data.byteLength : 0
  })
  for (const name of ['texImage2D', 'texImage3D', 'texStorage2D', 'texStorage3D'])
    around(name, () => void work.pictures++)

  const known = new Set<number>()
  const fresh = (): string[] => {
    const made = (renderer.info.programs ?? []).filter((p) => !known.has(p.id))
    for (const p of made) known.add(p.id)
    return made.map((p) => p.cacheKey.split(',').at(-1)?.slice(0, 40) ?? p.name)
  }
  hook.start(5, false)
  hook.hold(true)
  game.world.rules.bossAt = 998
  const rows: Row[] = []
  let called = Infinity
  const frame = async (steps: number, note = ''): Promise<void> => {
    work = none()
    if (steps > 1) game.advance((steps - 1) / 60, false)
    const from = performance.now()
    game.advance(1 / 60, true)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    const when = note || `${Math.max(0, game.world.clock - called).toFixed(2)} s`
    rows.push({ when, ms: performance.now() - from, made: fresh(), ...work })
    await new Promise((next) => setTimeout(next))
  }
  for (let i = 0; i < 24; i++) await frame(1)
  game.world.rules.bossAt = 0
  called = game.world.clock
  for (let i = 0; i < 12; i++) await frame(1)
  for (let i = 0; i < 12; i++) await frame(15)
  const { player, actors } = game.world
  const warden = actors.find((a) => a.kind === 'warden')
  if (!warden) throw Error('He did not come')
  for (const away of [45, 16, 6]) {
    const [x, y, z] = player.pos
    warden.pos = [x - Math.sin(player.yaw) * away, y, z - Math.cos(player.yaw) * away]
    await frame(1, `${away} m`)
    await frame(1, `${away} m`)
  }
  return rows
}

const kit = await harness('shots/arrival', width, height)
try {
  const rows = await kit.page.evaluate(watchArrival)
  const usual = rows
    .slice(12, 24)
    .map((r) => r.ms)
    .sort((a, b) => a - b)[6]
  console.log(`A usual frame takes ${usual.toFixed(1)} ms. From his arrival on:`)
  for (const r of rows.slice(22))
    console.log(
      `${r.when.padStart(7)} ${r.ms.toFixed(1).padStart(8)} ms, ${r.links} shaders (${r.linking.toFixed(1)} ms), ` +
        `${r.buffers} buffers (${(r.sent / 1e6).toFixed(2)} MB), ${r.pictures} pictures ${r.made.join(' ')}`,
    )
} finally {
  await kit.close()
}
