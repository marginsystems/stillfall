import type { MeshStandardMaterial } from 'three'
import { FINISHES } from '../../sim/finishes.ts'
import type { FinishId } from '../../sim/finishes.ts'
import { BARE } from './look.ts'

const COATED: ReadonlySet<string> = new Set(['carbine', 'repeater', 'rifle', 'slide', 'frame', 'magazine'])
const TURN = 0.7
const HURRY = 3

export interface Finish {
  hold(materials: Iterable<MeshStandardMaterial>): boolean
  wear(id: FinishId | null, jump: boolean): boolean
  step(dt: number): void
}

const HEAD = `
uniform int coatNow, coatWas;
uniform float coatTurn;
struct Coat { vec3 color; float rough; float metal; vec2 tilt; vec2 groove; float turned; };
struct Spot { vec2 at; float px; float side; float flat_; float wood; };
float coatLot(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void coatWork(inout Coat c, vec2 groove, float show, float much) {
	bool here = show > 0.5;
	c.groove = here ? groove : vec2(1.0, 0.0);
	c.turned = here ? (show * 2.0 - 1.0) * much : c.turned * (1.0 - show * 2.0);
}
Coat coatOf(int kind, Spot p, Coat own) {
	Coat c = own;
	if (kind == 0) return c;
	vec2 at = p.at;
	c.metal = 1.0;
	c.groove = vec2(1.0, 0.0);
	c.turned = 0.0;
	if (kind == 1) {
		vec4 a = texture2D(gunGrain, at * 42.0), b = texture2D(gunGrain, at.yx * 31.0 + 0.31);
		c.color = vec3(0.25, 0.255, 0.26) * (0.7 + 0.6 * a.g);
		c.rough = 0.42 + 0.2 * (b.g - 0.5);
		c.tilt = (vec2(a.r, b.r) - 0.5) * 0.3 * p.flat_;
	} else if (kind == 2) {
		float peel = texture2D(gunGrain, at * 30.0).g - 0.5;
		c.color = vec3(0.42, 0.325, 0.205) * (0.94 + 0.2 * peel);
		c.rough = 0.74;
		c.metal = 0.0;
	} else if (kind == 3) {
		vec2 drift = vec2(texture2D(gunGrain, at * 8.0).g, texture2D(gunGrain, at.yx * 8.0 + 0.37).g) - 0.5;
		float t = texture2D(gunGrain, at * 7.0 + drift * 0.5 + 0.13).g * 0.6 + texture2D(gunGrain, at * 15.0 - drift * 0.7 + 0.57).g * 0.4;
		float vein = abs(texture2D(gunGrain, at * 17.0 + drift * 0.9 + 0.71).g - 0.5);
		c.color = mix(vec3(0.36, 0.345, 0.32), vec3(0.48, 0.37, 0.225), smoothstep(0.4, 0.58, t));
		c.color = mix(c.color, vec3(0.27, 0.165, 0.1), smoothstep(0.56, 0.72, t));
		c.color *= 0.38 + 0.62 * smoothstep(0.0, 0.11, vein + 0.05 * t);
		c.rough = 0.24 + 0.1 * t;
		c.turned = 0.3 * p.flat_;
	} else if (kind == 4) {
		float span = 0.011, row = 0.87;
		vec2 cell = vec2(at.x / span, at.y / (span * row)), k0 = floor(cell), d = vec2(0.0);
		float top = -9.0;
		for (int j = -1; j <= 1; j++)
			for (int i = -1; i <= 1; i++) {
				vec2 k = k0 + vec2(i, j);
				vec2 o = (cell - k - vec2(0.5 + 0.5 * mod(k.y, 2.0), 0.5)) * vec2(1.0, row);
				float order = float(j) * 4.0 + float(i);
				if (dot(o, o) < 0.4 && order > top) { top = order; d = o; }
			}
		float r = length(d) / 0.632;
		float show = p.side * (1.0 - smoothstep(0.16, 0.5, p.px / span));
		c.color = vec3(0.45, 0.455, 0.46) * (1.0 + (0.12 - 0.5 * smoothstep(0.88, 1.0, r)) * show);
		c.rough = 0.24;
		c.turned = 0.4 * p.flat_;
		coatWork(c, vec2(-d.y, d.x) / max(length(d), 1e-3), show, 0.6 * smoothstep(0.0, 0.2, r));
	} else if (kind == 5) {
		float span = 0.0105;
		vec2 way = vec2(0.94, 0.341);
		float s = fract(dot(at, way) / span) - 0.5;
		float show = p.side * (1.0 - smoothstep(0.16, 0.5, p.px / span));
		c.color = vec3(0.47, 0.472, 0.47) * (1.0 - 0.3 * smoothstep(0.43, 0.5, abs(s)) * show);
		c.rough = 0.2;
		c.turned = 0.4 * p.flat_;
		coatWork(c, normalize(vec2(-way.y, way.x) + way * s), show, 0.6);
	} else if (kind == 6) {
		float span = 0.0028;
		vec2 f = fract(at / span) - 0.5;
		float show = p.side * (1.0 - smoothstep(0.16, 0.5, p.px / span));
		float w = 0.02 + p.px / span;
		float side = smoothstep(-w, w, abs(f.x) - abs(f.y));
		c.color = vec3(0.58, 0.3, 0.2);
		c.rough = 0.22;
		c.tilt = vec2(side * (smoothstep(-w, w, f.x) * 2.0 - 1.0), (1.0 - side) * (smoothstep(-w, w, f.y) * 2.0 - 1.0)) * 0.3 * show;
		c.turned = 0.4 * p.flat_ * (1.0 - show);
	} else {
		float span = 0.0044;
		float show = p.flat_ * (1.0 - smoothstep(0.2, 0.6, p.px / span));
		float tone = 0.8, lean = 0.5;
		vec2 dir = vec2(1.0, 0.0);
		for (int i = 0; i < 3; i++) {
			float a = 0.35 + float(i) * 1.0472;
			vec2 way = vec2(cos(a), sin(a));
			float u = dot(at, way) / span + float(i) * 17.3;
			u += 0.3 * sin(u * 1.7);
			float id = floor(u) + float(i) * 91.0, lot = coatLot(id);
			float piece = coatLot(floor(dot(at, vec2(-way.y, way.x)) / (0.012 + 0.016 * lot) + lot * 7.0) * 3.7 + id);
			if (piece < 0.46) continue;
			float rim = smoothstep(0.32, 0.46, abs(fract(u) - 0.5));
			lean = coatLot(piece * 91.0);
			tone = mix(0.62 + 0.75 * coatLot(piece * 57.0), 1.75, rim * 0.85);
			dir = vec2(-way.y, way.x);
		}
		c.color = vec3(0.47, 0.472, 0.47) * mix(1.0, tone, show);
		c.rough = 0.26 + 0.14 * (lean - 0.5) * show;
		c.tilt = vec2(lean - 0.5, coatLot(lean * 31.0) - 0.5) * 0.14 * show;
		c.groove = dir;
		c.turned = 0.55 * show * lean;
	}
	vec3 tree = kind == 2 ? c.color * 0.85 : kind == 1 || kind == 3 ? own.color : kind == 6 ? own.color * vec3(0.5, 0.36, 0.3) : vec3(dot(own.color, vec3(0.13)));
	c.color = mix(c.color, tree, p.wood);
	return c;
}
`

