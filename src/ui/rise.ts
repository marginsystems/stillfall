import { levelOf, shareOf } from '../sim/ladder.ts'
import { wayOf } from '../view/hud/climb.ts'
import { el } from './dom.ts'
import { createMover } from './mover.ts'
import { SOFT } from './spring.ts'

interface Rise {
  show(points: number, online: boolean, guest: boolean): void
}

const LEAST = 1

export function createRise(keep: () => void): Rise {
  const lines = [...document.querySelectorAll<HTMLElement>('[data-rise]')].map((host) => {
    const level = el('b')
    const rail = el('span', 'climb')
    const fill = el('i')
    const way = el('span', 'way')
    const link = el('button', 'plain', 'Keep it with a free account')
    link.dataset.keep = ''
    link.inert = true
    link.onclick = keep
    rail.append(fill)
    host.replaceChildren(level, rail, way, link)
    return { host, level, fill, way, link, mover: createMover(link, { fade: 0 }) }
  })
  let offered = false
  return {
    show(points, online, guest) {
      const offers = guest && points >= LEAST
      for (const { host, level, fill, way, link, mover } of lines) {
        host.hidden = points < LEAST
        level.textContent = `Level ${levelOf(points)}`
        fill.style.transform = `scaleX(${shareOf(points).toFixed(4)})`
        way.textContent = wayOf(points, online)
        if (offers === offered) continue
        link.inert = !offers
        mover.to({ fade: offers ? 1 : 0 }, { spring: SOFT })
      }
      offered = offers
    },
  }
}
