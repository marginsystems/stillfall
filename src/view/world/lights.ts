import { ShaderChunk } from 'three'

const LAMPS = '#pragma unroll_loop_start\n\tfor ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {'
const END = '#pragma unroll_loop_end'
const SUN = '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]'

const ANY_LAMP = `float lampLight = 0.0;
	${LAMPS}
		lampLight += pointLights[ i ].color.r + pointLights[ i ].color.g + pointLights[ i ].color.b;
	}
	${END}
	if ( lampLight > 0.0 ) {
	`

const TURNED = `#ifdef USE_CLEARCOAT
	#define TO_SUN true
#else
	#define TO_SUN ( dot( geometryNormal, directLight.direction ) > 0.0 )
#endif
`

function place(text: string, mark: string, from = 0): number {
  const at = text.indexOf(mark, from)
  if (at < 0) throw Error(`three.js lights without ${mark}`)
  return at
}

export function thrifty(lights: string): string {
  const from = place(lights, LAMPS)
  const to = place(lights, END, from) + END.length
  const lamps = lights.slice(0, from) + ANY_LAMP + lights.slice(from, to) + '\n\t}' + lights.slice(to)
  place(lamps, SUN)
  return TURNED + lamps.replace(SUN, SUN.replace('receiveShadow )', 'receiveShadow && TO_SUN )'))
}

export const LIGHTS = thrifty(ShaderChunk.lights_fragment_begin)
