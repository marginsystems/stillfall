import type { Object3D } from 'three'
import { DIALS, dialAt } from '../../sim/dials.ts'
import { createChange, paint } from './change.ts'
import { standardIn } from './look.ts'

const SWEEP = 1.1

const HEAD = `
uniform int dialNow, dialWas;
uniform float dialTurn;
struct Dial { vec3 paper; vec3 ink; vec3 hand; float rough; float metal; float ray; float wave; };
Dial dialOf(int kind, vec3 own, float rough, float metal) {
	float aged = clamp(own.g * 1.5, 0.55, 1.1);
	if (kind == 1) return Dial(vec3(0.68, 0.675, 0.655) * aged, vec3(0.012), own, 0.34, 0.8, 1.0, 0.0);
	if (kind == 2) return Dial(vec3(0.88, 0.4, 0.245) * aged, vec3(0.02, 0.012, 0.01), own, 0.36, 0.8, 0.85, 0.0);
	if (kind == 3) return Dial(vec3(0.006, 0.0055, 0.005), vec3(0.86, 0.45, 0.11), vec3(0.9, 0.5, 0.14), 0.09, 0.0, 0.0, 0.0);
	if (kind == 4) return Dial(vec3(0.94, 0.6, 0.22) * aged, vec3(0.02, 0.012, 0.006), own, 0.3, 0.85, 0.35, 1.0);
	return Dial(own, own, own, rough, metal, 0.0, 0.0);
}
`

const BODY = `
{
	vec2 spot = (vMapUv - 0.25) * 4.0;
	vec3 overX = dFdx(-vViewPosition), overY = dFdy(-vViewPosition);
	vec2 mapX = dFdx(vMapUv), mapY = dFdy(vMapUv);
	float handed = sign(mapX.x * mapY.y - mapX.y * mapY.x);
	vec3 right = (overX * mapY.y - overY * mapX.y) * handed, down = (overY * mapX.x - overX * mapY.x) * handed;
	float fine = length(vec2(fwidth(spot.x), fwidth(spot.y)));
	bool face = vMapUv.x < 0.5 && vMapUv.y < 0.5;
	bool hand = vMapUv.x > 0.5 && vMapUv.x < 0.5625 && vMapUv.y > 0.234375 && vMapUv.y < 0.296875;
	if ((face || hand) && (dialNow > 0 || dialTurn < 1.0)) {
		vec3 own = diffuseColor.rgb;
		float angle = atan(spot.x, -spot.y), far = length(spot);
		float gone = dialTurn * dialTurn * (3.0 - 2.0 * dialTurn);
		float swept = face ? smoothstep(-0.012, 0.012, gone * 1.024 - 0.012 - fract(angle / 6.2831853)) : gone;
		Dial fresh = dialOf(dialNow, own, roughnessFactor, metalnessFactor), old = dialOf(dialWas, own, roughnessFactor, metalnessFactor);
		if (hand) {
			diffuseColor.rgb = mix(old.hand, fresh.hand, swept);
		} else {
			float ink = 1.0 - smoothstep(0.02, mix(0.54, 0.34, smoothstep(0.5, 0.6, far)), dot(own, vec3(0.3333)));
			diffuseColor.rgb = mix(mix(old.paper, old.ink, ink), mix(fresh.paper, fresh.ink, ink), swept);
			roughnessFactor = mix(old.rough, fresh.rough, swept);
			metalnessFactor = mix(old.metal, fresh.metal, swept);
			float open = (1.0 - ink) * smoothstep(0.05, 0.16, far);
			vec3 outward = normalize(right * spot.x + down * spot.y + vec3(1e-9)), around = normalize(down * spot.x - right * spot.y + vec3(1e-9));
			float wave = mix(old.wave, fresh.wave, swept) * open * (1.0 - smoothstep(0.02, 0.06, fine));
			normal = normalize(normal + around * cos(angle * 24.0 + sin(far * 24.0) * 1.6) * 0.34 * wave);
			gunGroove = outward;
			gunTurned = mix(old.ray, fresh.ray, swept) * open;
		}
	}
}
`

interface Dial {
  rank(level: number): void
  step(dt: number): void
}

export function createDial(arms: Object3D): Dial {
  const change = createChange(SWEEP)
  const watch = arms.getObjectByName('chrono')
  if (watch) for (const m of standardIn(watch)) if (m.map) paint(m, { name: 'dial', head: HEAD, body: BODY, change })
  let known = false
  return {
    rank(level) {
      change.show(DIALS.indexOf(dialAt(level)), !known)
      known = true
    },
    step: (dt) => change.step(dt),
  }
}
