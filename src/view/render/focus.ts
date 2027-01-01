import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, RGFormat, Vector3, ZeroFactor } from 'three'
import type { ShaderMaterial, Texture } from 'three'
import { VIEW } from './glsl.ts'
import { glf, makePass, makeTarget, mapSlot, slot } from './pass.ts'
import type { Screen, Slots } from './pass.ts'
import { LENS } from './tune.ts'

const COC = `
uniform vec3 focus;
float coc(float z) {
  float raw = 1.0 - focus.x / max(z, 0.05);
  float m = min(max(abs(raw) - ${glf(LENS.dead)}, 0.0) / ${glf(1 - LENS.dead)}, 1.0);
  return sign(raw) * m * focus.y;
}`

const PREPARE = `${VIEW}${COC}
uniform sampler2D source;
uniform float top;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 2;
  vec3 sum = vec3(0.0);
  float all = 0.0, nearest = 1e9;
  vec4 cs;
  vec3 col[4];
  for (int i = 0; i < 4; i++) {
    ivec2 p = min(base + ivec2(i & 1, i >> 1), ivec2(fullSize) - 1);
    col[i] = sane(texelFetch(source, p, 0).rgb, top);
    cs[i] = coc(depthAt(p));
    nearest = min(nearest, cs[i]);
  }
  float c0 = nearest < -0.5 ? nearest : (cs.x + cs.y + cs.z + cs.w) * 0.25;
  for (int i = 0; i < 4; i++) {
    float w = 1.0 / (1.0 + abs(cs[i] - c0));
    sum += col[i] * w;
    all += w;
  }
  gl_FragColor = vec4(sum / all, c0);
}`

const TILE = `
uniform sampler2D source;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 8;
  ivec2 end = textureSize(source, 0) - 1;
  vec2 most = vec2(0.0);
  for (int y = 0; y < 8; y++)
    for (int x = 0; x < 8; x++) {
      float c = texelFetch(source, min(base + ivec2(x, y), end), 0).a;
      most = max(most, vec2(-c, c));
    }
  gl_FragColor = vec4(most, 0.0, 1.0);
}`

const DILATE = `
uniform sampler2D source;
uniform vec3 focus;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 end = textureSize(source, 0) - 1;
  int r = int(min(ceil(focus.y / 8.0), 4.0));
  vec2 most = vec2(0.0);
  for (int y = -4; y <= 4; y++)
    for (int x = -4; x <= 4; x++) {
      if (abs(x) > r || abs(y) > r) continue;
      vec2 t = texelFetch(source, clamp(p + ivec2(x, y), ivec2(0), end), 0).rg;
      float gap = length(max(abs(vec2(x, y)) - 1.0, 0.0)) * 8.0;
      most = max(most, t * step(vec2(gap), t));
    }
  gl_FragColor = vec4(most, 0.0, 1.0);
}`

const TAPS = 40

const GATHER = `
uniform sampler2D source;
uniform sampler2D tiles;
const int TAPS = ${TAPS};
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 isize = textureSize(source, 0);
  vec2 size = vec2(isize);
  vec2 uv = (vec2(p) + 0.5) / size;
  vec4 me = texelFetch(source, p, 0);
  vec2 most = texelFetch(tiles, min(p / 8, textureSize(tiles, 0) - 1), 0).rg;
  bool ahead = me.a < -0.5;
  float own = abs(me.a);
  float radius = max(own, most.x);
  if (radius < 0.5) { gl_FragColor = vec4(0.0); return; }
  float spin = ign(gl_FragCoord.xy) * 6.2831853;
  float backR = ahead ? radius : max(me.a, 0.0);
  vec3 back = ahead ? me.rgb * 0.02 : me.rgb;
  float backW = ahead ? 0.02 : 1.0;
  vec3 front = vec3(0.0);
  float frontW = 0.0, behind = 0.0;
  float area = radius * radius;
  for (int i = 0; i < TAPS; i++) {
    float u = (float(i) + 0.5) / float(TAPS);
    float r = sqrt(u) * radius;
    float a = float(i) * 2.3999632 + spin;
    vec2 o = vec2(cos(a), sin(a)) * r;
    vec4 s = textureLod(source, uv + o / size, 0.0);
    float sc = s.a;
    if (sc < -0.25) {
      float fr = -sc;
      float w = clamp((fr - r) / max(1.0, fr * 0.15) + 0.5, 0.0, 1.0);
      float share = w * min(area / max(fr * fr, 1.0), 8.0);
      front += s.rgb * share;
      frontW += share;
    }
    if (ahead) {
      if (sc > me.a * 0.5) {
        back += s.rgb;
        backW += 1.0;
        behind += 1.0;
      }
    } else {
      float br = max(sc, 0.0);
      br = sc < me.a ? br : min(br, backR * 2.0);
      float w = clamp(min(br, backR + 1.0) - r + 0.5, 0.0, 1.0);
      back += s.rgb * w;
      backW += w;
    }
  }
  back /= backW;
  float nearA = clamp(frontW / float(TAPS), 0.0, 1.0);
  front = frontW > 1e-4 ? front / frontW : me.rgb;
  float farA = smoothstep(0.3, 1.5, own);
  if (ahead) {
    nearA = behind > 0.0 ? clamp(nearA * 1.1, 0.0, 1.0) : 1.0;
    nearA = mix(nearA, 1.0, smoothstep(0.75, 0.95, nearA)) * farA;
    farA *= smoothstep(0.0, 3.0, behind);
    if (behind <= 0.0) back = front;
  } else nearA = clamp(nearA * 1.1, 0.0, 1.0) * smoothstep(0.3, 1.5, most.x);
  gl_FragColor = vec4(back * farA * (1.0 - nearA) + front * nearA, farA + nearA * (1.0 - farA));
}`

