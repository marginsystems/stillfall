import { VIEW } from './glsl.ts'
import { glf } from './pass.ts'
import { AIR } from './tune.ts'

export const ROOMS = 6
export const SHAFT = { reach: 80, steps: 28, indoorSteps: 24, indoorReach: 40, height: 12, open: 0.25, gap: 1.8 }

const f = glf

const MEDIUM = `
uniform mat4 eyeWorld;
uniform vec3 toSun;
uniform vec4 medium;
float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5);
}
float shaftDensity(float y) { return exp(-max(y, 0.0) / ${f(SHAFT.height)}); }
float shaftFade(float t) { float u = clamp(t / ${f(SHAFT.reach)}, 0.0, 1.0); return (1.0 - u * u) / (1.0 + t * 0.03) * smoothstep(0.5, 6.0, t); }
`

const STORED = `
uniform sampler2D shadowMap;
float stored(vec2 uv) {
  vec4 v = textureLod(shadowMap, uv, 0.0);
#ifdef VARIANCE
  return v.x + v.y / 255.0;
#else
  return dot(v, vec4(0.99609375, 0.99609375 / 256.0, 0.99609375 / 65536.0, 1.0 / 16777216.0));
#endif
}`

export const CLUTTER = `${STORED}
uniform mat4 unshadow;
uniform float spreadUv;
void main() {
  float cover = 0.0, high = 0.0;
  for (int i = 0; i < 24; i++) {
    float u = (float(i) + 0.5) / 24.0;
    float a = float(i) * 2.3999632;
    vec2 uv = clamp(vUv + vec2(cos(a), sin(a)) * sqrt(u) * spreadUv, 0.001, 0.999);
    float d = stored(uv);
    float y = d > 0.9999 ? 0.0 : (unshadow * vec4(uv, d, 1.0)).y;
    float tall = smoothstep(1.5, 5.0, y);
    cover += tall;
    high += max(y, 0.0) * tall;
  }
  gl_FragColor = vec4(cover / 24.0, high / max(cover, 1e-3), 0.0, 1.0);
}`

