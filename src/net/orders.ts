import type { Order } from '../sim/arena.ts'
import type { Controls } from '../sim/types.ts'
import { createReader, createWriter, openPitch, openYaw, packPitch, packYaw } from './wire.ts'

const ORDERS = 1
export const MOST_ORDERS = 16
const HEAD = 11
const EACH = 6
const STOP = 128
const STRIKE = 6
const STEEPEST = Math.PI / 2
const FLAGS = ['fire', 'aim', 'sprint', 'crouch', 'jump', 'reload', 'slow', 'hold'] as const

export interface Batch {
  first: number
  orders: Order[]
}

export const trim = (c: Controls): Controls => ({
  ...c,
  forward: Math.round(c.forward),
  right: Math.round(c.right),
  yaw: openYaw(packYaw(c.yaw)),
  pitch: openPitch(packPitch(c.pitch)),
  slot: c.melee ? -1 : c.slot,
})

export function writeOrders(first: number, view: number, list: readonly Controls[]): Uint8Array<ArrayBuffer> {
  const out = createWriter(HEAD + list.length * EACH)
  out.u8(ORDERS)
  out.u32(first)
  out.u32(Math.floor(view))
  out.u8(Math.floor((view % 1) * 256))
  out.u8(list.length | (list.some((c) => c.stop) ? STOP : 0))
  for (const c of list) {
    let flags = 0
    FLAGS.forEach((k, i) => {
      if (c[k]) flags |= 1 << i
    })
    out.u8(flags)
    out.u8(c.forward + 1 + (c.right + 1) * 3 + (c.swap + 1) * 9 + ((c.melee ? STRIKE : c.slot) + 1) * 27)
    out.u16(packYaw(c.yaw))
    out.i16(packPitch(c.pitch))
  }
  return out.done()
}

export function readOrders(bytes: Uint8Array): Batch | null {
  if (bytes.length < HEAD + EACH || bytes[0] !== ORDERS) return null
  const r = createReader(bytes)
  r.u8()
  const first = r.u32()
  const view = r.u32() + r.u8() / 256
  const head = r.u8()
  const count = head & ~STOP
  if (!count || count > MOST_ORDERS || r.left !== count * EACH) return null
  const orders: Order[] = []
  for (let i = 0; i < count; i++) {
    const flags = r.u8()
    const mixed = r.u8()
    const picked = Math.floor(mixed / 27) - 1
    if (picked > STRIKE) return null
    const melee = picked === STRIKE
    const yaw = openYaw(r.u16())
    const pitch = openPitch(r.i16())
    if (Math.abs(pitch) > STEEPEST) return null
    const on = (k: (typeof FLAGS)[number]): boolean => (flags & (1 << FLAGS.indexOf(k))) !== 0
    orders.push({
      forward: (mixed % 3) - 1,
      right: (Math.floor(mixed / 3) % 3) - 1,
      swap: (Math.floor(mixed / 9) % 3) - 1,
      slot: melee ? -1 : picked,
      melee,
      yaw,
      pitch,
      fire: on('fire'),
      aim: on('aim'),
      sprint: on('sprint'),
      crouch: on('crouch'),
      jump: on('jump'),
      reload: on('reload'),
      slow: on('slow'),
      hold: on('hold'),
      stop: i === count - 1 && (head & STOP) !== 0,
      view: view + i,
    })
  }
  return { first, orders }
}
