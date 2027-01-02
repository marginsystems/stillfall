type Track = [number, number, number, number, number]

const tracks: Track[] = [
  [1, 69, 5, 35, 3],
  [5, 35, -1, 11, 3.6],
  [-1, 11, 9, -11, 3.6],
  [9, -11, -3, -43, 3.2],
  [-3, -43, -2, -69, 3],
  [-55, -10, -15, -7, 2],
  [-15, -7, -14, 12, 2],
  [-14, 12, 11, 9, 2],
  [11, 9, 49, 17, 2],
  [6, -11, 31, -12, 2.5],
  [-36, 19, -18, 9, 1.8],
]
for (const s of [-1, 1]) {
  tracks.push(
    [0, 47 * s, 28 * s, 41 * s, 1.8],
    [28 * s, 41 * s, 49 * s, 16 * s, 1.6],
    [49 * s, 16 * s, 43 * s, -24 * s, 1.5],
    [43 * s, -24 * s, 22 * s, -42 * s, 1.8],
    [22 * s, -42 * s, 0, -47 * s, 1.8],
    [22 * s, -42 * s, 14 * s, -10 * s, 1.5],
  )
}

export function trail(x: number, z: number): number {
  let d = Infinity
  for (const [ax, az, bx, bz, radius] of tracks) {
    const dx = bx - ax
    const dz = bz - az
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    d = Math.min(d, Math.sqrt((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2) - radius)
  }
  return d
}
