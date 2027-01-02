import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { IUniform, Object3D, Texture } from 'three'
import { MOVEMENT } from './chrono.ts'
import { PAD_UNIFORM, SHADOW } from './contact.ts'
import { SURFACE, grain } from './grain.ts'
import { ROOM, SEE } from './room.ts'

interface Finish {
  scale: number
  detail: number
  gloss: number
  contact: boolean
  turned?: number
  open?: Vector3
}

interface Look {
  ambient: Color
  flash: { value: number }
  wet: { value: number }
  shelter: { value: number }
  sky(toSun: Vector3, sun: Color, sky: Color, ground: Color): void
  dress(root: Object3D, finish: Finish): void
}

const HEAD = `
uniform vec3 gunAmbient, gunToSun, gunSun, gunSky, gunGround, chronoAt;
uniform vec3 gunOpen;
uniform float gunGloss, gunFlash, gunWet, gunShelter, gunScale, gunDetail, chronoGlow;
uniform sampler2D gunGrain;
varying vec3 vGunPos, vGunNor, vGunX, vGunY, vGunZ;
vec3 gunGroove = vec3(0.0, 0.0, 1.0);
float gunTurned = 0.0;
float gunLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float gunFan(vec3 n, vec3 groove, vec3 v, vec3 l) {
	vec3 h = normalize(l + v);
	float up = max(dot(h, n), 1e-3);
	float a = dot(h, groove) / 0.13, b = dot(h, cross(n, groove)) / 0.7;
	return exp(-(a * a + b * b) / (up * up));
}
${SEE}`

export const BARE = 'float gunBead = 0.0;'
const VERT_HEAD = 'varying vec3 vGunPos, vGunNor, vGunX, vGunY, vGunZ;\n'
const VERT = `
vGunPos = position;
vGunNor = normal;
vGunX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
vGunY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
vGunZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
`

const OPEN = `
if (gunOpen.z > 0.0 && vGunPos.z < gunOpen.x && vGunPos.y > gunOpen.y
	&& fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < gunOpen.z) discard;
#include <clipping_planes_fragment>`
const WHOLE = new Vector3()

const TURNED = `
	gunGroove = normalize(mat3(vGunX, vGunY, vGunZ) * vec3(vGunPos.z, 0.0, -vGunPos.x) + vec3(1e-5));
	gunTurned = smoothstep(0.7, 0.95, abs(vGunNor.y)) * smoothstep(0.01, 0.03, length(vGunPos.xz));
`

const light = (turned: boolean): string => `
#if defined( RE_IndirectDiffuse ) && defined( RE_IndirectSpecular )
{
	float ambL = max(gunLum(gunAmbient), 1e-4);
	vec3 amb = gunAmbient * max(1.0, 0.11 / ambL);
	ambL = gunLum(amb);
	vec3 facing = geometryNormal;
	float fan = 0.0;
	${turned ? TURNED : ''}
	if (gunTurned > 0.0) {
		vec3 across = normalize(geometryViewDir - gunGroove * dot(geometryViewDir, gunGroove));
		facing = normalize(mix(geometryNormal, across, 0.7 * gunTurned));
		fan = gunTurned * (gunFan(geometryNormal, gunGroove, geometryViewDir, normalize(vec3(-0.5, 0.75, 0.42))) + 0.8 * gunFan(geometryNormal, gunGroove, geometryViewDir, normalize(vec3(0.8, 0.5, -0.35))));
	}
	vec3 sees = reflect(-geometryViewDir, facing);
	vec3 seesW = inverseTransformDirection(sees, viewMatrix);
	float rough = material.roughness;
	vec3 tone = mix(vec3(ambL), amb, 0.4);
	vec3 room = gunRoom(seesW, rough, tone);
	vec3 real = radiance;
	float realL = gunLum(real);
	real *= min(1.0, ambL * 6.0 / max(realL, 1e-4));
	real = mix(vec3(gunLum(real)) * tone / ambL, real, 0.45);
	vec3 env = mix(room, real * 1.1, 0.25 * (1.0 - gunShelter));
	float sharp = 1.0 - 0.8 * rough;
	float strip = smoothstep(0.90 - rough * 0.45, 0.995, dot(sees, normalize(vec3(-0.5, 0.75, 0.42))));
	float rim = smoothstep(0.92 - rough * 0.45, 0.995, dot(sees, normalize(vec3(0.8, 0.3, -0.5))));
	env += tone * (sharp * (2.6 * strip + 2.2 * rim) + 3.2 * fan);
	radiance = env * gunGloss * mix(0.7, 1.0, metalnessFactor) * (1.0 + gunBead * 0.4);
	vec3 keyDir = normalize(vec3(-0.45, 0.8, 0.4));
	float key = max(0.0, dot(geometryNormal, keyDir));
	vec3 fill = (irradiance + iblIrradiance) * RECIPROCAL_PI;
	fill = max(fill, amb * 0.6);
	irradiance = (fill + amb * (0.15 + 1.1 * key) * (0.85 + 0.55 * gunShelter)) * PI;
	iblIrradiance = vec3(0.0);
	float near = max(0.0, dot(geometryNormal, normalize(vec3(0.1, 0.5, -0.85))));
	vec3 glow = vec3(1.0, 0.62, 0.3) * gunFlash * near * (0.6 + 3.0 * ambL);
	irradiance += glow;
	radiance += glow * 0.3;
	vec3 toWatch = chronoAt + vViewPosition;
	float watchFar = dot(toWatch, toWatch);
	toWatch *= inversesqrt(watchFar);
	vec3 ice = vec3(0.16, 0.74, 1.0) * chronoGlow / (1.0 + watchFar * 420.0);
	irradiance += ice * max(0.0, dot(geometryNormal, toWatch) * 0.85 + 0.15) * 1.5;
	radiance += ice * pow(max(0.0, dot(sees, toWatch)), 3.0 + 20.0 * sharp) * 0.9;
	float cap = 1.2 + ambL * 8.0;
	reflectedLight.directSpecular *= 0.8;
	#ifdef USE_AOMAP
	float hollow = smoothstep(0.06, 0.12, texture2D(aoMap, vAoMapUv).r);
	reflectedLight.directSpecular *= hollow;
	reflectedLight.directDiffuse *= hollow;
	#endif
	reflectedLight.directSpecular = reflectedLight.directSpecular / (1.0 + reflectedLight.directSpecular / cap);
}
#endif
`

