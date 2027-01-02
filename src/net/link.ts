import type { Kit } from '../sim/fittings.ts'
import { hello, readText } from './messages.ts'
import type { Told } from './messages.ts'

export interface Session {
  server: string
  ticket: string
}

interface Line {
  send(data: string | Uint8Array<ArrayBuffer>): void
  close(): void
}

export interface Ears {
  open(): void
  text(text: string): void
  bytes(bytes: Uint8Array): void
  closed(): void
}

export type Standing = 'idle' | 'none' | 'reaching' | 'open' | 'lost' | 'refused'

export interface LinkParts {
  session(): Promise<Session | null>
  dial(address: string, ears: Ears): Line
  after(seconds: number, run: () => void): () => void
  now(): number
  bytes(bytes: Uint8Array): void
  text(told: Told): void
  change(): void
  wishes(): object
}

export interface Link {
  readonly standing: Standing
  readonly code: string
  readonly trip: number
  start(): void
  stop(): void
  join(): void
  rest(): void
  ask(): void
  send(bytes: Uint8Array<ArrayBuffer>): void
  account(ticket: string): void
  wear(kit: Kit): void
  friends(wish: object): void
}

const WAITS = [0.4, 1, 2, 4, 6]
const WELCOME = 5
const BEAT = 2
const SILENT = 7
const FINAL = ['version', 'replaced']

interface Call {
  line: Line | null
  heard: number
  welcome: boolean
  over: boolean
}

export function createLink(parts: LinkParts): Link {
  let standing: Standing = 'idle'
  let code = ''
  let trip = 0
  let tries = 0
  let wanted = false
  let call: Call | null = null
  let cancel = (): void => undefined

  function set(next: Standing): void {
    if (next === standing) return
    standing = next
    parts.change()
  }

  function say(message: object): void {
    if (standing === 'open') call?.line?.send(JSON.stringify(message))
  }

  const enter = (): void => say({ t: 'join', ...parts.wishes() })

  function drop(c: Call): void {
    if (c.over) return
    c.over = true
    if (call === c) call = null
    c.line?.close()
  }

  function again(c: Call): void {
    if (c.over) return
    drop(c)
    cancel()
    if (FINAL.includes(code)) return set('refused')
    cancel = parts.after(WAITS[Math.min(tries++, WAITS.length - 1)], () => void reach())
    set('lost')
  }

  function beat(c: Call): void {
    if (c.over) return
    const quiet = parts.now() - c.heard
    if (quiet > (c.welcome ? SILENT : WELCOME)) return again(c)
    say({ t: 'ping', at: Math.round(parts.now() * 1000) })
    cancel = parts.after(BEAT, () => beat(c))
  }

  function hear(c: Call, text: string): void {
    const told = readText(text)
    if (!told || c.over) return
    c.heard = parts.now()
    if (told.t === 'refused') ({ code } = told)
    if (told.t === 'pong') trip = parts.now() - told.at / 1000
    const opens = told.t === 'welcome' && !c.welcome
    if (opens) {
      c.welcome = true
      tries = 0
      set('open')
    }
    parts.text(told)
    if (opens && wanted) enter()
  }

  async function reach(): Promise<void> {
    const c: Call = { line: null, heard: parts.now(), welcome: false, over: false }
    call = c
    code = ''
    if (standing !== 'lost') set('reaching')
    const session = await parts.session().catch(() => null)
    if (c.over) return
    if (!session) {
      if (standing === 'lost') return again(c)
      drop(c)
      return set('none')
    }
    c.heard = parts.now()
    const line = parts.dial(session.server, {
      open: () => line.send(hello(session.ticket)),
      text: (text) => hear(c, text),
      bytes(bytes) {
        if (c.over) return
        c.heard = parts.now()
        parts.bytes(bytes)
      },
      closed: () => again(c),
    })
    c.line = line
    beat(c)
  }

  return {
    get standing() {
      return standing
    },
    get code() {
      return code
    },
    get trip() {
      return trip
    },
    start() {
      if (call) return
      cancel()
      tries = 0
      void reach()
    },
    stop() {
      cancel()
      wanted = false
      if (call) drop(call)
      set('idle')
    },
    join() {
      wanted = true
      enter()
    },
    rest() {
      wanted = false
      say({ t: 'rest' })
    },
    ask: () => say({ t: 'ranking' }),
    send(bytes) {
      if (standing === 'open') call?.line?.send(bytes)
    },
    account: (ticket) => say({ t: 'account', ticket }),
    wear: (kit) => say({ t: 'wear', ...kit }),
    friends: (wish) => say({ t: 'friends', ...wish }),
  }
}
