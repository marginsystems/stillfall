import type { Account } from './arcade.ts'

const GAP = 150

interface OfferParts {
  account: Account | null
  now: () => number
}

interface Offer {
  readonly guest: boolean
  readonly on: boolean
  learn(guest: boolean): void
  rose(): void
  died(): void
  back(): void
  take(blocked: () => void): boolean
}

export const CALL = { key: 'HOLD ENTER', call: 'Make a free account and keep them' }

export const wordsOf = (level: number, points: number): string =>
  `Level ${level} and ${Math.floor(points).toLocaleString('en-US')} points are only kept for a guest in this browser.`

export function createOffer({ account, now }: OfferParts): Offer {
  let guest = false
  let due = false
  let on = false
  let last = -Infinity
  return {
    get guest() {
      return guest
    },
    get on() {
      return on
    },
    learn(is) {
      guest = is && account !== null
      if (!guest) on = false
    },
    rose: () => void (due = true),
    died() {
      if (!guest || !due || now() - last < GAP) return
      due = false
      on = true
      last = now()
      account?.shown('level-up')
    },
    back: () => void (on = false),
    take(blocked) {
      if (!guest || !account) return false
      on = false
      account.signup().then(
        ({ opened }) => {
          if (!opened) blocked()
        },
        () => blocked(),
      )
      return true
    },
  }
}
