import { DoubleSide, ShaderMaterial } from 'three'
import type { Texture } from 'three'
import { CHIP, SHARD_V } from './glass.ts'
import { GRAB, LIGHT } from './glsl.ts'
import { fragment, overlay, vertex } from './pool.ts'
import type { Uniforms } from './pool.ts'
import { TOWN } from './town.ts'

const PLACE = `
attribute vec4 iA, iB, iC, iD;
varying vec3 vPos, vN, vLocal, vFace, vSpoke, vAmb;
varying vec4 vHow;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float swell(vec3 at) { return clamp(.82 + distance(cameraPosition, at) * .085, 1., 2.6); }
`

const PART_V =
  PLACE +
  `
attribute float part;
void main() {
  float grow = swell(iA.xyz);
  vec3 w = iA.xyz + turn(iB, position * iA.w * grow);
  w.y += (grow - 1.) * iC.z;
  vPos = w;
  vN = turn(iB, normal);
  vSpoke = turn(iB, vec3(position.xy, 0.));
  vLocal = position;
  vFace = normal;
  vHow = vec4(iC.x, iC.y, part, iC.w);
  vAmb = iD.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`

const SPRING_V =
  PLACE +
  `
vec2 curl(float a, float r) { return vec2(cos(a), sin(a)) * r; }
void main() {
  float x = position.x, open = iD.w, seed = iC.y;
  float ease = open * open * (3. - 2. * open);
  float turns = mix(7.5, 2.7, ease);
  float r0 = mix(.22, .42, ease), r1 = mix(1., 3.5, ease);
  float wave = sin(x * 21. + uNow * 30. + seed * 6.) * .09 * ease * (1. - ease * .6);
  float a = x * turns * 6.2832 + seed * 6.2832;
  float r = mix(r0, r1, pow(x, mix(1., .8, ease))) + wave * x;
  vec2 flat_ = curl(a, r);
  vec2 ahead = curl(a + .01, r + (r1 - r0) * .01 / max(turns * 6.2832, 1.)) - flat_;
  vec2 along = normalize(ahead);
  vec2 away = vec2(along.y, -along.x);
  float rise = ease * (x * x - .2) * 3.4 + sin(x * 9. + seed * 9.) * .18 * ease;
  float wide = mix(.26, .1, ease) * (1. - .35 * smoothstep(.97, 1., x));
  vec3 l = vec3(flat_ + away * position.y * .022, rise + position.z * wide);
  float grow = swell(iA.xyz);
  vec3 w = iA.xyz + turn(iB, l * iA.w * grow);
  vPos = w;
  vN = turn(iB, vec3(away * normal.x, normal.y));
  vSpoke = turn(iB, vec3(along, 0.));
  vLocal = vec3(x * 60., position.yz);
  vFace = normal;
  vHow = vec4(iC.x, seed, 2., iC.w);
  vAmb = iD.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`

