import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { IUniform, Object3D, Texture } from 'three'
import { PAD_UNIFORM, SHADOW } from './contact.ts'
import { SURFACE, grain } from './grain.ts'

interface Finish {
  scale: number
  detail: number
  gloss: number
  contact: boolean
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
uniform vec3 gunAmbient, gunToSun, gunSun, gunSky, gunGround;
uniform float gunGloss, gunFlash, gunWet, gunShelter, gunScale, gunDetail;
uniform sampler2D gunGrain;
varying vec3 vGunPos, vGunNor, vGunX, vGunY, vGunZ;
float gunLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 gunRoom(vec3 d, float rough, vec3 amb) {
	float soft = 0.04 + rough * 0.9;
	float up = smoothstep(-soft, soft * 1.4, d.y);
	float az = atan(d.z, d.x);
	float blur = 1.0 - smoothstep(0.1, 0.7, rough);
	float walls = 0.5 + 0.5 * sin(az * 3.0 + 0.7) * sin(az * 5.0 + 1.9);
	float band = smoothstep(0.05, 0.25 + soft, d.y) * (1.0 - smoothstep(0.3 + soft, 0.55 + soft, d.y));
	float panes = mix(0.75, 0.35 + 1.5 * smoothstep(0.45, 0.75, walls), blur);
	vec3 sky = mix(amb, gunSky * gunLum(amb) / max(gunLum(gunSky), 1e-3), 0.2 * (1.0 - gunShelter));
	vec3 low = mix(amb, gunGround * gunLum(amb) / max(gunLum(gunGround), 1e-3), 0.5) * 0.25;
	vec3 high = sky * mix(1.5, 1.15, smoothstep(0.1, 0.9, d.y));
	high *= mix(1.0, panes, band * 0.8);
	float lamps = smoothstep(0.55, 0.9, d.y) * mix(0.5, smoothstep(0.3, 0.8, sin(d.x * 9.0) * sin(d.z * 7.0)), blur);
	high += amb * lamps * 2.5 * gunShelter;
	float s = max(dot(d, gunToSun), 0.0);
	high += gunSun * gunLum(amb) * (pow(s, 6.0) * 1.6 + pow(s, 48.0) * 3.0 * blur) * (1.0 - gunShelter);
	return mix(low, high, up);
}
`

const VERT_HEAD = 'varying vec3 vGunPos, vGunNor, vGunX, vGunY, vGunZ;\n'
const VERT = `
vGunPos = position;
vGunNor = normal;
vGunX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
vGunY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
vGunZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
`

const LIGHT = `
#if defined( RE_IndirectDiffuse ) && defined( RE_IndirectSpecular )
{
	float ambL = max(gunLum(gunAmbient), 1e-4);
	vec3 amb = gunAmbient * max(1.0, 0.11 / ambL);
	ambL = gunLum(amb);
	vec3 sees = reflect(-geometryViewDir, geometryNormal);
	vec3 seesW = inverseTransformDirection(sees, viewMatrix);
	float rough = material.roughness;
	vec3 room = gunRoom(seesW, rough, amb);
	vec3 real = radiance;
	float realL = gunLum(real);
	real *= min(1.0, ambL * 6.0 / max(realL, 1e-4));
	real = mix(vec3(gunLum(real)) * amb / ambL, real, 0.6);
	vec3 env = mix(room, real * 1.1 + room * 0.25, 0.5 * (1.0 - gunShelter));
	float sharp = 1.0 - 0.8 * rough;
	float strip = smoothstep(0.55 - rough * 0.3, 0.97, dot(sees, normalize(vec3(-0.5, 0.75, 0.42))));
	float rim = smoothstep(0.6 - rough * 0.3, 1.0, dot(sees, normalize(vec3(0.8, 0.3, -0.5))));
	float edge = smoothstep(0.75 - rough * 0.3, 1.0, dot(sees, normalize(vec3(0.1, 0.95, -0.3))));
	float back = smoothstep(0.7 - rough * 0.3, 1.0, dot(sees, normalize(vec3(0.35, 0.45, 0.82))));
	env += amb * sharp * (1.8 * strip + 1.3 * rim + 1.0 * edge + 0.9 * back) * (1.0 + 0.6 * gunShelter);
	radiance = env * gunGloss * mix(0.6, 1.0, metalnessFactor) * (1.0 + gunBead * 0.4);
	vec3 keyDir = normalize(vec3(-0.45, 0.8, 0.4));
	float key = max(0.0, dot(geometryNormal, keyDir));
	vec3 fill = (irradiance + iblIrradiance) * RECIPROCAL_PI;
	fill = max(fill, amb * 0.7);
	irradiance = (fill + amb * (0.2 + 0.7 * key) * (0.8 + 0.6 * gunShelter)) * PI;
	iblIrradiance = vec3(0.0);
	float near = max(0.0, dot(geometryNormal, normalize(vec3(0.1, 0.5, -0.85))));
	vec3 glow = vec3(1.0, 0.62, 0.3) * gunFlash * near * (0.6 + 3.0 * ambL);
	irradiance += glow;
	radiance += glow * 0.3;
	float cap = 1.2 + ambL * 8.0;
	reflectedLight.directSpecular *= 0.8;
	reflectedLight.directSpecular = reflectedLight.directSpecular / (1.0 + reflectedLight.directSpecular / cap);
}
#endif
`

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

  function patch(m: MeshStandardMaterial, f: Finish): void {
    if (done.has(m)) return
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
        gunGloss: { value: f.gloss },
        gunScale: { value: f.scale },
        gunDetail: { value: f.detail },
        gunFlash: flash,
        gunWet: wet,
        gunShelter: shelter,
        gunGrain: { value: fine },
      })
      shader.vertexShader = (VERT_HEAD + shader.vertexShader).replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' + VERT,
      )
      let code = (HEAD + shader.fragmentShader).replace(
        '#include <lights_physical_fragment>',
        `float gunBead = 0.0;\n${f.detail > 0 ? SURFACE : ''}\n#include <lights_physical_fragment>`,
      )
      code = code.replace('#include <lights_fragment_end>', LIGHT + '#include <lights_fragment_end>')
      if (f.contact) {
        shader.uniforms.gripPads = contact
        code = PAD_UNIFORM + code.replace('#include <opaque_fragment>', SHADOW + '#include <opaque_fragment>')
      }
      shader.fragmentShader = code
    }
    m.customProgramCacheKey = () => `${key()}|arms|${f.detail > 0 ? 1 : 0}|${f.contact ? 1 : 0}`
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
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const list: unknown[] = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of list) if (m instanceof MeshStandardMaterial) patch(m, finish)
      })
    },
  }
}
