export function createPace(limit = 1 / 34, span = 5): (dt: number) => boolean {
  let mean = 1 / 60
  let slow = 0
  let told = false
  return (dt) => {
    if (told) return false
    mean += (dt - mean) * (1 - Math.exp(-dt * 1.5))
    slow = mean > limit ? slow + dt : 0
    told = slow > span
    return told
  }
}
