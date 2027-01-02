import { createRecorder } from '../moment/recorder.ts'
import type { Recorder } from '../moment/recorder.ts'
import { createLink } from '../net/link.ts'
import type { Ears, LinkParts, Standing } from '../net/link.ts'
import type { Told } from '../net/messages.ts'
import { createMirror } from '../net/mirror.ts'
import type { Mirror } from '../net/mirror.ts'
import type { Kit } from '../sim/fittings.ts'
import { idle } from '../sim/player.ts'
import type { Ground } from '../sim/world.ts'

const PATIENCE = 2

interface Wait {
  until: number
  done: (there: boolean) => void
}

interface OnlineParts extends Pick<LinkParts, 'session' | 'dial' | 'after' | 'now'> {
  change: () => void
  heard: (told: Told) => void
  wishes: () => object
}

export interface Online {
  readonly standing: Standing
  readonly code: string
  readonly people: number
  readonly open: boolean
  readonly mirror: Mirror | null
  readonly recorder: Recorder
  readonly me: Told | null
  start(): void
  settle(ground: Ground): void
  enter(done: (there: boolean) => void): void
  join(): void
  rest(): void
  ask(): void
  sign(): Promise<void>
  wear(kit: Kit): void
  watch(): void
  coast: () => void
}

export function dialSocket(address: string, ears: Ears): ReturnType<LinkParts['dial']> {
  const socket = new WebSocket(address)
  socket.binaryType = 'arraybuffer'
  socket.onopen = () => ears.open()
  socket.onclose = () => ears.closed()
  socket.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (typeof data === 'string') ears.text(data)
    else if (data instanceof ArrayBuffer) ears.bytes(new Uint8Array(data))
  }
  return {
    send(data) {
      if (socket.readyState === WebSocket.OPEN) socket.send(data)
    },
    close: () => socket.close(),
  }
}

export function createOnline({ session, dial, after, now, change, heard, wishes }: OnlineParts): Online {
  let people = 0
  let mirror: Mirror | null = null
  let me: Told | null = null
  let wait: Wait | null = null
  const recorder = createRecorder(now)

  const hear = (told: Told): void => {
    if (told.t === 'welcome') {
      mirror?.restart()
      recorder.restart()
    }
    if (told.t === 'who') {
      mirror?.who(told.list)
      recorder.who(told.list)
    }
    if (told.t === 'me') me = told
    if (told.t === 'wear') mirror?.wear(told)
    heard(told)
    if (told.t !== 'welcome' && told.t !== 'people') return
    people = told.people
    change()
  }
  const link = createLink({
    session,
    dial,
    after,
    now,
    bytes(bytes) {
      mirror?.take(bytes)
      recorder.take(bytes)
    },
    text: hear,
    change,
    wishes,
  })
  const standing = (): boolean => !!mirror?.ready && (mirror.world.player.alive || mirror.world.over)
  const answer = (there: boolean): void => {
    const asked = wait
    wait = null
    if (!there) link.rest()
    asked?.done(there)
  }

  return {
    get standing() {
      return link.standing
    },
    get code() {
      return link.code
    },
    get people() {
      return people
    },
    get open() {
      return link.standing === 'open'
    },
    get mirror() {
      return mirror
    },
    recorder,
    get me() {
      return me
    },
    start: () => link.start(),
    settle(ground) {
      mirror = createMirror(ground, now, (bytes) => link.send(bytes))
    },
    enter(done) {
      wait = { until: now() + PATIENCE, done }
      link.join()
    },
    join: () => link.join(),
    ask: () => link.ask(),
    wear: (kit) => link.wear(kit),
    async sign() {
      const fresh = await session().catch(() => null)
      if (fresh) link.account(fresh.ticket)
    },
    rest() {
      wait = null
      link.rest()
    },
    watch() {
      if (!wait) return
      if (link.standing === 'open' && standing()) answer(true)
      else if (link.standing === 'none' || link.standing === 'refused' || now() > wait.until) answer(false)
    },
    coast() {
      mirror?.step(idle(mirror.world.player.yaw, 0))
    },
  }
}
