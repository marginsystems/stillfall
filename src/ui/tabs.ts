import { find } from './dom.ts'
import { createSegments } from './fields.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

const TABS = [
  { id: 'graphics', label: 'Graphics' },
  { id: 'controls', label: 'Controls' },
  { id: 'play', label: 'Game' },
] as const

type Tab = (typeof TABS)[number]['id']

interface Tabs {
  readonly tab: Tab
}

const ASIDE = 16

export function createTabs(turned: (tab: Tab) => void): Tabs {
  const pages = TABS.map(({ id }) => {
    const page = find(id, HTMLElement)
    return { id, page, mover: createMover(page, { fade: id === TABS[0].id ? 1 : 0 }) }
  })
  let tab: Tab = TABS[0].id
  const settle = (): void => {
    for (const { id, page } of pages) page.inert = id !== tab
  }
  const turn = (next: Tab): void => {
    const way = Math.sign(pages.findIndex((p) => p.id === next) - pages.findIndex((p) => p.id === tab))
    tab = next
    settle()
    for (const { id, mover } of pages) {
      if (id === next) {
        if (mover.pose.fade < 0.02) mover.set({ x: way * ASIDE })
        mover.to({ fade: 1, x: 0 }, { spring: SOFT, delay: 50 })
      } else mover.to({ fade: 0, x: -way * ASIDE }, { spring: CRISP })
    }
    turned(next)
  }
  createSegments(find('tabs', HTMLElement), TABS, tab, turn)
  settle()
  return {
    get tab() {
      return tab
    },
  }
}
