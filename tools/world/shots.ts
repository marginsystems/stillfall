import { MAST } from './grounds.ts'
import type { World } from './level.ts'
import type { V } from './math.ts'

const E = 1.65

export function shots(w: World): void {
  const s = w.site
  const o = w.level.opening
  const eye = (x: number, z: number, y = 0): V => {
    const p = w.nav.nearest([x, y, z], 3, 0.5) ?? [x, y, z]
    return [p[0], p[1] + E, p[2]]
  }
  s.shot('opening', eye(o.at[0], o.at[2]), [o.at[0] - Math.sin(o.yaw) * 50, E + 4, o.at[2] - Math.cos(o.yaw) * 50])
  s.shot('street', eye(-3.5, 30), [8, 3.2, 0])
  s.shot('plaza', eye(-6, 6), [MAST[0] + 2, 6.5, MAST[2] - 2])
  s.shot('southward', eye(-3, -47), [2, 3, 0])
  s.shot('lab', eye(19.2, -5.2), [25, 1.2, -14])
  s.shot('control', eye(28.4, -5), [31, 1.2, -14])
  s.shot('canteen', eye(14.6, 34.3), [15.5, 1.2, 22])
  s.shot('dorm', eye(-14.5, 23.4), [-19, 1.2, 12])
  s.shot('office', eye(-17, 0.4, 3.6), [-28, 4.8, -2.5])
  s.shot('workshop', eye(12, -31.5), [24, 1.6, -42])
  s.shot('radio', eye(42.4, 15.8), [48, 1.2, 12])
  s.shot('perch', [-13.3, 3.6 + E, -6], [10, 2.5, 12])
  s.shot('window', eye(-18.5, -16.4, 3.6), [10, 4.4, -18.5])
  s.shot('flank', eye(-36.5, -30), [-40, 2.5, 10])
  s.shot('lab-unbaked', eye(19.2, -5.2), [25, 1.2, -14], 'baked')
  s.shot('probes', eye(12.2, 33.4), [18, 1.3, 23])
  s.shot('probes-off', eye(12.2, 33.4), [18, 1.3, 23], 'probes')
  s.shot('street-nomirror', eye(-3.5, 30), [8, 3.2, 0], 'mirror')
}
