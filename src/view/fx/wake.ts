import type { BufferGeometry } from 'three'
import { GRAB, LIGHT, STREAK } from './glsl.ts'
import { shape } from './pool.ts'

const BEND = `
vec4 bend(vec2 offset, float cover, vec3 add, float shade) {
  float l = clamp(dot(offset, vec2(40., 60.)), -1., 1.);
  vec4 o = vec4(add + (uSky + uAmb) * max(l, 0.) * .3 * cover, sat(shade + max(-l, 0.) * .2 * cover));
  if (uGrab.z > .5) {
    vec2 uv = gl_FragCoord.xy * uGrab.xy;
    vec3 seen = behind(uv + offset);
    o = vec4(seen * cover * (1. - shade) + add, cover);
  }
  return o;
}
uniform sampler2D tWisp, tWispLit;
vec3 wispAt(vec2 q, float f) {
  vec2 uv = vec2((mod(f, 16.) + clamp(q.x, .02, .98)) / 16., clamp(q.y, .02, .98) / 8.);
  float a = textureLod(tWisp, uv, 1.).r;
  vec2 l = textureLod(tWispLit, uv, 1.).rb;
  return vec3(a * a, l * l);
}
vec3 vaporLight(vec3 eye, vec3 n, float lit, float foe) {
  float fwd = min(phase(dot(-eye, uToSun), .6), 3.);
  vec3 c = uAmb * 1. + uSky * .2 + uSun * lit * (.2 + .3 * (dot(n, uToSun) * .5 + .5) + fwd * .2);
  return mix(c, vec3(luma(c)) * vec3(1.3, .55, .22) + vec3(1., .3, .07) * .4 * uGain, foe);
}
`

export const TRAIL_V = `
attribute vec4 iA, iB, iC, iD, iE;
varying vec4 vAt;
varying vec4 vHow;
varying vec4 vMore;
varying vec3 vPos, vSide;
void main() {
  float s = position.x;
  float len = iB.w;
  float slow = iC.x;
  float d = len * mix(s, s * s, slow);
  vec3 dir = iB.xyz;
  vec3 p = iA.xyz - dir * d;
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  vec3 eye = toEye / max(dist, 1e-4);
  vec3 side = safeNorm(cross(dir, eye) + vec3(0., 1e-5, 0.));
  float px = uPix * dist;
  float hotW = max(iC.z, px * 1.1);
  float age = d / max(iE.x, 50.) + iE.y;
  float vapW = max(iC.w * (.45 + .6 * sqrt(d / 5.) + iE.y * .5) * mix(.5, 1., smoothstep(1., 8., dist)), px * 2.5);
  float w = mix(hotW * 2.6, vapW, slow);
  vec3 world = p + side * position.y * w;
  vPos = world;
  vSide = side;
  vAt = vec4(d, position.y, s, iA.w - d);
  vHow = vec4(slow, iC.y, iD.x, iD.y);
  float close = mix(smoothstep(.4, 2.5, dist), smoothstep(.1, .5, dist), iE.z);
  vMore = vec4(iD.z, iD.w * mix(1., close, slow), age, abs(dot(dir, eye)));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}`

