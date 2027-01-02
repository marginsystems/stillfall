import { InstancedBufferAttribute, Vector2, Vector4 } from 'three'
import type { Group } from 'three'
import { COVER, DROP, GRAB, LIGHT } from './glsl.ts'
import type { Air } from './light.ts'
import { instanced, overlay, quad } from './pool.ts'
import type { FxMesh } from './pool.ts'
import { clamp, Dice } from './util.ts'

export const TUNNELS = 8
const NEAR = 1100
const MID = 4800
const FAR = 4200
const SHELL = 2400
const CROWNS = 500
const MOTES = 700
const FRONT = 34
const RESUME = 0.5
const QUICK = 0.2
const HELD = 0.84

const lag = (t: number): number => (HELD / (QUICK * 2)) * Math.min(t, QUICK) ** 2 + HELD * Math.max(t - QUICK, 0)

const VERT =
  COVER +
  LIGHT +
  `
attribute vec4 iSeed;
uniform float uFall;
uniform vec4 uTunA[${TUNNELS}];
uniform vec4 uTunB[${TUNNELS}];
uniform vec4 uTunC[${TUNNELS}];
uniform int uTunnels;
uniform vec4 uHalt, uHold, uGust;
uniform vec2 uBlow;
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun, vEye, vExtra;

float lag(float t) { float q = clamp(t, 0., ${QUICK.toFixed(2)}); return ${(HELD / (QUICK * 2)).toFixed(3)} * q * q + ${HELD.toFixed(2)} * max(t - ${QUICK.toFixed(2)}, 0.); }

void main() {
  vQ = position.xy; vLook = vec4(0.); vSun = vEye = vExtra = vec3(0.);
  float id = float(gl_InstanceID);
  vec3 h = hash3(id * .731 + 3.1);
  vec3 h2 = hash3(id * 1.137 + 91.7);
  float kind = iSeed.w;
  float speed = mix(6.5, 9.5, h.x);
  vec3 vel = vec3(uWind.x * 1.4 + (h2.y - .5) * .5, -speed, uWind.z * 1.4 + (h2.z - .5) * .5);
  float alpha = 1., held = uSlow, pulse = 0.;
  float r = mix(.0011, .0026, h.x * h.x);
  float glint = mix(.45, 3., pow(h.y, 5.)) * (.65 + .35 * sin(uFall * 9. + h.z * 80.));
  vec3 p;
  float pushed = 0.;
  if (kind > 2.5) {
    if (uTunnels == 0) { gl_Position = GONE; return; }
    int k = gl_InstanceID % max(uTunnels, 3);
    if (k >= uTunnels) { gl_Position = GONE; return; }
    vec4 A = uTunA[k], B = uTunB[k], C = uTunC[k];
    vec3 axis = B.xyz - A.xyz;
    float len = length(axis);
    vec3 d = axis / max(len, 1e-3);
    float span = 8.;
    float mid_ = max(C.w - 1.5, 3.);
    float along = mid_ - 4. + mod(iSeed.x * span + C.y - (mid_ - 4.), span);
    if (along < 0. || along > len) { gl_Position = GONE; return; }
    float window_ = 1. - smoothstep(2.5, 4., abs(along - mid_));
    vec3 t1 = across(d), t2 = cross(d, t1);
    float ang = iSeed.y * 6.2832 + along * 2.2;
    vec3 rad = t1 * cos(ang) + t2 * sin(ang);
    float age = along / max(C.x, 50.) + C.z;
    float open = 1. - exp(-age * 900. - along * 1.5);
    float grow = 1. + min(age, .4) * 2.;
    float rr = A.w * grow * mix(.2, .9 + .45 * iSeed.z * iSeed.z, open);
    p = B.xyz - d * along + rad * rr + d * (h.z - .5) * .05;
    p.y -= 4.9 * age * age;
    r = mix(.0013, .0034, h.x * h.x) * mix(1., .7, step(.001, uFocus));
    alpha = B.w * smoothstep(0., .05, along) * window_ * uSlow * (1. - smoothstep(10., 25., along));
    alpha *= step(.5, h2.y) * (.4 + .5 * h2.z);
    vel = rad * 2. + d * 2.;
    glint = mix(.6, 1.8, h.y * h.y);
    pushed = 1.;
  } else {
    vec3 box = kind < .5 ? vec3(4., 3., 4.) : kind < 1.5 ? vec3(13., 9., 13.) : vec3(44., 22., 44.);
    float lead = kind < .5 ? .3 : .32;
    vec3 fwd = -vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
    vec3 mid = cameraPosition + fwd * box.x * lead;
    vec3 moved = iSeed.xyz * box + vel * uFall;
    if (uHold.x > .5) {
      vec2 spot = mid.xz + mod(moved.xz - mid.xz + box.xz * .5, box.xz) - box.xz * .5;
      float arrive = min(.7, .02 + distance(spot, uHalt.xz) / ${FRONT.toFixed(1)});
      float since = uHalt.w - arrive;
      float own = lag(since < 0. ? uHalt.w : arrive + .07 * (1. - exp(-since / .07)));
      moved += vel * mix(own, uHold.z, uHold.y);
      held *= mix(smoothstep(0., .2, since), 1., uHold.y);
      pulse = exp(-sq((since - .05) / .055)) * (1. - uHold.y);
    }
    moved.x += sin(uFall * .7 + iSeed.z * 40.) * .05;
    vec3 rel = mod(moved - mid + box * .5, box) - box * .5;
    p = mid + rel;
    vec3 e = abs(rel) / (box * .5);
    alpha = 1. - smoothstep(.7, 1., max(e.x, max(e.y, e.z)));
    if (kind < .5) alpha *= held;
    else alpha *= mix(1., smoothstep(.2, .3, h2.z), held);
    if (kind > 1.5) { r *= 1.3; alpha *= .5; }
    for (int i = 0; i < ${TUNNELS}; i++) {
      if (i >= uTunnels) break;
      vec4 A = uTunA[i], B = uTunB[i], C = uTunC[i];
      vec3 ab = B.xyz - A.xyz;
      float l2 = max(dot(ab, ab), 1e-4);
      float t = dot(p - A.xyz, ab) / l2;
      if (t < 0. || t > 1.) continue;
      vec3 off = p - (A.xyz + ab * t);
      float dist = length(off);
      float back = (1. - t) * sqrt(l2);
      float R = A.w * (1. + min(back / max(C.x, 50.) + C.z, .4) * 2.);
      if (dist > R * 2.2) continue;
      float open = (1. - exp(-back * 5.)) * B.w;
      vec3 n = dist > 1e-4 ? off / dist : across(ab);
      float to = sqrt(dist * dist + R * R * 1.1 * (1. - smoothstep(R * .6, R * 2.2, dist)) + R * R * .25);
      to = max(to, R * (.85 + .3 * h.z));
      p += n * (to - dist) * open;
      pushed = max(pushed, open * (1. - smoothstep(R, R * 2., dist)));
    }
  }
  if (kind < 2.5) {
    r *= mix(1., 2., held);
    if (uBlow.x > .001) {
      vec3 out_ = p - uGust.xyz;
      float far_ = length(out_);
      p += out_ / max(far_, .05) * uBlow.x * smoothstep(0., uBlow.y * .25, uGust.w - far_) * exp(-far_ / uBlow.y);
    }
  }
  vec4 c = coverAt(p.xz);
  if (p.y < c.r) { gl_Position = GONE; return; }
  vec4 mv = viewMatrix * vec4(p, 1.);
  float depth = -mv.z;
  if (depth < .06 || alpha < .01) { gl_Position = GONE; return; }
  float px = uPix * depth;
  float blur = 0.;
  if (uFocus > 0.) {
    blur = sat((depth - uFocus) / max(depth, .2) - .5) * .6 + sat((uFocus - depth) / uFocus) ;
    if (kind > 2.5) alpha *= step(.6, h2.x) * .8;
    else alpha *= step(.4, h2.y) * (kind < .5 ? .6 : .7);
  }
  if (uHush > 0. && uFocus <= 0.) {
    float hush = smoothstep(0., .25, uHush);
    alpha *= mix(1., kind > 2.5 ? .15 : step(.55, h2.y) * .4, hush);
  }
  blur = max(blur, (1. - smoothstep(.12, .4, depth)) * .7) * held;
  r = min(r, depth * mix(.0065, .02, held));
  float rr = r * (1. + blur * 1.5);
  float w = max(rr, px * mix(.75, 1.05, held));
  float cover = min(1., (rr * rr) / (w * w) * 2. + .3);
  vec3 v = (viewMatrix * vec4(vel, 0.)).xyz;
  float shut = mix(.03, 1., (1. - held) * (1. - held)) * (1. + pulse * 1.5 + uHold.w * 1.2);
  float open = .018 * shut * mix(.6, 1.25, h.z) * (kind > 2.5 ? 0. : 1.) * (1. - smoothstep(.6, .95, held));
  vec2 way = v.xy * open * clamp(uPix / .0008, .25, 1.);
  float len = length(way);
  vec2 dir = len > 1e-5 ? way / len : vec2(0., -1.);
  float streak = sat(len / (w * 6.) - .3);
  float half_ = w + len * .5;
  vec2 side = vec2(-dir.y, dir.x);
  vec2 off = side * position.x * w + dir * position.y * half_;
  mv.xy += off;
  float nearFade = smoothstep(mix(.6, .16, held), mix(2., .5, held), depth);
  float lit = sunAt(p, c);
  vSun = uSun * lit;
  vEye = normalize(cameraPosition - p);
  vExtra = tame(flashes(p), .5, 2.) + vec3(.3, .72, 1.) * pulse * 1.3 * uGain;
  float energy = mix(min(1., r / w * 1.3 + .3) * (.35 + .75 * h2.x * h2.x), cover, held) / (1. + blur * 2.5) * (1. + pulse * 1.5);
  vLook = vec4(alpha * nearFade * energy, streak, smoothstep(1.3, 3., rr / px) * (1. - blur * .6), glint * (1. + pushed * .4));
  vQ = vec2(position.x, -position.y);
  if (streak < .5) {
    mv.xy -= off;
    mv.xy += position.xy * w * vec2(1.04, .96 + len / w * .5);
    vQ = position.xy;
  }
  gl_Position = projectionMatrix * mv;
}`

