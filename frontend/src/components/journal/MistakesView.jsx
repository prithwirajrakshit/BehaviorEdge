import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from "recharts";
import { AlertOctagon, ShieldAlert, TrendingUp, Award, Ban, DollarSign } from "lucide-react";
import { GlowCard } from "../GlowCard";

const CHART_TOOLTIP_STYLE = {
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

const AXIS_TICK = {
  fill: "var(--text-secondary)",
  fontSize: 10,
  fontFamily: "JetBrains Mono, monospace"
};

const RECESSED_BOX_STYLE = {
  background: "var(--bg-base)",
  border: "1px solid var(--border)",
  borderRadius: 10
};

function getTradeMistakes(trade) {
  return (trade.mistakes || []).filter((m) => m && m !== "No Mistake");
}

function getCurrencySymbol(market) {
  return market === "Stocks" || market === "Options" ? "₹" : "$";
}

function formatSignedMoney(value, symbol) {
  const abs = Math.abs(value).toFixed(2);
  return value >= 0 ? `+${symbol}${abs}` : `-${symbol}${abs}`;
}

export default function MistakesView({ trades = [] }) {
  const tradesWithMistakes = trades.filter((t) => getTradeMistakes(t).length > 0);
  const cleanTrades = trades.filter((t) => getTradeMistakes(t).length === 0);

  const allStockOrOptions =
    trades.length > 0 &&
    trades.every((t) => t.market === "Stocks" || t.market === "Options");
  const summarySymbol = allStockOrOptions ? "₹" : "$";

  const mistakeRate =
    trades.length > 0 ? ((tradesWithMistakes.length / trades.length) * 100).toFixed(1) : "0.0";

  const costOfMistakes = tradesWithMistakes.reduce((acc, t) => {
    const net = t.net_pnl_usd || 0;
    return net < 0 ? acc + Math.abs(net) : acc;
  }, 0);

  const avgMistakePnl =
    tradesWithMistakes.length > 0
      ? tradesWithMistakes.reduce((acc, t) => acc + (t.net_pnl_usd || 0), 0) /
        tradesWithMistakes.length
      : null;

  const avgCleanPnl =
    cleanTrades.length > 0
      ? cleanTrades.reduce((acc, t) => acc + (t.net_pnl_usd || 0), 0) / cleanTrades.length
      : null;

  const statsMap = {};
  tradesWithMistakes.forEach((t) => {
    getTradeMistakes(t).forEach((mistake) => {
      if (!statsMap[mistake]) {
        statsMap[mistake] = { mistake, count: 0, wins: 0, netPnl: 0 };
      }
      statsMap[mistake].count += 1;
      if (t.outcome === "Win") statsMap[mistake].wins += 1;
      statsMap[mistake].netPnl += t.net_pnl_usd || 0;
    });
  });

  const mistakeStats = Object.values(statsMap).map((item) => ({
    ...item,
    winRate: item.count > 0 ? Math.round((item.wins / item.count) * 100) : 0
  }));

  const frequencyData = [...mistakeStats].sort((a, b) => b.count - a.count);
  const costByMistake = [...mistakeStats].sort((a, b) => a.netPnl - b.netPnl);
  const sortedMistakeTrades = [...tradesWithMistakes].sort((a, b) =>
    (b.date || "").localeCompare(a.date || "")
  );

  const kpis = [
    {
      label: "Mistake Trades",
      value: tradesWithMistakes.length,
      sub: `${mistakeRate}% of ${trades.length} total trades`,
      color: "var(--amber)",
      icon: AlertOctagon
    },
    {
      label: "Cost of Mistakes",
      value: costOfMistakes > 0 ? `-${summarySymbol}${costOfMistakes.toFixed(2)}` : `${summarySymbol}0.00`,
      sub: "Realized losses on mistake trades",
      color: "var(--red)",
      icon: ShieldAlert
    },
    {
      label: "Mistake Avg Net PnL",
      value: avgMistakePnl === null ? "—" : formatSignedMoney(avgMistakePnl, summarySymbol),
      sub: "Average net PnL with mistakes",
      color:
        avgMistakePnl === null
          ? "var(--text-muted)"
          : avgMistakePnl >= 0
          ? "var(--green)"
          : "var(--red)",
      icon: TrendingUp
    },
    {
      label: "Clean Avg Net PnL",
      value: avgCleanPnl === null ? "—" : formatSignedMoney(avgCleanPnl, summarySymbol),
      sub: "Average net PnL without mistakes",
      color:
        avgCleanPnl === null
          ? "var(--text-muted)"
          : avgCleanPnl >= 0
          ? "var(--green)"
          : "var(--red)",
      icon: Award
    }
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }} className="animate-fade-in">
      {/* Header */}
      <GlowCard size="sm" glowColor="purple" style={{ padding: "20px 24px", minHeight: "auto" }}>
        <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: "1.85rem", fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
          Mistakes Log
        </h2>
        <p style={{ fontFamily: "JetBrains Mono", fontSize: "0.65rem", color: "var(--text-secondary)", marginTop: 4, letterSpacing: "0.04em" }}>
          Track behavioral mistakes, their financial cost, and clean-execution edge.
        </p>
      </GlowCard>

      {/* Row 1: 4 Mistake KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map(({ label, value, sub, color, icon }) => {
          const Icon = icon;
          return (
            <GlowCard
              key={label}
              size="sm"
              glowColor="purple"
              style={{ padding: "20px 22px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
                <div className="label">{label}</div>
                <Icon size={14} color={color} />
              </div>
              <div>
                <div className="metric-num" style={{ fontSize: "1.8rem", lineHeight: 1, color }}>
                  {value}
                </div>
                <div style={{ fontFamily: "JetBrains Mono", fontSize: "0.65rem", color: "var(--text-secondary)", marginTop: 6 }}>
                  {sub}
                </div>
              </div>
            </GlowCard>
          );
        })}
      </div>

      {/* Row 2: Mistake Frequency & Cost by Mistake */}
      <div className="grid-charts">
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Ban size={12} color="var(--red)" />
              <span>Mistake Frequency</span>
            </div>
            <span className="badge-red">COUNT</span>
          </div>
          <div style={{ height: 240, width: "100%" }}>
            {frequencyData.length === 0 ? (
              <div className="label" style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", color: "var(--text-muted)" }}>
                No mistakes logged yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={frequencyData} layout="vertical" margin={{ left: 20 }}>
                  <defs>
                    <linearGradient id="mistakeRedGlow" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#be123c" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.9} />
                    </linearGradient>
                    <filter id="mistakeBarGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} />
                  <XAxis type="number" allowDecimals={false} stroke="var(--border)" tick={AXIS_TICK} />
                  <YAxis dataKey="mistake" type="category" width={110} stroke="var(--border)" tick={AXIS_TICK} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    cursor={{ fill: "rgba(124,58,237,0.06)" }}
                    itemStyle={{ color: "var(--red)" }}
                    labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                  />
                  <Bar
                    dataKey="count"
                    name="Count"
                    fill="url(#mistakeRedGlow)"
                    filter="url(#mistakeBarGlow)"
                    radius={[0, 6, 6, 0]}
                    barSize={14}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlowCard>

        <GlowCard glowColor="purple" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <DollarSign size={12} color="var(--red)" />
              <span>Cost by Mistake</span>
            </div>
            <span className="badge-purple">IMPACT</span>
          </div>
          <div style={{ ...RECESSED_BOX_STYLE, overflowY: "auto", maxHeight: 240, padding: "4px 10px" }}>
            <table style={{ width: "100%", fontSize: "0.75rem", textAlign: "left", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", fontFamily: "JetBrains Mono", fontSize: "0.6rem", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  <th style={{ padding: "10px 8px" }}>Mistake</th>
                  <th style={{ padding: "10px 8px", textAlign: "center" }}>Count</th>
                  <th style={{ padding: "10px 8px", textAlign: "center" }}>Win Rate</th>
                  <th style={{ padding: "10px 8px", textAlign: "right" }}>Net PnL</th>
                </tr>
              </thead>
              <tbody>
                {costByMistake.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="label" style={{ textAlign: "center", padding: "40px 8px", color: "var(--text-muted)" }}>
                      No mistakes recorded
                    </td>
                  </tr>
                ) : (
                  costByMistake.map((row) => (
                    <tr key={row.mistake} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "9px 8px", fontFamily: "Inter", fontWeight: 600, color: "var(--text-primary)" }}>
                        {row.mistake}
                      </td>
                      <td style={{ padding: "9px 8px", textAlign: "center", fontFamily: "JetBrains Mono", color: "var(--text-secondary)" }}>
                        {row.count}
                      </td>
                      <td style={{ padding: "9px 8px", textAlign: "center", fontFamily: "JetBrains Mono", color: "var(--text-secondary)" }}>
                        {row.winRate}%
                      </td>
                      <td
                        style={{
                          padding: "9px 8px",
                          textAlign: "right",
                          fontFamily: "JetBrains Mono",
                          fontWeight: 700,
                          color: row.netPnl >= 0 ? "var(--green)" : "var(--red)"
                        }}
                      >
                        {formatSignedMoney(row.netPnl, summarySymbol)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </GlowCard>
      </div>

      {/* Row 3: Mistake Trades Log */}
      <GlowCard glowColor="purple" style={{ padding: "22px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div className="label">Mistake Trades</div>
          <span className="badge-purple">{sortedMistakeTrades.length} ENTRIES</span>
        </div>

        <div style={{ ...RECESSED_BOX_STYLE, overflowX: "auto", padding: "4px 10px" }}>
          <table style={{ width: "100%", fontSize: "0.75rem", textAlign: "left", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)", fontFamily: "JetBrains Mono", fontSize: "0.6rem", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                <th style={{ padding: "10px 8px" }}>Date</th>
                <th style={{ padding: "10px 8px" }}>Pair</th>
                <th style={{ padding: "10px 8px" }}>Mistakes</th>
                <th style={{ padding: "10px 8px" }}>Setup</th>
                <th style={{ padding: "10px 8px", textAlign: "right" }}>Net PnL</th>
              </tr>
            </thead>
            <tbody>
              {sortedMistakeTrades.length === 0 ? (
                <tr>
                  <td colSpan={5} className="label" style={{ textAlign: "center", padding: "36px 8px", color: "var(--text-muted)" }}>
                    No trades with logged mistakes
                  </td>
                </tr>
              ) : (
                sortedMistakeTrades.map((trade) => {
                  const mistakes = getTradeMistakes(trade);
                  const net = trade.net_pnl_usd || 0;
                  const sym = getCurrencySymbol(trade.market);
                  return (
                    <tr key={trade.id} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "9px 8px", fontFamily: "JetBrains Mono", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                        {trade.date}
                      </td>
                      <td style={{ padding: "9px 8px", fontFamily: "Inter", fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap" }}>
                        {trade.pair_instrument}
                      </td>
                      <td style={{ padding: "9px 8px" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {mistakes.map((m) => (
                            <span key={m} className="badge-red">
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: "9px 8px", fontFamily: "Inter", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                        {trade.setup_type || "—"}
                      </td>
                      <td
                        style={{
                          padding: "9px 8px",
                          textAlign: "right",
                          fontFamily: "JetBrains Mono",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          color: net >= 0 ? "var(--green)" : "var(--red)"
                        }}
                      >
                        {formatSignedMoney(net, sym)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </GlowCard>
    </div>
  );
}
