import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyGraphics,
  createRate,
  defaultGraphics,
  drawingOf,
  graphicsRows,
  qualityLabel,
  readGraphics,
  shownIn,
  withGraphics,
} from '../src/game/graphics.ts'
import type { Graphics, GraphicsRow } from '../src/game/graphics.ts'

const FOUR = [2, 4]
const EIGHT = [2, 4, 8]

test('broken or missing saved graphics fall back to the defaults', () => {
  for (const saved of [null, undefined, 'high', 4, [], { quality: 'ultra', fov: Number.NaN, rate: 'yes' }])
    assert.deepEqual(readGraphics(saved), defaultGraphics())
  const kept: Graphics = { ...defaultGraphics(), quality: 'low', shadows: 'high', fov: 90, brightness: 1.1, rate: true }
  assert.deepEqual(readGraphics(JSON.parse(JSON.stringify(kept))), kept)
  assert.equal(readGraphics({ fov: 400 }).fov, 100)
  assert.equal(readGraphics({ brightness: 0 }).brightness, 0.7)
})

test('the table holds every setting once and leaves out what the card cannot do', () => {
  const ids = graphicsRows(FOUR).map((row: GraphicsRow) => row.id)
  assert.deepEqual([...ids].sort(), Object.keys(defaultGraphics()).sort())
  const edges = (samples: number[]): string[] =>
    graphicsRows(samples)
      .flatMap((row) => (row.kind === 'pick' && row.id === 'edges' ? row.choices : []))
      .map((c) => c.label)
  assert.deepEqual(edges(FOUR), ['Auto', 'Off', '2x', '4x'])
  assert.deepEqual(edges(EIGHT), ['Auto', 'Off', '2x', '4x', '8x'])
  assert.deepEqual(edges([]), ['Auto', 'Off'])
})

test('every choice of the table is taken and changes what is drawn', () => {
  for (const row of graphicsRows(EIGHT)) {
    if (row.kind !== 'pick') continue
    const drawn = row.choices.slice(1).map(({ value }) => {
      const g = withGraphics(defaultGraphics(), row.id, value)
      assert.equal(g[row.id], value)
      return JSON.stringify(drawingOf(g, 0, EIGHT))
    })
    assert.equal(new Set(drawn).size, drawn.length, row.id)
  }
})

test('the defaults draw the full picture and step down only when the computer is slow', () => {
  const g = defaultGraphics()
  const full = { samples: 4, shadow: 4096, mirror: 1, air: true, focus: true, brightness: 1 }
  assert.deepEqual(drawingOf(g, 0, EIGHT), full)
  assert.deepEqual(drawingOf(withGraphics(g, 'quality', 'high'), 2, EIGHT), full)
  assert.equal(qualityLabel(g, 0), 'Auto (High)')
  assert.equal(qualityLabel(g, 2), 'Auto (Low)')
  assert.equal(qualityLabel(withGraphics(g, 'quality', 'medium'), 2), 'Medium')
  assert.ok(drawingOf(g, 1, EIGHT).shadow < full.shadow)
})

test('a part set by hand keeps its step whatever the quality says', () => {
  const g = withGraphics(withGraphics(defaultGraphics(), 'quality', 'low'), 'shadows', 'high')
  assert.equal(drawingOf(g, 0, EIGHT).shadow, 4096)
  assert.equal(drawingOf(g, 0, EIGHT).mirror, 0)
})

test('only the player changes the anti-aliasing, never the automatic steps of a match', () => {
  const g = defaultGraphics()
  for (const ease of [0, 1, 2]) assert.equal(drawingOf(g, ease, FOUR).samples, 4)
  assert.equal(drawingOf(withGraphics(g, 'quality', 'low'), 0, FOUR).samples, 2)
})

test('a choice saved on another computer shows as what the card draws', () => {
  for (const samples of [[], FOUR, EIGHT])
    for (const edges of ['auto', 'off', '2', '4', '8']) {
      const g = withGraphics(defaultGraphics(), 'edges', edges)
      for (const row of graphicsRows(samples)) {
        if (row.kind !== 'pick') continue
        const offered = row.choices.map(({ value }) => value)
        assert.ok(offered.includes(shownIn(row, g)), `${row.id} ${edges}`)
        if (row.id !== 'edges') continue
        const shown = withGraphics(g, 'edges', shownIn(row, g))
        for (const quality of ['auto', 'high', 'low'])
          assert.deepEqual(
            drawingOf(withGraphics(shown, 'quality', quality), 0, samples),
            drawingOf(withGraphics(g, 'quality', quality), 0, samples),
          )
      }
    }
})

test('a card without the chosen number of samples takes the nearest', () => {
  const g = withGraphics(defaultGraphics(), 'edges', '8')
  assert.equal(drawingOf(g, 0, FOUR).samples, 4)
  assert.equal(drawingOf(g, 0, []).samples, 0)
  assert.equal(drawingOf(withGraphics(g, 'edges', 'off'), 0, EIGHT).samples, 0)
})

test('one call hands the field of view to the camera and the rest to the stage', async () => {
  const asked: unknown[] = []
  const stage = {
    counts: () => FOUR,
    adjust(drawing: unknown): Promise<void> {
      asked.push(drawing)
      return Promise.resolve()
    },
  }
  const rig = { wide: 60 }
  const g = withGraphics(defaultGraphics(), 'fov', 85)
  await applyGraphics(g, 1, stage, rig)
  assert.equal(rig.wide, 85)
  assert.deepEqual(asked, [drawingOf(g, 1, FOUR)])
})

test('the frame rate is read twice a second', () => {
  const rate = createRate()
  const read = Array.from({ length: 60 }, () => rate(1 / 60)).filter((n) => n !== null)
  assert.deepEqual(read, [60, 60])
})