const FRAG =
  LIGHT +
  TOWN +
  `
varying vec3 vPos, vN, vLocal, vFace, vSpoke, vAmb;
varying vec4 vHow;
void main() {
  vec3 eye = normalize(cameraPosition - vPos);
  vec3 n = normalize(vN);
  if (dot(n, eye) < 0.) n = -n;
  float lit = vHow.x, seed = vHow.y, part = floor(vHow.z + .5), cold = vHow.w;
  float size = length(fwidth(vLocal));
  float near_ = (1. - smoothstep(.02, .09, size));
  float r = length(vLocal.xy);
  float flat_ = smoothstep(.9, .99, abs(vFace.z));
  float cut = 1. - smoothstep(.02, .2, abs(abs(vFace.z) - .707));
  float wear = texture(tNoise, vLocal.xy * .55 + seed * 7.).r;
  float fine = texture(tNoise, vec2(r * 3.1, seed + vLocal.z)).b - .5;
  float speck = texture(tNoise, vLocal.xy * 2.7 + seed * 3.).a;
  vec3 spoke = safeNorm(vSpoke + vec3(1e-5, 0., 0.));
  vec3 alloy = vec3(.79, .55, .235);
  float rough = .24 + .16 * wear;
  float clear_ = 0.;
  if (part < .5) {
    float stain = smoothstep(.5, .78, wear) * (1. - cut);
    alloy = mix(alloy, vec3(.3, .18, .085), stain * .8);
    alloy *= (.82 + .3 * speck) * mix(1., 1.15, cut);
    rough = mix(rough + stain * .22, .1, cut);
  } else if (part < 1.5 || part > 3.5) {
    alloy = vec3(.58, .58, .57) * (.8 + .35 * wear);
    rough = mix(.2, .12, cut);
    if (part > 3.5 && abs(vFace.z) > .8) {
      float slot = (1. - smoothstep(.13, .17, abs(vLocal.x))) * smoothstep(.3, .6, vLocal.z);
      alloy *= 1. - .93 * slot;
      rough = mix(rough, .8, slot);
    }
  } else if (part < 2.5) {
    alloy = vec3(.016, .02, .034);
    rough = .15;
  } else {
    alloy = vec3(.055, .04, .04);
    rough = .06;
    clear_ = 1.;
  }
  n = normalize(n + spoke * fine * .34 * flat_ * (1. - clear_) * near_);
  rough = clamp(rough + (1. - near_) * .05, .06, 1.);
  float ndv = max(dot(n, eye), 1e-3);
  vec3 F = alloy + (1. - alloy) * pow(1. - ndv, 5.) * (1. - rough);
  vec3 R = reflect(-eye, n);
  vec3 seen = town(R, rough, vAmb);
  vec3 brushed = town(safeNorm(R + spoke * .3 * flat_), rough + .12, vAmb) + town(safeNorm(R - spoke * .3 * flat_), rough + .12, vAmb);
  vec3 env = mix(seen, mix(seen, brushed * .5, .6), flat_);
  if (part > 1.5 && part < 2.5) {
    float shine = luma(env) / (luma(uSky) + .05);
    F = mix(F, mix(vec3(.03, .055, .17), vec3(.07, .05, .13), wear * .6), smoothstep(.3, 1.4, shine));
  }
  float hollow = mix(1., .45 + .55 * smoothstep(.02, .3, abs(vLocal.z) + r * .35), flat_);
  vec3 c = env * F * 1.12 * hollow;
  c += sunSpark(n, eye, ndv, rough) * lit * F;
  c += sunSpark(safeNorm(n + spoke * .12 * flat_), eye, ndv, rough + .1) * lit * F * .5;
  c += lampSpark(vPos, n, eye, 40.) * (alloy + .1);
  if (clear_ > .5) {
    float through = pow(max(dot(-eye, uToSun), 0.), 3.) * lit;
    float sink = smoothstep(.14, .24, r) * mix(.35, 1., smoothstep(.3, .78, r));
    vec3 gem = vec3(.3, .002, .012) * (vAmb * .7 + uSky * .14 + uSun * lit * (.1 + 1.3 * through));
    c += gem * sink * (.45 + 1.3 * (1. - ndv));
  }
  c += vec3(.3, .72, 1.) * cold * (.03 + .9 * pow(1. - ndv, 3.)) * uGain;
  finish(tame(c, 6. * uGain, 30. * uGain), 1.);
}`

const DIAL_F =
  LIGHT +
  TOWN +
  CHIP +
  `
uniform sampler2D tDial;
varying vec3 vPos, vN, vBary, vAmb;
varying vec4 vHow;
varying vec2 vLoc;
varying float vSide;
void main() {
  float keep = chip(vBary, vLoc, vHow.y);
  if (length(vLoc) > 1. || keep < 0. || vHow.x > .5) discard;
  vec3 eye = normalize(cameraPosition - vPos);
  vec3 n = normalize(vN);
  float front = step(0., vSide);
  if (dot(n, eye) < 0.) n = -n;
  float lit = vHow.z;
  vec3 paint = texture(tDial, vLoc * .5 + .5).rgb;
  vec3 back = vec3(.4, .375, .32) * (.75 + .5 * texture(tNoise, vLoc + vHow.y).r);
  vec3 base = mix(back, paint, front);
  vec4 worn = texture(tNoise, vLoc * 1.9 + vHow.y * 3.);
  float lip = .008 + .11 * smoothstep(.42, .8, worn.r * .65 + worn.a * .35) + .02 * worn.g;
  float fine = max(fwidth(keep), 1e-4);
  float bare = 1. - smoothstep(lip - fine, lip + fine, keep);
  float snap = (1. - smoothstep(lip, lip + .03, keep)) * (1. - bare);
  base = mix(base * (1. - snap * .25), vec3(.2, .085, .04) * (.6 + .8 * worn.g), bare);
  float ndv = max(dot(n, eye), 1e-3);
  float F = .05 + .95 * pow(1. - ndv, 5.);
  vec3 wash = mix(uEarth, uSky, n.y * .5 + .5) * .35 + vAmb * .9;
  vec3 c = base * (wash + uSun * lit * max(dot(n, uToSun), 0.) + flashes(vPos));
  float gloss = (.35 + .65 * front) * (1. - bare);
  c += town(reflect(-eye, n), .1, vAmb) * mix(vec3(F), vec3(.5, .24, .14) * .5, bare) * mix(gloss, 1., bare);
  c += sunSpark(n, eye, ndv, .14 + bare * .3) * lit * F * mix(gloss, 2.5, bare);
  finish(tame(c, 6. * uGain, 20. * uGain), 1.);
}`