const FRAG =
  LIGHT +
  DROP +
  GRAB +
  `
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun, vEye, vExtra;
void main() {
  float a = vLook.x, streak = vLook.y, sharp = vLook.z, glint = vLook.w;
  vec3 eye = normalize(vEye);
  if (streak > .5) {
    float x = vQ.x, y = vQ.y * .5 + .5;
    float body = exp(-x * x * 3.) * max(sin(3.1416 * pow(sat(y), .7)), 0.);
    float back = dot(-eye, uToSun);
    float fwd = min(phase(back, .72), 8.);
    vec3 c = (uAmb * .6 + uSky * .4) * .45 + vSun * (fwd * .18 + .02) * (.35 + .55 * glint) + vExtra * .4;
    float k = body * a;
    finish(c * k * .38, k * .05);
    return;
  }
  float r = length(vQ);
  float aa = max(fwidth(r), .02);
  if (r > 1.) discard;
  float mask = (1. - smoothstep(1. - max(aa * 1.5, mix(.9, .14, sharp)), 1., r));
  vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
  vec3 up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vec4 d = droplet(vQ, right, up, eye, vSun, uAmb, sharp, glint);
  vec3 c = d.rgb + vExtra * .6;
  float cover = d.a;
  if (uGrab.z > .5 && sharp > .05) {
    vec2 uv = gl_FragCoord.xy * uGrab.xy;
    vec2 wide = -vQ * (1. + .9 * r * r) * vec2(.15, .26);
    vec2 step_ = vec2(.016, .028);
    vec3 seen = min(behind(uv + wide + step_ * vec2(.5, .2)), vec3(4. * uGain));
    seen += min(behind(uv + wide + step_ * vec2(-.2, .5)), vec3(4. * uGain));
    seen += min(behind(uv + wide + step_ * vec2(-.5, -.2)), vec3(4. * uGain));
    seen += min(behind(uv + wide + step_ * vec2(.2, -.5)), vec3(4. * uGain));
    float edge = smoothstep(.62, 1., r);
    vec2 toward = vec2(dot(uToSun, right), dot(uToSun, up));
    vec2 spot = vQ - toward / max(length(toward), .3) * .5;
    vec3 lens = seen * .27 * (1. - edge * .8) + vSun * exp(-dot(spot, spot) * 90.) * 7. + uSky * edge * sat(.3 - vQ.y) * .35;
    c = mix(c, lens + vExtra * .5, sharp);
    cover = mix(cover, .96, sharp);
  }
  float k = mask * a;
  c = tame(c, 4. * uGain, 10. * uGain);
  finish(c * k, cover * k);
}`

