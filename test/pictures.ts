type Area = [width: number, height: number]

function webpArea(picture: Buffer): Area {
  const kind = picture.toString('latin1', 12, 16)
  if (kind === 'VP8X') return [picture.readUIntLE(24, 3) + 1, picture.readUIntLE(27, 3) + 1]
  if (kind === 'VP8 ') return [picture.readUInt16LE(26) & 0x3fff, picture.readUInt16LE(28) & 0x3fff]
  const bits = picture.readUInt32LE(21)
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
}

function jpegArea(picture: Buffer): Area {
  let at = 2
  while (picture[at + 1] < 0xc0 || picture[at + 1] > 0xc2) at += 2 + picture.readUInt16BE(at + 2)
  return [picture.readUInt16BE(at + 7), picture.readUInt16BE(at + 5)]
}

function avifArea(picture: Buffer): Area {
  const at = picture.indexOf('ispe') + 8
  return [picture.readUInt32BE(at), picture.readUInt32BE(at + 4)]
}

export function areaOf(picture: Buffer): Area {
  if (picture.toString('latin1', 4, 12) === 'ftypavif') return avifArea(picture)
  return picture.toString('latin1', 8, 12) === 'WEBP' ? webpArea(picture) : jpegArea(picture)
}
