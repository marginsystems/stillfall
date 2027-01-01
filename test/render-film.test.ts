import assert from 'node:assert/strict'
import test from 'node:test'
import { balance } from '../src/view/render/calibrate.ts'
import { CHROMA, contrastGain, contrastPivot, FILM, filmCurve, RANGE } from '../src/view/render/film.ts'
import { hue, luminance } from '../src/view/render/tune.ts'

const shown = (x: number): number => {
  const y = filmCurve(x)
  return 255 * (y <= 0.0031308 ? y * 12.92 : 1.055 * Math.pow(y, 1 / 2.4) - 0.055)
}

test('the film curve rises steadily from black to a soft ceiling', () => {
  assert.equal(filmCurve(0), 0)
  assert.equal(filmCurve(-1), 0)
  assert.equal(filmCurve(NaN), 0)
  assert.ok(Math.abs(filmCurve(FILM.pivot) - FILM.mid) < 1e-9)
  let last = 0
  for (let s = -12; s <= 12; s += 0.25) {
    const y = filmCurve(Math.pow(2, s))
    assert.ok(y > last && y <= FILM.top)
    last = y
  }
})

test('the film curve keeps deep blacks and rolls highlights off', () => {
  assert.ok(shown(0.02) > 6 && shown(0.02) < 20)
  assert.ok(shown(0.18) > 90 && shown(0.18) < 110)
  assert.ok(shown(0.6) - shown(0.06) > 130)
  assert.ok(shown(2) < 235 && shown(8) > shown(2) + 4)
})

test('flat views gain contrast within limits and contrasty views keep theirs', () => {
  assert.equal(contrastGain(2.2), 1)
  assert.equal(contrastGain(NaN), 1)
  assert.ok(contrastGain(1.4) > 1.1 && contrastGain(1.4) < RANGE.most)
  assert.equal(contrastGain(0), RANGE.most)
  assert.equal(contrastGain(0, 1), RANGE.mostInside)
  assert.equal(contrastPivot(-10, 1.5), RANGE.low)
  assert.equal(contrastPivot(3, -1), RANGE.high)
})

test('shadows lean steel blue, midtones stay nearly neutral and highlights turn warm', () => {
  for (const c of [CHROMA.balance, CHROMA.shadow, CHROMA.middle, CHROMA.light, CHROMA.far])
    assert.ok(Math.abs(luminance(c) - 1) < 1e-9)
  const cool = (c: readonly number[]): number => c[2] - c[0]
  assert.ok(cool(CHROMA.shadow) > 0.8)
  assert.ok(cool(CHROMA.middle) > 0 && cool(CHROMA.middle) < 0.2)
  assert.ok(cool(CHROMA.balance) > 0 && cool(CHROMA.balance) < 0.15)
  assert.ok(cool(CHROMA.light) < -0.08 && cool(CHROMA.light) > -0.25)
  assert.ok(cool(CHROMA.far) > 0 && cool(CHROMA.far) < 0.3)
})

test('natural colour survives outdoors and most of it indoors', () => {
  assert.ok(CHROMA.earth >= 0.45 && CHROMA.earth <= 0.5)
  assert.ok(CHROMA.sunlit > CHROMA.earth && CHROMA.sunlit <= 0.8)
  assert.ok(CHROMA.other >= 0.7 && CHROMA.other <= 0.8)
  assert.ok(CHROMA.earthInside >= 0.8 && CHROMA.otherInside >= 0.9)
  assert.ok(CHROMA.tintInside <= 0.3)
})

test('stopped time keeps its gentle cool cast', () => {
  assert.deepEqual(CHROMA.still, [0.68, 1, 1.24])
  assert.deepEqual(CHROMA.stillLight, [0.88, 1.01, 1.1])
})

test('fog stays blue grey whatever colour the sky has', () => {
  for (const sky of [hue([1, 0.7, 0.4]), hue([1, 1, 1]), hue([0.8, 0.9, 1.2])]) {
    const lit = balance({
      sunPower: 6,
      sunHue: hue([1, 0.66, 0.38]),
      skyHue: sky,
      skyGiven: 0.4,
      ambient: 0.3,
      skySeen: 0.6,
    })
    assert.ok(lit.sky[2] > lit.sky[1] && lit.sky[1] > lit.sky[0])
    assert.ok(lit.sun[0] / lit.sun[2] < 2)
  }
})
