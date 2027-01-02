import { find } from './dom.ts'
import { createLabel } from './label.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

const AWAY = { fade: 0, y: -14 }
const HERE = { fade: 1, y: 0 }

export const KEY = 'KeyU'
export const STAY = 14
export const REMIND = 6

export interface Updates {
  onready: (() => void) | null
  apply(): unknown
}

interface Notice {
  readonly shown: boolean
  ready: () => void
  fight: (on: boolean) => void
  remind: () => void
}

interface UpdateOffer {
  fight: (on: boolean) => void
  remind: () => void
  take: () => void
  key: (free: boolean) => void
}

type Later = (seconds: number, run: () => void) => () => void

export function createNotice(show: (on: boolean) => void, later: Later): Notice {
  let fighting = false
  let ready = false
  let shown = false
  let cancel = (): void => undefined
  const turn = (on: boolean): void => {
    cancel()
    if (shown === on) return
    shown = on
    show(on)
  }
  const showFor = (seconds: number): void => {
    if (!ready) return
    turn(true)
    if (fighting) cancel = later(seconds, () => turn(false))
  }
  return {
    get shown() {
      return shown
    },
    ready: () => {
      ready = true
      showFor(STAY)
    },
    fight: (on) => {
      if (fighting === on) return
      fighting = on
      showFor(REMIND)
    },
    remind: () => showFor(REMIND),
  }
}

const later: Later = (seconds, run) => {
  const timer = setTimeout(run, seconds * 1000)
  return () => clearTimeout(timer)
}

export function offerUpdate(news: Updates | undefined, save: () => void): UpdateOffer {
  const bar = find('fresh', HTMLElement)
  const says = createLabel(find('freshsays', HTMLElement))
  const mover = createMover(bar, AWAY)
  const notice = createNotice((on) => {
    bar.inert = !on
    if (on) bar.hidden = false
    mover.to(on ? HERE : AWAY, {
      spring: on ? SOFT : CRISP,
      done: () => {
        bar.hidden = !notice.shown
      },
    })
  }, later)
  const take = (): void => {
    if (!notice.shown) return
    save()
    says('Loading the new version')
    news?.apply()
  }
  find('freshgo', HTMLButtonElement).onclick = take
  if (news) news.onready = notice.ready
  const cap = find('freshkey', HTMLElement)
  return {
    fight: notice.fight,
    remind: notice.remind,
    take,
    key(free) {
      cap.hidden = !free
    },
  }
}