const BODY = `
if (coatNow > 0 || coatTurn < 1.0) {
	vec3 facet = abs(vGunNor);
	bool lateral = facet.x > facet.y && facet.x > facet.z, upright = facet.y > facet.z;
	vec3 mine = diffuseColor.rgb;
	float most = max(mine.r, max(mine.g, mine.b)), least = min(mine.r, min(mine.g, mine.b));
	float hue = (most - least) / max(most, 1e-3);
	float hard = smoothstep(0.35, 0.75, metalnessFactor);
	float brass = hard * smoothstep(0.4, 0.62, hue);
	float bare = hard * smoothstep(0.22, 0.4, most) * (1.0 - brass);
	Spot spot;
	spot.at = lateral ? vGunPos.zy : (upright ? vGunPos.zx : vGunPos.xy);
	spot.px = max(length(dFdx(vGunPos)), length(dFdy(vGunPos)));
	spot.side = smoothstep(0.93, 0.985, facet.x);
	spot.flat_ = smoothstep(0.84, 0.96, max(facet.x, max(facet.y, facet.z)));
	spot.wood = (1.0 - hard) * smoothstep(0.35, 0.55, hue) * step(mine.b, mine.r);
	Coat own = Coat(mine, roughnessFactor, metalnessFactor, vec2(0.0), vec2(1.0, 0.0), 0.0);
	Coat coat = coatOf(coatNow, spot, own);
	if (coatTurn < 1.0) {
		Coat was = coatOf(coatWas, spot, own);
		float spread = smoothstep(0.0, 0.4, coatTurn * 1.4 - texture2D(gunGrain, spot.at * 9.0).g);
		coat.color = mix(was.color, coat.color, spread);
		coat.rough = mix(was.rough, coat.rough, spread);
		coat.metal = mix(was.metal, coat.metal, spread);
		coat.tilt = mix(was.tilt, coat.tilt, spread);
		coat.groove = spread > 0.5 ? coat.groove : was.groove;
		coat.turned = spread > 0.5 ? coat.turned * (spread * 2.0 - 1.0) : was.turned * (1.0 - spread * 2.0);
	}
	float cover = max(hard, spot.wood) * (1.0 - brass) * (1.0 - 0.75 * bare);
	#ifdef USE_AOMAP
	coat.color *= mix(1.0, texture2D(aoMap, vAoMapUv).r, 0.55);
	#endif
	diffuseColor.rgb = mix(mine, coat.color, cover);
	roughnessFactor = mix(roughnessFactor, mix(coat.rough, roughnessFactor, spot.wood), cover);
	metalnessFactor = mix(metalnessFactor, mix(coat.metal, metalnessFactor, spot.wood), cover);
	float worked = hard * cover;
	mat3 axes = mat3(vGunX, vGunY, vGunZ);
	vec3 along = axes * (lateral || upright ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
	vec3 athwart = axes * (upright && !lateral ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0));
	normal = normalize(normal + (along * coat.tilt.x + athwart * coat.tilt.y) * worked);
	gunGroove = normalize(along * coat.groove.x + athwart * coat.groove.y);
	gunTurned = coat.turned * worked;
}
`