const CROWN_V =
  COVER +
  LIGHT +
  `
attribute vec4 iSeed;
uniform float uFall;
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun, vEye;
void main() {
  vQ = position.xy; vLook = vec4(0.); vSun = vEye = vec3(0.);
  float life = mix(.16, .3, iSeed.z);
  float period = life * mix(2., 5., iSeed.w);
  float clock = uFall + iSeed.x * 50.;
  float cycle = floor(clock / period);
  float t = (clock - cycle * period) / life;
  if (t > 1.) { gl_Position = GONE; return; }
  vec3 h = hash3(float(gl_InstanceID) * .37 + mod(cycle, 997.) * 7.13);
  float span = 16.;
  vec3 fwd = -vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
  vec2 mid = cameraPosition.xz + fwd.xz * 5.;
  vec2 rel = mod(h.xy * span - mid + span * .5, span) - span * .5;
  vec2 xz = mid + rel;
  vec4 c = coverAt(xz);
  vec3 p = vec3(xz.x, c.r + .005, xz.y);
  vec3 eye = cameraPosition - p;
  float dist = length(eye);
  eye /= dist;
  float flat_ = step(.55, iSeed.y) ;
  float size = mix(.025, .05, h.z) * (1. + c.a * .4);
  vec3 w;
  if (flat_ > .5) {
    size *= 2.6;
    w = p + vec3(position.x, 0., position.y) * size;
    w.y += .008;
  } else {
    vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye));
    w = p + right * position.x * size + vec3(0., (position.y * .5 + .5) * size * 1.3, 0.);
  }
  vSun = uSun * sunAt(p + vec3(0., .1, 0.), c);
  vEye = eye;
  vLook = vec4(t, flat_, h.z * 10. + iSeed.x * 30., (1. - smoothstep(5., 8., length(rel))) * mix(flat_ > .5 ? .35 : 1., 1., c.a));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`

