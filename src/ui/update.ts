import { find } from './dom.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

const LINE_AWAY = { fade: 0, y: 8 }
const HERE = { fade: 1, y: 0 }

export interface Updates {
  onready: (() => void) | null
  apply(): unknown
}

interface UpdateOffer {
  fight(on: boolean): void
}

export function offerUpdate(news: Updates | undefined, save: () => void): UpdateOffer {
  const line = createMover(find('fresh', HTMLElement), LINE_AWAY)
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-update]')]
  const movers = buttons.map((button) => createMover(button, { fade: 0 }))
  let fighting = false
  let ready = false
  const show = (): void => {
    line.to(ready && fighting ? HERE : LINE_AWAY, { spring: ready && fighting ? SOFT : CRISP })
  }
  for (const button of buttons)
    button.onclick = () => {
      save()
      news?.apply()
    }
  if (news)
    news.onready = () => {
      ready = true
      for (const button of buttons) button.inert = false
      for (const mover of movers) mover.to({ fade: 1 }, { spring: SOFT })
      show()
    }
  return {
    fight(on) {
      if (fighting === on) return
      fighting = on
      show()
    },
  }
}