export const TRAIL_F =
  STREAK +
  LIGHT +
  GRAB +
  BEND +
  `
varying vec4 vAt;
varying vec4 vHow;
varying vec4 vMore;
varying vec3 vPos, vSide;
void main() {
  float d = vAt.x, y = vAt.y, s = vAt.z, along = vAt.w;
  float slow = vHow.x, foe = vHow.y, power = vHow.z, seed = vHow.w;
  float lit = vMore.x, fade = vMore.y, age = vMore.z;
  vec3 col = vec3(0.);
  float alpha = 0.;
  if (slow < .99) {
    float core = exp(-y * y * 30.);
    float halo = exp(-y * y * 4.) * (1. - smoothstep(.6, 1., abs(y)));
    float tailK = pow(max(1. - s, 0.), 1.8) * smoothstep(0., .04, s);
    vec3 hot = mix(vec3(1., .55, .22), vec3(1., .36, .12), foe);
    vec3 c = mix(hot, vec3(1., .85, .6), core * .6 * (1. - s)) * core * 5.5 + hot * halo * .15;
    col += c * tailK * power * (1. - slow) * uGain * fade;
  }
  if (slow > .01) {
    vec3 eye = normalize(cameraPosition - vPos);
    float u = along;
    float dist = length(cameraPosition - vPos);
    float lod = clamp(log2(dist * uPix * 230.), 0., 6.);
    vec4 n1 = textureLod(tNoise, vec2(u * .22, y * .18 + seed + age * .5), max(lod - 2., 0.));
    vec4 n2 = textureLod(tNoise, vec2(u * .9, y * .35 + seed * 3.), lod);
    float spread = sat(d / 7.);
    float yy = y + (n1.r - .5) * mix(.5, .8, foe) * (.2 + spread);
    float edge = (1. - smoothstep(.6, 1., abs(y)));
    float prof = exp(-yy * yy * 9.) * edge;
    float ends = smoothstep(0., .15, d) * (1. - smoothstep(.2, 1., s));
    float axial = (1. - smoothstep(.8, .97, vMore.w)) * smoothstep(.8, 3., dist);
    float twist = u * mix(5., 9., foe) + seed * 6. + n1.g * mix(2., 4., foe);
    float thin = 10. / max(1., fwidth(y) * 6.);
    vec2 screw = vec2(sin(twist), cos(twist)) * vec2(.3 + .16 * sat(d * .7), .35);
    float strands = (exp(-sq((yy - screw.x) * thin)) * (.65 + screw.y) + exp(-sq((yy + screw.x) * thin)) * (.65 - screw.y)) * (.5 + .5 * n2.g) * edge * (1. - spread * .7);
    float wisp = prof * (.55 + .45 * smoothstep(.3, .8, n2.r * .6 + n1.a * .6));
    float vapor = (wisp * mix(.5, .34, foe) + strands * mix(.3, .7, foe)) * ends * mix(1., .5, spread) * mix(1., smoothstep(0., 1., d + .2), foe);
    vec3 lightC = vaporLight(eye, vSide * y, lit, 0.);
    lightC = mix(vec3(luma(lightC)) * vec3(.94, 1., 1.07), lightC, sat(dot(-eye, uToSun) * 1.3 + .1));
    float k = vapor * slow * fade * mix(.35, .8, foe) * power;
    float cool = 1. - smoothstep(.12, 1.2, d);
    float core = exp(-sq(y / max(mix(.08, .15, cool), fwidth(y) * .6))) * smoothstep(0., .06, d);
    float afar = smoothstep(18., 30., dist) * (1. - smoothstep(.1, .8, s));
    vec3 add = lightC * k;
    add += (ember(cool * .8) * core + ember(cool * .45) * prof * .2 + vec3(1., .3, .07) * core * afar * .7) * foe * slow * fade * uGain;
    vec2 sd = (mat3(viewMatrix) * vSide).xy;
    sd /= max(length(sd), 1e-3);
    float lens = (-yy * 1.2 + (n2.g - .5) * 2.) * prof;
    vec2 off = sd * lens * .004 * ends * slow * fade * axial;
    float cover = sat(prof * 1.3) * ends * slow * fade * .5 * axial;
    float shade = k * mix(.2, .35, foe);
    vec4 b = bend(off, cover, add, shade);
    if (uGrab.z > .5) b.a = max(b.a, sat(shade));
    col += b.rgb;
    alpha = b.a;
  }
  finish(col, alpha);
}`

const CONE = 0
const SHOCKCARD = 2
const STRAND = 3
const PUFF = 30

export function wakeShape(strands: number, puffs: number, segs: number): BufferGeometry {
  const p: number[] = []
  const index: number[] = []
  const patch = (id: number, nu: number, nv: number): void => {
    const base = p.length / 3
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(i / nu, j / nv, id)
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = base + j * (nu + 1) + i
        index.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1)
      }
  }
  patch(CONE, 48, 10)
  patch(SHOCKCARD, 1, 1)
  for (let i = puffs - 1; i >= 0; i--) patch(PUFF + i, 1, 1)
  for (let i = 0; i < strands; i++) patch(STRAND + i, segs, 1)
  return shape(p, index)
}

