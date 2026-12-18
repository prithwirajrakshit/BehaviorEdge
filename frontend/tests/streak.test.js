import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateStreak } from '../src/components/journal/utils/streak.js'

test('calculateStreak returns empty defaults when there are no trades', () => {
  const result = calculateStreak([])
  assert.deepEqual(result, {
    type: 'none',
    count: 0,
    consecutiveLosses: 0,
    maxWinStreak: 0,
    maxLossStreak: 0,
  })
})

test('calculateStreak computes active win streak and historical max streaks', () => {
  const trades = [
    { id: 1, date: '2026-06-01', outcome: 'Loss' },
    { id: 2, date: '2026-06-02', outcome: 'Loss' },
    { id: 3, date: '2026-06-03', outcome: 'Loss' },
    { id: 4, date: '2026-06-04', outcome: 'Win' },
    { id: 5, date: '2026-06-05', outcome: 'Win' },
  ]
  const result = calculateStreak(trades)
  assert.equal(result.type, 'Win')
  assert.equal(result.count, 2)
  assert.equal(result.consecutiveLosses, 0)
  assert.equal(result.maxWinStreak, 2)
  assert.equal(result.maxLossStreak, 3)
})

test('calculateStreak computes consecutive losses ignoring Running/Breakeven for loss count', () => {
  const trades = [
    { id: 1, date: '2026-06-01', outcome: 'Win' },
    { id: 2, date: '2026-06-02', outcome: 'Loss' },
    { id: 3, date: '2026-06-03', outcome: 'Running' },
    { id: 4, date: '2026-06-04', outcome: 'Loss' },
  ]
  const result = calculateStreak(trades)
  assert.equal(result.type, 'Loss')
  assert.equal(result.count, 1)
  assert.equal(result.consecutiveLosses, 2)
  assert.equal(result.maxWinStreak, 1)
  assert.equal(result.maxLossStreak, 2)
})

test('calculateStreak resets active streak when latest trade is Breakeven', () => {
  const trades = [
    { id: 1, date: '2026-06-01', outcome: 'Win' },
    { id: 2, date: '2026-06-02', outcome: 'Win' },
    { id: 3, date: '2026-06-03', outcome: 'Breakeven' },
  ]
  const result = calculateStreak(trades)
  assert.equal(result.type, 'none')
  assert.equal(result.count, 0)
  assert.equal(result.maxWinStreak, 2)
})