const CROWN_F =
  LIGHT +
  `
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun, vEye;
void main() {
  float t = vLook.x, seed = vLook.z;
  vec3 eye = normalize(vEye);
  float fwd = phase(dot(-eye, uToSun), .6);
  vec3 light = uAmb * .8 + uSky * .5 + vSun * (fwd * .18 + .12);
  float k = 0.;
  if (vLook.y > .5) {
    float r = length(vQ);
    float R = .15 + .8 * sqrt(t);
    float n = vnoise(vQ * 3. + seed);
    k = exp(-sq((r - R) * 10.)) * (.2 + 1. * n) + .35 * exp(-sq((r - R * .65) * 12.)) * n;
    k *= (1. - t) * (1. - t) * .22;
    light = uSky * 1.1 + vSun * fwd * .08;
  } else {
    vec2 q = vec2(vQ.x, vQ.y * .5 + .5);
    for (int i = 0; i < 6; i++) {
      float f = float(i);
      float s = hash1(seed + f * 3.7), s2 = hash1(seed + f * 9.1 + 1.);
      float ang = (f / 5. - .5) * 2.2 + (s - .5) * .5;
      vec2 v = vec2(sin(ang) * .9, cos(ang) * (1.6 + s2 * 1.4));
      vec2 at = vec2(v.x * .25, 0.) + v * t * 1.3 - vec2(0., 3.2 * t * t);
      vec2 dd = (q - at) * vec2(1., 1.3);
      k += exp(-dot(dd, dd) * 500.) * step(0., at.y);
    }
    float wall = abs(abs(q.x) - (.2 + .35 * t + q.y * .5));
    float hgt = .45 * sin(min(t * 1.6, 1.) * 3.1416);
    k += exp(-wall * 18.) * (1. - smoothstep(0., hgt, q.y)) * .6 * (.5 + vnoise(vec2(q.x * 12., seed)));
    k += exp(-sq(q.x * 14.)) * (1. - smoothstep(0., .7 * sin(t * 3.1416), q.y)) * .5;
    k *= 1. - t * t;
  }
  k = min(k, 1.5) * vLook.w;
  if (k < .005) discard;
  finish(light * k * .45, k * .08);
}`