export const WAKE_V = `
attribute vec4 iA, iB, iC, iD, iE;
varying vec4 vAt;
varying vec4 vHow;
varying vec3 vPos, vN, vRad;
varying vec4 vMore;
varying vec3 vDir;
void main() {
  float u = position.x, v = position.y, id = position.z;
  vec3 head = iA.xyz, dir = iB.xyz;
  float size = iA.w, len = iB.w;
  float flown = iC.x, spin = iC.y, seed = iC.w;
  vec3 t1 = across(dir), t2 = cross(dir, t1);
  vec3 p = head, n = dir, rad = t1;
  float d = 0., k = 1., extra = 0.;
  float caliber = size * .135;
  float mach = clamp(iE.x / 340., 1.2, 2.6);
  float slope = tan(asin(1. / mach));
  vMore = vec4(0., len, slope, size);
  if (id < .5) {
    float L = size * 2.6;
    d = (v * .8 + v * v * .2) * L;
    float a = u * 6.2832;
    rad = t1 * cos(a) + t2 * sin(a);
    float r = caliber * .15 + d * slope;
    p = head + dir * (size * .53 - d) + rad * r;
    n = normalize(rad + dir * slope);
  } else if (id < 2.5) {
    vec3 eye = normalize(cameraPosition - head);
    float axial = abs(dot(eye, dir));
    vec3 side = safeNorm(cross(dir, eye) + vec3(0., 1e-5, 0.));
    float L = size * 3.;
    float W = L * slope * 1.05;
    d = u * L - size * .1;
    rad = side;
    n = side;
    p = head + dir * (size * .53 - d) + side * (v * 2. - 1.) * W;
    k = (1. - smoothstep(.7, .93, axial)) * mix(.9, 1., iD.z);
    vMore.x = W;
  } else if (id < 9.5) {
    float i = id - 3.;
    vec3 h = hash3(i * 7.1 + seed * 13.);
    d = len * u * u;
    float grow = sqrt(d / size);
    float r = caliber * (.6 + .4 * h.x) + size * (.03 + .03 * h.y) * grow;
    float pitch = mix(1.0, 1.5, h.z) * 6.2832 / (size * 6.);
    float wind_ = pitch * 2. * size * 6. * (sqrt(1. + d / (size * 6.)) - 1.);
    float a = i * 2.39996 + h.x + wind_ + spin * .1;
    rad = t1 * cos(a) + t2 * sin(a);
    float q = (flown - d) * .3 + d * 3.;
    vec3 wob = (t1 * (sin(q * 2.1 + i * 3.) + .5 * sin(q * 5.3 + i)) + t2 * (cos(q * 1.7 + i * 2.) + .5 * sin(q * 4.1 + i * 5.))) * r * .3 * sat(d * 4.);
    vec3 c = head - dir * (d + size * .42) + rad * r + wob;
    vec3 toEye = cameraPosition - c;
    vec3 eye = normalize(toEye);
    vec3 tang = normalize(-dir + cross(dir, rad) * r * pitch / sqrt(1. + d / (size * 6.)));
    vec3 side = safeNorm(cross(tang, eye) + vec3(0., 1e-5, 0.));
    float w = size * (.013 + .012 * h.y) * (1. + grow * .3);
    w = max(w, uPix * length(toEye) * 1.1);
    p = c + side * (v * 2. - 1.) * w;
    n = side;
    extra = h.x;
    vMore.x = flown - d;
  } else {
    float i = id - 30.;
    float per = iE.w;
    float slot = floor(i / per);
    float j = i - slot * per;
    float gap = iE.y;
    float cellId = floor(flown / gap) - slot;
    vec3 hc = hash3(mod(cellId, 512.) * 1.37 + seed * 7.);
    vec3 h = hash3(mod(cellId, 512.) * 3.11 + j * 7.7 + seed * 5.);
    float isRing = step(.55 - iE.z, hc.z);
    float at = (cellId + mix(h.x, .2 + .6 * hc.x + (h.x - .5) * .5, isRing)) * gap;
    d = flown - at - size * .5;
    float open = max(d, 0.);
    float grow = sqrt(open / size);
    float helix = (at / (size * 5.)) * 6.2832 * 1.2 + mod(j, 3.) * 2.094;
    float a = mix(helix + (h.y - .5) * 1.2, (j + h.y) / per * 6.2832 + hc.y * 6., isRing);
    float R = mix(caliber * .8 + size * (.04 + .07 * h.z) * grow, size * (.2 + .5 * (1. - exp(-open / (size * 5.)))) * (.7 + .6 * hc.y) * (.85 + .3 * h.z), isRing);
    rad = t1 * cos(a) + t2 * sin(a);
    float tilt = (dot(rad, t1) * (hc.x - .5) + dot(rad, t2) * (hc.y - .5)) * R * 1.2 * isRing;
    vec3 c = head - dir * (d + size * .5 + tilt) + rad * R;
    vec3 toEye = cameraPosition - c;
    vec3 eye = normalize(toEye);
    vec3 flow = mix(normalize(dir - cross(dir, rad) * .6), cross(dir, rad), isRing);
    vec3 fp = flow - eye * dot(flow, eye);
    float stretch = length(fp);
    vec3 rt = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-4, 0., 0.));
    vec3 ax = safeNorm(mix(rt, fp / max(stretch, 1e-3), smoothstep(.05, .3, stretch)) + (h.zxy - .5) * .4);
    ax = safeNorm(ax - eye * dot(ax, eye));
    vec3 ay = cross(eye, ax) * (h.y > .5 ? 1. : -1.);
    float S = size * mix(.07 + .05 * grow, .08 + .04 * grow, isRing) * (.7 + .6 * h.x);
    vec2 q = vec2(u, v) * 2. - 1.;
    float lng = 1. + stretch * mix(2.2, 1.3, isRing);
    p = c + ax * q.x * S * lng + ay * q.y * S * .75;
    n = ax * q.x + ay * q.y;
    float count = iD.w;
    k = step(0., d) * step(gap, at) * smoothstep(size * .5, size * 3., d) * (1. - smoothstep(gap * count * .25, gap * count, d));
    float arc = .5 + .5 * sin(a * 2. + hc.x * 20.);
    k *= mix(.6, 1.1 * smoothstep(.05, .8, arc), isRing) * (.4 + .6 * h.y);
    extra = h.z;
    vMore.x = 9. + floor(h.x * 6.99);
  }
  vPos = p; vN = n; vRad = rad; vDir = dir;
  vAt = vec4(u, v, id, d);
  vHow = vec4(iC.z, iD.x, iD.y * k, seed + extra);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`

