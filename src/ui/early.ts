import { createLabel } from './label.ts'
import { createMover } from './mover.ts'
import { springy } from './screens.ts'
import { CRISP, SOFT } from './spring.ts'

interface Mouse {
  take(): void
  drop(): void
}

interface Intent {
  press: () => void
  drop: () => void
  close: (hidden: boolean) => boolean
}

const WORDS = { deploy: 'Deploy', soon: 'Starts when ready', press: 'Enter', back: 'Esc' } as const

export function createIntent(mouse: Mouse, show: (on: boolean) => void): Intent {
  let on = false
  let open = true
  const set = (next: boolean): void => {
    if (!open || on === next) return
    on = next
    if (on) mouse.take()
    else mouse.drop()
    show(on)
  }
  return {
    press: () => set(!on),
    drop: () => set(false),
    close(hidden) {
      if (hidden) set(false)
      open = false
      return on
    },
  }
}

export function createEarly(host: HTMLElement, mouse: Mouse): Omit<Intent, 'press'> {
  const button = host.querySelector('button')
  const [word, key] = host.querySelectorAll('span')
  if (!button || !word || !key) throw Error('The early start is incomplete')
  const say = createLabel(word)
  const name = createLabel(key)
  const mover = createMover(host, { fade: 0, y: 8 })
  const intent = createIntent(mouse, (on) => {
    button.setAttribute('aria-pressed', String(on))
    say(on ? WORDS.soon : WORDS.deploy)
    name(on ? WORDS.back : WORDS.press)
  })
  const pressed = (e: KeyboardEvent): void => {
    if (e.metaKey || e.altKey || e.ctrlKey) return
    if (e.code === 'Escape') intent.drop()
    if (e.code !== 'Enter' && e.code !== 'Space') return
    e.stopImmediatePropagation()
    if (e.target === button) return
    e.preventDefault()
    if (!e.repeat) intent.press()
  }
  button.onclick = intent.press
  addEventListener('keydown', pressed)
  springy(button)
  host.hidden = false
  mover.to({ fade: 1, y: 0 }, { spring: SOFT })
  return {
    drop: intent.drop,
    close(hidden) {
      removeEventListener('keydown', pressed)
      host.inert = true
      mover.to({ fade: 0, y: 8 }, { spring: CRISP })
      return intent.close(hidden)
    },
  }
}
