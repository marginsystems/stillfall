import { CHROMA, FILM, RANGE } from './film.ts'
import { glf as f } from './pass.ts'
import { VIEW } from './glsl.ts'
import { AIR } from './tune.ts'
import type { Rgb } from './tune.ts'

const v3 = (c: Rgb): string => `vec3(${c.map(f).join(', ')})`

export const GRADE = `${VIEW}uniform sampler2D sceneMap;
uniform sampler2D bloomMap;
uniform sampler2D eyeMap;
uniform vec2 texel;
uniform vec4 mood;
uniform vec4 lensFx;
uniform vec4 jolt;
uniform vec4 film;
uniform vec2 drift;
uniform vec4 pulse;
uniform vec2 place;
uniform float starry;
uniform float light;

const float PIVOT = ${f(FILM.pivot)};
const float TOP = ${f(FILM.top)};
const float BEND = ${f(FILM.top / FILM.mid - 1)};

vec3 curve(vec3 x, float slope) {
  vec3 s = log2(clamp(x, 1e-6, 4000.0) / PIVOT);
  vec3 z = exp2(s * slope * (1.0 - ${f(FILM.toe)} * smoothstep(0.0, ${f(FILM.toeStops)}, -s)));
  return TOP * z / (z + BEND);
}

float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
float below(float lo, float hi, float x) { return 1.0 - smoothstep(lo, hi, x); }

const mat3 TO_2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
const mat3 FROM_2020 = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const mat3 INSET = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
const mat3 OUTSET = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));

vec3 sigmoid(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 agx(vec3 c, float punch, float sat) {
  c = INSET * (TO_2020 * c);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  c = max(sigmoid(c), 0.0);
  c = pow(c, vec3(punch));
  float l = luma(c);
  c = l + sat * (c - l);
  c = OUTSET * c;
  c = pow(max(c, 0.0), vec3(2.2));
  return clamp(FROM_2020 * c, 0.0, 1.0);
}

float ember(vec3 c) {
  float g = c.g / max(c.r, 1e-5), b = c.b / max(c.r, 1e-5);
  return below(0.05, 0.3, b) * below(0.35, 0.6, g) * step(1e-4, c.r);
}

vec3 gentle(vec3 c, float slow, float cinema) {
  float hot = luma(c);
  if (hot > 0.9) c *= (0.9 + (hot - 0.9) / (1.0 + (hot - 0.9) * 0.35)) / hot;
  vec3 t = agx(c * 1.32, 1.42 + cinema * 0.08 + slow * 0.08, 1.36 + cinema * 0.05);
  float l = luma(t);
  float toning = 1.0 + cinema * 0.8;
  t *= mix(vec3(1.0), vec3(0.93, 0.99, 1.08), (1.0 - smoothstep(0.0, 0.22, l)) * toning * 0.9);
  t *= mix(vec3(1.0), vec3(1.045, 1.0, 0.94), smoothstep(0.18, 0.75, l) * min(toning, 1.5));
  return clamp(t, 0.0, 1.0);
}

vec3 filmic(vec3 c, float slope, float channel) {
  float l = luma(c);
  float tl = curve(vec3(l), slope).x;
  vec3 t = mix(c * (tl / max(l, 1e-6)), curve(c, slope), channel);
  float mx = peak(t);
  if (mx > 1.0) t = mix(t, vec3(tl), clamp((mx - 1.0) / max(mx - tl, 1e-4), 0.0, 1.0));
  return clamp(t, 0.0, 1.0);
}

vec3 relight(vec3 c, float l) { return c * (l / max(luma(c), 1e-6)); }

vec3 encode(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}

float gain;
float sq(float x) { return x * x; }
vec3 fetch(vec2 uv) { return sane(textureLod(sceneMap, uv, 0.0).rgb, 60000.0) * gain; }
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 unsquash(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }

float stroke(float d, float w, float px) { return clamp((w - abs(d)) / px + 0.5, 0.0, 1.0); }

float reticle(vec2 q, float px) {
  vec2 a = abs(q);
  float thin = max(0.0011, px * 0.55);
  float post = 0.0065;
  float reachPost = 0.62;
  float ink = max(stroke(q.x, thin, px), stroke(q.y, thin, px));
  float heavy = max(px * 0.8, post);
  float side = stroke(q.y, heavy, px) * smoothstep(reachPost - px, reachPost + px, a.x);
  float low = stroke(q.x, heavy, px) * smoothstep(reachPost - px, reachPost + px, -q.y);
  float high = stroke(q.x, heavy * 0.7, px) * smoothstep(reachPost + 0.1 - px, reachPost + 0.1 + px, q.y);
  ink = max(ink, max(side, max(low, high)));
  float gapMil = 0.1;
  vec2 cellId = clamp(floor(a / gapMil + 0.5), 1.0, 5.0);
  float dotR = max(0.0062, px * 1.3);
  float dx = length(vec2(a.x - cellId.x * gapMil, q.y));
  float dy = length(vec2(q.x, a.y - cellId.y * gapMil));
  ink = max(ink, stroke(min(dx, dy), dotR, px));
  float halfX = clamp(floor(a.x / (gapMil * 0.5) + 0.5), 1.0, 11.0) * gapMil * 0.5;
  float tick = stroke(a.x - halfX, thin, px) * stroke(q.y, 0.012, px);
  float halfY = clamp(floor(a.y / (gapMil * 0.5) + 0.5), 1.0, 11.0) * gapMil * 0.5;
  tick = max(tick, stroke(a.y - halfY, thin, px) * stroke(q.x, 0.012, px));
  return max(ink, tick * 0.85);
}

float chart(vec2 q, float px) {
  float r = length(q);
  float thin = max(0.0009, px * 0.5);
  float hair = max(stroke(q.x, thin, px), stroke(q.y, thin, px)) * smoothstep(0.035, 0.035 + px, r);
  float turn = atan(q.x, q.y) * 9.5492966;
  float minute = floor(turn + 0.5);
  float off = (turn - minute) * r / 9.5492966;
  float hour = step(abs(mod(minute + 2.5, 5.0) - 2.5), 0.25);
  float dial = stroke(off, thin * mix(1.0, 2.4, hour), px) * stroke(r - 0.9, mix(0.012, 0.03, hour), px);
  float near = stroke(off, thin, px) * hour * stroke(r - 0.32, 0.018, px);
  float rings = max(stroke(r - 0.32, thin * 0.8, px), stroke(r - 0.93, thin * 0.8, px)) * 0.7;
  float drop = clamp(floor(-q.y / 0.08 + 0.5), 1.0, 9.0) * 0.08;
  float rungs = stroke(q.y + drop, thin, px) * stroke(q.x, mix(0.05, 0.012, drop / 0.72), px);
  return max(max(hair, rungs), max(max(dial, near), rings));
}

void main() {
  float hurt = mood.y, flash = mood.z, scope = mood.w;
  float cinema = lensFx.x, shake = lensFx.y, fade = lensFx.z, clock = lensFx.w;
  float aspect = texel.y / texel.x;
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float r = length(p) / length(vec2(aspect, 1.0) * 0.5);

  float bar = film.w;
  if (vUv.y < bar - texel.y || vUv.y > 1.0 - bar + texel.y) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

  vec4 adapted = textureLod(eyeMap, vec2(0.5), 0.0);
  gain = adapted.g * film.x;
  if (endless(gain)) gain = 1.0;

  vec2 uv = 0.5 + (vUv - 0.5) * (1.0 - shake * 0.03) + jolt.xy;
  float split = 0.0;
  float rim = 0.0;
  float lensR = mix(1.25, 0.465, scope * scope * (3.0 - 2.0 * scope)) * min(1.0, aspect * 1.05);
  vec2 q = p / lensR;
  float lr = length(q);

  if (scope > 0.0) {
    if (lr > 1.02 && scope > 0.98) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    rim = smoothstep(0.45, 1.0, lr) * scope;
    float k = lr * lr;
    uv = 0.5 + (uv - 0.5) * (1.0 - scope * 0.04 * k * k + scope * 0.008);
    split += scope * 0.002 * k * k;
  }

  float lag = r - pulse.x;
  float slow = mix(pulse.z, pulse.w, smoothstep(-0.3, 0.0, lag));
  float crest = 0.0, swell = 0.0;
  if (pulse.y > 0.001) {
    float trail = max(-lag, 0.0);
    crest = exp(-sq(lag * 16.0)) * pulse.y;
    swell = exp(-trail * 5.0) * (1.0 - smoothstep(-0.05, 0.03, lag)) * pulse.y;
    float ring = sin(trail * 40.0) * exp(-trail * 9.0) * pulse.y;
    vec2 away = p / max(length(p), 1e-4) / vec2(aspect, 1.0);
    uv -= away * ring * 0.016 * smoothstep(0.0, 0.12, r);
    split += abs(ring) * 0.0016 + crest * 0.002;
  }
  split += slow * 0.0008 * smoothstep(0.5, 1.0, r);

  vec3 c = vec3(0.0);
  float crisp = film.z * (1.0 - shake) * (1.0 - rim);
  if (shake > 0.002) {
    vec2 along = jolt.zw;
    float n = ign(gl_FragCoord.xy);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float t = (float(i) + n) / 8.0 - 0.5;
      sum += squash(fetch(uv + along * t + (uv - 0.5) * t * shake * 0.012));
    }
    c = unsquash(sum / 8.0);
  } else if (crisp > 0.0) {
    vec3 m = squash(fetch(uv));
    vec3 n = squash(fetch(uv + vec2(0.0, texel.y))), s = squash(fetch(uv - vec2(0.0, texel.y)));
    vec3 e = squash(fetch(uv + vec2(texel.x, 0.0))), w = squash(fetch(uv - vec2(texel.x, 0.0)));
    vec3 lo = min(m, min(min(n, s), min(e, w))), hi = max(m, max(max(n, s), max(e, w)));
    vec3 avg = (n + s + e + w) * 0.25;
    float range = luma(hi - lo);
    float room = smoothstep(0.01, 0.05, range) * (1.0 - smoothstep(0.12, 0.4, range));
    vec3 sharp = clamp(m + (m - avg) * crisp * room, lo, hi);
    vec3 peak = max(max(n, s), max(e, w));
    float spark = smoothstep(0.08, 0.3, luma(m - peak));
    c = unsquash(mix(sharp, min(m, peak * 1.08), spark * 0.7));
  } else c = fetch(uv);
  if (split > 1e-5) {
    vec2 o = (uv - 0.5) * split * 2.0;
    vec3 rr = fetch(uv + o), bb = fetch(uv - o);
    vec3 r2 = fetch(uv + o * 0.5), b2 = fetch(uv - o * 0.5);
    c = vec3(mix(rr.r, r2.r, 0.4), c.g, mix(bb.b, b2.b, 0.4));
  }

  vec3 glow = textureLod(bloomMap, uv, 0.0).rgb;
  vec3 held = vec3(0.0);
  if (slow > 0.0) {
    held = c * (1.0 - film.y * 0.48) + glow * film.y * 1.375 * (1.0 + slow * 0.1 + cinema * 0.15);
    held *= 1.0 - smoothstep(0.35, 1.25, r) * (0.34 + cinema * 0.18);
    float hl = luma(held);
    float edge = smoothstep(0.2, 0.95, r);
    float keepCyan = clamp((min(held.g, held.b) - held.r) / max(hl, 1e-3), 0.0, 1.0);
    float keepWarm = clamp((held.r - held.b * 2.2) / max(hl, 1e-3) - 0.6, 0.0, 1.0) * smoothstep(0.3, 1.5, hl);
    held = mix(held, vec3(hl), slow * (0.15 + 0.35 * edge) * (1.0 - keepCyan * 0.7) * (1.0 - keepWarm * 0.8));
    held *= mix(vec3(1.0), mix(${v3(CHROMA.still)}, ${v3(CHROMA.stillLight)}, smoothstep(0.05, 1.0, hl)), slow * (1.0 - keepWarm * 0.8));
    held *= 1.0 + slow * (0.08 * (1.0 - smoothstep(0.02, 0.3, hl)) - 0.05);
    held.g *= 1.0 - 0.07 * slow * smoothstep(0.15, 0.7, (held.r - held.b) / max(hl, 1e-3)) * (1.0 - keepWarm);
    float breath = 0.5 + 0.5 * sin(clock * 2.8);
    held *= 1.0 - slow * (0.2 + 0.05 * breath) * smoothstep(0.5, 1.15, r);
  }
  c = c * (1.0 - film.y * 0.35) + glow * film.y * (1.0 + cinema * 0.15);

  float lift = 1.0 + crest * 1.5 + swell * 0.4;
  vec3 pale = mix(vec3(1.0), vec3(0.86, 1.02, 1.16), clamp(crest + swell * 0.6, 0.0, 1.0));
  c *= lift * pale;
  held = held * lift * pale + vec3(0.5, 0.8, 1.0) * crest * 0.03;

  float vig = smoothstep(0.3, 1.2, r);
  c *= 1.0 - vig * (${f(FILM.vignette)} + cinema * 0.15);

  float indoors = place.x;
  float far = 0.0;
  if (place.y > 0.0 && textureLod(sceneMap, uv, 0.0).a < 0.995) {
    float z = depthAt(ivec2(uv * fullSize)) * length(viewRay(uv));
    far = smoothstep(${f(AIR.farFrom)}, ${f(AIR.farTo)}, z) * (1.0 - smoothstep(2500.0, 2950.0, z));
  }
  float l = luma(c);
  float warm = ember(c);

  float most = mix(${f(RANGE.most)}, ${f(RANGE.mostInside)}, indoors);
  float stretch = endless(adapted.b) ? 1.0 : clamp(${f(RANGE.spread)} / max(adapted.b, 0.3), 1.0, most);
  float around = endless(adapted.a) ? ${f(RANGE.high)} : adapted.a;
  float push = clamp((log2(max(l, 1e-5)) - around) * (stretch - 1.0), -${f(RANGE.down)}, ${f(RANGE.up)});
  push = exp2(push * (1.0 - warm * 0.7)) * (1.0 + indoors * ${f(CHROMA.liftInside)});

  float earth = smoothstep(-0.05, 0.25, (c.r - c.b) / max(l, 1e-4));
  c = relight(c * mix(vec3(1.0), ${v3(CHROMA.balance)}, (1.0 - warm) * (1.0 - indoors)), l);
  float soil = mix(mix(${f(CHROMA.earth)}, ${f(CHROMA.sunlit)}, smoothstep(0.25, 0.9, l)), ${f(CHROMA.earthInside)}, indoors);
  float rest = mix(${f(CHROMA.other)}, ${f(CHROMA.otherInside)}, indoors);
  float chroma = mix(mix(rest, soil, earth) * (1.0 - far * 0.18), 1.0, warm);
  chroma *= mix(1.0, ${f(CHROMA.makeup)}, max(earth, indoors));
  c = max(mix(vec3(l), c, chroma), 0.0) * push;

  float spare = warm * 0.8;
  float wound = 0.0;
  if (hurt > 0.0) {
    float edge = smoothstep(0.25 - hurt * 0.12, 0.95, r);
    float drain = hurt * (0.15 + 0.75 * edge);
    c = mix(c, vec3(luma(c)), drain);
    held = mix(held, vec3(luma(held)), drain);
    wound = smoothstep(0.45 - hurt * 0.2, 1.05, r) * hurt * 0.88;
  }

  vec3 burstGain = mix(vec3(1.0), vec3(2.4, 1.9, 1.4), flash);
  vec3 burstLight = glow * flash * 1.2 + vec3(1.0, 0.62, 0.32) * (flash * flash * 0.45 + flash * 0.03) * (1.25 - 0.6 * r);
  c = c * burstGain + burstLight;
  held = held * burstGain + burstLight;
  spare = max(spare, clamp(flash * 2.0, 0.0, 1.0));

  if (scope > 0.0) {
    vec2 eyeOff = q - drift;
    float box = length(eyeOff);
    float shadow = smoothstep(0.78, 1.06, box);
    float tunnel = smoothstep(0.55, 1.0, lr);
    vec3 glass = mix(1.0, (1.0 - shadow * 0.85) * (1.0 - tunnel * tunnel * 0.4), scope) * mix(vec3(1.0), vec3(0.97, 1.0, 1.02), scope);
    c *= glass;
    held *= glass;
  }

  vec3 blood = vec3(0.1, 0.0015, 0.001) * (0.4 + min(l, 1.0) * 0.8);
  vec3 o = vec3(0.0);
  if (slow < 1.0) {
    float slope = ${f(FILM.slope)} + cinema * 0.08 + scope * 0.06 - indoors * 0.08;
    vec3 t = filmic(c, slope, ${f(FILM.channel)});
    if (warm > 0.0) t = mix(t, gentle(c, 0.0, cinema), warm);
    float tl = luma(t);
    float level = luma(encode(t));
    vec3 tint = mix(${v3(CHROMA.shadow)}, ${v3(CHROMA.middle)}, smoothstep(0.1, 0.4, level));
    tint = mix(tint, ${v3(CHROMA.light)}, smoothstep(0.5, 0.85, level));
    t *= mix(vec3(1.0), tint, (1.0 - spare) * mix(1.0, ${f(CHROMA.tintInside)}, indoors) * (1.0 + cinema * 0.25));
    t *= mix(vec3(1.0), ${v3(CHROMA.far)}, far * (1.0 - spare));
    o = encode(clamp(mix(relight(t, tl), blood, wound), 0.0, 1.0));
  }
  if (slow > 0.0) {
    vec3 h = encode(clamp(mix(gentle(held, slow, cinema), blood, wound), 0.0, 1.0));
    h = mix(h, h * h * (3.0 - 2.0 * h), (0.3 + cinema * 0.08 + scope * 0.12) * mix(1.0, 0.6, smoothstep(0.6, 1.0, luma(h))));
    o = mix(o, h, slow);
  }

  if (scope > 0.0) {
    float px = texel.y / lensR;
    float show = smoothstep(0.55, 1.0, scope);
    float ink = (starry > 0.5 ? chart(q, px) : reticle(q, px)) * show;
    o = mix(o, vec3(0.015), ink * 0.94);
    o = mix(o, vec3(1.0, 0.2, 0.1), starry * show * stroke(lr, max(0.007, px * 1.2), px));
    float outside = smoothstep(1.0 - px * 1.5 - 0.012, 1.0 + px, lr);
    float ring = exp(-sq((lr - 0.985) * 90.0)) * 0.025;
    o += ring * show * (1.0 - outside);
    o *= 1.0 - outside * smoothstep(0.0, 0.7, scope);
  }

  if (light != 1.0) o = pow(max(o, 0.0), vec3(light));
  vec2 cellPx = floor(gl_FragCoord.xy);
  float seed = floor(clock * 24.0);
  vec2 jump = fract(seed * vec2(0.7548777, 0.5698403)) * 512.0;
  float g1 = hash12(cellPx + jump), g2 = hash12(cellPx * 1.37 + jump.yx + 71.0);
  float grain = (g1 + g2 - 1.0);
  float ol = luma(o);
  o += grain * (0.004 + cinema * 0.003) * smoothstep(0.0, 0.15, ol) * (1.0 - 0.6 * ol);

  o *= 1.0 - fade;
  if (bar > 0.0) o *= clamp(min(vUv.y - bar, 1.0 - bar - vUv.y) / texel.y + 0.5, 0.0, 1.0);
  float dither = (ign(cellPx) + hash12(cellPx + 17.0) - 1.0) / 255.0;
  o += dither * step(0.0005, ol) * (1.0 - step(0.999, fade));
  gl_FragColor = vec4(clamp(o, 0.0, 1.0), 1.0);
}`
