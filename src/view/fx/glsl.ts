export const SHARED = `
uniform float uNow, uSlow, uShut, uPix, uGain, uFocus, uHush;
uniform vec3 uToSun, uSun, uSky, uEarth, uAmb, uWind;
uniform vec4 uFlashAt[4];
uniform vec3 uFlashCol[4];
uniform sampler2D tNoise;
const vec4 GONE = vec4(2., 2., 2., 1.);
`

export const MATH = `
float sat(float x) { return clamp(x, 0., 1.); }
float sq(float x) { return x * x; }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float hash1(float n) { n = fract(n * .1031); n *= n + 33.33; n *= n + n; return fract(n); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 hash3(float n) { vec3 q = fract(vec3(n) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), f.x), mix(hash2(i + vec2(0., 1.)), hash2(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p) { return vnoise(p) * .5 + vnoise(p * 2.03 + 7.1) * .27 + vnoise(p * 4.1 + 3.7) * .15 + vnoise(p * 8.3 + 1.3) * .08; }
vec3 tame(vec3 c, float knee, float top) {
  float m = max(c.r, max(c.g, c.b));
  if (m <= knee) return c;
  float over = m - knee, room = top - knee;
  return c * ((knee + room * over / (over + room)) / m);
}
vec3 safeNorm(vec3 v) { return v * inversesqrt(max(dot(v, v), 1e-12)); }
vec3 across(vec3 d) { return safeNorm(cross(d, abs(d.y) < .95 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))); }
`

export const MOTION = `
vec3 path(vec3 p, vec3 v, float drag, float fall, float t) { float e = (1. - exp(-drag * t)) / drag; return p + v * e - vec3(0., fall * (t - e) / drag, 0.); }
vec3 pace(vec3 v, float drag, float fall, float t) { float e = exp(-drag * t); return v * e - vec3(0., fall * (1. - e) / drag, 0.); }
vec4 nearer(vec4 clip, vec3 view, float by) {
  float l = length(view);
  vec4 q = projectionMatrix * vec4(view * (1. - min(by, l * .5) / max(l, 1e-3)), 1.);
  clip.z = q.z / max(q.w, 1e-4) * clip.w;
  return clip;
}
`

export const HEAT = `
vec3 glow(float h) { h = max(h, 0.); return vec3(h, pow(h, 2.8), pow(h, 6.2)); }
vec3 flame(float h) {
  h = max(h, 0.);
  vec3 c = mix(vec3(.55, .05, .005), vec3(1., .24, .03), smoothstep(.05, .4, h));
  c = mix(c, vec3(1., .46, .11), smoothstep(.35, .75, h));
  c = mix(c, vec3(1., .74, .42), smoothstep(.7, 1.2, h));
  return c;
}
`

export const STREAK = `
float slim(float w, float px) { return clamp(w * .42, px * .85, px * 1.8); }
vec3 ember(float h) {
  h = max(h, 0.);
  vec3 c = mix(vec3(.5, .035, .004), vec3(1., .2, .025), smoothstep(.08, .45, h));
  c = mix(c, vec3(1., .47, .13), smoothstep(.45, .85, h));
  c = mix(c, vec3(1., .9, .76), smoothstep(.95, 1.5, h));
  return c * (h * .8 + 3.2 * h * h * h);
}
vec4 needle(float x, float y, float line) {
  float taper = mix(1., max(smoothstep(0., .6, x) * (1. - smoothstep(.9, 1., x)), .06), line);
  float body = max(exp(-sq(y / taper) * 2.4) - .09, 0.) * mix(max(1. - sq(x * 2. - 1.), 0.), 1., line);
  float head = exp(-sq((x - .86) * 11.)) * line;
  return vec4(body * mix(1., .25 + .75 * x * x, line), head, mix(.85, .5 + .55 * x, line), taper);
}
`

export const LIGHT = `
vec3 flashes(vec3 p) {
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) { vec3 l = uFlashAt[i].xyz - p; c += uFlashCol[i] / (dot(l, l) + .35); }
  return c;
}
vec3 hemi(vec3 n) { return mix(uEarth, uSky, n.y * .5 + .5); }
float phase(float c, float g) { float g2 = g * g; return (1. - g2) / pow(max(1. + g2 - 2. * g * c, 1e-3), 1.5); }
`

export const OUT = `
void finish(vec3 c, float a) {
  gl_FragColor = vec4(clamp(c, vec3(0.), vec3(200.)), clamp(a, 0., 1.));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export const COVER = `
uniform sampler2D tCover;
uniform vec2 uCover;
vec4 coverAt(vec2 xz) {
  vec2 uv = (xz + uCover.x) * uCover.y;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(0.);
  return textureLod(tCover, uv, 0.);
}
float sunAt(vec3 p, vec4 c) { return smoothstep(-.25, .25, p.y - c.g + .3); }
`

export const DROP = `
vec4 droplet(vec2 q, vec3 right, vec3 up, vec3 eye, vec3 sun, vec3 amb, float sharp, float glint) {
  float r2 = min(dot(q, q), 1.);
  float r = sqrt(r2);
  float z = sqrt(1. - r2);
  vec3 off = right * q.x + up * q.y;
  vec3 n = off + eye * z;
  float back = dot(-eye, uToSun);
  float fwd = min(phase(back, .7), 10.) + 1.5 * pow(max(back, 0.), 4.);
  vec3 thru = safeNorm(-eye - off * 1.3);
  float open = .4 + luma(amb) * 2.;
  vec3 lens = mix(uEarth * .35, uSky * 1.5, smoothstep(-.25, .35, thru.y)) * open;
  float rim = smoothstep(.55, .98, r);
  float ts = max(dot(thru, uToSun), 0.);
  vec2 sxy = vec2(dot(uToSun, right), dot(uToSun, up));
  vec2 sdir = sxy / max(length(sxy), 1e-3);
  vec2 hp = q - sdir * .5 * (1. - .5 * max(-back, 0.));
  float spec = exp(-dot(hp, hp) * 70.);
  vec2 cp = q + sdir * .55;
  float crescent = exp(-dot(cp, cp) * 14.) * smoothstep(.3, .8, r);
  float fres = pow(1. - z, 3.);
  vec3 body = lens * (1. - rim * .85) * .4;
  body += uSky * fres * (.1 + .35 * sat(q.y * .5 + .5)) * open;
  body += sun * (spec * 8. + crescent * (.3 + 1.3 * sat(back * .5 + .5)) + pow(ts, 60.) * 2.5 + fwd * .1 * (.1 + rim * .5 + crescent * 1.5) * (.3 + .7 * glint));
  body *= mix(.75, 1.25, sat(glint * .4));
  float core = exp(-r2 * 3.);
  vec3 far = (amb * .55 + uSky * .4) * core + sun * (min(fwd, 7.) * .55 + .08) * glint * core;
  vec3 c = mix(far, tame(body, 6. * uGain, 16. * uGain), sharp);
  float a = mix(.05, mix(.25, .7, rim), sharp);
  return vec4(c, a);
}
`

export const GRAB = `
uniform sampler2D tScene;
uniform vec4 uGrab;
vec3 behind(vec2 uv) { return textureLod(tScene, clamp(uv, vec2(.002), vec2(.998)), 0.).rgb; }
`
