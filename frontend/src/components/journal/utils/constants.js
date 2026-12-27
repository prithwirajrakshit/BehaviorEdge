export const MARKETS = ["Crypto", "Forex", "Stocks", "Options"];
export const DIRECTIONS = ["Long", "Short"];
export const SESSIONS = ["London", "New York", "Asia", "London-NY Overlap"];
export const SETUP_TYPES = [
  "Order Block",
  "Fair Value Gap",
  "Breaker Block",
  "MSS",
  "Liquidity Sweep",
  "Optimal Trade Entry",
  "SIBI / BISI",
  "NWOG / NDOG"
];
export const CONFLUENCES = [
  "HTF OB",
  "FVG",
  "Premium / Discount",
  "Liquidity Above",
  "Liquidity Below",
  "Market Structure Shift",
  "VWAP",
  "PDH / PDL",
  "Weekly High / Low",
  "Daily Bias Aligned",
  "HTF RB",
  "HTF BB"
];
export const MISTAKES = [
  "Early Entry",
  "Late Entry",
  "Moved SL",
  "Overlevered",
  "No Confirmation",
  "Chased Price",
  "Ignored HTF",
  "Overtraded",
  "Choppy Market",
  "SL Too Tight",
  "No Mistake",
  "TP Hit",
  "Full TP Hit",
  "Booked A Little Earlier"
];
export const OUTCOMES = ["Win", "Loss", "Breakeven", "Running"];

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-card)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
  borderColor: "var(--border-bright)",
  borderRadius: "10px",
  boxShadow: "0 4px 24px rgba(124,58,237,0.15)",
  borderWidth: "1px",
  padding: "10px 14px",
  fontFamily: "JetBrains Mono, monospace",
  fontSize: "0.7rem"
};

export const AXIS_TICK = {
  fill: "var(--text-secondary)",
  fontSize: 10,
  fontFamily: "JetBrains Mono, monospace"
};

export const RECESSED_BOX_STYLE = {
  background: "var(--bg-base)",
  border: "1px solid var(--border)",
  borderRadius: 10
};

export function getCurrencySymbol(market) {
  return market === "Stocks" || market === "Options" ? "₹" : "$";
}

export function getSummaryCurrencySymbol(trades) {
  const allStockOrOptions =
    trades.length > 0 && trades.every((t) => t.market === "Stocks" || t.market === "Options");
  return allStockOrOptions ? "₹" : "$";
}

export function formatSignedMoney(value, symbol = "$") {
  const abs = Math.abs(value).toFixed(2);
  return value >= 0 ? `+${symbol}${abs}` : `-${symbol}${abs}`;
}

export function computeActualRR(netPnl, riskUsd = 100) {
  const net = Number(netPnl);
  const risk = Number(riskUsd);
  if (!Number.isFinite(net) || !Number.isFinite(risk) || risk <= 0 || net === 0) {
    return "0";
  }
  return (net / risk).toFixed(2);
}
