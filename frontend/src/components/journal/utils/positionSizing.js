export const ASSET_PRESETS = [
  { id: "EURUSD", label: "EUR/USD — Forex (100,000 / lot)", contractSize: 100000, quoteType: "USD", pipSize: 0.0001, placeholderEntry: "1.08500", placeholderSl: "1.08300" },
  { id: "GBPUSD", label: "GBP/USD — Forex (100,000 / lot)", contractSize: 100000, quoteType: "USD", pipSize: 0.0001, placeholderEntry: "1.27757", placeholderSl: "1.27660" },
  { id: "AUDUSD", label: "AUD/USD — Forex (100,000 / lot)", contractSize: 100000, quoteType: "USD", pipSize: 0.0001, placeholderEntry: "0.65500", placeholderSl: "0.65300" },
  { id: "NZDUSD", label: "NZD/USD — Forex (100,000 / lot)", contractSize: 100000, quoteType: "USD", pipSize: 0.0001, placeholderEntry: "0.60500", placeholderSl: "0.60300" },
  { id: "USDJPY", label: "USD/JPY — Forex (100,000 / lot)", contractSize: 100000, quoteType: "BASE_USD", pipSize: 0.01, placeholderEntry: "154.500", placeholderSl: "154.000" },
  { id: "USDCAD", label: "USD/CAD — Forex (100,000 / lot)", contractSize: 100000, quoteType: "BASE_USD", pipSize: 0.0001, placeholderEntry: "1.39500", placeholderSl: "1.39200" },
  { id: "USDCHF", label: "USD/CHF — Forex (100,000 / lot)", contractSize: 100000, quoteType: "BASE_USD", pipSize: 0.0001, placeholderEntry: "0.88500", placeholderSl: "0.88200" },
  { id: "XAUUSD", label: "XAU/USD — Gold (100 oz / lot)", contractSize: 100, quoteType: "USD", pipSize: 0.01, placeholderEntry: "3655.72", placeholderSl: "3647.08" },
  { id: "XAGUSD", label: "XAG/USD — Silver (5,000 oz / lot)", contractSize: 5000, quoteType: "USD", pipSize: 0.001, placeholderEntry: "31.500", placeholderSl: "31.100" },
  { id: "CRYPTO", label: "Crypto — BTC/ETH (1 coin / lot)", contractSize: 1, quoteType: "USD", pipSize: 1, placeholderEntry: "67500", placeholderSl: "66800" },
  { id: "INDICES", label: "Indices — NAS100/US30 (1 / lot)", contractSize: 1, quoteType: "USD", pipSize: 1, placeholderEntry: "21000", placeholderSl: "20920" },
  { id: "CUSTOM", label: "Custom Asset", contractSize: 100, quoteType: "CUSTOM", pipSize: 0.01, placeholderEntry: "100.00", placeholderSl: "98.50" }
];

export function calculateAssetPosition({
  accountBalance,
  riskPercent,
  entryPrice,
  stopLoss,
  contractSize,
  quoteType = "USD",
  customQuoteToUsd = 1,
  pipSize = 0
}) {
  if (
    accountBalance <= 0 ||
    riskPercent <= 0 ||
    entryPrice <= 0 ||
    stopLoss <= 0 ||
    contractSize <= 0
  ) {
    return null;
  }

  const priceDistance = Math.abs(entryPrice - stopLoss);
  if (priceDistance <= 0) return null;

  let usdPerQuoteUnit = 1;
  if (quoteType === "BASE_USD") {
    usdPerQuoteUnit = 1 / entryPrice;
  } else if (quoteType === "CUSTOM") {
    if (customQuoteToUsd <= 0) return null;
    usdPerQuoteUnit = customQuoteToUsd;
  }

  const cashRisked = (accountBalance * riskPercent) / 100;
  const riskPerUnitUsd = priceDistance * usdPerQuoteUnit;
  const units = cashRisked / riskPerUnitUsd;
  const lots = units / contractSize;
  const notionalUsd = units * entryPrice * usdPerQuoteUnit;
  const leverageRequired = notionalUsd / accountBalance;
  const pips = pipSize > 0 ? priceDistance / pipSize : null;
  const riskPerLotUsd = contractSize * riskPerUnitUsd;

  return {
    cashRisked: parseFloat(cashRisked.toFixed(2)),
    lots: parseFloat(lots.toFixed(4)),
    units: parseFloat(units.toFixed(4)),
    notionalUsd: parseFloat(notionalUsd.toFixed(2)),
    leverageRequired: parseFloat(leverageRequired.toFixed(2)),
    priceDistance: parseFloat(priceDistance.toFixed(5)),
    pips: pips !== null ? parseFloat(pips.toFixed(1)) : null,
    riskPerLotUsd: parseFloat(riskPerLotUsd.toFixed(2))
  };
}