export const WAKE_F =
  LIGHT +
  GRAB +
  BEND +
  `
varying vec4 vAt;
varying vec4 vHow;
varying vec3 vPos, vN, vRad;
varying vec4 vMore;
varying vec3 vDir;
void main() {
  float u = vAt.x, v = vAt.y, id = floor(vAt.z + .5), d = vAt.w;
  float foe = vHow.x, lit = vHow.y, fade = vHow.z, seed = vHow.w;
  vec3 toEye = cameraPosition - vPos;
  float dist = length(toEye);
  vec3 eye = toEye / dist;
  fade *= uFocus > 0. ? smoothstep(.06, .25, dist) : mix(smoothstep(.3, 1.5, dist), smoothstep(.1, .35, dist), uSlow);
  if (fade < .003) discard;
  vec3 n = safeNorm(vN);
  vec3 lightC = vaporLight(eye, vRad, lit, id < 2.5 ? 0. : foe * (1. - smoothstep(.15, 1.2, d)));
  vec3 warm = vec3(1., .45, .15) * uGain;
  vec2 sn = (mat3(viewMatrix) * n).xy;
  float scale = clamp(.35 / dist, .2, 1.3);
  float size = vMore.w;
  vec4 o = vec4(0.);
  if (id < .5) {
    float facing = abs(dot(n, eye));
    float graze = pow(max(1. - facing, 0.), 4.);
    float axial = smoothstep(.6, .95, abs(dot(eye, vDir)));
    float a = u * 6.2832;
    vec2 ring = vec2(cos(a), sin(a));
    float nz = texture(tNoise, ring * .3 + vec2(v * .6 - mod(uNow * 4., 64.), seed)).r;
    float body = pow(1. - v, 2.2) * smoothstep(0., .05, v);
    float fv = (v - .3 - (nz - .5) * .12) * 12.;
    float front = exp(-fv * fv) * axial * smoothstep(.3, .7, nz + .1);
    float k = (body * (.5 + nz) + front * .6) * fade;
    float free_ = mix(smoothstep(size * 1.2, size * 1.9, d), 1., axial);
    vec2 off = sn * (.004 + .01 * graze + .012 * fv * exp(-fv * fv) * axial) * k * scale * free_;
    vec3 add = lightC * (graze * .1 + front * .07) * k;
    o = bend(off, sat(k * 1.5) * .8 * free_, add, front * .05 * fade);
  } else if (id < 2.5) {
    float slope = vMore.z;
    float W = vMore.x;
    float y = (v * 2. - 1.) * W;
    float ay = abs(y) / size;
    float q = max(d / size, 0.);
    float x = q / 3.;
    float nz = textureLod(tNoise, vec2(d * 5. - mod(uNow * 20., 64.), y * 5. + seed), 1.).r;
    float line = max(.0035 + x * .012, uPix * dist / size * 1.05);
    float q2 = max(q - 1.02, 0.), q3 = max(q - .56, 0.);
    float e1 = (ay - slope * sqrt(q * q + .05 * q) - (nz - .5) * .02 * x) / line;
    float e2 = (ay - .09 - slope * .96 * q2) / (line * 1.25);
    float e3 = (ay - .13 - slope * 1.04 * q3) / line;
    float f1 = pow(max(1. - x, 0.), 2.6) * step(0., d);
    float f2 = pow(max(1. - q2 / 1.9, 0.), 1.8) * smoothstep(0., .08, q2) * .6;
    float f3 = pow(max(1. - q3 / 1.1, 0.), 2.) * smoothstep(0., .06, q3) * .22;
    float crest = exp(-sq(e1)) * f1 + exp(-sq(e2)) * f2 + exp(-sq(e3)) * f3;
    float trough = exp(-sq((e1 + 2.1) / 1.3)) * f1 + exp(-sq((e2 + 2.1) / 1.3)) * f2;
    float clear_ = smoothstep(.16, .26, ay);
    vec2 off = sn * sign(y) * (crest - trough * .6) * .0055 * scale * fade * clear_;
    vec3 air_ = lightC * .35 + uSky * .6;
    vec3 add = mix(air_, vec3(luma(air_)) * vec3(.93, 1., 1.06), .7) * crest * .13 * (.4 + .9 * nz) * fade;
    o = bend(off, sat(crest + trough) * .9 * fade * clear_, add, trough * .2 * fade);
  } else if (id < 9.5) {
    float y = v * 2. - 1.;
    float s = sat(d / max(vMore.y, 1e-3));
    float along = d / size * .07 + mod(uNow * 12., 64.);
    vec4 nz = textureLod(tNoise, vec2(along + seed * 3., y * .1 + seed), 1.);
    vec4 fine = textureLod(tNoise, vec2(along * 2.3, y * .25 + seed * 5. + nz.r * .4), 1.);
    float yy = y + (nz.g - .5) * .6;
    float edge = (1. - smoothstep(.3, 1., abs(y)));
    float prof = exp(-yy * yy * 3.5) * edge;
    float lod = clamp(log2(max(fwidth(yy) * 120., 1.)), 0., 5.);
    float fil = textureLod(tNoise, vec2(along * .6 + seed, yy * .45 + nz.g * .8), lod + 1.).g;
    float fil2 = textureLod(tNoise, vec2(along * 1.3 + seed * 2., yy * .8 + fine.r * .6), lod + 1.).r;
    float threads = smoothstep(.38, .75, fil * .55 + fil2 * .55);
    float broken = smoothstep(.4 + s * .2, .8 + s * .15, nz.r * .7 + fine.g * .45);
    float k = prof * (.45 + .55 * broken) * (.5 + .6 * threads) * smoothstep(0., size * 1.5, d) * pow(1. - s, 2.5) * fade;
    vec2 off = sn * yy * .01 * k * scale;
    vec3 add = mix(lightC, vec3(luma(lightC)), .6) * k * .1 + warm * foe * k * exp(-d * d * 3.) * .5;
    o = bend(off, sat(k * 1.5) * .3, add, k * .03);
  } else {
    vec2 warp = textureLod(tNoise, vec2(u, v) * .5 + seed * 7., 1.).rg - .5;
    vec3 ws = wispAt(vec2(u, v) + warp * .12, floor(vMore.x + .5));
    vec2 e = abs(vec2(u, v) * 2. - 1.);
    float k = ws.x * fade * (1. - smoothstep(.7, 1., max(e.x, e.y)));
    if (k < .004) discard;
    float shadeK = .5 + .9 * ws.z * (.6 + .4 * sat(dot(vRad, uToSun) + .5)) + .3 * ws.y;
    vec3 add = lightC * shadeK * k * .07 + warm * foe * k * exp(-d * d * 3.) * .2;
    o = vec4(add, k * .03);
  }
  finish(o.rgb, o.a);
}`
