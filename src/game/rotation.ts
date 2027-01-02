import type { Level } from '../sim/level.ts'
import { prepare } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'

interface Rotation {
  readonly next: Ground | undefined
  ready(): Promise<Ground>
  deploy(): Ground
}

export function createRotation(first: Ground, load: () => Promise<Level>): Rotation {
  let pending: Promise<Ground> | null = null
  let alternate = false
  const next = (): Ground | undefined => (alternate ? first.alternate : first)
  return {
    get next() {
      return next()
    },
    ready() {
      if (first.alternate) return Promise.resolve(first.alternate)
      if (!pending)
        pending = load()
          .then((level) => {
            if (!!level.blackbriar === !!first.level.blackbriar) throw Error('The same map was loaded twice')
            first.alternate = prepare(level)
            return first.alternate
          })
          .finally(() => {
            pending = null
          })
      return pending
    },
    deploy() {
      const map = next()
      if (!map) throw Error('The next map has not loaded')
      alternate = !alternate
      return map
    },
  }
}