const MOTE_V =
  LIGHT +
  `
attribute vec4 iSeed;
varying vec2 vQ;
varying vec3 vCol;
void main() {
  float id = float(gl_InstanceID);
  vec3 h = hash3(id + 17.);
  float t = uNow * (.15 + h.x * .2) + h.y * 60.;
  vec3 p = iSeed.xyz + vec3(sin(t), sin(t * .7 + 2.) * .7, cos(t * .83 + 1.)) * .25 + vec3(sin(t * 2.3), cos(t * 1.9), sin(t * 2.9 + 4.)) * .04;
  vec4 mv = viewMatrix * vec4(p, 1.);
  float depth = -mv.z;
  vQ = position.xy; vCol = vec3(0.);
  if (depth < .2 || depth > 16.) { gl_Position = GONE; return; }
  float px = uPix * depth;
  float r = mix(.001, .0025, h.z * h.z);
  float w = max(r, px * 1.1);
  mv.xy += position.xy * w;
  vec3 eye = normalize(cameraPosition - p);
  float tw = pow(.5 + .5 * sin(uNow * (1. + h.z * 3.) + h.x * 50.), 6.);
  float fwd = phase(dot(-eye, uToSun), .55);
  vCol = (uSun * iSeed.w * (min(fwd, 5.) * 1. + 1.) * (.5 + 1.5 * tw) + uAmb * .2 + flashes(p) * .3);
  vCol *= min(1., r / w * 4.) * smoothstep(.2, .8, depth) * (1. - smoothstep(10., 16., depth));
  gl_Position = projectionMatrix * mv;
}`

const MOTE_F = `
varying vec2 vQ;
varying vec3 vCol;
void main() {
  float r2 = dot(vQ, vQ);
  if (r2 > 1.) discard;
  finish(vCol * exp(-r2 * 4.), 0.);
}`

