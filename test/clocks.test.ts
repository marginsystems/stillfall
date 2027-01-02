import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Triangle, Vector3 } from 'three'
import { createDrive } from '../src/view/world/clock-drive.ts'
import { handShapes } from '../src/view/world/clock-hands.ts'
import { CLOCKS } from '../src/view/world/clock-places.ts'

const COUNT = 8

const play = (seconds: number, slow: number, rate = 60, drive = createDrive(COUNT)): ReturnType<typeof createDrive> => {
  for (let i = 0; i < seconds * rate; i++) drive.advance(1 / rate, slow)
  return drive
}

test('a stuck second hand tries again and again and never gets past the next mark', () => {
  const drive = createDrive(COUNT)
  const peaks = Array.from({ length: COUNT }, () => 0)
  const rests = Array.from({ length: COUNT }, () => 0)
  for (let i = 0; i < 60 * 20; i++) {
    drive.advance(1 / 60, 0)
    peaks.forEach((peak, c) => {
      const angle = drive.second(c)
      peaks[c] = Math.max(peak, angle)
      if (angle === 0) rests[c]++
      assert.ok(angle >= 0 && angle < 6, `clock ${c} stands at ${angle}`)
    })
  }
  for (const peak of peaks) assert.ok(peak > 3.2)
  for (const rest of rests) assert.ok(rest > 60)
  assert.equal(drive.turned, 0)
})

test('every clock has its own rhythm', () => {
  const drive = createDrive(COUNT)
  let together = 0
  for (let i = 0; i < 60 * 20; i++) {
    drive.advance(1 / 60, 0)
    const moving = Array.from({ length: COUNT }, (_, c) => drive.second(c) > 1).filter(Boolean).length
    if (moving > COUNT * 0.75) together++
  }
  assert.ok(together < 60, `${together} frames with nearly all hands in the air`)
})

test('in stopped time all clocks run together and then go back to 7:42', () => {
  const drive = play(3, 1)
  assert.ok(drive.run > 0.99)
  for (let c = 0; c < COUNT; c++) assert.ok(Math.abs(drive.second(c)) < 0.2)
  const before = drive.turned
  play(1, 1, 60, drive)
  assert.ok(Math.abs(drive.turned - before - 75) < 1)
  play(4, 0, 60, drive)
  assert.ok(Math.abs(drive.turned) < 0.2, `still ${drive.turned} degrees away`)
  assert.ok(drive.run < 0.01)
})

test('the clocks keep the same pace on every screen', () => {
  const at60 = play(2, 1, 60).turned
  for (const rate of [30, 75, 144, 240, 500]) assert.ok(Math.abs(play(2, 1, rate).turned - at60) < 1.5, `at ${rate} Hz`)
})

test('clocks hang out of reach or flat on a wall', () => {
  for (const c of CLOCKS) {
    const low = c.at[1] - c.r
    const flat = c.kind === 'wall' || c.kind === 'panel' || c.kind === 'post'
    assert.ok(flat || low > 2.4, `${c.kind} at ${c.at.join(' ')} hangs at ${low}`)
  }
})

test('the side walls of the hands face away from their own outline', () => {
  const g = handShapes()
  const index = g.getIndex()
  assert.ok(index)
  const corners = [new Vector3(), new Vector3(), new Vector3()]
  let walls = 0
  for (let i = 0; i < index.count; i += 3) {
    const lit = new Vector3().fromBufferAttribute(g.getAttribute('normal'), index.getX(i))
    if (Math.abs(lit.z) > 1e-6) continue
    const [a, b, c] = corners.map((v, k) => v.fromBufferAttribute(g.getAttribute('position'), index.getX(i + k)))
    const wall = Triangle.getNormal(a, b, c, new Vector3())
    assert.ok(lit.dot(wall) > 0.9999, `a wall is lit ${lit.toArray().join(' ')} and faces ${wall.toArray().join(' ')}`)
    walls++
  }
  assert.ok(walls > 0)
})
