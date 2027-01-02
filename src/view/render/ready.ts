import type { WebGLRenderer } from 'three'

const LINKED = 0x91b1
const LOOK_MS = 20
const GLANCE_MS = 8
const DRAWN_WITHIN_MS = 8000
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

export async function drawn(renderer: WebGLRenderer): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!mark) return
  gl.flush()
  const began = performance.now()
  do await new Promise((next) => setTimeout(next, GLANCE_MS))
  while (gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED && performance.now() - began < DRAWN_WITHIN_MS)
  gl.deleteSync(mark)
}
