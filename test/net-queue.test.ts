import assert from 'node:assert/strict'
import test from 'node:test'
import { createQueue } from '../src/net/queue.ts'
import type { Queue } from '../src/net/queue.ts'
import type { Order } from '../src/sim/arena.ts'
import { idle } from '../src/sim/player.ts'

type Press = Partial<Order>

function sender(queue: Queue): (count: number, press?: (seq: number) => Press) => void {
  let seq = 1
  return (count, press = () => ({})) => {
    for (let left = count; left > 0; left -= 2) {
      const first = seq
      const orders: Order[] = [first, first + 1].map((n) => ({ ...idle(), view: n, ...press(n) }))
      assert.ok(queue.push({ first, orders }))
      seq += 2
    }
  }
}

function play(queue: Queue, send: ReturnType<typeof sender>, steps: number, press?: (seq: number) => Press): Order[] {
  const served: Order[] = []
  for (let i = 0; i < steps; i++) {
    if (i % 2 === 0) send(2, press)
    served.push(...queue.take())
  }
  return served
}

const stall = (queue: Queue, steps: number): Order[] => Array.from({ length: steps }, () => queue.take()).flat()

test('after a line has stood still, orders wait no longer than before', () => {
  for (const steps of [20, 26, 60, 180, 480]) {
    const queue = createQueue()
    const send = sender(queue)
    play(queue, send, 120)
    stall(queue, steps)
    send(steps)
    play(queue, send, 480)
    assert.ok(queue.waiting <= 1, `${queue.waiting} orders wait after ${steps} steps without a word`)
  }
})

test('a line that stood still for long is caught up with at once', () => {
  const queue = createQueue()
  const send = sender(queue)
  play(queue, send, 120)
  stall(queue, 60)
  send(60)
  play(queue, send, 12)
  assert.ok(queue.waiting <= 2, `${queue.waiting} orders wait`)
})

test('a page whose clock runs fast does not fall behind more and more', () => {
  const queue = createQueue()
  const send = sender(queue)
  let made = 0
  let most = 0
  for (let i = 0; i < 72_000; i++) {
    const due = Math.floor((i * 1.0005) / 2)
    if (due > made) send((due - made) * 2)
    made = due
    queue.take()
    if (i > 40_000) most = Math.max(most, queue.waiting)
  }
  assert.ok(most <= 3, `${most} orders wait`)
})

test('what the queue gives up is never a key somebody pressed', () => {
  const queue = createQueue()
  const send = sender(queue)
  const PRESSES: Press[] = [
    { jump: true },
    { reload: true },
    { slow: true },
    { melee: true },
    { stop: true },
    { slot: 3 },
    { swap: 1 },
    { fire: true },
    { aim: true },
  ]
  const press = (seq: number): Press => (seq % 7 === 0 ? PRESSES[(seq / 7) % PRESSES.length] : {})
  const quiet = JSON.stringify({ ...idle(), view: 0 })
  const served = play(queue, send, 120, press)
  served.push(...stall(queue, 26))
  send(26, press)
  served.push(...play(queue, send, 600, press))
  const last = served.at(-1)?.view ?? 0
  const given = served.filter((o) => JSON.stringify({ ...o, view: 0 }) !== quiet).map((o) => o.view)
  assert.deepEqual(
    given,
    Array.from({ length: Math.floor(last / 7) }, (_, i) => (i + 1) * 7),
  )
  assert.ok(served.length < last, 'nothing was given up')
  assert.equal(queue.ack, last)
})
