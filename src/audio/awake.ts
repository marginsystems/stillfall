const PRESSES = ['pointerdown', 'mousedown', 'keydown', 'touchend'] as const

type Sleeper = Pick<AudioContext, 'state' | 'resume'>

export function keepAwake(ctx: Sleeper, page: EventTarget = window): void {
  const wake = (): void => {
    if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => undefined)
  }
  wake()
  for (const press of PRESSES) page.addEventListener(press, wake, { capture: true, passive: true })
}
