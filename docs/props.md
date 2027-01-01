# Code-built props

`truck` in `tools/world/cover.ts` draws a six-wheel military cargo truck in the manner of a Ural-375 or ZIL-131. Its footprint, orientation (front at -z), colliders and cover spots are unchanged.

| File | Role |
| --- | --- |
| `tools/world/vehicle.ts` | Hood, grille, fenders, headlights, bumper, cab and mirrors |
| `tools/world/vehicle-gear.ts` | Wheels, chassis, axles, springs, fuel tank, exhaust and spare wheel |
| `tools/world/vehicle-bed.ts` | Cargo bed, hoops, canvas cover, tie-down ropes and load |
| `tools/world/vehicle-kit.ts` | Shared dimensions, smooth-shaded surfaces, lathes, sweeps and per-vertex weathering |
| `tools/world/vehicle-yard.ts` | Sandbags, crates and power poles |

## Notes

- One truck is about 25,800 triangles. All of it is probe-lit static geometry, so it adds no lightmap charts and no draw calls.
- Dust, fading and contact darkening are multiplied into the vertex tint. The `paint` argument of `truck` still sets the body colour.
- The canvas covers the front three of four bays. The last bay is open and shows the bare hoops. There is no collider above the bed sides, as before.
- `tools/world/nature.ts` smooths the limbs of nearby dead trees and adds roots and twigs. Distant trees keep the cheap version.
- Variation comes from a local generator seeded by position. Each generator takes exactly as many values from `site.dice` as before, so the rest of the layout stays put. The single unused draw in `truck` stands in for the crate that used to sit on the bed.
- `spin` in `vehicle-kit.ts` expects its profile to run from the back centre outward, along the axis and back in. `skin` turns a surface to face its `out` hint.
- To give the hood a believable length, the windshield stands about 0.4 m behind the front of the cab collider.
- Across the whole town these changes raise probe-lit geometry from about 274,000 to 471,000 triangles and `scene.bin` from 5.5 to 8.3 MB.
- Only the olive military crates carry the white stencil `B-04`. Plain wooden crates stay unmarked.
