import { Matrix4 } from 'three'
import type { ShaderMaterial, Texture } from 'three'
import type { ViewSlots } from './air.ts'
import { VIEW } from './glsl.ts'
import { glf, makePass, makeTarget, mapSlot, slot } from './pass.ts'
import type { MapSlot, Screen, Slot } from './pass.ts'

const STEADY = { keep: 0.88, from: 2, full: 4, faint: 0.04, strong: 0.14, slack: 0.12 }

const GATHER = `${VIEW}
uniform sampler2D townMap;
uniform sampler2D past;
uniform sampler2D eyeMap;
uniform float stops;
uniform float keep;
uniform mat4 eyeWorld;
uniform mat4 pastView;
float gain;
vec3 squash(vec3 c) { c *= gain; return c / (1.0 + luma(c)); }
vec3 unsquash(vec3 c) { return c / (max(1.0 - luma(c), 1e-3) * gain); }
vec3 before(vec2 uv) {
  vec2 at = uv * fullSize, mid = floor(at - 0.5) + 0.5, f = at - mid;
  vec2 a = f * (-0.5 + f * (1.0 - 0.5 * f)), d = f * f * (-0.5 + 0.5 * f);
  vec2 b = 1.0 + f * f * (-2.5 + 1.5 * f), c = f * (0.5 + f * (2.0 - 1.5 * f)), m = b + c;
  vec2 u0 = (mid - 1.0) / fullSize, u1 = (mid + c / m) / fullSize, u2 = (mid + 2.0) / fullSize;
  vec4 sum = vec4(squash(textureLod(past, vec2(u1.x, u0.y), 0.0).rgb), 1.0) * m.x * a.y;
  sum += vec4(squash(textureLod(past, vec2(u0.x, u1.y), 0.0).rgb), 1.0) * a.x * m.y;
  sum += vec4(squash(textureLod(past, u1, 0.0).rgb), 1.0) * m.x * m.y;
  sum += vec4(squash(textureLod(past, vec2(u2.x, u1.y), 0.0).rgb), 1.0) * d.x * m.y;
  sum += vec4(squash(textureLod(past, vec2(u1.x, u2.y), 0.0).rgb), 1.0) * m.x * d.y;
  return sum.rgb / sum.a;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), end = ivec2(fullSize) - 1;
  vec4 me = texelFetch(townMap, p, 0);
  gain = textureLod(eyeMap, vec2(0.5), 0.0).g * stops;
  if (endless(gain) || gain <= 0.0) gain = 1.0;
  me.rgb = sane(me.rgb, 60000.0);
  vec3 own = squash(me.rgb), lo = own, hi = own;
  float near = depthAt(p), town = me.a;
  for (int i = 0; i < 9; i++) {
    if (i == 4) continue;
    ivec2 o = ivec2(i % 3 - 1, i / 3 - 1);
    vec4 t = texelFetch(townMap, clamp(p + o, ivec2(0), end), 0);
    vec3 c = squash(sane(t.rgb, 60000.0));
    town = min(town, t.a);
    lo = min(lo, c);
    hi = max(hi, c);
    if (o.x * o.y == 0) near = min(near, depthAt(p + o));
  }
  if (town < 0.0) { gl_FragColor = vec4(me.rgb, 0.0); return; }
  gl_FragColor = vec4(me.rgb, -near);
  float hold = keep * smoothstep(${glf(STEADY.from)}, ${glf(STEADY.full)}, near);
  if (hold <= 0.0) return;
  vec4 c = pastView * (eyeWorld * vec4(viewRay(vUv) * near, 1.0));
  vec2 q = c.xy / max(c.w, 1e-4) * 0.5 + 0.5;
  if (c.w <= 0.0 || any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return;
  float was = abs(texelFetch(past, ivec2(q * fullSize), 0).a);
  if (was == 0.0 || abs(was - c.w) > 0.1 * c.w) return;
  vec3 held = clamp(before(q), max(lo - ${glf(STEADY.slack)}, 0.0), min(hi + ${glf(STEADY.slack)}, 0.999));
  float strong = max(luma(hi - lo), abs(luma(held - own)));
  hold *= smoothstep(${glf(STEADY.faint)}, ${glf(STEADY.strong)}, strong);
  if (hold > 0.02) gl_FragColor = vec4(unsquash(mix(own, held, hold)), near);
}`

const LAY = `
uniform sampler2D steady;
void main() {
  vec4 c = texelFetch(steady, ivec2(gl_FragCoord.xy), 0);
  if (c.a <= 0.0) discard;
  gl_FragColor = vec4(c.rgb, 1.0);
}`

interface Seen {
  eye: Matrix4
  viewProj: Matrix4
  cut: boolean
}

interface Steady {
  lay: ShaderMaterial
  resize(width: number, height: number): void
  rest(): void
  gather(seen: Seen): void
}

export function makeSteady(
  screen: Screen,
  town: Texture,
  view: ViewSlots,
  eyeMap: MapSlot,
  stops: Slot<number>,
): Steady {
  const kept = [makeTarget(), makeTarget()]
  const past = mapSlot(kept[0].texture)
  const steady = mapSlot(kept[1].texture)
  const keep = slot(0)
  const eyeWorld = slot(new Matrix4())
  const pastView = slot(new Matrix4())
  const gather = makePass(GATHER, {
    ...view,
    townMap: mapSlot(town),
    past,
    eyeMap,
    stops,
    keep,
    eyeWorld,
    pastView,
  })
  const lay = makePass(LAY, { steady })
  let now = 0
  let fresh = true
  return {
    lay,
    resize(width, height) {
      for (const t of kept) t.setSize(width, height)
      fresh = true
    },
    rest() {
      fresh = true
    },
    gather({ eye, viewProj, cut }) {
      past.value = kept[now].texture
      now = 1 - now
      steady.value = kept[now].texture
      eyeWorld.value.copy(eye)
      keep.value = fresh || cut ? 0 : STEADY.keep
      screen.draw(gather, kept[now])
      pastView.value.copy(viewProj)
      fresh = false
    },
  }
}
