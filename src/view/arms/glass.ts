import { Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3 } from 'three'
import type { IUniform, Texture } from 'three'

export interface Sight {
  dot: number
  ring: number
  glass: number
  flat: boolean
  tint: readonly [number, number, number]
}

const VERTEX = `
varying vec3 vAt, vNor, vX, vY, vZ, vMid;
varying vec2 vOn;
flat varying vec2 vAxis;
void main() {
	vec4 at = modelViewMatrix * vec4(position, 1.0);
	vAt = at.xyz;
	vNor = normalMatrix * normal;
	vX = normalize(mat3(modelViewMatrix) * vec3(1.0, 0.0, 0.0));
	vY = normalize(mat3(modelViewMatrix) * vec3(0.0, 1.0, 0.0));
	vZ = normalize(mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0));
	vMid = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	vec4 far = projectionMatrix * vec4(-vZ, 0.0);
	vAxis = far.xy / max(far.w, 1e-4) * 0.5 + 0.5;
	vOn = uv * 2.0 - 1.0;
	gl_Position = projectionMatrix * at;
}
`

const FRAGMENT = `
uniform vec3 tint, ambient;
uniform vec3 sizes;
uniform float oblong;
uniform sampler2D town;
varying vec3 vAt, vNor, vX, vY, vZ, vMid;
varying vec2 vOn;
flat varying vec2 vAxis;

vec3 seen(vec2 at) { return min(textureLod(town, at, 0.0).rgb, vec3(400.0)); }

vec3 enlarged(vec2 at, vec2 px) {
	vec3 c = seen(at);
	vec3 around = (seen(at + vec2(px.x, 0.0)) + seen(at - vec2(px.x, 0.0)) + seen(at + vec2(0.0, px.y)) + seen(at - vec2(0.0, px.y))) * 0.25;
	return clamp(c + (c - around) * 0.55, c * 0.5, c * 1.6);
}

float stroke(float d, float half_, float soft) { return smoothstep(half_ + soft, half_ - soft, d); }

void main() {
	vec3 d = normalize(vAt);
	float ahead = max(-dot(d, vZ), 1e-3);
	vec2 off = vec2(dot(d, vX), dot(d, vY)) / ahead;
	float far = length(off);
	float soft = max(fwidth(far), 1e-5) * 0.8;
	float level = max(dot(ambient, vec3(0.2126, 0.7152, 0.0722)), 0.05);
	float lit = stroke(far, sizes.x, soft);
	float glow = exp(-far * far / (sizes.x * sizes.x * 6.0)) * 0.35;
	if (sizes.y > 0.0) {
		float line = 0.0008;
		float ring = stroke(abs(far - sizes.y), line, soft);
		float tick = stroke(min(abs(off.x), abs(off.y)), line, soft) * smoothstep(sizes.y - soft, sizes.y, far) * stroke(far, sizes.y * 1.42, soft);
		lit = max(lit, max(ring, tick));
		glow += exp(-pow((far - sizes.y) / 0.0020, 2.0)) * 0.16;
	}
	vec3 n = normalize(vNor) * (dot(vNor, vAt) > 0.0 ? -1.0 : 1.0);
	float facing = clamp(-dot(n, d), 0.0, 1.0);
	float graze = pow(1.0 - facing, 4.0);
	float edge = oblong > 0.5 ? max(abs(vOn.x), abs(vOn.y)) : length(vOn);
	float rim = smoothstep(0.80, 1.0, edge);
	vec3 up = reflect(d, n);
	float sky = smoothstep(-0.2, 0.9, up.y) * (0.35 + 0.65 * smoothstep(0.0, 0.5, sin(up.x * 3.0 + up.y * 5.0) * 0.5 + 0.5));
	vec3 coat = tint * ambient * sky * (0.10 + 1.5 * graze);
	vec3 red = vec3(1.0, 0.028, 0.014) * (lit * 11.0 + glow * 4.0) * level;
	vec2 size = vec2(textureSize(town, 0));
	if (sizes.z > 1.0 && size.x > 8.0) {
		vec3 apart = vMid - vZ * dot(vMid, vZ);
		vec2 slip = vec2(dot(apart, vX), dot(apart, vY)) / 0.0105;
		float pupil = smoothstep(1.0, 0.80, length(vOn * 0.97 + slip));
		vec2 uv = gl_FragCoord.xy / size;
		float bend = 1.0 + 0.045 * edge * edge * edge * edge;
		vec2 at = vAxis + (uv - vAxis) / sizes.z * bend;
		vec3 c = enlarged(at, 1.0 / size);
		vec2 split = (at - vAxis) * 0.006 * rim;
		c.r = mix(c.r, seen(at + split).r, rim);
		c.b = mix(c.b, seen(at - split).b, rim);
		float below = -off.y;
		float ink = stroke(min(abs(off.x), abs(off.y)), 0.00055, soft) * smoothstep(0.0055, 0.0065, far);
		ink = max(ink, stroke(abs(off.x), 0.0026, soft) * smoothstep(0.066, 0.068, below));
		ink = max(ink, stroke(abs(off.y), 0.0026, soft) * smoothstep(0.066, 0.068, abs(off.x)));
		for (int i = 1; i <= 3; i++) {
			float drop = 0.014 * float(i) + 0.0016 * float(i * i);
			ink = max(ink, stroke(abs(below - drop), 0.00055, soft) * stroke(abs(off.x), 0.0088 - 0.0018 * float(i), soft));
		}
		float hour = atan(off.x, off.y) / 6.2831853 * 12.0;
		float mark = stroke(abs(hour - floor(hour + 0.5)) / 12.0 * 6.2831853 * far, 0.0011, soft);
		ink = max(ink, mark * smoothstep(0.108, 0.109, far) * smoothstep(0.121, 0.120, far));
		c = c * (1.0 - 0.94 * ink) * mix(1.0, 0.72, rim) * pupil;
		gl_FragColor = vec4(c + coat * 0.6 + red * pupil, 1.0);
		return;
	}
	float veil = 0.045 + 0.30 * rim * rim + 0.4 * graze;
	gl_FragColor = vec4(coat + red, clamp(veil + lit * 0.9, 0.0, 1.0));
}
`

export const makeGlass = (sight: Sight, ambient: Color, town: IUniform<Texture | null>): ShaderMaterial =>
  new ShaderMaterial({
    name: 'sight glass',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      tint: { value: new Color(...sight.tint) },
      ambient: { value: ambient },
      sizes: { value: new Vector3(sight.dot, sight.ring, sight.glass) },
      oblong: { value: sight.flat ? 1 : 0 },
      town,
    },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
