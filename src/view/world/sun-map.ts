import {
  DepthTexture,
  LessEqualCompare,
  LinearFilter,
  NearestFilter,
  ShaderChunk,
  UnsignedIntType,
  WebGLRenderTarget,
} from 'three'

const FROM = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'
const TO = '#elif defined( SHADOWMAP_TYPE_VSM )'

const FOUR = `${FROM}
			vec2 f = fract( shadowCoord.xy * shadowMapSize + 0.5 );
			vec2 corner = shadowCoord.xy * shadowMapSize - f;
			vec2 near = 2.0 - f, far = 1.0 + f;
			vec2 a = ( corner - 1.0 + 1.0 / near ) / shadowMapSize;
			vec2 b = ( corner + 1.0 + f / far ) / shadowMapSize;
			shadow = (
				near.x * near.y * texture( wSunMap, vec3( a, shadowCoord.z ) ) +
				far.x * near.y * texture( wSunMap, vec3( b.x, a.y, shadowCoord.z ) ) +
				near.x * far.y * texture( wSunMap, vec3( a.x, b.y, shadowCoord.z ) ) +
				far.x * far.y * texture( wSunMap, vec3( b, shadowCoord.z ) )
			) * ( 1.0 / 9.0 );
		`

export function inFour(shadows: string): string {
  const from = shadows.indexOf(FROM)
  const to = shadows.indexOf(TO, from)
  if (from < 0 || to < 0) throw Error('three.js without its soft shadow')
  return `uniform highp sampler2DShadow wSunMap;\n${shadows.slice(0, from)}${FOUR}${shadows.slice(to)}`
}

export const SHADOWS = inFour(ShaderChunk.shadowmap_pars_fragment)

export function sunMap(size: number): { map: WebGLRenderTarget; depth: DepthTexture } {
  const depth = new DepthTexture(size, size, UnsignedIntType)
  depth.compareFunction = LessEqualCompare
  depth.minFilter = depth.magFilter = LinearFilter
  const map = new WebGLRenderTarget(size, size, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthTexture: depth,
  })
  map.texture.name = 'sun.shadowMap'
  return { map, depth }
}