const DRIP_V =
  COVER +
  LIGHT +
  `
attribute vec4 iSeed;
uniform float uFall;
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun, vEye, vExtra;
void main() {
  vQ = position.xy; vLook = vec4(0.); vSun = vEye = vExtra = vec3(0.);
  vec3 h = hash3(float(gl_InstanceID) * 1.91 + .5);
  float drop = iSeed.y - iSeed.w;
  float fallT = sqrt(2. * drop / 9.8);
  float hang = mix(.6, 2.6, h.x);
  float period = fallT + hang;
  float t = mod(uFall + h.y * 20., period);
  vec3 p = iSeed.xyz;
  float vy = 0.;
  float r = .0032;
  if (t < hang) { r *= .4 + .6 * t / hang; p.y -= r; }
  else { float s = t - hang; p.y -= 4.9 * s * s; vy = -9.8 * s; }
  vec4 mv = viewMatrix * vec4(p, 1.);
  float depth = -mv.z;
  if (depth < .1 || depth > 25.) { gl_Position = GONE; return; }
  float px = uPix * depth;
  float w = max(r, px * .9);
  float len = -vy * .03 * uShut;
  float streak = sat(len / (w * 6.) - .3);
  if (streak > .5) { mv.xy += vec2(position.x * w, position.y * (w + len * .5)); vQ = position.xy; }
  else mv.xy += position.xy * w * vec2(1., 1.15);
  vec4 c = coverAt(p.xz);
  vSun = uSun * sunAt(p, c);
  vEye = normalize(cameraPosition - p);
  vExtra = tame(flashes(p), .5, 2.);
  vLook = vec4(min(1., r / w * 1.5) * (1. - smoothstep(15., 25., depth)), streak, smoothstep(1.5, 5., r / px), 1.5);
  gl_Position = projectionMatrix * mv;
}`

function seeds(n: number, fill: (i: number, out: Float32Array, o: number) => void): InstancedBufferAttribute {
  const data = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) fill(i, data, i * 4)
  return new InstancedBufferAttribute(data, 4)
}

export class Rain {
  readonly meshes: FxMesh[] = []
  readonly tunA = Array.from({ length: TUNNELS }, () => new Vector4())
  readonly tunB = Array.from({ length: TUNNELS }, () => new Vector4())
  readonly tunC = Array.from({ length: TUNNELS }, () => new Vector4())
  readonly tunnels = { value: 0 }
  private readonly fall = { value: 0 }
  private readonly halt = new Vector4()
  private readonly hold = new Vector4()
  private readonly puff = new Vector4()
  private readonly blow = new Vector2()
  private was = 0
  private back = 0
  private readonly rain: FxMesh
  private readonly motes: FxMesh | null = null
  private readonly air: Air

  constructor(air: Air, group: Group) {
    this.air = air
    const dice = new Dice(77)
    const base = quad()
    const uniforms = {
      ...air.u,
      uFall: this.fall,
      uTunA: { value: this.tunA },
      uTunB: { value: this.tunB },
      uTunC: { value: this.tunC },
      uTunnels: this.tunnels,
      uHalt: { value: this.halt },
      uHold: { value: this.hold },
      uGust: { value: this.puff },
      uBlow: { value: this.blow },
    }
    const total = NEAR + MID + FAR + SHELL
    this.rain = instanced(base, overlay(uniforms, VERT, FRAG), { name: 'rain', order: 40 })
    this.rain.geometry.setAttribute(
      'iSeed',
      seeds(total, (i, o, k) => {
        o[k] = dice.next()
        o[k + 1] = dice.next()
        o[k + 2] = dice.next()
        o[k + 3] = i < MID ? 1 : i < MID + FAR ? 2 : i < MID + FAR + NEAR ? 0 : 3
      }),
    )
    this.rain.geometry.instanceCount = total
    this.meshes.push(this.rain)

    const crowns = instanced(base, overlay(uniforms, CROWN_V, CROWN_F), { name: 'crowns', order: 12 })
    crowns.geometry.setAttribute(
      'iSeed',
      seeds(CROWNS, (_i, o, k) => {
        for (let j = 0; j < 4; j++) o[k + j] = dice.next()
      }),
    )
    crowns.geometry.instanceCount = CROWNS
    this.meshes.push(crowns)

    const drips = air.ground.drips(300)
    if (drips.length) {
      const m = instanced(base, overlay(uniforms, DRIP_V, FRAG), { name: 'drips', order: 41 })
      m.geometry.setAttribute(
        'iSeed',
        seeds(drips.length, (i, o, k) => {
          const d = drips[i]
          o.set([d.x, d.y, d.z, d.floor], k)
        }),
      )
      m.geometry.instanceCount = drips.length
      this.meshes.push(m)
    }

    const spots = this.placeMotes(dice)
    if (spots.length) {
      const n = spots.length / 4
      this.motes = instanced(base, overlay(uniforms, MOTE_V, MOTE_F), { name: 'motes', order: 42 })
      this.motes.geometry.setAttribute('iSeed', new InstancedBufferAttribute(new Float32Array(spots), 4))
      this.motes.geometry.instanceCount = n
      this.meshes.push(this.motes)
    }
    for (const m of this.meshes) group.add(m)
  }

