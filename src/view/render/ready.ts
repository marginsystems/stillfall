import type { WebGLRenderer } from 'three'

const LINKED = 0x91b1
const LOOK_MS = 20
const PATIENCE_MS = 60000

type Ready = (program: unknown) => boolean

export function readiness(renderer: WebGLRenderer): Ready {
  const gl = renderer.getContext()
  if (!gl.getExtension('KHR_parallel_shader_compile')) return () => true
  const known = new WeakSet<WebGLProgram>()
  return (program) => {
    if (!(program instanceof WebGLProgram) || known.has(program)) return true
    if (gl.getProgramParameter(program, LINKED) === false) return false
    known.add(program)
    return true
  }
}

export async function builtSoFar(renderer: WebGLRenderer): Promise<void> {
  const ready = readiness(renderer)
  const open = [...(renderer.info.programs ?? [])]
  const began = performance.now()
  while (open.length > 0 && performance.now() - began < PATIENCE_MS) {
    while (open.length > 0 && ready(open[0].program)) open.shift()
    if (open.length > 0) await new Promise((next) => setTimeout(next, LOOK_MS))
  }
}