const CRYSTAL_F =
  LIGHT +
  GRAB +
  TOWN +
  CHIP +
  `
varying vec3 vPos, vN, vBary, vAmb;
varying vec4 vHow;
varying vec2 vLoc;
void main() {
  float keep = chip(vBary, vLoc, vHow.y);
  if (keep < 0. || vHow.x > .5) discard;
  vec3 eye = normalize(cameraPosition - vPos);
  vec3 n = normalize(vN);
  if (dot(n, eye) < 0.) n = -n;
  float lit = vHow.z;
  vec3 px = dFdx(vPos), py = dFdy(vPos);
  vec3 r1 = cross(py, n), r2 = cross(n, px);
  vec3 inward = safeNorm((r1 * dFdx(keep) + r2 * dFdy(keep)) * sign(dot(px, r1)));
  vec4 rough = texture(tNoise, vLoc * 2.3 + vHow.y);
  float bevel = (1. - smoothstep(0., .03 + .05 * rough.r, keep));
  float ripple = sin(keep * 260. + rough.g * 9.) * bevel * .18;
  vec3 bn = normalize(n - inward * (bevel * 1.1 + ripple));
  float ndv = max(dot(bn, eye), 1e-3);
  float F = .04 + .96 * pow(1. - ndv, 5.);
  float line = exp(-sq((keep / max(fwidth(keep), 1e-5) - 1.) / 1.1)) * (.25 + .75 * smoothstep(.35, .7, rough.a));
  vec3 c = town(reflect(-eye, bn), .02 + bevel * .25, vAmb) * min(F * 1.7, 1.);
  c += sunSpark(bn, eye, ndv, .09 + bevel * .2) * lit * (F + bevel * .05);
  c += lampSpark(vPos, bn, eye, 60.) * (F + .03);
  vec3 inner = town(safeNorm(inward - eye * .6 + n * .4), .6, vAmb) * vec3(.66, .8, .76);
  c += inner * line * .55;
  if (uGrab.z > .5) {
    vec2 tilt = (viewMatrix * vec4(bn, 0.)).xy * (.006 + .05 * bevel);
    vec3 seen = min(behind(gl_FragCoord.xy * uGrab.xy + tilt), vec3(6. * uGain));
    c += mix(seen, inner, bevel * .3) * (1. - F) * mix(vec3(.95, .97, .96), vec3(.72, .84, .8), bevel);
    finish(tame(c, 4. * uGain, 14. * uGain), 1.);
    return;
  }
  c += inner * bevel * .25;
  finish(tame(c, 4. * uGain, 14. * uGain), sat(.04 + F + bevel * .4 + line * .2));
}`

function solid(u: Uniforms, vert: string, frag: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: u,
    vertexShader: vertex(vert),
    fragmentShader: fragment(frag),
    side: DoubleSide,
  })
}

export const partMaterial = (u: Uniforms): ShaderMaterial => solid(u, PART_V, FRAG)
export const springMaterial = (u: Uniforms): ShaderMaterial => solid(u, SPRING_V, FRAG)
export const dialMaterial = (u: Uniforms, paint: Texture): ShaderMaterial =>
  solid({ ...u, tDial: { value: paint }, uBend: { value: 0.07 } }, SHARD_V, DIAL_F)
export const crystalMaterial = (u: Uniforms): ShaderMaterial =>
  overlay({ ...u, uBend: { value: 0.55 } }, SHARD_V, CRYSTAL_F)
