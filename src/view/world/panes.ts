import { DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import type { IUniform } from 'three'
import type { Pane } from '../../sim/level.ts'
import { APPLY, NORMAL_W, patch } from './shade.ts'

interface Panes {
  mesh: InstancedMesh
  set(i: number, whole: boolean): void
}

export function createPanes(list: Pane[], shared: Record<string, IUniform>): Panes {
  const m = new MeshStandardMaterial({
    color: 0x1a2022,
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity: 0.2,
    side: DoubleSide,
    depthWrite: false,
  })
  patch(m, shared, {
    key: 'pane',
    vhead: 'varying vec2 vPane;',
    vert: 'vPane=uv;',
    fhead: 'varying vec2 vPane;',
    swap: [
      [
        '#include <map_fragment>',
        `
      vec2 e=min(vPane,1.-vPane);
      float dirt=wFbm(vPane*vec2(5.,4.)+wPos.xz)*(1.-smoothstep(0.,.35,min(e.x,e.y)))+.25*wFbm(vec2(vPane.x*30.,vPane.y*2.)+wPos.x);
      diffuseColor.rgb=mix(vec3(.02,.025,.025),vec3(.16,.14,.12),dirt);
      diffuseColor.a=.06+dirt*.3;`,
      ],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=.05+dirt*.5;'],
      [
        '#include <lights_fragment_maps>',
        `${NORMAL_W}
      int zone=wFind(wPos+wN*.6);
      float inside=zone>=0?1.:0.;
      vec3 baked=wIrradiance(wCell(wPos+wN*.6,zone),inside,wN);
      ${APPLY('baked', 'inside', 'wSwitch.y')}`,
      ],
      [
        '#include <opaque_fragment>',
        `
      float fr=.04+.96*pow(max(1.-abs(dot(normal,normalize(vViewPosition))),0.),5.);
      vec3 spec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
      float a=clamp(diffuseColor.a+fr*(1.-diffuseColor.a),0.,1.);
      gl_FragColor=vec4((totalDiffuse*diffuseColor.a+spec)/max(a,.001),a);`,
      ],
    ],
  })
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1), m, Math.max(1, list.length))
  mesh.count = list.length
  const up = new Vector3(0, 1, 0)
  const mats = list.map((p) =>
    new Matrix4().compose(new Vector3(...p.c), new Quaternion().setFromAxisAngle(up, p.yaw), new Vector3(p.w, p.h, 1)),
  )
  const none = new Matrix4().makeScale(0, 0, 0)
  mats.forEach((x, i) => mesh.setMatrixAt(i, x))
  mesh.computeBoundingSphere()
  mesh.receiveShadow = true
  mesh.renderOrder = 2
  mesh.name = 'panes'
  return {
    mesh,
    set(i, whole) {
      if (!mats[i]) return
      mesh.setMatrixAt(i, whole ? mats[i] : none)
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
