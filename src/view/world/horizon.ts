import { Group, Mesh } from 'three'
import type { IUniform, Object3D, Texture, Vector3 } from 'three'
import { UNMIRRORED_LAYER } from '../assets.ts'
import { createHills } from './hills.ts'
import type { Field } from './hills-field.ts'
import { litterMesh } from './hills-litter.ts'
import { growRoots } from './hills-roots.ts'
import type { Root } from './hills-roots.ts'
import { builtMaterial, terrainMaterial, terrainMesh } from './hills-shade.ts'
import type { Loader } from './load.ts'
import { createRegulator } from './regulator-core.ts'
import type { CoreInfo } from './regulator-core.ts'
import { createBolt } from './storm-bolt.ts'
import { createStormClock } from './storm.ts'
import type { Pace } from './storm.ts'

const OUT_OF_SIGHT = 1e5

interface Horizon {
  group: Group
  plant(town: Object3D): void
  update(frame: Pace): void
}

interface StormArt {
  core: Texture
  bolt: Texture
  info: CoreInfo
}

export async function loadStorm(load: Loader): Promise<StormArt> {
  const [core, bolt, info] = await Promise.all([
    load.texture('sky.core.webp', true),
    load.texture('sky.bolt.webp', false),
    load.json<CoreInfo>('sky.core.json'),
  ])
  return { core, bolt, info }
}

function plant(town: Object3D, f: Field): Root[] {
  const far = town.children.filter((o): o is Mesh => o instanceof Mesh && o.name.startsWith('far'))
  return far.flatMap((o) => growRoots(o.geometry, f))
}

export function createHorizon(
  shared: Record<string, IUniform>,
  maps: Record<string, IUniform>,
  inner: number,
  art: StormArt,
): Horizon {
  const group = new Group()
  ;(shared.wCore.value as Vector3).x = OUT_OF_SIGHT
  const sun = shared.wToSun.value as Vector3
  const flat = Math.hypot(sun.x, sun.z)
  const ground = (f: Field): Mesh => terrainMesh(shared, maps, f)
  const over = terrainMaterial(shared, maps, true)
  const hills = createHills(shared, { ground, built: builtMaterial(shared, maps) }, inner)
  const storm = createStormClock(shared)
  group.add(hills.group, createRegulator(shared, art.core, art.info), createBolt(shared, art.bolt))
  return {
    group,
    plant(town) {
      const f = hills.field
      const litter = litterMesh(f, plant(town, f), over, [-sun.x / flat, -sun.z / flat])
      litter.layers.set(UNMIRRORED_LAYER)
      town.add(litter)
    },
    update(frame) {
      hills.update(frame.time)
      storm(frame)
    },
  }
}
