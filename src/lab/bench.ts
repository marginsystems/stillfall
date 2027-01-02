export interface Bench {
  shots: string[]
  show(name: string): void | Promise<void>
  advance(seconds: number): void
  sharpen?(): Promise<void>
  info(): Record<string, unknown>
}

declare global {
  interface Window {
    bench?: Bench
    benchError?: string
  }
}

export function runBench(make: (canvas: HTMLCanvasElement) => Promise<Bench>): void {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block'
  document.body.style.margin = '0'
  document.body.style.background = '#000'
  document.body.append(canvas)
  make(canvas).then(
    (bench) => {
      window.bench = bench
      const params = new URLSearchParams(location.search)
      if (params.has('hold')) return
      void bench.show(params.get('shot') ?? bench.shots[0])
      let last = performance.now()
      const frame = (now: number): void => {
        bench.advance(Math.min(0.05, (now - last) / 1000))
        last = now
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    },
    (error: unknown) => {
      window.benchError = error instanceof Error ? (error.stack ?? error.message) : String(error)
      console.error(window.benchError)
    },
  )
}
