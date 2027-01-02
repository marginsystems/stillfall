import type { Order } from '../sim/arena.ts'
import type { Batch } from './orders.ts'

const ALLOWANCE = 15
const MOST = 30
const WATCH = 120
const PAUSE = 8

export interface Queue {
  readonly ack: number
  readonly waiting: number
  push(batch: Batch): boolean
  take(): readonly Order[]
}

const plain = (o: Order, next: Order | undefined): boolean => {
  const press = o.jump || o.reload || o.slow || o.melee || o.stop || o.swap !== 0 || o.slot >= 0
  return !press && o.fire === next?.fire && o.aim === next.aim
}

export function createQueue(): Queue {
  let waiting: Order[] = []
  let next = 1
  let ack = 0
  let budget = ALLOWANCE
  let flooded = false
  let steps = 0
  let least = MOST
  let spare = 0

  function shed(n: number): void {
    waiting = waiting.slice(n)
    ack += n
  }

  function watch(): void {
    least = Math.min(least, waiting.length)
    if (++steps % WATCH) return
    spare = least
    least = MOST
  }

  return {
    get ack() {
      return ack
    },
    get waiting() {
      return waiting.length
    },
    push({ first, orders }) {
      if (first !== next) return false
      next += orders.length
      waiting.push(...orders)
      const extra = waiting.length - MOST
      if (extra > 0) {
        shed(extra)
        flooded = true
      }
      return true
    },
    take() {
      budget = Math.min(ALLOWANCE, budget + 1)
      if (flooded) shed(Math.max(0, waiting.length - budget))
      flooded = false
      if (spare > 0 && steps % PAUSE === 0 && waiting.length > 1 && plain(waiting[0], waiting[1])) {
        shed(1)
        spare--
      }
      const hurry = waiting.length > 6 ? 3 : waiting.length > 2 ? 2 : 1
      const n = Math.min(waiting.length, hurry, budget)
      budget -= n
      ack += n
      const served = waiting.splice(0, n)
      watch()
      return served
    },
  }
}