export const GATHER_AIR = `${VIEW}${MEDIUM}${STORED}
uniform sampler2D clutterMap;
uniform sampler2D sceneMap;
uniform sampler2D blueMap;
uniform sampler2D cloudMap;
uniform mat4 shadowMatrix;
uniform vec4 shade;
uniform vec2 anchorUv;
uniform vec4 contact;
uniform vec3 roomLo[${ROOMS}];
uniform vec3 roomHi[${ROOMS}];
uniform int rooms;
uniform float openDust;
uniform float clock;
uniform float turn;
uniform int divisor;

vec3 placeAt(ivec2 p, float z) { return viewRay((vec2(p) + 0.5) / fullSize) * z; }

float occlusion(ivec2 p, float z, vec2 jitter) {
  float reach = min(contact.x, z * 0.6);
  float wide = min(reach * contact.y / z, fullSize.y * 0.12);
  if (z > contact.z || wide < 2.5) return 1.0;
  vec3 P = placeAt(p, z);
  vec3 V = -normalize(P);
  float l = depthAt(p - ivec2(1, 0)), r = depthAt(p + ivec2(1, 0));
  float b = depthAt(p - ivec2(0, 1)), t = depthAt(p + ivec2(0, 1));
  vec3 dx = abs(l - z) < abs(r - z) ? P - placeAt(p - ivec2(1, 0), l) : placeAt(p + ivec2(1, 0), r) - P;
  vec3 dy = abs(b - z) < abs(t - z) ? P - placeAt(p - ivec2(0, 1), b) : placeAt(p + ivec2(0, 1), t) - P;
  vec3 N = cross(dx, dy);
  float nl = length(N);
  if (nl < 1e-12) return 1.0;
  N /= nl;
  if (dot(N, V) < 0.0) N = -N;
  float open = 0.0;
  ivec2 end = ivec2(fullSize) - 1;
  for (int i = 0; i < 2; i++) {
    float a = (float(i) + jitter.x) * 1.5707963;
    vec2 way = vec2(cos(a), sin(a));
    vec3 D = vec3(way, 0.0);
    vec3 O = D - V * dot(D, V);
    vec3 A = normalize(cross(O, V));
    vec3 Q = N - A * dot(N, A);
    float len = length(Q);
    float c = clamp(dot(Q, V) / max(len, 1e-4), 0.0, 1.0);
    float n = (dot(O, Q) < 0.0 ? -1.0 : 1.0) * acos(c);
    vec2 low = vec2(cos(n + 1.5707963), cos(n - 1.5707963));
    vec2 top = low;
    for (int s = 0; s < 5; s++) {
      float u = (float(s) + jitter.y) / 5.0;
      vec2 o = way * max(u * u * wide, float(s + 1) * 1.5);
      for (int side = 0; side < 2; side++) {
        ivec2 q = p + ivec2(round(side == 0 ? o : -o));
        if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, end))) continue;
        vec3 d = placeAt(q, depthAt(q)) - P;
        float dist = length(d);
        float w = clamp((reach - dist) / (reach * 0.6), 0.0, 1.0);
        top[side] = max(top[side], mix(low[side], dot(d, V) / max(dist, 1e-5), w));
      }
    }
    float h0 = -acos(clamp(top.y, -1.0, 1.0));
    float h1 = acos(clamp(top.x, -1.0, 1.0));
    open += len * 0.25 * ((c + 2.0 * h0 * sin(n) - cos(2.0 * h0 - n)) + (c + 2.0 * h1 * sin(n) - cos(2.0 * h1 - n)));
  }
  return open * 0.5;
}


float sunlit(vec3 s) {
  vec2 e = min(s.xy, 1.0 - s.xy);
  float edge = min(e.x, e.y);
  if (edge <= 0.0 || s.z >= 1.0) return 1.0;
  float lit = step(s.z + shade.y, stored(s.xy));
  return mix(1.0, lit, smoothstep(0.0, 0.08, edge) * shade.z);
}

float insideSun(vec3 s) {
  if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 0.0;
  return step(s.z + shade.y, stored(s.xy)) * shade.z;
}

vec2 span(vec3 o, vec3 inv, vec3 lo, vec3 hi) {
  vec3 a = (lo - o) * inv, b = (hi - o) * inv;
  vec3 n = min(a, b), x = max(a, b);
  return vec2(max(max(n.x, n.y), max(n.z, 0.0)), min(min(x.x, x.y), x.z));
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  ivec2 p = min(cell * divisor + divisor / 2, ivec2(fullSize) - 1);
  vec2 uv = (vec2(p) + 0.5) / fullSize;
  float z = depthAt(p);
  vec2 jitter = texelFetch(blueMap, cell & 31, 0).rg;
  ivec2 q4 = cell & 3;
  int bayer = ((q4.x ^ q4.y) & 1) * 8 + (q4.y & 1) * 4 + (((q4.x ^ q4.y) >> 1) & 1) * 2 + ((q4.y >> 1) & 1);
  float tile = (float(bayer) + 0.5) / 16.0;
  float open = occlusion(p, z, vec2(fract(tile + turn), fract(float((bayer * 7 + 3) & 15) / 16.0 + 0.03 + turn * 1.618)));
  float fade = (1.0 - smoothstep(contact.z * 0.5, contact.z, z));
  float bright = luma(sane(textureLod(sceneMap, uv, 0.0).rgb, 60000.0)) * contact.w;
  open = mix(1.0, open, fade * mix(1.0, 0.35, smoothstep(0.25, 1.2, bright)));

  float outer = 0.0, inner = 0.0;
  vec3 ray = viewRay(uv);
  float stretch = length(ray);
  vec3 dir = mat3(eyeWorld) * (ray / stretch);
  vec3 eye = eyeWorld[3].xyz;
  float dist = z * stretch;
  float jit = fract(jitter.x + turn);
  float jit2 = fract(jitter.y + turn);

  vec3 s0 = (shadowMatrix * vec4(eye, 1.0)).xyz;
  vec3 sd = mat3(shadowMatrix) * dir;
  vec3 inv = 1.0 / (dir + vec3(equal(dir, vec3(0.0))) * 1e-6);

  vec4 hits = vec4(0.0);
  vec4 ends = vec4(-1.0);
  float first = 1e9, last = -1.0;
  int found = 0;
  for (int i = 0; i < ${ROOMS}; i++) {
    if (i >= rooms || found > 3) break;
    vec2 h = span(eye, inv, roomLo[i], roomHi[i]);
    h.y = min(h.y, min(dist, ${f(SHAFT.indoorReach)}));
    if (h.y > h.x) {
      hits[found] = h.x;
      ends[found] = h.y;
      first = min(first, h.x);
      last = max(last, h.y);
      found++;
    }
  }

  float far = shade.x > 0.5 ? min(dist, ${f(SHAFT.reach)}) : 0.0;
  float prev = 0.0;
  for (int i = 0; i < ${SHAFT.steps}; i++) {
    float u1 = float(i + 1) / ${f(SHAFT.steps)};
    float next = ${f(SHAFT.reach)} * u1 * (0.35 + 0.65 * u1);
    if (prev >= far) break;
    float stop = min(next, far);
    float len = stop - prev;
    float t = prev + len * jit;
    prev = next;
    vec4 inside = step(hits, vec4(t)) * step(vec4(t), ends);
    float roof = max(max(inside.x, inside.y), max(inside.z, inside.w));
    float y = eye.y + dir.y * t;
    if (roof > 0.5) continue;
    float w = shaftDensity(y) * shaftFade(t) * len;
    vec3 s = s0 + sd * t;
    float lit = sunlit(s);
    if (lit <= 0.0) continue;
    vec2 m = s.xy * shade.w - anchorUv;
    float wisp = textureLod(cloudMap, m * 0.035 + vec2(clock * 0.003, clock * 0.001), 0.0).g;
    vec2 crowd = textureLod(clutterMap, s.xy, 0.0).rg;
    float gap = smoothstep(0.2, 0.7, crowd.r) * (1.0 - smoothstep(crowd.g * 0.7, crowd.g + 2.0, y));
    gap *= step(0.0, min(min(s.x, s.y), 1.0 - max(s.x, s.y)));
    outer += w * lit * (0.5 + 1.0 * wisp) * (${f(SHAFT.open)} + ${f(SHAFT.gap)} * gap * (0.4 + 1.2 * smoothstep(0.3, 0.75, wisp)));
  }

  if (shade.x > 0.5) {
    if (openDust > 0.0 && found == 0) {
      first = 0.0;
      last = min(dist, 14.0);
      hits.x = 0.0;
      ends.x = last;
      found = 1;
    }
    if (found > 0 && last > first) {
      float len = (last - first) / ${f(SHAFT.indoorSteps)};
      float scale = openDust > 0.0 ? openDust : 1.0;
      for (int i = 0; i < ${SHAFT.indoorSteps}; i++) {
        float t = first + (float(i) + jit2) * len;
        vec4 inside = step(hits, vec4(t)) * step(vec4(t), ends);
        if (dot(inside, vec4(1.0)) < 0.5) continue;
        vec3 s = s0 + sd * t;
        float lit = insideSun(s);
        if (lit <= 0.0) continue;
        vec3 w = eye + dir * t;
        vec2 beam = s.xy * shade.w - anchorUv;
        float streak = textureLod(cloudMap, beam * vec2(0.23, 0.17) + vec2(clock * 0.004, 0.0), 0.0).r;
        float drift = textureLod(cloudMap, w.xz * 0.13 + vec2(w.y * 0.09 + clock * 0.01, clock * 0.006), 0.0).g;
        float dust = (0.3 + 1.5 * smoothstep(0.25, 0.8, streak)) * (0.5 + 1.0 * drift);
        inner += lit * dust * len * scale * smoothstep(0.2, 1.5, t) * (1.0 - smoothstep(25.0, ${f(SHAFT.indoorReach)}, t));
      }
    }
  }
  gl_FragColor = vec4(open, outer, inner, min(z, 8000.0));
}`

