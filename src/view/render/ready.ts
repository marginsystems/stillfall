import { Mesh } from 'three'
import type { Object3D, WebGLRenderer } from 'three'

const PARALLEL = 'KHR_parallel_shader_compile'
const LINKED = 0x91b1
const LOOK_MS = 20
const GLANCE_MS = 8
const A_GROUP = 12
const AHEAD = 3
const DRAWN_WITHIN_MS = 8000
const PATIENCE_MS = 60000

type Ready = (program: unknown) => boolean

interface Mark {
  sync: WebGLSync | null
}

function behindMarks(gl: WebGL2RenderingContext): Ready {
  const marks = new WeakMap<WebGLProgram, Mark>()
  let last: Mark | null = null
  const mark = (): Mark => {
    if (last) return last
    const made = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }
    gl.flush()
    last = made
    queueMicrotask(() => (last = null))
    return made
  }
  return (program) => {
    if (!(program instanceof WebGLProgram)) return true
    const known = marks.get(program)
    const mine = known ?? mark()
    if (!known) marks.set(program, mine)
    if (!mine.sync) return true
    if (!known || gl.getSyncParameter(mine.sync, gl.SYNC_STATUS) === gl.UNSIGNALED) return false
    gl.deleteSync(mine.sync)
    mine.sync = null
    return true
  }
}

export function readiness(renderer: WebGLRenderer): Ready {
  const gl = renderer.getContext() as WebGL2RenderingContext
  if (!gl.getExtension(PARALLEL)) return behindMarks(gl)
  const known = new WeakSet<WebGLProgram>()
  return (program) => {
    if (!(program instanceof WebGLProgram) || known.has(program)) return true
    if (gl.getProgramParameter(program, LINKED) === false) return false
    known.add(program)
    return true
  }
}

export async function builtSoFar(renderer: WebGLRenderer): Promise<void> {
  if (!renderer.getContext().getExtension(PARALLEL)) return drawn(renderer, PATIENCE_MS)
  const ready = readiness(renderer)
  const open = [...(renderer.info.programs ?? [])]
  const began = performance.now()
  while (open.length > 0 && performance.now() - began < PATIENCE_MS) {
    while (open.length > 0 && ready(open[0].program)) open.shift()
    if (open.length > 0) await new Promise((next) => setTimeout(next, LOOK_MS))
  }
}

export async function inGroups(renderer: WebGLRenderer, root: Object3D, draw: () => void): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const held: [Object3D, number][] = []
  root.traverse((o) => {
    if (o instanceof Mesh) held.push([o as Object3D, o.layers.mask])
  })
  const marks: (WebGLSync | null)[] = []
  const busy = (mark: WebGLSync | null): boolean =>
    mark !== null && gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED
  const end = performance.now() + DRAWN_WITHIN_MS
  const late = (): boolean => performance.now() > end
  for (const [o] of held) o.layers.mask = 0
  try {
    for (let i = 0; i < held.length && !late(); i += A_GROUP) {
      const group = held.slice(i, i + A_GROUP)
      for (const [o, mask] of group) o.layers.mask = mask
      draw()
      for (const [o] of group) o.layers.mask = 0
      marks.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0))
      gl.flush()
      do await new Promise((next) => setTimeout(next, 0))
      while (marks.length >= AHEAD && busy(marks[0]) && !late())
      if (marks.length >= AHEAD) gl.deleteSync(marks.shift() ?? null)
    }
  } finally {
    for (const [o, mask] of held) o.layers.mask = mask
    for (const mark of marks) gl.deleteSync(mark)
  }
}

export async function drawn(renderer: WebGLRenderer, within = DRAWN_WITHIN_MS): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!mark) return
  gl.flush()
  const began = performance.now()
  do await new Promise((next) => setTimeout(next, GLANCE_MS))
  while (gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED && performance.now() - began < within)
  gl.deleteSync(mark)
}
