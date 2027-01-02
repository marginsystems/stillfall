import { InstancedBufferGeometry, Mesh } from 'three'
import type { Group, Object3D } from 'three'

const FRAMES = 2

interface Actor {
  mesh: Mesh
  count: number
}

const isMesh = (o: Object3D): o is Mesh => o instanceof Mesh

export class Rehearsal {
  private left = FRAMES
  private readonly group: Group
  private readonly actors: Actor[] = []

  constructor(group: Group) {
    this.group = group
  }

  begin(): boolean {
    if (this.left <= 0) return false
    this.left--
    for (const mesh of this.group.children) {
      if (!isMesh(mesh) || mesh.visible) continue
      const g: unknown = mesh.geometry
      const count = g instanceof InstancedBufferGeometry ? g.instanceCount : 0
      this.actors.push({ mesh, count })
      mesh.visible = true
      if (g instanceof InstancedBufferGeometry && count === 0) g.instanceCount = 1
    }
    return true
  }

  end(): void {
    for (const { mesh, count } of this.actors) {
      mesh.visible = false
      if (mesh.geometry instanceof InstancedBufferGeometry) mesh.geometry.instanceCount = count
    }
    this.actors.length = 0
  }
}
