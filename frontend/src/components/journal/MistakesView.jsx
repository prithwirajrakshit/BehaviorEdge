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

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-card)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
  borderColor: "var(--border-bright)",
  borderRadius: "12px",
  boxShadow: "0 4px 16px rgba(0, 0, 0, 0.12)",
  borderWidth: "1px",
  padding: "8px 12px"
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

  return (
    <div className="space-y-6 pb-10 text-slate-800 dark:text-white animate-fade-in">
      {/* Header */}
      <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 p-6 rounded-2xl shadow-md dark:shadow-lg">
        <h2 className="text-xl font-bold text-slate-800 dark:text-white">Mistakes Log</h2>
        <p className="text-xs text-slate-500 dark:text-gray-400 italic mt-1">
          Track behavioral mistakes, their financial cost, and clean-execution edge.
        </p>
      </div>

      {/* Row 1: 4 Mistake KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 rounded-2xl p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex justify-between items-center text-slate-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider mb-2">
            <span>Mistake Trades</span>
            <AlertOctagon className="w-5 h-5 text-orange-500" />
          </div>
          <div>
            <div className="text-xl lg:text-3xl font-black font-mono tracking-tight text-slate-800 dark:text-white">
              {tradesWithMistakes.length}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              {mistakeRate}% of {trades.length} total trades
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 rounded-2xl p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex justify-between items-center text-slate-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider mb-2">
            <span>Cost of Mistakes</span>
            <ShieldAlert className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <div className="text-xl lg:text-3xl font-black font-mono tracking-tight text-red-600 dark:text-red-500">
              {costOfMistakes > 0 ? `-${summarySymbol}${costOfMistakes.toFixed(2)}` : `${summarySymbol}0.00`}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              Realized losses on mistake-tagged trades
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 rounded-2xl p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex justify-between items-center text-slate-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider mb-2">
            <span>Mistake Avg Net PnL</span>
            <TrendingUp className="w-5 h-5 text-yellow-500" />
          </div>
          <div>
            <div
              className={`text-xl lg:text-3xl font-black font-mono tracking-tight ${
                avgMistakePnl === null
                  ? "text-slate-400 dark:text-gray-500"
                  : avgMistakePnl >= 0
                  ? "text-green-600 dark:text-green-400"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {avgMistakePnl === null ? "—" : formatSignedMoney(avgMistakePnl, summarySymbol)}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              Average net PnL when a mistake is tagged
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 rounded-2xl p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex justify-between items-center text-slate-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider mb-2">
            <span>Clean Avg Net PnL</span>
            <Award className="w-5 h-5 text-emerald-500" />
          </div>
          <div>
            <div
              className={`text-xl lg:text-3xl font-black font-mono tracking-tight ${
                avgCleanPnl === null
                  ? "text-slate-400 dark:text-gray-500"
                  : avgCleanPnl >= 0
                  ? "text-green-600 dark:text-green-400"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {avgCleanPnl === null ? "—" : formatSignedMoney(avgCleanPnl, summarySymbol)}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              Average net PnL on mistake-free trades
            </p>
          </div>
        </div>
      </div>

      {/* Row 2: Mistake Frequency & Cost by Mistake */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 p-5 rounded-2xl shadow-md dark:shadow-xl space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white tracking-wide uppercase font-mono flex items-center gap-2">
              <Ban className="w-4 h-4 text-rose-400" />
              <span>Mistake Frequency</span>
            </h3>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              Occurrences per behavioral mistake
            </p>
          </div>
          <div className="h-64 w-full">
            {frequencyData.length === 0 ? (
              <div className="text-xs text-center text-slate-400 dark:text-gray-600 font-mono py-24">
                No mistakes logged yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={frequencyData} layout="vertical" margin={{ left: 20 }}>
                  <defs>
                    <linearGradient id="mistakeRedGlow" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#be123c" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#fb7185" stopOpacity={0.9} />
                    </linearGradient>
                    <filter id="mistakeBarGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="currentColor"
                    className="stroke-slate-100 dark:stroke-[#222]"
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    stroke="currentColor"
                    className="text-slate-400 dark:text-gray-500"
                    fontSize={10}
                    tickLine={false}
                  />
                  <YAxis
                    dataKey="mistake"
                    type="category"
                    width={110}
                    stroke="currentColor"
                    className="text-slate-500 dark:text-gray-400"
                    fontSize={10}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    itemStyle={{ color: "#a78bfa", fontFamily: "Inter, sans-serif", fontSize: "0.78rem" }}
                    labelStyle={{
                      color: "var(--text-primary)",
                      fontFamily: "Inter, sans-serif",
                      fontWeight: "bold",
                      fontSize: "0.8rem",
                      marginBottom: "4px"
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Count"
                    fill="url(#mistakeRedGlow)"
                    filter="url(#mistakeBarGlow)"
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 p-5 rounded-2xl shadow-md dark:shadow-xl space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white tracking-wide uppercase font-mono flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-red-400" />
              <span>Cost by Mistake</span>
            </h3>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              Ranked by net PnL impact
            </p>
          </div>
          <div className="overflow-y-auto max-h-64 pr-1 border border-slate-200 dark:border-[#222] rounded-xl bg-slate-50/50 dark:bg-[#121212]/50">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-100 dark:bg-[#121212] border-b border-slate-200 dark:border-[#222] text-slate-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                  <th className="py-2.5 px-3">Mistake</th>
                  <th className="py-2.5 px-3 text-center">Count</th>
                  <th className="py-2.5 px-3 text-center">Win Rate</th>
                  <th className="py-2.5 px-3 text-right">Net PnL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1e1e1e] font-mono">
                {costByMistake.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center py-12 text-slate-400 dark:text-gray-500 font-sans">
                      No mistakes recorded.
                    </td>
                  </tr>
                ) : (
                  costByMistake.map((row) => (
                    <tr key={row.mistake} className="hover:bg-slate-100/50 dark:hover:bg-[#222]/40">
                      <td className="py-2.5 px-3 font-sans font-semibold text-slate-800 dark:text-white">
                        {row.mistake}
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-600 dark:text-gray-300">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-600 dark:text-gray-300">
                        {row.winRate}%
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold ${
                          row.netPnl >= 0
                            ? "text-green-600 dark:text-green-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatSignedMoney(row.netPnl, summarySymbol)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 3: Mistake Trades Log */}
      <div className="bg-white dark:bg-[#0e0b18]/65 border border-slate-200 dark:border-violet-500/15 p-5 rounded-2xl shadow-md dark:shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white tracking-wide uppercase font-mono">
              Mistake Trades
            </h3>
            <p className="text-[10px] text-slate-400 dark:text-gray-500 mt-1">
              Trades tagged with one or more behavioral mistakes
            </p>
          </div>
          <span className="text-[10px] font-mono text-slate-400 dark:text-gray-500">
            {sortedMistakeTrades.length} entries
          </span>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-[#222] rounded-xl bg-slate-50/50 dark:bg-[#121212]/50">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#121212] border-b border-slate-200 dark:border-[#222] text-slate-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Pair</th>
                <th className="py-2.5 px-3">Mistakes</th>
                <th className="py-2.5 px-3">Setup</th>
                <th className="py-2.5 px-3 text-right">Net PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1e1e1e]">
              {sortedMistakeTrades.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-slate-400 dark:text-gray-500 font-mono">
                    No trades with logged mistakes.
                  </td>
                </tr>
              ) : (
                sortedMistakeTrades.map((trade) => {
                  const mistakes = getTradeMistakes(trade);
                  const net = trade.net_pnl_usd || 0;
                  const sym = getCurrencySymbol(trade.market);
                  return (
                    <tr key={trade.id} className="hover:bg-slate-100/50 dark:hover:bg-[#222]/40">
                      <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-gray-400 whitespace-nowrap">
                        {trade.date}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-white whitespace-nowrap">
                        {trade.pair_instrument}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {mistakes.map((m) => (
                            <span
                              key={m}
                              className="bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 px-2 py-0.5 rounded text-[10px] font-medium"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-gray-400 whitespace-nowrap">
                        {trade.setup_type || "—"}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap ${
                          net >= 0
                            ? "text-green-600 dark:text-green-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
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
      </div>
    </div>
  );
}
