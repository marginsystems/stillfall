import { HEAT, MOTION } from '../fx/glsl.ts'

export const SPARK_VERT =
  MOTION +
  HEAT +
  `
attribute vec4 iA, iB, iC, iD, iE;
varying vec3 vQ;
varying vec4 vC;
void main() {
  vQ = vec3(0.); vC = vec4(0.);
  float t = uNow - iA.w, u = t / max(iB.w, 1e-4);
  if (t < 0. || u >= 1.) { gl_Position = GONE; return; }
  float tail = iC.w * max(uShut, .3);
  float s = max(t - tail * (1. - position.x), 0.);
  vec3 p = path(iA.xyz, iB.xyz, iC.y, iC.z, s);
  vec3 d = pace(iB.xyz, iC.y, iC.z, s);
  if (p.y < iD.z) { p.y = iD.z + min((iD.z - p.y) * .25, .3); d.y = abs(d.y) * .3; }
  vec4 mv = viewMatrix * vec4(p, 1.);
  float depth = -mv.z;
  if (depth < .08) { gl_Position = GONE; return; }
  vec3 dv = safeNorm((viewMatrix * vec4(d, 0.)).xyz + vec3(1e-5, 0., 0.));
  vec3 ev = normalize(mv.xyz);
  vec3 sd = safeNorm(cross(dv, ev) + vec3(0., 1e-5, 0.));
  vec3 along = cross(ev, sd);
  bool hot = iD.x < .5;
  float w = iC.x * (hot ? (1. - .5 * u) * mix(.4, 1., position.x) : 1.);
  float ww = max(w, uPix * depth * 1.3);
  mv.xyz += sd * position.y * ww + along * (position.x * 2. - 1.) * ww;
  float fade = smoothstep(1., .65, u) * max(w / ww, .55) * smoothstep(.1, .4, depth);
  if (hot) {
    float h = iD.w * (1. - .6 * u);
    float flick = .75 + .5 * hash1(floor(uNow * 40.) + iD.y * 91.);
    vC = vec4(flame(h * .75) * (h * 1.5 + 2.2 * h * h * h) * iE.rgb * uGain * flick * fade, 0.);
    vQ = vec3(position.xy, 1.);
  } else {
    float a = fade * iD.w;
    vC = vec4(iE.rgb * (uAmb * 1.2 + uSun * .5 * iE.w) * a, a);
    vQ = vec3(position.xy, 0.);
  }
  gl_Position = projectionMatrix * mv;
}`

export const SPARK_FRAG = `
varying vec3 vQ;
varying vec4 vC;
void main() {
  float e = max(1. - vQ.y * vQ.y, 0.);
  float k = vQ.z > .5 ? e * e * mix(.25, 1., vQ.x) : smoothstep(0., .4, e);
  finish(vC.rgb * k, vC.a * k);
}`

export const PUFF_VERT =
  MOTION +
  `
attribute vec4 iA, iB, iC, iD, iE;
varying vec2 vQ;
varying vec4 vH;
varying vec4 vC;
void main() {
  vQ = position.xy; vH = vC = vec4(0.);
  float t = uNow - iA.w, u = t / max(iB.w, 1e-4);
  if (t < 0. || u >= 1.) { gl_Position = GONE; return; }
  float kind = iC.w;
  float s = mix(iC.x, iC.y, 1. - pow(1. - u, 3.));
  vec3 p = iA.xyz;
  bool puff = kind > 2.5 && kind < 3.5;
  if (puff) p = path(p, iB.xyz, 4., -.3, t);
  vec3 eye = safeNorm(cameraPosition - p);
  float c = cos(iE.x), sn = sin(iE.x);
  vec2 r = vec2(vQ.x * c - vQ.y * sn, vQ.x * sn + vQ.y * c);
  vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.));
  vec3 up = cross(eye, right);
  if (kind > 1.5 && kind < 2.5) { right = across(iB.xyz); up = cross(iB.xyz, right); }
  if (kind > 3.5) {
    right = safeNorm(iB.xyz - eye * dot(iB.xyz, eye) + vec3(1e-5, 0., 0.));
    up = cross(eye, right);
    r = vec2(vQ.x, vQ.y * .3);
  }
  vec4 mv = viewMatrix * vec4(p + (right * r.x + up * r.y) * s, 1.);
  vH = vec4(u, iC.z * smoothstep(.2, .8, -mv.z), kind, iD.w);
  vC = vec4(iD.rgb, iE.z);
  gl_Position = nearer(projectionMatrix * mv, mv.xyz, iE.y);
}`

