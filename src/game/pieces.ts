import type { HeldId } from '../sim/kinds.ts'
import { gunFile, SCOPES_FILE } from '../view/arms/index.ts'
import type { Arms, Gadgets, Soldiers } from '../view/contract.ts'
import { toolFile } from '../view/gadgets/index.ts'
import { FILES } from '../view/gadgets/kit.ts'
import { loadModel } from '../view/models.ts'
import { fetchBody, modelFile } from '../view/soldiers/index.ts'
import type { Piece } from './late.ts'

interface Parts {
  arms: Arms
  gadgets: Gadgets
  soldiers: Soldiers
}

const NOBODY = { roots: [] }

export function piecesOf(parts: Promise<Parts>, rifle: HeldId): Piece[] {
  const gun = (id: HeldId, spare = false): Piece => ({
    name: id,
    folder: gunFile(id),
    arms: [id],
    spare,
    fetch: () => loadModel(gunFile(id)),
    build: async () => (await parts).arms.bring(id),
  })
  return [
    gun(rifle),
    gun('pistol'),
    {
      name: 'tools',
      folder: 'gadgets/',
      arms: ['saw', 'tools', 'knife', 'lob'],
      fetch: () => Promise.all(FILES.map((name) => loadModel(toolFile(name)))),
      build: async () => (await parts).gadgets.bring(),
    },
    {
      name: 'scopes',
      folder: SCOPES_FILE,
      arms: [],
      fetch: () => loadModel(SCOPES_FILE),
      build: async () => (await (await parts).arms.scopes?.()) ?? NOBODY,
    },
    {
      name: 'warden',
      folder: modelFile('warden'),
      arms: [],
      fetch: () => fetchBody('warden'),
      build: async () => (await (await parts).soldiers.bring?.('warden')) ?? NOBODY,
    },
    gun(rifle === 'carbine' ? 'repeater' : 'carbine', true),
  ]
}
