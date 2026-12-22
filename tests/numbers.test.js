import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countAt, parseCount } from '../src/numbers.js'

test('reads view counts with their units', () => {
  assert.equal(parseCount('32.1M').total, 32100000)
  assert.equal(parseCount('485K').total, 485000)
  assert.equal(parseCount('12').total, 12)
  assert.equal(parseCount('92M').decimals, 0)
})

test('counts up from zero and lands on the exact text', () => {
  assert.equal(countAt('32.1M', 0), '0.0M')
  assert.equal(countAt('92M', 1), '92M')
  assert.equal(countAt('12', 1), '12')
  const middle = Number(countAt('92M', 0.5).replace('M', ''))
  assert.ok(middle > 46 && middle < 92)
})
