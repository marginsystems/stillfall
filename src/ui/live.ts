import { find } from './dom.ts'
import { createLabel } from './label.ts'
import { createMover } from './mover.ts'
import { SOFT } from './spring.ts'

interface News {
  open: boolean
  inside: boolean
  people: number
  code: string
  reaching: boolean
  lost: boolean
  friends: [string, string] | null
}

interface LiveSign {
  show(news: News): void
}

const count = (n: number): string => `${n} ${n === 1 ? 'player' : 'players'} in it now`

export function signText({ open, people, code, reaching, lost, friends }: Omit<News, 'inside'>): [string, string] {
  if (friends && (open || reaching)) return friends
  if (open) return ['Live match', people > 0 ? count(people) : 'Always running, drop in']
  if (code === 'version') return ['New version', 'Reload the page for the live match']
  if (code === 'replaced') return ['Already playing', 'The live match runs in another window']
  if (lost) return ['Against bots', 'The live match is out of reach']
  return reaching ? ['Live match', 'Looking for it'] : ['', '']
}

export function createLiveSign(): LiveSign {
  const sign = createMover(find('sign', HTMLElement), { fade: 0 })
  const head = createLabel(find('signhead', HTMLElement))
  const line = createLabel(find('signline', HTMLElement))
  const choices = [...document.querySelectorAll<HTMLElement>('[data-when]')].map((e) => ({
    button: e,
    mover: createMover(e, { fade: 0 }),
  }))
  let lit = false
  let open = false
  return {
    show(news) {
      const [title, text] = signText(news)
      if (title) {
        head(title)
        line(text)
      }
      if (!!title !== lit) {
        lit = !!title
        sign.to({ fade: lit ? 1 : 0 }, { spring: SOFT })
      }
      const offered = news.open && !news.inside
      if (offered === open) return
      open = offered
      for (const { button, mover } of choices) {
        button.inert = !open
        mover.to({ fade: open ? 1 : 0 }, { spring: SOFT })
      }
    },
  }
}
