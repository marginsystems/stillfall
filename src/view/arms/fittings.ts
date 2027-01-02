import type { Hanger } from './optics.ts'

const FOLDED = { leaf: -Math.PI / 2, post: Math.PI / 2 }

export const foldSights: Hanger = {
  hang(_, root, { optic }) {
    for (const [name, turn] of Object.entries(FOLDED)) {
      const part = root.getObjectByName(name)
      if (part) part.rotation.x = optic ? turn : 0
    }
    return null
  },
}
