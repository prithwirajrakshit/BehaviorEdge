import test from 'node:test'
import assert from 'node:assert/strict'
import { computeActualRR } from '../src/components/journal/utils/constants.js'

test('computeActualRR computes signed R-multiple using planned risk without fee distortion', () => {
  assert.equal(computeActualRR(200, 50), '4.00')
  assert.equal(computeActualRR(-75, 50), '-1.50')
  assert.equal(computeActualRR(150, 100), '1.50')
  assert.equal(computeActualRR(0, 100), '0')
  assert.equal(computeActualRR(100, 0), '0')
})
