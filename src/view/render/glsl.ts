export const SCREEN = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

export const COMMON = `
precision highp float;
precision highp int;
precision highp sampler2D;
varying vec2 vUv;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float luma(vec3 c) { return dot(c, LUMA); }
bool broken(float x) { return (floatBitsToUint(x) & 0x7fffffffu) > 0x7f800000u; }
bool endless(float x) { return (floatBitsToUint(x) & 0x7fffffffu) >= 0x7f800000u; }
float sane1(float x, float top) { return broken(x) ? 0.0 : clamp(x, 0.0, top); }
vec3 sane(vec3 c, float top) {
  if (broken(c.r) || broken(c.g) || broken(c.b)) return vec3(0.0);
  return clamp(c, 0.0, top);
}
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`

export const VIEW = `
uniform highp sampler2D depthMap;
uniform vec4 lens;
uniform vec2 shift;
uniform vec2 fullSize;
float viewDepth(float d) { return lens.w / max(lens.z - (d * 2.0 - 1.0), 1e-7); }
float depthAt(ivec2 p) { return viewDepth(texelFetch(depthMap, clamp(p, ivec2(0), ivec2(fullSize) - 1), 0).r); }
vec3 viewRay(vec2 uv) { return vec3((uv * 2.0 - 1.0 + shift) * lens.xy, -1.0); }
`
