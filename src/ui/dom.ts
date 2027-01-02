export function find<T extends Element>(id: string, type: new () => T): T {
  const e = document.getElementById(id)
  if (!(e instanceof type)) throw Error(`The page has no #${id}`)
  return e
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

export function soon(work: () => void, wait = 60): void {
  let done = false
  const once = (): void => {
    if (done) return
    done = true
    work()
  }
  requestAnimationFrame(once)
  setTimeout(once, wait)
}

export function spread(jobs: readonly (() => void)[], each = 3): void {
  for (const job of jobs.slice(0, each)) job()
  if (jobs.length > each) soon(() => spread(jobs.slice(each), each))
}

export const nextFrame = (): Promise<void> => new Promise((done) => soon(() => soon(done)))