export const SMOOTH_AIR = `
uniform sampler2D source;
uniform ivec2 along;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 end = textureSize(source, 0) - 1;
  vec4 me = texelFetch(source, p, 0);
  float a = texelFetch(source, clamp(p - along, ivec2(0), end), 0).a;
  float b = texelFetch(source, clamp(p + along, ivec2(0), end), 0).a;
  float da = me.a - a, db = b - me.a;
  float tilt = abs(da) < abs(db) ? da : db;
  float k = 1.0 / (me.a * 0.03 + 0.01);
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec4 t = texelFetch(source, clamp(p + along * i, ivec2(0), end), 0);
    float off = abs(t.a - me.a - tilt * float(i)) * k;
    float w = exp(-float(i * i) * 0.16) * (1.0 - smoothstep(0.6, 1.6, off)) + 1e-5;
    sum += t.rgb * w;
    all += w;
  }
  gl_FragColor = vec4(sum / all, me.a);
}`

export const SETTLE_AIR = `${VIEW}
uniform sampler2D source;
uniform sampler2D past;
uniform mat4 eyeWorld;
uniform mat4 pastView;
uniform float keep;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(source, 0);
  vec4 me = texelFetch(source, p, 0);
  if (keep <= 0.0) { gl_FragColor = me; return; }
  vec3 lo = me.rgb, hi = me.rgb;
  for (int i = 0; i < 4; i++) {
    ivec2 o = i == 0 ? ivec2(2, 0) : i == 1 ? ivec2(-2, 0) : i == 2 ? ivec2(0, 2) : ivec2(0, -2);
    vec3 t = texelFetch(source, clamp(p + o, ivec2(0), size - 1), 0).rgb;
    lo = min(lo, t);
    hi = max(hi, t);
  }
  vec2 uv = (vec2(p) + 0.5) / vec2(size);
  vec4 world = eyeWorld * vec4(viewRay(uv) * me.a, 1.0);
  vec4 c = pastView * world;
  vec2 q = c.xy / max(c.w, 1e-4) * 0.5 + 0.5;
  if (c.w <= 0.0 || any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) { gl_FragColor = me; return; }
  vec4 old = textureLod(past, q, 0.0);
  float trust = keep * (1.0 - smoothstep(0.04, 0.12, abs(old.a - c.w) / c.w));
  vec3 pad = (hi - lo) * 0.25 + 0.01;
  vec3 held = clamp(old.rgb, lo - pad, hi + pad);
  if (endless(held.r) || endless(held.g) || endless(held.b)) trust = 0.0;
  gl_FragColor = vec4(trust > 0.0 ? mix(me.rgb, held, trust) : me.rgb, me.a);
}`