const FILL = `
uniform sampler2D source;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 end = textureSize(source, 0) - 1;
  vec4 sum = vec4(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      float w = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
      sum += texelFetch(source, clamp(p + ivec2(x, y), ivec2(0), end), 0) * w;
    }
  gl_FragColor = sum / 16.0;
}`

const LAY = `${VIEW}${COC}
uniform sampler2D source;
uniform sampler2D prepared;
uniform sampler2D tiles;
void main() {
  ivec2 isize = textureSize(source, 0);
  vec2 size = vec2(isize);
  float own = coc(depthAt(ivec2(gl_FragCoord.xy)));
  vec2 h = gl_FragCoord.xy * 0.5 - 0.5;
  vec2 b = floor(h), f = h - b;
  float spill = texelFetch(tiles, min(ivec2(gl_FragCoord.xy) / 16, textureSize(tiles, 0) - 1), 0).r;
  vec4 sum = vec4(0.0);
  float all = 0.0;
  if (spill > 0.5) sum = textureLod(source, gl_FragCoord.xy * 0.5 / size, 0.0);
  else {
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1);
      ivec2 q = clamp(ivec2(b) + o, ivec2(0), isize - 1);
      vec2 k = mix(1.0 - f, f, vec2(o));
      float w = (k.x * k.y + 1e-3) / (0.1 + abs(texelFetch(prepared, q, 0).a - own));
      sum += texelFetch(source, q, 0) * w;
      all += w;
    }
    sum /= all;
    sum *= smoothstep(0.1, 0.6, own);
  }
  gl_FragColor = vec4(sane(sum.rgb, 60000.0), clamp(sum.a, 0.0, 1.0));
}`

function overlayBlend(m: ShaderMaterial): ShaderMaterial {
  m.blending = CustomBlending
  m.blendSrc = OneFactor
  m.blendDst = OneMinusSrcAlphaFactor
  m.blendSrcAlpha = ZeroFactor
  m.blendDstAlpha = OneFactor
  return m
}

interface Focus {
  lay: ShaderMaterial
  resize(width: number, height: number): void
  gather(focus: number, blur: number, top: number): void
}

export function makeFocus(screen: Screen, scene: Texture, view: Slots, layView: Slots): Focus {
  const prepared = makeTarget()
  const tiles = makeTarget({ format: RGFormat, crisp: true })
  const wide = makeTarget({ format: RGFormat, crisp: true })
  const gathered = makeTarget()
  const filled = makeTarget()
  const focus = slot(new Vector3(10, 0, 0))
  const top = slot(1000)
  const prepare = makePass(PREPARE, { ...view, focus, top, source: mapSlot(scene) })
  const tile = makePass(TILE, { source: mapSlot(prepared.texture) })
  const dilate = makePass(DILATE, { source: mapSlot(tiles.texture), focus })
  const gather = makePass(GATHER, { source: mapSlot(prepared.texture), tiles: mapSlot(wide.texture) })
  const fill = makePass(FILL, { source: mapSlot(gathered.texture) })
  const lay = overlayBlend(
    makePass(LAY, {
      ...layView,
      focus,
      source: mapSlot(filled.texture),
      prepared: mapSlot(prepared.texture),
      tiles: mapSlot(wide.texture),
    }),
  )
  let half = 270
  return {
    lay,
    resize(w, h) {
      const hw = Math.ceil(w / 2)
      half = Math.ceil(h / 2)
      for (const t of [prepared, gathered, filled]) t.setSize(hw, half)
      for (const t of [tiles, wide]) t.setSize(Math.ceil(hw / 8), Math.ceil(half / 8))
    },
    gather(at, blur, limit) {
      focus.value.set(at, blur * LENS.reach * half, 0)
      top.value = limit
      screen.draw(prepare, prepared)
      screen.draw(tile, tiles)
      screen.draw(dilate, wide)
      screen.draw(gather, gathered)
      screen.draw(fill, filled)
    },
  }
}
