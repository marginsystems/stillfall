import { learnKey } from '../binds.ts'

const THEIRS = new Set(['Escape', 'F5', 'F11', 'F12'])

type Press = Pick<KeyboardEvent, 'code' | 'altKey' | 'metaKey'>

export function keepFromBrowser({ code, altKey, metaKey }: Press): boolean {
  if (code.startsWith('Alt')) return true
  return !altKey && !metaKey && !code.startsWith('Meta') && !code.startsWith('OS') && !THEIRS.has(code)
}

interface Guard {
  seen(e: Pick<KeyboardEvent, 'ctrlKey'>): void
  stays(playing: boolean): boolean
}

export const TAP_CTRL = 'One tap of Ctrl crouches, another stands up. Ctrl held with W closes this tab.'

export const closesOnCtrlW = (platform: string): boolean => !/Mac|iPhone|iPad/.test(platform)

export function createGuard(platform: string, warn: (text: string) => void): Guard {
  const risky = closesOnCtrlW(platform)
  let down = false
  let warned = false
  return {
    seen({ ctrlKey }) {
      down = ctrlKey
      if (!down || !risky || warned) return
      warned = true
      warn(TAP_CTRL)
    },
    stays: (playing) => playing && risky && down,
  }
}

interface Board {
  getLayoutMap?(): Promise<Iterable<[code: string, key: string]>>
}

export function learnFrom(page: EventTarget, board: Board | undefined, changed: () => void): void {
  page.addEventListener(
    'keydown',
    (e) => {
      const { code, key, shiftKey, ctrlKey, altKey, metaKey } = e as KeyboardEvent
      if (!ctrlKey && !altKey && !metaKey && learnKey(code, key, shiftKey)) changed()
    },
    { capture: true },
  )
  board?.getLayoutMap?.().then(
    (map) => {
      const learnt = [...map].filter(([code, key]) => learnKey(code, key))
      if (learnt.length > 0) changed()
    },
    () => undefined,
  )
}
