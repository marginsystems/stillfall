const PATIENCE_MS = 4000
const TOO_SOON_MS = 60000

export const GAVE_UP =
  'The graphics card dropped the picture twice in a row. Close other tabs with games or videos, then reload the page.'

const TOO_OLD =
  'This browser is too old for Stillfall. It takes Chrome 97, Firefox 113, Safari 16.4 or a newer version of one of them.'
const NO_GRAPHICS =
  'Stillfall needs 3D graphics, and this browser has none to give (WebGL 2). Turn on graphics acceleration in its settings, or try another browser.'

export function whyNoStart(e: unknown, page: object = globalThis): string {
  if (!('DecompressionStream' in page)) return TOO_OLD
  const said = e instanceof Error ? e.message : String(e)
  if (/webgl/i.test(said)) return NO_GRAPHICS
  return `Stillfall could not start (${said}). Reload the page to try again.`
}

interface Ways {
  now: () => number
  after: (ms: number, run: () => void) => void
  recall: () => unknown
  remember: (at: number) => void
  reload: () => void
  giveUp: (text: string) => void
}

interface Rescue {
  lost: () => void
  restored: () => void
}

export function createRescue(ways: Ways): Rescue {
  let away = false
  const again = (): void => {
    if (!away) return
    away = false
    const last = ways.recall()
    const now = ways.now()
    if (typeof last === 'number' && now - last < TOO_SOON_MS) {
      ways.giveUp(GAVE_UP)
      return
    }
    ways.remember(now)
    ways.reload()
  }
  return {
    lost() {
      if (away) return
      away = true
      ways.after(PATIENCE_MS, again)
    },
    restored: again,
  }
}

interface Mark {
  lostAt?: unknown
}

const marked = (): Mark => {
  const state: unknown = history.state
  return typeof state === 'object' && state !== null ? state : {}
}

export function rescue(canvas: HTMLCanvasElement, giveUp: (text: string) => void): void {
  const { lost, restored } = createRescue({
    now: () => Date.now(),
    after: (ms, run) => void setTimeout(run, ms),
    recall: () => marked().lostAt,
    remember: (lostAt) => history.replaceState({ ...marked(), lostAt }, ''),
    reload: () => location.reload(),
    giveUp,
  })
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
}
