const MOST = 2
const PATIENCE_MS = 250

interface Backlog {
  full(now: number): boolean
  add(): void
  hurry(): void
}

type Marks = Pick<
  WebGL2RenderingContext,
  | 'fenceSync'
  | 'getSyncParameter'
  | 'deleteSync'
  | 'flush'
  | 'SYNC_GPU_COMMANDS_COMPLETE'
  | 'SYNC_STATUS'
  | 'UNSIGNALED'
>

export function createBacklog(gl: Marks): Backlog {
  const marks: WebGLSync[] = []
  let since = Infinity
  const drop = (): void => gl.deleteSync(marks.shift() ?? null)
  return {
    full(now) {
      while (marks.length > 0 && gl.getSyncParameter(marks[0], gl.SYNC_STATUS) !== gl.UNSIGNALED) drop()
      since = Math.min(since, now)
      if (marks.length >= MOST && now - since < PATIENCE_MS) return true
      since = Infinity
      return false
    },
    add() {
      const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (mark) marks.push(mark)
      while (marks.length > MOST) drop()
      gl.flush()
    },
    hurry() {
      since = -Infinity
    },
  }
}
