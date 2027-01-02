import type { Party } from '../game/party.ts'
import type { Fill, Friends } from '../net/messages.ts'
import { el } from './dom.ts'
import { createSegments } from './fields.ts'
import { createLabel } from './label.ts'
import { createMover } from './mover.ts'
import { CRISP, SOFT } from './spring.ts'

type PartyView = Pick<Party, 'able' | 'code' | 'news' | 'ended' | 'shared'>

interface PartyRows {
  show(view: PartyView, live: boolean): void
}

interface Invitation {
  show(text: readonly [string, string]): void
  close(): void
}

const CHOICES: readonly { id: Fill; label: string; says: string }[] = [
  { id: 'bots', label: 'Friends and bots', says: 'bots take the free places' },
  { id: 'anyone', label: 'Strangers too', says: 'bots and strangers take the free places' },
  { id: 'nobody', label: 'Just friends', says: 'no bots and no strangers' },
]
const CALL = { invite: 'Play with friends', copy: 'Copy the link', done: 'Link copied' } as const
const BACK = 'Back to the live match'
export const KEY = 'KeyK'
const DONE_MS = 2600

export const company = (names: readonly string[]): string =>
  names.length < 3 ? names.join(' and ') : `${names[0]} and ${names.length - 1} more`

const whose = ({ own, of }: Friends): string => (own ? 'Your match' : `${of}'s match`)
const are = (names: readonly string[], what: string): string =>
  `${company(names)} ${names.length === 1 ? 'is' : 'are'} ${what}`

function whoIsThere({ own, of, here, coming }: Friends): string {
  if (here.length) return are(here, 'playing')
  if (!own && coming.includes(of)) return `${of} is waiting for you`
  if (coming.length) return are(coming, 'on the way')
  return own ? 'Nobody else is here yet' : 'Nobody is here right now'
}

export function waitingText({ news }: Pick<PartyView, 'news'>, keyed: boolean): string {
  if (news?.coming.length) return `${are(news.coming, 'on the way')}.`
  return `Waiting for your friends. ${keyed ? 'Press K to copy the link.' : 'Press Esc for the link.'}`
}

export function partyText({ code, news, ended }: Pick<PartyView, 'code' | 'news' | 'ended'>): [string, string] | null {
  if (ended) return ['This link has ended', 'Play online takes you to the live match']
  if (code === null) return null
  if (!news) return ["Your friends' match", 'Looking for it']
  if (news.full && !news.here.length) return ['No match is free for friends', 'Play online takes you to the live match']
  return news.full
    ? [`${whose(news)} is full`, 'Play online takes you to the next one']
    : [whose(news), whoIsThere(news)]
}

export function createInvitation(host: HTMLElement, invited: boolean): Invitation {
  const head = el('b')
  const line = el('span')
  host.replaceChildren(head, line)
  host.hidden = !invited
  const say = createLabel(head)
  const tell = createLabel(line)
  const mover = createMover(host)
  return {
    show([title, text]) {
      if (!title) return
      say(title)
      tell(text)
    },
    close: () => mover.to({ fade: 0, y: 10 }, { spring: CRISP }),
  }
}

export function createPartyRows(party: Pick<Party, 'invite' | 'choose' | 'leave'>): PartyRows {
  let done = false
  let copying = false
  let timer = 0
  let view: PartyView | null = null
  let live = false

  const calls = [...document.querySelectorAll<HTMLButtonElement>('[data-invite]')].map((button) => {
    const word = el('span', '', CALL.invite)
    button.replaceChildren(word)
    button.onclick = () => void invite()
    return { button, mover: createMover(button), say: createLabel(word) }
  })
  const rows = [...document.querySelectorAll<HTMLElement>('[data-friends]')].map((host) => {
    const fills = el('div', 'segments')
    const link = el('input')
    const leave = el('button', 'plain', BACK)
    leave.onclick = () => party.leave()
    link.readOnly = true
    link.setAttribute('aria-label', 'The link for your friends')
    link.onfocus = () => link.select()
    link.onblur = () => {
      copying = false
      draw()
    }
    fills.setAttribute('aria-label', 'Who takes the free places')
    host.firstElementChild?.append(fills, link, leave)
    return { host, fills, link, choice: createSegments(fills, CHOICES, 'bots', (fill) => party.choose(fill)) }
  })

  const draw = (): void => {
    if (!view) return
    const { able, code, news, shared } = view
    const held = able && code !== null
    const byHand = held && copying && shared?.copied === false
    for (const { button, mover, say } of calls) {
      say(!held ? CALL.invite : done ? CALL.done : CALL.copy)
      if (button.hidden === !able) continue
      button.hidden = !able
      mover.set({ fade: 0 })
      mover.to({ fade: 1 }, { spring: SOFT })
    }
    for (const { host, fills, link, choice } of rows) {
      host.inert = !held || (host.dataset.friends === 'live' && !live)
      if (!held) continue
      fills.hidden = !news?.own || byHand
      link.hidden = !byHand
      if (news) choice.value = news.fill
      if (byHand && link.value !== shared.link) link.value = shared.link ?? ''
    }
  }

  async function invite(): Promise<void> {
    const { copied, link } = await party.invite()
    window.clearTimeout(timer)
    done = copied
    copying = !copied && link !== null
    if (copied)
      timer = window.setTimeout(() => {
        done = false
        draw()
      }, DONE_MS)
    draw()
    if (copying) rows.find(({ host }) => host.offsetParent !== null)?.link.focus()
  }

  return {
    show(next, online) {
      view = next
      live = online
      draw()
    },
  }
}
