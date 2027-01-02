import { Group } from 'three'
import type { IUniform, Texture, Vector3 } from 'three'
import { createHills } from './hills.ts'
import { builtMaterial, terrainMesh } from './hills-shade.ts'
import type { Loader } from './load.ts'
import { createRegulator } from './regulator-core.ts'
import type { CoreInfo } from './regulator-core.ts'
import { createBolt } from './storm-bolt.ts'
import { createStormClock } from './storm.ts'
import type { Pace } from './storm.ts'

const OUT_OF_SIGHT = 1e5

interface Horizon {
  group: Group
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

export function createHorizon(
  shared: Record<string, IUniform>,
  maps: Record<string, IUniform>,
  inner: number,
  art: StormArt,
): Horizon {
  const group = new Group()
  ;(shared.wCore.value as Vector3).x = OUT_OF_SIGHT
  const hills = createHills(
    shared,
    { ground: (f) => terrainMesh(shared, maps, f), built: builtMaterial(shared, maps) },
    inner,
  )
  const storm = createStormClock(shared)
  group.add(hills.group, createRegulator(shared, art.core, art.info), createBolt(shared, art.bolt))
  return {
    group,
    update(frame) {
      hills.update(frame.time)
      storm(frame)
    },
  }
}
