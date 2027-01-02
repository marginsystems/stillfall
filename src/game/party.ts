import { createCode } from '../net/messages.ts'
import type { Fill, Friends, Told } from '../net/messages.ts'

export interface Shared {
  link: string | null
  copied: boolean
}

export interface Room {
  readonly name: string | null
  set(name: string | null): unknown
  share(name: string): Promise<Shared>
}

interface PartyParts {
  room: Room | null
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>
  tell: (wish: object) => void
  change: () => void
}

export interface Party {
  readonly able: boolean
  readonly code: string | null
  readonly news: Friends | null
  readonly ended: boolean
  readonly shared: Shared | null
  hear(told: Told): boolean
  invite(): Promise<Shared>
  choose(fill: Fill): void
  enter(): void
  leave(): void
}

const NOT_SHARED: Shared = { link: null, copied: false }

export function createParty({ room, random, tell, change }: PartyParts): Party {
  let able = false
  let code = room?.name ?? null
  let fresh: Fill | null = null
  let news: Friends | null = null
  let ended = false
  let shared: Shared | null = null

  const ask = (): void => {
    if (!able || code === null) return
    tell(fresh === null ? { code } : { code, make: true, fill: fresh })
  }
  const forget = (): void => {
    code = fresh = news = shared = null
  }
  const make = (next: string): void => {
    code = next
    fresh = 'bots'
    news = { code: next, gone: false, of: '', own: true, here: [], coming: [], full: false, fill: fresh }
    ended = false
  }
  const drop = (): void => {
    forget()
    room?.set(null)
  }
  const leave = (): void => {
    if (code === null) return
    tell({})
    drop()
    change()
  }

  return {
    get able() {
      return able
    },
    get code() {
      return code
    },
    get news() {
      return news
    },
    get ended() {
      return ended
    },
    get shared() {
      return shared
    },
    hear(told) {
      if (told.t === 'welcome') {
        able = room !== null && told.friends
        if (able) ask()
        else forget()
      }
      if (told.t !== 'friends' || told.code !== code) return false
      fresh = null
      news = told
      if (told.gone) {
        ended = true
        drop()
      }
      change()
      return told.gone || told.full
    },
    async invite() {
      if (!room || !able) return NOT_SHARED
      if (code === null) {
        make(createCode(random))
        ask()
      }
      const asked = code
      const answer = await (asked === null ? NOT_SHARED : room.share(asked))
      if (code !== asked) return NOT_SHARED
      shared = answer
      change()
      return answer
    },
    choose(fill) {
      if (code === null || !news?.own) return
      news = { ...news, fill }
      if (fresh !== null) fresh = fill
      tell({ code, fill })
      change()
    },
    enter() {
      if (news?.full) leave()
      ended = false
    },
    leave,
  }
}