  private placeMotes(dice: Dice): number[] {
    const rooms = this.air.world.level.rooms
    const volume = rooms.map((r) => (r.max[0] - r.min[0]) * (r.max[1] - r.min[1]) * (r.max[2] - r.min[2]))
    const all = volume.reduce((a, b) => a + b, 0)
    const out: number[] = []
    if (all <= 0) return out
    const budget = Math.min(MOTES * 3, Math.round(all * 3))
    rooms.forEach((r, i) => {
      const want = Math.max(20, Math.round((budget * volume[i]) / all))
      let made = 0
      for (let tries = 0; tries < want * 3 && made < want; tries++) {
        const x = dice.range(r.min[0], r.max[0])
        const y = dice.range(r.min[1] + 0.2, Math.min(r.max[1], r.min[1] + 3.2))
        const z = dice.range(r.min[2], r.max[2])
        const lit = this.air.sunlit(x, y, z)
        if (!lit && dice.next() < 0.6) continue
        out.push(x, y, z, lit)
        made++
      }
    })
    return out
  }

  clear(): void {
    this.hold.set(0, 0, 0, 0)
    this.blow.set(0, 1)
    this.was = this.back = 0
  }

  gust(x: number, y: number, z: number, strength: number, reach: number): void {
    if (this.blow.x > strength) return
    this.puff.set(x, y, z, 0)
    this.blow.set(strength, reach)
  }

  private stop(real: number): void {
    const { slow, eye } = this.air
    const { halt, hold } = this
    const step = slow - this.was
    this.was = slow
    if (hold.x < 0.5) {
      if (step <= 0 || step > 0.6) return
      hold.set(1, 0, 0, 0)
      halt.set(eye.x, eye.y, eye.z, 0)
      this.back = 0
    }
    if (this.back <= 0 && step >= 0) {
      halt.w = Math.min(halt.w + real, 1)
      return
    }
    if (this.back <= 0) hold.z = lag(Math.min(halt.w, 0.72) + 0.08)
    this.back += real / RESUME
    const left = 1 - clamp(this.back)
    hold.y = 1 - left * left
    hold.w = left * left
    if (left > 0) return
    this.fall.value += hold.z
    hold.set(0, 0, 0, 0)
  }

  update(dt: number, real: number): void {
    if (real > 0) this.stop(Math.min(real, 0.1))
    if (this.blow.x > 0.001) {
      this.puff.w += Math.abs(dt) * 26
      this.blow.x *= Math.exp(-Math.abs(dt) * 2.4)
    }
    this.fall.value = (this.fall.value + dt + 3600) % 3600
    const slow = this.air.slow > 0.02
    this.rain.geometry.instanceCount = !slow
      ? MID + FAR
      : this.tunnels.value > 0
        ? MID + FAR + NEAR + SHELL
        : MID + FAR + NEAR
  }
}
