import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Bone, Matrix4, Skeleton } from 'three'
import { onceMoved } from '../src/view/soldiers/looks.ts'

test('a skeleton is worked out once after it moved, however many passes ask', () => {
  const hips = new Bone()
  const spine = new Bone()
  hips.add(spine)
  const skeleton = new Skeleton([hips, spine], [new Matrix4(), new Matrix4()])
  let sent = 0
  const plain = skeleton.update.bind(skeleton)
  skeleton.update = () => {
    sent++
    plain()
  }
  onceMoved(skeleton, hips)
  const pass = (): number => {
    skeleton.update()
    return skeleton.boneMatrices[16 + 13]
  }
  spine.position.y = 2
  hips.updateMatrixWorld()
  assert.deepEqual([pass(), pass(), pass(), sent], [2, 2, 2, 1])
  hips.position.y = 1
  hips.updateMatrixWorld()
  assert.deepEqual([pass(), pass(), sent], [3, 3, 2])
})