export function createFinish(atOnce = false): Finish {
  const now = { value: 0 }
  const was = { value: 0 }
  const turn = { value: 1 }
  const held = new Set<MeshStandardMaterial>()
  let coated = atOnce
  let wanted = 0

  const coat = (m: MeshStandardMaterial): void => {
    const before = m.onBeforeCompile.bind(m)
    const key = m.customProgramCacheKey.bind(m)
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer)
      Object.assign(shader.uniforms, { coatNow: now, coatWas: was, coatTurn: turn })
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${HEAD}void main() {`)
        .replace(BARE, `${BARE}\n${BODY}`)
    }
    m.customProgramCacheKey = () => `${key()}|coat`
    m.needsUpdate = true
  }

  return {
    hold(materials) {
      const fresh = [...materials].filter((m) => COATED.has(m.name) && !held.has(m))
      for (const m of fresh) {
        held.add(m)
        if (coated) coat(m)
      }
      return coated && fresh.length > 0
    },
    wear(id, jump) {
      const next = FINISHES.findIndex((f) => f.id === id) + 1
      const first = next > 0 && !coated
      if (first) {
        coated = true
        held.forEach(coat)
      }
      wanted = next
      if (jump) {
        now.value = was.value = next
        turn.value = 1
      }
      return first && held.size > 0
    },
    step(dt) {
      const waiting = wanted !== now.value
      turn.value = Math.min(1, turn.value + (dt / TURN) * (waiting ? HURRY : 1))
      if (!waiting || turn.value < 1) return
      was.value = now.value
      now.value = wanted
      turn.value = 0
    },
  }
}
