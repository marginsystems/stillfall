import type { Order } from '../sim/arena.ts'
import type { Batch } from './orders.ts'

const ALLOWANCE = 15
const MOST = 30

export interface Queue {
  readonly ack: number
  readonly waiting: number
  push(batch: Batch): boolean
  take(): readonly Order[]
}

export function createQueue(): Queue {
  let waiting: Order[] = []
  let next = 1
  let ack = 0
  let budget = ALLOWANCE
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
        waiting = waiting.slice(extra)
        ack += extra
      }
      return true
    },
    take() {
      budget = Math.min(ALLOWANCE, budget + 1)
      const hurry = waiting.length > 6 ? 3 : waiting.length > 2 ? 2 : 1
      const n = Math.min(waiting.length, hurry, budget)
      budget -= n
      ack += n
      return waiting.splice(0, n)
    },
  }
}
