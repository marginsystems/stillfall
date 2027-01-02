import { firstKey } from '../binds.ts'
import type { Action, Binds } from '../binds.ts'
import { keyCap } from './caps.ts'
import { el } from './dom.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

interface Tip {
  action?: Action
  text: string
}

interface Tips {
  close(): void
}

const TIPS: readonly Tip[] = [
  { action: 'slow', text: 'stops time. Walk between the bullets.' },
  { action: 'aim', text: 'looks through the scope. One round can go through two heads.' },
  { action: 'slot5', text: 'opens the toolbox. Throw a hammer, a wrench or a frying pan.' },
  { text: 'Every kill winds your clock up again.' },
  { action: 'melee', text: 'strikes with the knife. From behind it always kills.' },
  { action: 'slot4', text: 'is the saw launcher. One blade cuts through a whole line.' },
  { action: 'sprint', text: 'holds your breath while you aim.' },
  { text: 'In stopped time you can shoot bullets out of the air.' },
]
const FIRST_MS = 900
const EACH_MS = 4200
const RISE = 9
const AFTER_MS = 130

export const tipsFor = (binds: Binds): Tip[] => TIPS.filter((t) => !t.action || binds[t.action].some(Boolean))

function line({ action, text }: Tip, binds: Binds): HTMLElement {
  const p = el('p')
  if (action) {
    const code = binds[action].find(Boolean) ?? ''
    p.append(el('span', 'sr', firstKey(binds, action)), keyCap(code, action === 'slow'))
  }
  p.append(el('span', '', text))
  return p
}

export function createTips(host: HTMLElement, binds: Binds): Tips {
  const tips = tipsFor(binds)
  let at = 0
  let leave = (): void => undefined
  let timer = 0
  const next = (): void => {
    leave()
    const p = line(tips[at++ % tips.length], binds)
    const mover = createMover(p, { fade: 0, y: RISE })
    host.append(p)
    mover.to({ fade: 1, y: 0 }, { spring: SOFT, delay: AFTER_MS })
    leave = () => mover.to({ fade: 0, y: -RISE }, { spring: CRISP, done: () => p.remove() })
    timer = window.setTimeout(next, EACH_MS)
  }
  timer = window.setTimeout(next, FIRST_MS)
  return {
    close() {
      window.clearTimeout(timer)
      leave()
    },
  }
}
