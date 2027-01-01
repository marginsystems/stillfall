import { LinearMipmapLinearFilter, Vector2, Vector4 } from 'three'
import type { Texture, WebGLRenderTarget } from 'three'
import { RANGE } from './film.ts'
import { glf, makePass, makeTarget, mapSlot, slot } from './pass.ts'
import type { MapSlot, Screen, Slot } from './pass.ts'
import { adaptRate, EYE } from './tune.ts'

const LEVELS = 6

const METER = `
uniform sampler2D source;
uniform float anchor;
uniform vec2 spread;
float stops(vec2 o) {
  float l = luma(sane(textureLod(source, vUv + o * spread, 0.0).rgb, 60000.0));
  return clamp(log2(max(l, 1e-6)), anchor - 12.0, anchor + 10.0);
}
void main() {
  vec2 p = vUv - 0.5;
  float w = 0.15 + exp(-dot(p, p) * 7.0);
  w *= mix(1.0, 0.3, smoothstep(0.5, 0.65, vUv.x) * (1.0 - smoothstep(0.25, 0.45, vUv.y)));
  float l = (stops(vec2(-1.0, -1.0)) + stops(vec2(1.0, -1.0)) + stops(vec2(-1.0, 1.0)) + stops(vec2(1.0, 1.0))) * 0.25;
  float q = clamp(l - anchor, ${glf(RANGE.floor)}, ${glf(RANGE.ceiling)});
  gl_FragColor = vec4((l - anchor) * w, w, q * w, q * q * w);
}`

const ADAPT = `
uniform sampler2D meter;
uniform sampler2D past;
uniform vec4 pace;
void main() {
  vec4 m = textureLod(meter, vec2(0.5), 6.0);
  vec3 mean = m.rba / max(m.g, 1e-4);
  float now = mean.x;
  if (endless(now)) now = 0.0;
  float wide = sqrt(max(mean.z - mean.y * mean.y, 0.0));
  if (endless(wide)) wide = ${glf(RANGE.spread)};
  vec4 held = textureLod(past, vec2(0.5), 0.0);
  float was = held.r;
  float k = now > was ? pace.x : pace.y;
  if (endless(was) || endless(held.b) || pace.z > 0.5) { was = now; held.b = wide; k = 1.0; }
  float seen = mix(was, now, k);
  float gap = -seen;
  float excess = sign(gap) * max(abs(gap) - ${glf(EYE.rescue)}, 0.0);
  float stops = clamp((gap - excess) * ${glf(EYE.share)}, ${glf(EYE.darker)}, ${glf(EYE.brighter)}) + excess;
  float pivot = clamp(seen + stops + ${glf(Math.log2(EYE.key))}, ${glf(RANGE.low)}, ${glf(RANGE.high)});
  gl_FragColor = vec4(seen, exp2(stops) * pace.w, mix(held.b, wide, k), pivot);
}`

const DOWN = `
uniform sampler2D source;
uniform sampler2D eyeMap;
uniform vec2 texel;
uniform float gain;
vec3 tap(vec2 o) { return textureLod(source, vUv + o * texel, 0.0).rgb; }
#ifdef FIRST
vec3 clean(vec2 o, float e) {
  vec3 c = sane(tap(o), 60000.0) * e;
  float m = max(c.r, max(c.g, c.b));
  return m > 12.0 ? c * ((12.0 + 12.0 * (1.0 - exp(-(m - 12.0) / 12.0))) / m) : c;
}
float karis(vec3 c) { return 1.0 / (1.0 + luma(c) * 0.5); }
#endif
void main() {
#ifdef FIRST
  float e = textureLod(eyeMap, vec2(0.5), 0.0).g * gain;
  vec3 a = clean(vec2(-2, 2), e), b = clean(vec2(0, 2), e), c = clean(vec2(2, 2), e);
  vec3 d = clean(vec2(-2, 0), e), m0 = clean(vec2(0), e), f = clean(vec2(2, 0), e);
  vec3 g = clean(vec2(-2, -2), e), h = clean(vec2(0, -2), e), i = clean(vec2(2, -2), e);
  vec3 g0 = (clean(vec2(-1, 1), e) + clean(vec2(1, 1), e) + clean(vec2(-1, -1), e) + clean(vec2(1, -1), e)) * 0.25;
#else
  vec3 a = tap(vec2(-2, 2)), b = tap(vec2(0, 2)), c = tap(vec2(2, 2));
  vec3 d = tap(vec2(-2, 0)), m0 = tap(vec2(0)), f = tap(vec2(2, 0));
  vec3 g = tap(vec2(-2, -2)), h = tap(vec2(0, -2)), i = tap(vec2(2, -2));
  vec3 g0 = (tap(vec2(-1, 1)) + tap(vec2(1, 1)) + tap(vec2(-1, -1)) + tap(vec2(1, -1))) * 0.25;
#endif
  vec3 g1 = (a + b + d + m0) * 0.25, g2 = (b + c + m0 + f) * 0.25;
  vec3 g3 = (d + m0 + g + h) * 0.25, g4 = (m0 + f + h + i) * 0.25;
#ifdef FIRST
  float w0 = 0.5 * karis(g0), w1 = 0.125 * karis(g1), w2 = 0.125 * karis(g2), w3 = 0.125 * karis(g3), w4 = 0.125 * karis(g4);
  vec3 o = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
  float l = max(o.r, max(o.g, o.b));
  float soft = clamp(l - 0.6, 0.0, 1.2);
  soft = soft * soft / 2.4;
  float hot = max(soft, l - 1.2) / max(l, 1e-4);
  o *= 0.1 + 0.65 * hot * 2.0;
#else
  vec3 o = g0 * 0.5 + (g1 + g2 + g3 + g4) * 0.125;
#endif
  gl_FragColor = vec4(o, 1.0);
}`

