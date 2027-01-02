import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'

const SIZE = 512

function lot(seed: number): () => number {
  let s = seed
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296
  }
}

function field(rand: () => number, cx: number, cy: number): Float32Array {
  const at = Float32Array.from({ length: cx * cy }, () => rand())
  const out = new Float32Array(SIZE * SIZE)
  const ease = (t: number): number => t * t * (3 - 2 * t)
  for (let y = 0; y < SIZE; y++) {
    const fy = (y / SIZE) * cy,
      j = Math.floor(fy),
      v = ease(fy - j)
    for (let x = 0; x < SIZE; x++) {
      const fx = (x / SIZE) * cx,
        i = Math.floor(fx),
        u = ease(fx - i)
      const p = (a: number, b: number): number => at[(b % cy) * cx + (a % cx)]
      out[y * SIZE + x] =
        (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v
    }
  }
  return out
}

export function grain(): DataTexture {
  const rand = lot(1974)
  const streakA = field(rand, 6, 160),
    streakB = field(rand, 14, 256),
    cloudA = field(rand, 5, 5),
    cloudB = field(rand, 13, 13)
  const beads = new Float32Array(SIZE * SIZE)
  for (let n = 0; n < 110; n++) {
    const r = 2.5 + rand() ** 2.5 * 5,
      cx = rand() * SIZE,
      cy = rand() * SIZE,
      R = Math.ceil(r)
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const q = 1 - (dx * dx + dy * dy) / (r * r)
        if (q <= 0) continue
        const k = ((Math.floor(cy) + dy + SIZE) % SIZE) * SIZE + ((Math.floor(cx) + dx + SIZE) % SIZE)
        beads[k] = Math.max(beads[k], Math.sqrt(q) * (0.5 + (0.5 * r) / 7.5))
      }
  }
  const out = new Uint8Array(SIZE * SIZE * 4)
  const byte = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * 255)
  for (let k = 0; k < SIZE * SIZE; k++) {
    out[k * 4] = byte(streakA[k] * 0.6 + streakB[k] * 0.4)
    out[k * 4 + 1] = byte(cloudA[k] * 0.65 + cloudB[k] * 0.35)
    out[k * 4 + 2] = byte(beads[k])
    out[k * 4 + 3] = 255
  }
  const t = new DataTexture(out, SIZE, SIZE)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.name = 'grain'
  t.needsUpdate = true
  return t
}

export const SURFACE = `
{
	vec3 gn = abs(vGunNor);
	vec2 guv = gn.x > gn.y && gn.x > gn.z ? vGunPos.zy : (gn.y > gn.z ? vGunPos.zx : vGunPos.xy);
	guv *= gunScale;
	vec4 gs = texture2D(gunGrain, guv);
	vec4 gw = texture2D(gunGrain, guv * vec2(0.45, 0.8) + 0.37);
	float hard = smoothstep(0.4, 0.8, metalnessFactor);
	float streak = gs.r - 0.5;
	float cloud = gw.g - 0.5;
	roughnessFactor += hard * (streak * 0.05 + cloud * 0.05) * gunDetail + (1.0 - hard) * (gw.r - 0.5) * 0.05 * gunDetail;
	diffuseColor.rgb *= 1.0 + (1.0 - hard) * (gw.r - 0.5) * 0.1 * gunDetail;
	float up = smoothstep(-0.2, 0.7, inverseTransformDirection(nonPerturbedNormal, viewMatrix).y);
	float film = gunWet * (0.55 + 0.45 * up) * smoothstep(0.3, 0.7, gw.g + 0.12);
	float bead = smoothstep(0.08, 0.3, gs.b) * smoothstep(0.42, 0.95, gunWet) * (0.25 + 0.75 * up) * smoothstep(0.38, 0.54, cloud + 0.5) * (1.0 - smoothstep(0.6, 1.2, -vViewPosition.z));
	float e = 1.5 / 512.0;
	vec2 tilt = vec2(texture2D(gunGrain, guv + vec2(e, 0.0)).b - gs.b, texture2D(gunGrain, guv + vec2(0.0, e)).b - gs.b);
	vec3 ax = gn.x > gn.y && gn.x > gn.z ? vec3(0.0, 0.0, 1.0) : (gn.y > gn.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
	vec3 ay = gn.x > gn.y && gn.x > gn.z ? vec3(0.0, 1.0, 0.0) : (gn.y > gn.z ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0));
	vec3 bump = mat3(vGunX, vGunY, vGunZ) * (ax * tilt.x + ay * tilt.y);
	float cut = texture2D(gunGrain, guv + vec2(0.0, e * 1.5)).r - gs.r;
	float mill = texture2D(gunGrain, guv * 3.1 + vec2(0.0, e * 1.5)).r - texture2D(gunGrain, guv * 3.1).r;
	normal = normalize(normal - mat3(vGunX, vGunY, vGunZ) * ay * (cut * 0.16 + mill * 0.10) * hard * gunDetail * (1.0 - bead) - bump * bead * 2.2);
	diffuseColor.rgb *= 1.0 - (1.0 - hard) * film * 0.18;
	roughnessFactor = mix(roughnessFactor, roughnessFactor * mix(0.85, 0.9, hard), film);
	roughnessFactor = mix(roughnessFactor, 0.07, bead * 0.9);
	metalnessFactor *= 1.0 - bead * 0.35;
	gunBead = bead;
	roughnessFactor = clamp(roughnessFactor, 0.06, 1.0);
}
`