export const PUFF_FRAG =
  HEAT +
  `
varying vec2 vQ;
varying vec4 vH;
varying vec4 vC;
void main() {
  float u = vH.x, power = vH.y, kind = vH.z, seed = vH.w * 17.;
  float r = length(vQ);
  if (r > 1.) discard;
  vec2 d = vQ / max(r, 1e-4);
  float left = 1. - u;
  if (kind < .5) {
    float g = exp(-r * r * 6.) * smoothstep(1., .6, r);
    float core = exp(-r * r * 40.);
    finish((vC.rgb * g * .8 + vec3(1., .7, .4) * core * 1.6) * power * left * left * uGain, 0.);
  } else if (kind < 2.5) {
    float n = texture(tNoise, d * .3 + seed).r;
    float R = .74 + (n - .5) * .08;
    float thick = mix(22., 45., u);
    float band = exp(-sq((r - R) * thick));
    float fill = smoothstep(.5, R, r) * smoothstep(R + .02, R - .03, r) * .08;
    float k = (band * (.7 + .5 * n) + fill) * left * left * power;
    float a = sat(k * .5);
    finish(vC.rgb * k * uGain, a * vC.a);
  } else if (kind < 3.5) {
    vec4 nz = texture(tNoise, vQ * .32 + seed + u * .05);
    float body = smoothstep(1., .25, r + (nz.a - .5) * .9);
    float a = body * smoothstep(0., .08, u) * left * left * power;
    a *= smoothstep(.0, .6, nz.r + left * .6);
    vec3 lit = uAmb * 1.3 + uSun * vC.a * (.25 + .35 * sat(vQ.y * .5 + nz.g * .6));
    finish(vC.rgb * lit * a, a);
  } else {
    float x = vQ.x;
    float bow = vQ.y - .4 * (1. - x * x) + .2;
    float lens = max(1. - x * x, 0.);
    float cut = exp(-sq(bow / (.03 + .1 * lens)));
    float soft = exp(-sq(bow / (.08 + .3 * lens))) * .2;
    float k = (cut + soft) * lens * left * power;
    finish((vC.rgb * k * 1.6 + vec3(1., .6, .45) * cut * cut * lens * left * power * .4) * uGain, 0.);
  }
}`

export const TRAIL_VERT = `
attribute vec4 iA, iB, iC, iD;
varying vec2 vQ;
varying vec4 vH;
void main() {
  float x = position.x;
  vec3 p = mix(iB.xyz, iA.xyz, x);
  vec3 dir = safeNorm(iA.xyz - iB.xyz + vec3(0., 1e-6, 0.));
  vec3 eye = safeNorm(cameraPosition - p);
  vec3 side = safeNorm(cross(dir, eye) + vec3(0., 1e-5, 0.));
  float depth = length(cameraPosition - p);
  float along = mix(iC.y, iC.x, x);
  float w = iA.w * mix(.15, 1., along);
  w = max(w, uPix * depth * 1.5);
  vQ = vec2(along, position.y);
  vH = vec4(iB.w * smoothstep(.3, 1.2, depth), iC.z, iC.w, iD.x + x * iD.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p + side * position.y * w, 1.);
}`

export const TRAIL_FRAG =
  HEAT +
  `
varying vec2 vQ;
varying vec4 vH;
void main() {
  float k = vQ.x, y = vQ.y;
  float n = textureLod(tNoise, vec2(vH.w * .35 + vH.z, y * .4), 1.).r;
  float lines = textureLod(tNoise, vec2(vH.w * .08 + vH.z, y * 1.7), 1.).g;
  float edge = smoothstep(1., .7, abs(y));
  if (vH.y < .5) {
    float core = exp(-sq(y * 6.));
    float rims = exp(-sq((abs(y) - .7) * 14.));
    float body = exp(-sq(y * 2.)) * smoothstep(.3, .9, lines);
    float h = (core * .7 + rims * .75 + body * .4) * k * k * (.55 + .8 * n) * edge;
    vec3 c = flame(.2 + h * .8) * (h * 1.3 + 1.5 * h * h);
    finish(c * vH.x * uGain, 0.);
  } else {
    float body = exp(-sq(y * 2.2)) * smoothstep(.35, .8, lines) * k * k * edge;
    float a = body * vH.x * .3;
    finish((uAmb * 1.6 + uSun * .4 + .15) * a, a * .5);
  }
}`

export const HALO_VERT = `
attribute vec4 iA, iB, iC, iD;
varying vec2 vQ;
varying vec4 vH;
void main() {
  vQ = position.xy;
  vH = vec4(iA.w, iC.w, iD.x, iD.y);
  vec3 p;
  if (iD.y > .5) {
    vec3 eye = safeNorm(cameraPosition - iA.xyz);
    vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.));
    p = iA.xyz + (right * vQ.x + cross(eye, right) * vQ.y) * iB.w;
  } else p = iA.xyz + (iB.xyz * vQ.x + iC.xyz * vQ.y) * iB.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`

export const HALO_FRAG =
  HEAT +
  `
varying vec2 vQ;
varying vec4 vH;
void main() {
  float r = length(vQ);
  if (r > 1.) discard;
  if (vH.w > .5) {
    float g = exp(-r * r * 5.) * smoothstep(1., .5, r);
    finish(vec3(1., .36, .08) * g * vH.x * uGain, 0.);
    return;
  }
  float R = .62;
  float a = atan(vQ.y, vQ.x) + vH.y;
  float swirl = .5 + .5 * sin(a * 5. + r * 9.);
  float swirl2 = .5 + .5 * sin(a * 11. - r * 20.);
  float ring = exp(-sq((r - R) * 30.));
  float outer = exp(-max(r - R, 0.) * 14.) * step(R, r) * smoothstep(1., .8, r);
  float blur = smoothstep(R * .55, R, r) * smoothstep(R + .04, R - .02, r);
  float h = ring * (.25 + .6 * swirl * swirl) + outer * .3 * (.4 + swirl2 * .8) + blur * (.05 + .25 * swirl * vH.z);
  vec3 c = flame(.25 + h * .65) * h * 1.5;
  finish(c * vH.x * uGain, 0.);
}`