const UP = `
uniform sampler2D source;
uniform sampler2D under;
uniform vec2 texel;
vec3 tap(vec2 o) { return textureLod(source, vUv + o * texel, 0.0).rgb; }
void main() {
  vec3 c = tap(vec2(0)) * 4.0;
  c += (tap(vec2(1, 0)) + tap(vec2(-1, 0)) + tap(vec2(0, 1)) + tap(vec2(0, -1))) * 2.0;
  c += tap(vec2(1, 1)) + tap(vec2(-1, 1)) + tap(vec2(1, -1)) + tap(vec2(-1, -1));
  gl_FragColor = vec4(mix(textureLod(under, vUv, 0.0).rgb, c / 16.0, 0.68), 1.0);
}`

interface Glow {
  eye: MapSlot
  bloom: Texture
  gain: Slot<number>
  anchor: Slot<number>
  resize(width: number, height: number): void
  snap(): void
  measure(real: number): void
  spread(): void
  state(): WebGLRenderTarget
}

export function makeGlow(screen: Screen, scene: Texture): Glow {
  const meter = makeTarget({ width: 64, height: 64, mips: LinearMipmapLinearFilter })
  const eyes = [makeTarget({ width: 1, height: 1, crisp: true }), makeTarget({ width: 1, height: 1, crisp: true })]
  const downs = Array.from({ length: LEVELS }, () => makeTarget())
  const ups = Array.from({ length: LEVELS - 1 }, () => makeTarget())
  const source = mapSlot(scene)
  const anchor = slot(-2.5)
  const spread = slot(new Vector2())
  const measure = makePass(METER, { source, anchor, spread })
  const past = mapSlot()
  const pace = slot(new Vector4())
  const adapt = makePass(ADAPT, { meter: mapSlot(meter.texture), past, pace })
  const eye = mapSlot(eyes[0].texture)
  const gain = slot(1)
  const from = mapSlot()
  const texel = slot(new Vector2())
  const under = mapSlot()
  const first = makePass(DOWN, { source, eyeMap: eye, texel, gain }, { FIRST: 1 })
  const down = makePass(DOWN, { source: from, texel })
  const up = makePass(UP, { source: from, under, texel })
  let now = 0
  let fresh = EYE.settle

  const feed = (t: WebGLRenderTarget): void => {
    from.value = t.texture
    texel.value.set(1 / t.width, 1 / t.height)
  }

  return {
    eye,
    bloom: ups[0].texture,
    gain,
    anchor,
    resize(w, h) {
      spread.value.set(0.25 / 64, 0.25 / 64)
      const base = Math.max(1, h / 1080) * 2
      downs.forEach((t, i) => t.setSize(Math.max(1, Math.floor(w / base) >> i), Math.max(1, Math.floor(h / base) >> i)))
      ups.forEach((t, i) => t.setSize(downs[i].width, downs[i].height))
    },
    snap() {
      fresh = EYE.settle
    },
    measure(real) {
      if (fresh <= 0 && real <= 0) return
      screen.draw(measure, meter)
      past.value = eyes[now].texture
      pace.value.set(
        adaptRate(real, true),
        adaptRate(real, false),
        fresh > 0 ? 1 : 0,
        EYE.key / Math.pow(2, anchor.value),
      )
      now = 1 - now
      screen.draw(adapt, eyes[now])
      eye.value = eyes[now].texture
      if (fresh > 0) fresh--
    },
    spread() {
      texel.value.set(0.5 / downs[0].width, 0.5 / downs[0].height)
      screen.draw(first, downs[0])
      for (let i = 1; i < LEVELS; i++) {
        feed(downs[i - 1])
        screen.draw(down, downs[i])
      }
      let last = downs[LEVELS - 1]
      for (let i = LEVELS - 2; i >= 0; i--) {
        feed(last)
        under.value = downs[i].texture
        screen.draw(up, ups[i])
        last = ups[i]
      }
    },
    state: () => eyes[now],
  }
}
