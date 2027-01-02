import type { MeshStandardMaterial } from 'three'
import { BARE } from './look.ts'

const HURRY = 3

interface Uniform {
  value: number
}

interface Change {
  readonly now: Uniform
  readonly was: Uniform
  readonly turn: Uniform
  show(next: number, jump: boolean): void
  step(dt: number): void
}

interface Paint {
  name: string
  head: string
  body: string
  change: Change
}

export function createChange(seconds: number): Change {
  const now = { value: 0 }
  const was = { value: 0 }
  const turn = { value: 1 }
  let wanted = 0
  return {
    now,
    was,
    turn,
    show(next, jump) {
      wanted = next
      if (!jump) return
      now.value = was.value = next
      turn.value = 1
    },
    step(dt) {
      const waiting = wanted !== now.value
      turn.value = Math.min(1, turn.value + (dt / seconds) * (waiting ? HURRY : 1))
      if (!waiting || turn.value < 1) return
      was.value = now.value
      now.value = wanted
      turn.value = 0
    },
  }
}

export function paint(m: MeshStandardMaterial, { name, head, body, change }: Paint): void {
  const before = m.onBeforeCompile.bind(m)
  const key = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    Object.assign(shader.uniforms, {
      [`${name}Now`]: change.now,
      [`${name}Was`]: change.was,
      [`${name}Turn`]: change.turn,
    })
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${head}void main() {`)
      .replace(BARE, `${BARE}\n${body}`)
  }
  m.customProgramCacheKey = () => `${key()}|${name}`
  m.needsUpdate = true
}
