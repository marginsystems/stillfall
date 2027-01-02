import { HEAT, MOTION, STREAK } from '../fx/glsl.ts'

export const SPARK_VERT =
  MOTION +
  STREAK +
  `
attribute vec4 iA, iB, iC, iD, iE;
varying vec3 vQ;
varying vec4 vC;
void main() {
  vQ = vec3(0.); vC = vec4(0.);
  float t = uNow - iA.w, u = t / max(iB.w, 1e-4);
  if (t < 0. || u >= 1.) { gl_Position = GONE; return; }
  float tail = iC.w * mix(.42, 1., uShut);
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
  float px = uPix * depth;
  float w = hot ? slim(iC.x * (1. - .5 * u), px) : iC.x;
  float ww = hot ? w * 1.5 : max(w, px * 1.3);
  float line = sat(length(d) * abs(dot(dv, along)) * min(tail, t) / max(w, px) * .05);
  mv.xyz += sd * position.y * ww + along * (position.x * 2. - 1.) * ww;
  float fade = (1. - smoothstep(.65, 1., u)) * (hot ? max(min(iC.x / w, 1.), .5) : max(w / ww, .55)) * smoothstep(.1, .4, depth);
  if (hot) {
    float flick = .7 + .6 * vnoise(vec2(iD.y * 91., uNow * 30. + iD.y * 17.));
    vC = vec4(iE.rgb * uGain * flick * fade, iD.w * (1.3 - 1.05 * pow(u, .75)));
    vQ = vec3(position.xy, 1. + line);
  } else {
    float a = fade * iD.w;
    vC = vec4(iE.rgb * (uAmb * 1.2 + uSun * .5 * iE.w) * a, a);
    vQ = vec3(position.xy, 0.);
  }
  gl_Position = projectionMatrix * mv;
}`

export const SPARK_FRAG =
  STREAK +
  `
varying vec3 vQ;
varying vec4 vC;
void main() {
  if (vQ.z > .5) {
    vec4 s = needle(vQ.x, abs(vQ.y) * 1.5, vQ.z - 1.);
    finish((ember(vC.a * s.z) + ember(vC.a * 1.25) * s.y * 1.4) * s.x * vC.rgb, 0.);
    return;
  }
  float k = smoothstep(0., .4, max(1. - vQ.y * vQ.y, 0.));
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
  bool puff = kind > 2.5;
  if (puff) p = path(p, iB.xyz, 4., -.3, t);
  vec3 eye = safeNorm(cameraPosition - p);
  float c = cos(iE.x), sn = sin(iE.x);
  vec2 r = vec2(vQ.x * c - vQ.y * sn, vQ.x * sn + vQ.y * c);
  vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.));
  vec3 up = cross(eye, right);
  if (kind > 1.5 && kind < 2.5) { right = across(iB.xyz); up = cross(iB.xyz, right); }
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
    float torn = r + (texture(tNoise, vQ * .45 + seed).r - .5) * .55 * smoothstep(.05, .4, r);
    float g = exp(-torn * torn * 16.) * (1. - smoothstep(.6, 1., r));
    float core = exp(-torn * torn * 90.);
    finish((vC.rgb * g * .55 + vec3(1., .82, .62) * core * 3.) * power * left * left * uGain, 0.);
  } else if (kind < 2.5) {
    float n = texture(tNoise, d * .3 + seed).r;
    float R = .8 + (n - .5) * .05;
    float thick = mix(40., 90., u);
    float band = exp(-sq((r - R) * thick));
    float fill = smoothstep(.5, R, r) * (1. - smoothstep(R - .03, R + .02, r)) * .08;
    float k = (band * smoothstep(.3, .7, n) + fill * .3) * left * left * power * .45;
    float a = sat(k * .5);
    finish(vC.rgb * k * uGain, a * vC.a);
  } else {
    vec4 nz = texture(tNoise, vQ * .32 + seed + u * .05);
    float body = (1. - smoothstep(.25, 1., r + (nz.a - .5) * .9));
    float a = body * smoothstep(0., .08, u) * left * left * power;
    a *= smoothstep(.0, .6, nz.r + left * .6);
    vec3 lit = uAmb * 1.3 + uSun * vC.a * (.25 + .35 * sat(vQ.y * .5 + nz.g * .6));
    finish(vC.rgb * lit * a, a);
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
  float across_ = iC.z < .5 ? 1. : smoothstep(.2, .55, length(cross(dir, eye)));
  vH = vec4(iB.w * smoothstep(.3, 1.2, depth) * across_, iC.z, iC.w, iD.x + x * iD.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p + side * position.y * w, 1.);
}`

export const TRAIL_FRAG = `
varying vec2 vQ;
varying vec4 vH;
void main() {
  float k = vQ.x, y = vQ.y;
  float edge = (1. - smoothstep(.55, 1., abs(y)));
  float curl = textureLod(tNoise, vec2(vH.w * .6 + vH.z, y * .35 + uNow * .8), 1.).r;
  float lines = textureLod(tNoise, vec2(vH.w * .08 + vH.z, y * 1.7 + curl * .3), 1.).g;
  float body = smoothstep(.42, .8, lines * .7 + curl * .4) * k * k * edge * min(vH.x, 1.);
  float dark = (1. - smoothstep(.3, .58, lines * .7 + curl * .4)) * k * k * edge * min(vH.x, 1.);
  float much = vH.y < .5 ? .1 : .16;
  finish((uAmb * 1.5 + uSun * .35 + .1) * body * much, body * much * .5 + dark * much * .6);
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
  STREAK +
  `
varying vec2 vQ;
varying vec4 vH;
void main() {
  float r = length(vQ);
  if (r > 1.) discard;
  if (vH.w > .5) {
    float g = exp(-r * r * 7.) * (1. - smoothstep(.5, 1., r));
    finish(vec3(1., .3, .06) * g * vH.x * .12 * uGain, 0.);
    return;
  }
  float R = .62;
  vec2 d = vQ / max(r, 1e-4);
  float lead = smoothstep(.15, .95, -d.y);
  float a = atan(d.y, d.x) + vH.y;
  float turn = a * 36. / 6.2832;
  float tooth = pow(.5 + .5 * cos(turn * 6.2832), 5.);
  tooth = mix(tooth, .34, vH.z * .8);
  float own = .55 + .45 * vnoise(vec2(floor(turn + .5), 3.) + floor(uNow * 24.));
  float rim = exp(-sq((r - R * .985) * 60.));
  float soft = exp(-sq((r - R) * 17.)) * .05;
  float h = lead * own * (.35 + lead) * vH.x * .72;
  finish((ember(h * 1.25) * rim * tooth + ember(h * .5) * soft) * uGain, 0.);
}`
