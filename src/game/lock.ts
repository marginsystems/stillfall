interface Lock {
  readonly on: boolean
  readonly free: boolean
  readonly raw: boolean
  take(): void
  drop(): void
}

export function createLock(canvas: HTMLCanvasElement, lost: () => void): Lock {
  let refused = 0
  let asking = false
  let wanted = false
  let promised = false
  let exact = false
  const on = (): boolean => document.pointerLockElement === canvas
  const ask = (raw: boolean): void => {
    asking = true
    let known = false
    const wish = {
      get unadjustedMovement() {
        known = true
        return true
      },
    }
    const fail = (e: unknown): void => {
      if (raw && e instanceof Error && e.name === 'NotSupportedError') return ask(false)
      asking = false
      refused++
    }
    try {
      const r: unknown = raw ? canvas.requestPointerLock(wish) : canvas.requestPointerLock()
      promised = r instanceof Promise
      if (r instanceof Promise)
        r.then(() => {
          asking = false
          refused = 0
          exact = known
        }, fail)
      else asking = false
    } catch (e) {
      fail(e)
    }
  }
  document.addEventListener('pointerlockchange', () => {
    if (on()) {
      refused = 0
      if (!wanted) document.exitPointerLock()
    } else if (wanted) {
      wanted = false
      lost()
    }
  })
  document.addEventListener('pointerlockerror', () => {
    if (!promised) refused++
  })
  return {
    get on() {
      return on()
    },
    get free() {
      return refused > 1
    },
    get raw() {
      return exact && on()
    },
    take() {
      wanted = true
      if (!on() && !asking) ask(true)
    },
    drop() {
      wanted = false
      if (on()) document.exitPointerLock()
    },
  }
}
