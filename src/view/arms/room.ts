import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three'
import type { IUniform, Texture } from 'three'
import { asset } from '../assets.ts'

const plain = new DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1)
plain.needsUpdate = true

export const ROOM: IUniform<Texture> = { value: plain }

export async function loadRoom(path: string): Promise<void> {
  const t = await new TextureLoader().loadAsync(asset(path))
  t.name = 'room'
  t.colorSpace = SRGBColorSpace
  t.flipY = false
  t.wrapS = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  ROOM.value = t
}

export const SEE = `
uniform sampler2D gunRoomMap;
vec3 gunSee(vec3 d, float lod, float hall) {
	vec2 at = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, acos(clamp(d.y, -1.0, 1.0)) * 0.31830989);
	float edge = 0.5 * exp2(lod) / 256.0;
	at.y = (clamp(at.y, edge, 1.0 - edge) + hall) * 0.5;
	return textureLod(gunRoomMap, at, lod).rgb * 10.0;
}
vec3 gunRoom(vec3 d, float rough, vec3 amb) {
	float lod = log2(1.0 + rough * rough * 200.0);
	vec3 seen = vec3(0.0);
	if (gunShelter < 0.99) seen += gunSee(d, lod, 0.0) * (1.0 - gunShelter);
	if (gunShelter > 0.01) seen += gunSee(d, lod, 1.0) * gunShelter;
	float s = max(dot(d, gunToSun), 0.0);
	float tight = mix(420.0, 14.0, sqrt(rough));
	vec3 sun = gunSun * (pow(s, 7.0) * 0.7 + pow(s, tight) * 5.0 * (1.0 - rough)) * (1.0 - gunShelter);
	return (seen + sun) * amb;
}
`
