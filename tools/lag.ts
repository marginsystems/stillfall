import { preview } from 'vite'
import { watch } from './bench.ts'
import { launch } from './launch.ts'

interface Lag {
  ms: number[]
  from: number
}

declare global {
  interface Window {
    lag?: Lag
  }
}

const [size = '1920x1080', settle = '20', span = '15', rate = 'screen'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)

function listen(): void {
  const gl = document.querySelector('canvas')?.getContext('webgl2')
  if (!gl) throw Error('The game has no WebGL 2')
  const lag: Lag = { ms: [], from: 0 }
  window.lag = lag
  let drew = false
  const intercept = (target: object, names: readonly string[]): void => {
    for (const name of names) {
      const plain: unknown = Reflect.get(target, name)
      if (!(plain instanceof Function)) throw Error(`The browser has no ${name}`)
      Reflect.set(target, name, (...args: unknown[]): void => {
        drew = true
        Reflect.apply(plain, target, args)
      })
    }
  }
  intercept(gl, ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'])
  const multi: unknown = gl.getExtension('WEBGL_multi_draw')
  if (multi instanceof Object) intercept(multi, ['multiDrawElementsWEBGL'])
  const time = (from: number): void => {
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!mark) return
    gl.flush()
    const look = (): void => {
      if (gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED) return void setTimeout(look, 1)
      gl.deleteSync(mark)
      lag.ms.push(performance.now() - from)
    }
    setTimeout(look, 1)
  }
  const plain = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (call) =>
    plain((now) => {
      drew = false
      const from = performance.now()
      call(now)
      if (drew) time(from)
    })
}

const server = await preview({
  logLevel: 'error',
  build: { outDir: process.env.DIST ?? 'dist' },
  preview: { port: 4500, host: '127.0.0.1' },
})
const browser = await launch(rate === 'free' ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(400000)
  watch(page)
  await page.goto(`${server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4500/'}?autoplay&mute&seed=5`)
  await page.waitForFunction(() => Number(document.body.dataset.shots) > 0)
  await page.evaluate(listen)
  await page.waitForTimeout(Number(settle) * 1000)
  await page.evaluate(() => {
    if (!window.lag) return
    window.lag.from = performance.now()
    window.lag.ms.length = 0
  })
  await page.waitForTimeout(Number(span) * 1000)
  const { ms, seconds, drawn, card } = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    const gl = canvas?.getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return {
      ms: window.lag?.ms ?? [],
      seconds: (performance.now() - (window.lag?.from ?? 0)) / 1000,
      drawn: `${canvas?.width}x${canvas?.height}`,
      card: String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    }
  })
  ms.sort((a, b) => a - b)
  const at = (share: number): string => (ms[Math.floor(ms.length * share)] ?? NaN).toFixed(1)
  console.log(
    `${size} drawn at ${drawn} on ${card}: ${(ms.length / seconds).toFixed(1)} pictures a second, ` +
      `start of a frame to finished picture ${at(0.5)} ms, slowest twentieth ${at(0.95)} ms`,
  )
} finally {
  await browser.close()
  await server.close()
}
