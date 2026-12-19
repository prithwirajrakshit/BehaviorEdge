import test from 'node:test'
import assert from 'node:assert/strict'
import { ASSET_PRESETS, calculateAssetPosition } from '../src/components/journal/utils/positionSizing.js'

test('Gold (XAUUSD, 100 oz/lot) calculates 0.10 lot for $86.40 risk on 3655.72 -> 3647.08', () => {
  const gold = ASSET_PRESETS.find((a) => a.id === 'XAUUSD')
  const res = calculateAssetPosition({
    accountBalance: 8640,
    riskPercent: 1, // $86.40 risk
    entryPrice: 3655.72,
    stopLoss: 3647.08,
    contractSize: gold.contractSize,
    quoteType: gold.quoteType,
    pipSize: gold.pipSize,
  })
  assert.equal(res.cashRisked, 86.4)
  assert.equal(res.lots, 0.1)
  assert.equal(res.units, 10)
  assert.equal(res.riskPerLotUsd, 864)
})

test('GBPUSD (100,000 units/lot) calculates exact lot size and $97/lot risk on 1.27757 -> 1.27660', () => {
  const gbpusd = ASSET_PRESETS.find((a) => a.id === 'GBPUSD')
  const res = calculateAssetPosition({
    accountBalance: 9700,
    riskPercent: 1, // $97.00 risk
    entryPrice: 1.27757,
    stopLoss: 1.27660,
    contractSize: gbpusd.contractSize,
    quoteType: gbpusd.quoteType,
    pipSize: gbpusd.pipSize,
  })
  assert.equal(res.cashRisked, 97)
  assert.equal(res.lots, 1)
  assert.equal(res.units, 100000)
  assert.equal(res.pips, 9.7)
  assert.equal(res.riskPerLotUsd, 97)
})

test('USDJPY (BASE_USD, 100,000 units/lot) divides by entry price to size in USD', () => {
  const usdjpy = ASSET_PRESETS.find((a) => a.id === 'USDJPY')
  const res = calculateAssetPosition({
    accountBalance: 10000,
    riskPercent: 1, // $100 risk
    entryPrice: 150.0,
    stopLoss: 149.5, // 0.50 JPY = 50 pips
    contractSize: usdjpy.contractSize,
    quoteType: usdjpy.quoteType,
    pipSize: usdjpy.pipSize,
  })
  assert.equal(res.cashRisked, 100)
  assert.equal(res.pips, 50)
  assert.equal(res.lots, 0.3) // $100 / ($100,000 * 0.50 / 150) = 0.30 lots
})

test('returns null on invalid or zero-distance inputs', () => {
  assert.equal(
    calculateAssetPosition({
      accountBalance: 10000,
      riskPercent: 1,
      entryPrice: 100,
      stopLoss: 100,
      contractSize: 1,
    }),
    null
  )
})
