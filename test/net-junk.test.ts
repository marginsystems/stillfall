import assert from 'node:assert/strict'
import test from 'node:test'
import { readOrders, writeOrders } from '../src/net/orders.ts'
import { idle } from '../src/sim/player.ts'
import { feedJunk } from '../tools/net-junk.ts'

test('junk of every kind is refused or read, and nothing throws', () => {
  const { faults, orders, pictures } = feedJunk(2000, 3)
  assert.deepEqual(faults, [])
  assert.ok(orders > 200 && pictures > 200, `${orders} orders and ${pictures} pictures were still valid`)
})

test('an order that looks beyond straight down is refused', () => {
  const bytes = writeOrders(1, 40, [idle(1, -Math.PI / 2)])
  assert.ok(readOrders(bytes))
  new DataView(bytes.buffer).setInt16(bytes.length - 2, -32768)
  assert.equal(readOrders(bytes), null)
})
