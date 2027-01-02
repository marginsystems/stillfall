const JUMP = 500
const PACE = 30
const RAW_MOST = 8000

export function byHand(dx: number, dy: number, waited: number, raw: boolean): boolean {
  const most = raw ? RAW_MOST : Math.max(JUMP, PACE * waited)
  return Math.max(Math.abs(dx), Math.abs(dy)) <= most
}