export function standardIn(root: Object3D): Set<MeshStandardMaterial> {
  const found = new Set<MeshStandardMaterial>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const list: unknown[] = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of list) if (m instanceof MeshStandardMaterial) found.add(m)
  })
  return found
}

export function createLook(contact: IUniform<Float32Array>): Look {
  const ambient = new Color(0.3, 0.3, 0.3)
  const flash = { value: 0 }
  const wet = { value: 1 }
  const shelter = { value: 0 }
  const toSun = new Vector3(0, 1, 0),
    sun = new Color(1, 1, 1),
    sky = new Color(0.5, 0.6, 0.7),
    ground = new Color(0.2, 0.15, 0.1)
  const fine = grain()
  const done = new Set<MeshStandardMaterial>()

  function patch(m: MeshStandardMaterial, asked: Finish): void {
    if (done.has(m)) return
    const f: Finish = { ...asked, ...(m.userData.finish as Partial<Finish> | undefined) }
    done.add(m)
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap] as (Texture | null)[]) if (t) t.anisotropy = 16
    const before = m.onBeforeCompile.bind(m)
    const key = m.customProgramCacheKey.bind(m)
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer)
      Object.assign(shader.uniforms, {
        gunAmbient: { value: ambient },
        gunToSun: { value: toSun },
        gunSun: { value: sun },
        gunSky: { value: sky },
        gunGround: { value: ground },
        gunGloss: {
          get value() {
            return f.gloss * ((m.userData.shine as number | undefined) ?? 1)
          },
        },
        gunScale: { value: f.scale },
        gunDetail: { value: f.detail },
        gunOpen: { value: f.open ?? WHOLE },
        gunFlash: flash,
        gunWet: wet,
        gunShelter: shelter,
        gunGrain: { value: fine },
        gunRoomMap: ROOM,
        chronoAt: MOVEMENT.at,
        chronoGlow: MOVEMENT.glow,
      })
      shader.vertexShader = (VERT_HEAD + shader.vertexShader).replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' + VERT,
      )
      let code = (HEAD + shader.fragmentShader).replace(
        '#include <lights_physical_fragment>',
        `${BARE}\n${f.detail > 0 ? SURFACE : ''}\n#include <lights_physical_fragment>`,
      )
      code = code.replace('#include <clipping_planes_fragment>', OPEN)
      code = code.replace('#include <lights_fragment_end>', light(!!f.turned) + '#include <lights_fragment_end>')
      if (f.contact) {
        shader.uniforms.gripPads = contact
        code = PAD_UNIFORM + code.replace('#include <opaque_fragment>', SHADOW + '#include <opaque_fragment>')
      }
      shader.fragmentShader = code
    }
    m.customProgramCacheKey = () => `${key()}|arms|${f.detail > 0 ? 1 : 0}|${f.contact ? 1 : 0}|${f.turned ? 1 : 0}`
    m.needsUpdate = true
  }

  return {
    ambient,
    flash,
    wet,
    shelter,
    sky(dir, s, k, g) {
      toSun.copy(dir).normalize()
      sun.copy(s)
      sky.copy(k)
      ground.copy(g)
    },
    dress(root, finish) {
      for (const m of standardIn(root)) patch(m, finish)
    },
  }
}