export const LAY_AIR = `${VIEW}${MEDIUM}
uniform sampler2D airMap;
uniform sampler2D skyMap;
uniform vec3 skyTint;
uniform vec3 sunTint;
uniform vec3 shaftTint;
uniform vec3 dustTint;
uniform vec4 mixAir;
uniform vec4 limits;
uniform float divisor;

float layer(float density, float scale, float y0, float dy, float d) {
  float k = 1.0 / scale;
  float start = density * exp(-k * max(y0, -20.0));
  float slope = k * dy * d;
  float shape = abs(slope) < 1e-3 ? 1.0 - slope * 0.5 : (1.0 - exp(-clamp(slope, -20.0, 80.0))) / slope;
  return start * d * shape;
}

float thickness(float y0, float dy, float d) {
  d = d * d / (d + ${f(AIR.clear)});
  float tau = (layer(${f(AIR.haze)}, ${f(AIR.hazeHeight)}, y0, dy, d) + layer(${f(AIR.mist)}, ${f(AIR.mistHeight)}, y0, dy, d)) * medium.x;
  float q = tau / ${f(AIR.deepest)};
  q *= q;
  return tau * inversesqrt(sqrt(1.0 + q * q));
}

float openShaft(float y0, float dy, float d) {
  float far = min(d, ${f(SHAFT.reach)});
  float sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float t = (float(i) + 0.5) / 6.0 * far;
    sum += shaftDensity(y0 + dy * t) * shaftFade(t);
  }
  return sum * far / 6.0;
}

vec3 upsample(vec2 frag, float z) {
  ivec2 end = textureSize(airMap, 0) - 1;
  vec2 h = (frag - 0.5 - floor(divisor * 0.5)) / divisor;
  vec2 base = floor(h);
  vec2 w2 = h - base;
  vec3 sum = vec3(0.0), any3 = vec3(0.0);
  float all = 0.0, nearest = 1e9;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    vec4 t = texelFetch(airMap, clamp(ivec2(base) + o, ivec2(0), end), 0);
    vec2 s = mix(1.0 - w2, w2, vec2(o));
    float gap = abs(t.a - z) / z;
    float w = (s.x * s.y + 0.02) * exp(-gap * 18.0);
    sum += t.rgb * w;
    all += w;
    if (gap < nearest) { nearest = gap; any3 = t.rgb; }
  }
  return all > 1e-3 ? sum / all : any3;
}

vec3 horizon(vec3 dir) {
  float az = atan(dir.z, dir.x) / 6.2831853 + 0.5;
  float el = asin(clamp(dir.y, 0.0, 1.0));
  return textureLod(skyMap, vec2(az, clamp((el - 0.03) / 0.57, 0.13, 0.87)), 0.0).rgb;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float raw = texelFetch(depthMap, p, 0).r;
  float z = viewDepth(raw);
  vec3 ray = viewRay(vUv);
  float stretch = length(ray);
  vec3 dir = mat3(eyeWorld) * (ray / stretch);
  float y0 = eyeWorld[3].y;
  float dist = z * stretch;
  vec3 air = upsample(gl_FragCoord.xy, min(z, 8000.0));

  float sky = max(step(0.999999, raw), smoothstep(limits.x, limits.y, dist));
  float c = dot(dir, toSun);

  float reach = min(dist, ${f(AIR.skyReach)});
  float tau = thickness(y0, dir.y, reach);
  float band = exp(-max(dir.y, 0.0) * 14.0);
  float skyTau = min(thickness(y0, max(dir.y, 0.0), ${f(AIR.skyReach)}), 3.0) * band * mixAir.z;
  tau = mix(tau, skyTau, sky);
  float through = exp(-tau);

  float expected = openShaft(y0, dir.y, dist);
  float litAir = air.g;
  float seen = medium.y > 0.0 && expected > 0.05 ? clamp(litAir / (expected * ${f(SHAFT.open)}), 0.0, 1.0) : 1.0;
  float nearTau = min(tau, thickness(y0, dir.y, min(dist, ${f(SHAFT.reach)})));
  float nearShare = tau > 1e-5 ? nearTau / tau : 1.0;
  float sunShare = mix(1.0, seen, nearShare);

  vec3 ambient = skyTint;
  if (mixAir.y > 0.0) {
    vec3 real = horizon(dir) * mixAir.w;
    float level = luma(skyTint);
    vec3 cool = skyTint * (luma(real) / max(level, 1e-6));
    ambient = mix(skyTint, mix(cool, real, 0.15), mixAir.y);
  }
  ambient *= mix(0.8, 1.0, sunShare);

  float phase = hg(c, ${f(AIR.anisotropy)}) * 0.8 + hg(c, 0.85) * 0.08;
  vec3 inscatter = ambient + sunTint * min(phase, 9.0) * sunShare;
  vec3 light = inscatter * (1.0 - through);

  float beam = hg(c, 0.6) * 0.5 + 0.3;
  float glow = litAir * medium.y * min(beam, 3.5);
  light += shaftTint * (1.0 - exp(-glow)) * (1.0 - sky * 0.5);

  float dust = air.b * medium.z;
  float dustPhase = hg(c, 0.5) * 0.55 + 0.5;
  light += dustTint * (1.0 - exp(-dust * dustPhase)) * medium.w;

  float ao = mix(1.0, pow(clamp(air.r, 0.0, 1.0), 1.6), mixAir.x * (1.0 - sky));
  float veil = dist > ${f(AIR.farFrom)} && sky < 0.5 ? 0.99 : 1.0;
  gl_FragColor = vec4(sane(light, 2000.0), clamp(through * ao, 0.0, veil));
}`
