import { firstKey } from '../binds.ts'
import type { Action, Binds } from '../binds.ts'
import { keyCap } from './caps.ts'
import { el } from './dom.ts'
import { painted } from './words.ts'

interface Tip {
  action?: Action
  text: string
}

interface Tips {
  close(): void
}

const TIPS: readonly Tip[] = [
  { action: 'slow', text: 'opens a time bubble. Bullets and people in it crawl.' },
  { action: 'aim', text: 'looks through the scope. One round can go through two heads.' },
  { action: 'slot5', text: 'opens the toolbox. Throw a hammer, a wrench or a frying pan.' },
  { text: 'Every kill winds your clock up again.' },
  { action: 'melee', text: 'strikes with the knife. From behind it always kills.' },
  { action: 'slot4', text: 'is the saw launcher. One blade cuts through a whole line.' },
  { action: 'sprint', text: 'holds your breath while you aim.' },
  { text: 'In stopped time you can shoot bullets out of the air.' },
  { text: 'Online, one hit breaks a time bubble. Keep moving while you hold it.' },
]
const FIRST_MS = 900
const EACH_MS = 4200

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
  const tips = tipsFor(binds).map((t) => painted(host, line(t, binds)))
  let at = -1
  let timer = 0
  const next = (): void => {
    tips[at]?.leave()
    at = (at + 1) % tips.length
    tips[at].show()
    timer = window.setTimeout(next, EACH_MS)
  }
  timer = window.setTimeout(next, FIRST_MS)
  return {
    close() {
      window.clearTimeout(timer)
      tips[at]?.leave()
    },
  }
}
