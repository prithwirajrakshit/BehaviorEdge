import { authFetch } from './utils/authFetch';
import { useState, useEffect, useCallback } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  ReferenceLine,
  AreaChart,
  Area
} from "recharts";
import {
  Coins,
  TrendingUp,
  Percent,
  TrendingDown,
  Activity,
  Calculator,
  ShieldCheck,
  Zap,
  Flame,
  Snowflake,
  Minus,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  X
} from "lucide-react";
import { GlowCard } from "../GlowCard";
import { calculateStreak } from "./utils/streak";
import { PerformanceDashboardSkeleton } from "../ui/Skeleton";

function calculateDrawdownMetrics(trades, initialBalance = 1e4) {
  const sorted = [...trades].sort((a, b) => {
    const timeA = new Date(a.date).getTime();
    const timeB = new Date(b.date).getTime();
    if (timeA !== timeB) return timeA - timeB;
    return (a.id || 0) - (b.id || 0);
  });
  let currentBalance = initialBalance;
  let peakBalance = initialBalance;
  let maxDrawdownPct = 0;
  const drawdownHistory = [];
  sorted.forEach((t) => {
    if (t.outcome !== "Running") {
      currentBalance += t.net_pnl_usd || 0;
    }
    if (currentBalance > peakBalance) {
      peakBalance = currentBalance;
    }
    const drawdownPct = peakBalance > 0 ? ((peakBalance - currentBalance) / peakBalance) * 100 : 0;
    if (drawdownPct > maxDrawdownPct) {
      maxDrawdownPct = drawdownPct;
    }
    drawdownHistory.push({
      date: t.date,
      balance: currentBalance,
      peak: peakBalance,
      drawdownPct: parseFloat(drawdownPct.toFixed(2))
    });
  });
  const currentDrawdownUsd = peakBalance - currentBalance;
  const currentDrawdownPct = peakBalance > 0 ? (currentDrawdownUsd / peakBalance) * 100 : 0;
  return {
    currentBalance,
    peakBalance,
    currentDrawdownUsd,
    currentDrawdownPct,
    maxDrawdownPct,
    drawdownHistory
  };
}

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

function MetricTile({ label, value, sub, color, icon: Icon, barPct, barColor }) {
  const colorVar =
    color === "green"
      ? "var(--green)"
      : color === "red"
      ? "var(--red)"
      : color === "amber"
      ? "var(--amber)"
      : color === "purple"
      ? "var(--accent-light)"
      : "var(--text-primary)";

  return (
    <GlowCard
      size="sm"
      glowColor="purple"
      style={{
        padding: "20px 22px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between"
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
        <div className="label">{label}</div>
        {Icon && <Icon size={14} color={colorVar} />}
      </div>
      <div>
        <div
          className="metric-num"
          style={{ fontSize: "1.8rem", lineHeight: 1, color: colorVar }}
        >
          {value}
        </div>
        {typeof barPct === "number" ? (
          <div
            style={{
              width: "100%",
              height: 4,
              borderRadius: 999,
              marginTop: 10,
              background: "var(--bg-base)",
              border: "1px solid var(--border)",
              overflow: "hidden"
            }}
          >
            <div
              style={{
                width: `${Math.min(Math.max(barPct, 0), 100)}%`,
                height: "100%",
                background: barColor || colorVar,
                transition: "width 0.4s ease"
              }}
            />
          </div>
        ) : (
          sub && (
            <div
              style={{
                fontFamily: "JetBrains Mono",
                fontSize: "0.65rem",
                color: "var(--text-secondary)",
                marginTop: 6
              }}
            >
              {sub}
            </div>
          )
        )}
      </div>
    </GlowCard>
  );
}

export default function DashboardView({ showToast, onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [charts, setCharts] = useState(null);
  const [trades, setTrades] = useState([]);
  const [newsEvents, setNewsEvents] = useState([]);
  const [profile, setProfile] = useState(null);
  const [isStreakBannerDismissed, setIsStreakBannerDismissed] = useState(() => {
    const today = (/* @__PURE__ */ new Date()).toISOString().substring(0, 10);
    return localStorage.getItem("dismissed_dashboard_streak_date") === today;
  });

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, chartRes, tradesRes, dbRes, profileRes] = await Promise.all([
        authFetch("/api/analytics/summary"),
        authFetch("/api/analytics/charts"),
        authFetch("/api/trades"),
        authFetch("/api/market_events").catch(() => null),
        authFetch("/profile/").catch(() => null)
      ]);
      if (!sumRes.ok || !chartRes.ok || !tradesRes.ok) {
        throw new Error("Failed to load analytics.");
      }
      const sumData = await sumRes.json();
      const chartData = await chartRes.json();
      const tradesData = await tradesRes.json();
      let newsData = [];
      if (dbRes && dbRes.ok) {
        const dbRows = await dbRes.json();
        newsData = dbRows.map((row) => ({
          id: row.id,
          title: row.title,
          country: row.category || row.country || "USD",
          date: row.date,
          time: row.time || "",
          impact: row.impact || "High",
          forecast: row.forecast || "",
          previous: row.previous || "",
          actual: row.actual || ""
        }));
      }
      if (profileRes && profileRes.ok) {
        const profileData = await profileRes.json();
        setProfile(profileData);
      }
      setSummary(sumData);
      setCharts(chartData);
      setTrades(tradesData);
      setNewsEvents(newsData);
    } catch (err) {
      showToast(err.message || "Unable to load analytics.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading) {
    return <PerformanceDashboardSkeleton />;
  }
  if (!summary || !charts) {
    return (
      <div className="label" style={{ textAlign: "center", padding: 40, color: "var(--text-muted)" }}>
        No analytics available.
      </div>
    );
  }

  const DONUT_COLORS = {
    Win: "#10b981",
    Loss: "#f43f5e",
    Breakeven: "#6e6294",
    Running: "#a78bfa"
  };

  const donutData = charts.outcomeDistribution
    .map((item) => ({
      name: item.outcome,
      value: item.count,
      color: DONUT_COLORS[item.outcome] || "#524b6b"
    }))
    .filter((x) => x.value > 0);

  const todayStr = (/* @__PURE__ */ new Date()).toISOString().substring(0, 10);
  const todayTrades = trades.filter((t) => t.date === todayStr);
  const todaysNetPnl = todayTrades.reduce((acc, t) => acc + (t.net_pnl_usd || 0), 0);
  const allStockOrOptions =
    trades.length > 0 && trades.every((t) => t.market === "Stocks" || t.market === "Options");
  const currencySymbol = allStockOrOptions ? "₹" : "$";

  const dailyLossLimit =
    profile && profile.daily_max_loss
      ? profile.daily_max_loss
      : parseFloat(localStorage.getItem("daily_loss_limit") || "500");
  const dailyProfitTarget =
    profile && profile.daily_profit_target
      ? profile.daily_profit_target
      : parseFloat(localStorage.getItem("daily_profit_target") || "1000");

  const lossPct = todaysNetPnl < 0 ? Math.min(100, (Math.abs(todaysNetPnl) / dailyLossLimit) * 100) : 0;
  const profitPct = todaysNetPnl > 0 ? Math.min(100, (todaysNetPnl / dailyProfitTarget) * 100) : 0;

  let todayStatus = "active";
  if (todaysNetPnl <= -dailyLossLimit) {
    todayStatus = "locked";
  } else if (todaysNetPnl >= dailyProfitTarget) {
    todayStatus = "target";
  }

  const initialBalanceSetting =
    profile && profile.capital
      ? profile.capital
      : parseFloat(localStorage.getItem("initial_balance") || "10000");
  const drawdownThresholdSetting = parseFloat(localStorage.getItem("drawdown_threshold") || "10");
  const drawdownMetrics = calculateDrawdownMetrics(trades, initialBalanceSetting);
  const showDrawdownLimitWarning = drawdownMetrics.currentDrawdownPct >= drawdownThresholdSetting;

  const streakInfo = calculateStreak(trades);
  const showStreakWarning = streakInfo.consecutiveLosses >= 3 && !isStreakBannerDismissed;

  let totalRulesChecked = 0;
  let totalRulesFollowed = 0;
  trades.forEach((t) => {
    const fCount = t.rules_followed_count || 0;
    const bCount = t.rules_broken_count || 0;
    totalRulesFollowed += fCount;
    totalRulesChecked += fCount + bCount;
  });
  const followRate = totalRulesChecked === 0 ? 100 : Math.round((totalRulesFollowed / totalRulesChecked) * 100);
  const followSemantic = followRate >= 90 ? "green" : followRate >= 70 ? "amber" : "red";

  const keyEventsThisWeek = newsEvents.filter((e) => {
    const currency = (e.country || "").toUpperCase();
    const isUSDorEUR = currency === "USD" || currency === "EUR";
    const isHigh = String(e.impact || "").toLowerCase() === "high";
    return isUSDorEUR && isHigh;
  });

  const sortedKeyEventsTable = [...keyEventsThisWeek].sort((a, b) => {
    const dDiff = (a.date || "").localeCompare(b.date || "");
    if (dDiff !== 0) return dDiff;
    if (a.time === "All Day") return -1;
    if (b.time === "All Day") return 1;
    return (a.time || "").localeCompare(b.time || "");
  });

  const getEventTimeISTandEST = (timeStr, dateStr) => {
    if (!timeStr || timeStr.toLowerCase().trim() === "all day") {
      return { ist: "All Day", est: "All Day" };
    }
    try {
      const match = timeStr.match(/(\d+:\d+)\s*(am|pm)/i);
      if (match) {
        const [time, period] = match.slice(1);
        const [hours, minutes] = time.split(":").map(Number);
        const h = (hours % 12) + (period.toLowerCase() === "pm" ? 12 : 0);
        const [year, month, day] = dateStr.split("-").map(Number);
        const estDate = new Date(Date.UTC(year, month - 1, day, h, minutes));
        const istDate = new Date(estDate.getTime() + 9.5 * 60 * 60 * 1e3);
        const fmt = (d) =>
          d.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
            timeZone: "UTC"
          });
        return { est: fmt(estDate), ist: fmt(istDate) };
      }
      return { ist: timeStr, est: timeStr };
    } catch {
      return { ist: timeStr, est: timeStr };
    }
  };

  const handleDismissStreak = () => {
    const today = (/* @__PURE__ */ new Date()).toISOString().substring(0, 10);
    localStorage.setItem("dismissed_dashboard_streak_date", today);
    setIsStreakBannerDismissed(true);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }}>
      {showStreakWarning && (
        <div
          style={{
            background: "rgba(245, 158, 11, 0.08)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            color: "var(--amber)",
            borderRadius: 12,
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertTriangle size={16} />
            <span style={{ fontFamily: "Inter", fontSize: "0.82rem", fontWeight: 500 }}>
              You're on a {streakInfo.consecutiveLosses}-loss streak. Consider reviewing your last trades before continuing.
            </span>
          </div>
          <button
            type="button"
            onClick={handleDismissStreak}
            style={{ background: "none", border: "none", color: "var(--amber)", cursor: "pointer", padding: 4 }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {showDrawdownLimitWarning && (
        <div
          style={{
            background: "var(--red-glow)",
            border: "1px solid rgba(244, 63, 94, 0.35)",
            color: "var(--red)",
            borderRadius: 12,
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            gap: 10
          }}
        >
          <AlertCircle size={16} />
          <span style={{ fontFamily: "JetBrains Mono", fontSize: "0.72rem", letterSpacing: "0.06em" }}>
            DRAWDOWN ALERT: Current drawdown of {drawdownMetrics.currentDrawdownPct.toFixed(2)}% exceeds your {drawdownThresholdSetting}% limit.
          </span>
        </div>
      )}

      {/* Primary KPIs Row (4 uniform GlowCards matching Behavior & Risk) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Total Net PnL"
          value={
            summary.totalNetPnl >= 0
              ? `+${currencySymbol}${summary.totalNetPnl.toFixed(2)}`
              : `-${currencySymbol}${Math.abs(summary.totalNetPnl).toFixed(2)}`
          }
          sub="Net realized profit & loss"
          color={summary.totalNetPnl >= 0 ? "green" : "red"}
          icon={Coins}
        />
        <MetricTile
          label="Win Rate"
          value={`${summary.winRate.toFixed(1)}%`}
          color={summary.winRate >= 55 ? "green" : "amber"}
          icon={Percent}
          barPct={summary.winRate}
          barColor="var(--green)"
        />
        <MetricTile
          label="Trades"
          value={summary.totalTrades}
          sub="Logged executions"
          color="purple"
          icon={Activity}
        />
        <MetricTile
          label="Profit Factor"
          value={summary.profitFactor.toFixed(2)}
          sub="Gross wins / losses"
          color={summary.profitFactor >= 1.5 ? "green" : "amber"}
          icon={TrendingUp}
        />
      </div>

      {/* Secondary KPIs Row (5 uniform GlowCards using .grid-metrics) */}
      <div className="grid-metrics">
        <MetricTile
          label="Avg Win"
          value={`+${currencySymbol}${summary.averageWin.toFixed(2)}`}
          sub="Per winning trade"
          color="green"
          icon={TrendingUp}
        />
        <MetricTile
          label="Avg Loss"
          value={`-${currencySymbol}${Math.abs(summary.averageLoss).toFixed(2)}`}
          sub="Per losing trade"
          color="red"
          icon={TrendingDown}
        />
        <MetricTile
          label="Best Trade"
          value={`+${currencySymbol}${summary.bestTrade.toFixed(2)}`}
          sub="Record single gain"
          color="green"
          icon={ShieldCheck}
        />
        <MetricTile
          label="Total Fees"
          value={`-${currencySymbol}${summary.totalFees.toFixed(2)}`}
          sub="Commissions & fees paid"
          color="red"
          icon={Calculator}
        />
        <MetricTile
          label="Rules Followed"
          value={`${followRate}%`}
          color={followSemantic}
          icon={ShieldCheck}
          barPct={followRate}
          barColor={`var(--${followSemantic})`}
        />
      </div>

      {/* Risk Controls & Streak Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Today's Risk Status */}
        <GlowCard
          glowColor="purple"
          style={{ padding: "22px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="label">Today's Risk Status</div>
            <span
              className={
                todayStatus === "locked"
                  ? "badge-red"
                  : todayStatus === "target"
                  ? "badge-green"
                  : "badge-purple"
              }
            >
              {todayStatus === "locked" ? "HIT LIMIT" : todayStatus === "target" ? "TARGET HIT" : "ACTIVE"}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", ...RECESSED_BOX_STYLE, padding: "10px 12px" }}>
              <span className="label" style={{ fontSize: "0.58rem" }}>Today's Net PnL</span>
              <span
                className="metric-num"
                style={{ fontSize: "1.15rem", color: todaysNetPnl >= 0 ? "var(--green)" : "var(--red)" }}
              >
                {todaysNetPnl >= 0
                  ? `+${currencySymbol}${todaysNetPnl.toFixed(2)}`
                  : `-${currencySymbol}${Math.abs(todaysNetPnl).toFixed(2)}`}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "JetBrains Mono", fontSize: "0.65rem" }}>
                <span style={{ color: "var(--text-secondary)" }}>Daily Loss Limit ({currencySymbol}{dailyLossLimit})</span>
                <span style={{ color: "var(--red)" }}>{lossPct.toFixed(0)}%</span>
              </div>
              <div style={{ height: 4, borderRadius: 999, background: "var(--bg-base)", border: "1px solid var(--border)", overflow: "hidden" }}>
                <div style={{ width: `${lossPct}%`, height: "100%", background: "var(--red)", transition: "width 0.3s" }} />
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "JetBrains Mono", fontSize: "0.65rem" }}>
                <span style={{ color: "var(--text-secondary)" }}>Daily Profit Target ({currencySymbol}{dailyProfitTarget})</span>
                <span style={{ color: "var(--green)" }}>{profitPct.toFixed(0)}%</span>
              </div>
              <div style={{ height: 4, borderRadius: 999, background: "var(--bg-base)", border: "1px solid var(--border)", overflow: "hidden" }}>
                <div style={{ width: `${profitPct}%`, height: "100%", background: "var(--green)", transition: "width 0.3s" }} />
              </div>
            </div>
          </div>
        </GlowCard>

        {/* Card 2: Streak Tracker */}
        <GlowCard
          glowColor="purple"
          style={{ padding: "22px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Flame size={12} color="var(--amber)" />
              <span>Streak Tracker</span>
            </div>
            <span className="badge-purple">Active</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div style={{ ...RECESSED_BOX_STYLE, padding: "14px 10px", textAlign: "center" }}>
              <div className="label" style={{ fontSize: "0.55rem", marginBottom: 6 }}>Current Streak</div>
              <div className="metric-num" style={{ fontSize: "1.2rem", color: "var(--text-primary)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                {streakInfo.type === "Win" ? (
                  <Flame size={14} color="var(--amber)" />
                ) : streakInfo.type === "Loss" ? (
                  <Snowflake size={14} color="var(--accent-light)" />
                ) : (
                  <Minus size={14} color="var(--accent-light)" />
                )}
                <span>{streakInfo.count} {streakInfo.type !== "none" ? `${streakInfo.type}s` : "None"}</span>
              </div>
            </div>

            <div style={{ ...RECESSED_BOX_STYLE, padding: "14px 10px", textAlign: "center" }}>
              <div className="label" style={{ fontSize: "0.55rem", marginBottom: 6 }}>Consec. Losses</div>
              <div
                className="metric-num"
                style={{
                  fontSize: "1.2rem",
                  color: streakInfo.consecutiveLosses >= 3 ? "var(--red)" : "var(--text-secondary)"
                }}
              >
                {streakInfo.consecutiveLosses}
              </div>
            </div>
          </div>

          <div
            style={{
              borderTop: "1px solid var(--border)",
              paddingTop: 10,
              display: "flex",
              justifyContent: "space-between",
              fontFamily: "JetBrains Mono",
              fontSize: "0.65rem"
            }}
          >
            <div>
              <span style={{ color: "var(--text-secondary)" }}>Best Win: </span>
              <span style={{ color: "var(--green)", fontWeight: 700 }}>{streakInfo.maxWinStreak}</span>
            </div>
            <div>
              <span style={{ color: "var(--text-secondary)" }}>Worst Loss: </span>
              <span style={{ color: "var(--red)", fontWeight: 700 }}>{streakInfo.maxLossStreak}</span>
            </div>
          </div>
        </GlowCard>

        {/* Card 3: Drawdown Tracker */}
        <GlowCard
          glowColor="purple"
          style={{ padding: "22px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <TrendingDown size={12} color="var(--red)" />
              <span>Drawdown Tracker</span>
            </div>
            <span className={showDrawdownLimitWarning ? "badge-red" : "badge-green"}>
              {drawdownMetrics.currentDrawdownPct.toFixed(2)}%
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <div style={{ ...RECESSED_BOX_STYLE, padding: "10px 6px", textAlign: "center" }}>
              <div className="label" style={{ fontSize: "0.52rem", marginBottom: 4 }}>Peak Bal.</div>
              <div className="metric-num" style={{ fontSize: "0.95rem", color: "var(--text-primary)" }}>
                {currencySymbol}{drawdownMetrics.peakBalance.toFixed(0)}
              </div>
            </div>
            <div style={{ ...RECESSED_BOX_STYLE, padding: "10px 6px", textAlign: "center" }}>
              <div className="label" style={{ fontSize: "0.52rem", marginBottom: 4 }}>Current DD</div>
              <div className="metric-num" style={{ fontSize: "0.95rem", color: "var(--red)" }}>
                -{currencySymbol}{drawdownMetrics.currentDrawdownUsd.toFixed(0)}
              </div>
            </div>
            <div style={{ ...RECESSED_BOX_STYLE, padding: "10px 6px", textAlign: "center" }}>
              <div className="label" style={{ fontSize: "0.52rem", marginBottom: 4 }}>Max DD</div>
              <div className="metric-num" style={{ fontSize: "0.95rem", color: "var(--red)" }}>
                {drawdownMetrics.maxDrawdownPct.toFixed(1)}%
              </div>
            </div>
          </div>

          <div style={{ height: 64, width: "100%" }}>
            {drawdownMetrics.drawdownHistory.length === 0 ? (
              <div className="label" style={{ textAlign: "center", paddingTop: 22, color: "var(--text-muted)" }}>
                No drawdown record
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={drawdownMetrics.drawdownHistory} margin={{ top: 0, bottom: 0, left: 0, right: 0 }}>
                  <defs>
                    <linearGradient id="drawdownGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={{ color: "var(--red)" }}
                    labelStyle={{ color: "var(--text-primary)" }}
                    labelClassName="hidden"
                  />
                  <Area
                    type="monotone"
                    dataKey="drawdownPct"
                    stroke="#f43f5e"
                    fillOpacity={1}
                    fill="url(#drawdownGrad)"
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlowCard>

        {/* Card 4: Key Events This Week */}
        <GlowCard
          glowColor="purple"
          style={{ padding: "22px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Zap size={12} color="var(--amber)" />
              <span>Key Events</span>
            </div>
            <span className="badge-red">HIGH IMPACT</span>
          </div>

          <div style={{ flex: 1, overflowY: "auto", maxHeight: 156, display: "flex", flexDirection: "column", gap: 8 }}>
            {newsEvents.length === 0 ? (
              <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 10, padding: 8 }}>
                <FolderOpen size={18} color="var(--text-muted)" />
                <p style={{ fontFamily: "JetBrains Mono", fontSize: "0.65rem", color: "var(--text-secondary)", margin: 0 }}>
                  Import Forex Calendar CSV to see key events
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("ff_calendar")}
                  className="btn-neon btn-neon-sm cursor-pointer"
                >
                  Go to Calendar
                </button>
              </div>
            ) : keyEventsThisWeek.length === 0 ? (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 6 }}>
                <CheckCircle2 size={15} color="var(--green)" />
                <span style={{ fontFamily: "JetBrains Mono", fontSize: "0.68rem", color: "var(--green)" }}>
                  No high-impact USD/EUR events
                </span>
              </div>
            ) : (
              sortedKeyEventsTable.map((e, idx) => {
                const times = getEventTimeISTandEST(e.time, e.date);
                let readableDate = e.date;
                try {
                  const parts = e.date.split("-");
                  if (parts.length === 3) {
                    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                    readableDate = `${months[parseInt(parts[1], 10) - 1]} ${parseInt(parts[2], 10)}`;
                  }
                } catch {
                  readableDate = e.date;
                }
                return (
                  <div
                    key={idx}
                    style={{
                      ...RECESSED_BOX_STYLE,
                      padding: "8px 10px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 10
                    }}
                  >
                    <div style={{ overflow: "hidden" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                        <span style={{ fontFamily: "JetBrains Mono", fontSize: "0.6rem", color: "var(--accent-light)", fontWeight: 700 }}>
                          {e.country}
                        </span>
                        <span style={{ fontFamily: "JetBrains Mono", fontSize: "0.58rem", color: "var(--text-muted)" }}>
                          {readableDate}
                        </span>
                      </div>
                      <div
                        style={{
                          fontFamily: "Inter",
                          fontSize: "0.72rem",
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }}
                        title={e.title}
                      >
                        {e.title}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0, fontFamily: "JetBrains Mono" }}>
                      <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--text-primary)" }}>{times.ist}</div>
                      <div style={{ fontSize: "0.55rem", color: "var(--text-muted)" }}>IST</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, textAlign: "right" }}>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("ff_calendar")}
              style={{
                background: "none",
                border: "none",
                fontFamily: "JetBrains Mono",
                fontSize: "0.65rem",
                color: "var(--accent-light)",
                cursor: "pointer",
                letterSpacing: "0.04em"
              }}
            >
              View full calendar →
            </button>
          </div>
        </GlowCard>
      </div>

      {/* Charts Grid */}
      <div className="grid-charts">
        {/* Cumulative PnL Curve */}
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Cumulative PnL Curve</div>
            <span className="badge-purple">{currencySymbol}</span>
          </div>
          <div style={{ height: 260, width: "100%" }}>
            {charts.cumulativePnl.length === 0 ? (
              <div className="label" style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", color: "var(--text-muted)" }}>
                No data available
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={charts.cumulativePnl} margin={{ left: -10, right: 10, top: 10, bottom: 5 }}>
                  <defs>
                    <filter id="perfLineGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="4" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} />
                  <XAxis dataKey="date" stroke="var(--border)" tick={AXIS_TICK} />
                  <YAxis stroke="var(--border)" tick={AXIS_TICK} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={{ color: "var(--accent-light)" }}
                    labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                  />
                  <ReferenceLine y={0} stroke="#f43f5e" strokeDasharray="5 5" opacity={0.5} />
                  <Line
                    type="monotone"
                    dataKey="pnl"
                    name="Cum. PnL"
                    stroke="#a78bfa"
                    strokeWidth={3.5}
                    dot={{ r: 4, stroke: "#a78bfa", strokeWidth: 1, fill: "#0e0b18" }}
                    filter="url(#perfLineGlow)"
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlowCard>

        {/* Daily Net PnL */}
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Daily Net PnL</div>
            <span className="badge-green">DAILY</span>
          </div>
          <div style={{ height: 260, width: "100%" }}>
            {charts.dailyPnl.length === 0 ? (
              <div className="label" style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", color: "var(--text-muted)" }}>
                No data available
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.dailyPnl} margin={{ left: -10, right: 10, top: 10, bottom: 5 }}>
                  <defs>
                    <linearGradient id="dailyGreenGlow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34d399" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#059669" stopOpacity={0.4} />
                    </linearGradient>
                    <linearGradient id="dailyRedGlow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#be123c" stopOpacity={0.4} />
                    </linearGradient>
                    <filter id="dailyBarGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} vertical={false} />
                  <XAxis dataKey="date" stroke="var(--border)" tick={AXIS_TICK} />
                  <YAxis stroke="var(--border)" tick={AXIS_TICK} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    cursor={{ fill: "rgba(124,58,237,0.06)" }}
                    itemStyle={{ color: "var(--accent-light)" }}
                    labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                  />
                  <Bar dataKey="pnl" name="Daily PnL" filter="url(#dailyBarGlow)" radius={[6, 6, 0, 0]}>
                    {charts.dailyPnl.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.pnl >= 0 ? "url(#dailyGreenGlow)" : "url(#dailyRedGlow)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlowCard>

        {/* Win Rate by Session */}
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Win Rate by Session</div>
            <span className="badge-purple">SESSION</span>
          </div>
          <div style={{ height: 260, width: "100%" }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.winRateBySession} margin={{ left: -10, right: 10, top: 10, bottom: 5 }}>
                <defs>
                  <linearGradient id="sessionPurpleGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#c084fc" stopOpacity={0.9} />
                    <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.4} />
                  </linearGradient>
                  <filter id="sessionBarGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3.5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} vertical={false} />
                <XAxis dataKey="session" stroke="var(--border)" tick={AXIS_TICK} />
                <YAxis stroke="var(--border)" tick={AXIS_TICK} unit="%" />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  cursor={{ fill: "rgba(124,58,237,0.06)" }}
                  itemStyle={{ color: "var(--accent-light)" }}
                  labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                />
                <Bar dataKey="winRate" name="Win Rate" fill="url(#sessionPurpleGlow)" filter="url(#sessionBarGlow)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlowCard>

        {/* PnL by Setup */}
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">PnL by Setup</div>
            <span className="badge-purple">SETUP</span>
          </div>
          <div style={{ height: 260, width: "100%" }}>
            {charts.pnlBySetup.length === 0 ? (
              <div className="label" style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", color: "var(--text-muted)" }}>
                No setups logged
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.pnlBySetup} layout="vertical" margin={{ left: 30, right: 10, top: 10, bottom: 5 }}>
                  <defs>
                    <linearGradient id="setupGreenGlow" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#059669" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#34d399" stopOpacity={0.9} />
                    </linearGradient>
                    <linearGradient id="setupRedGlow" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#be123c" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.9} />
                    </linearGradient>
                    <filter id="setupBarGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} />
                  <YAxis dataKey="setup" stroke="var(--border)" tick={AXIS_TICK} type="category" width={80} />
                  <XAxis stroke="var(--border)" tick={AXIS_TICK} type="number" />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    cursor={{ fill: "rgba(124,58,237,0.06)" }}
                    itemStyle={{ color: "var(--accent-light)" }}
                    labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                  />
                  <Bar dataKey="pnl" name="Setup PnL" filter="url(#setupBarGlow)" radius={[0, 6, 6, 0]}>
                    {charts.pnlBySetup.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.pnl >= 0 ? "url(#setupGreenGlow)" : "url(#setupRedGlow)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlowCard>

        {/* Mistakes Breakdown */}
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Mistakes Breakdown</div>
            <span className="badge-red">RISK</span>
          </div>
          <div style={{ height: 260, width: "100%" }}>
            {charts.mostCommonMistakes.length === 0 ? (
              <div className="label" style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%", color: "var(--text-muted)" }}>
                No mistakes logged
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.mostCommonMistakes} layout="vertical" margin={{ left: 40, right: 10, top: 10, bottom: 5 }}>
                  <defs>
                    <linearGradient id="mistakeRedGlowPerf" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#be123c" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.9} />
                    </linearGradient>
                    <filter id="mistakeBarGlowPerf" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} />
                  <YAxis dataKey="mistake" stroke="var(--border)" tick={AXIS_TICK} type="category" width={100} />
                  <XAxis stroke="var(--border)" tick={AXIS_TICK} type="number" allowDecimals={false} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    cursor={{ fill: "rgba(124,58,237,0.06)" }}
                    itemStyle={{ color: "var(--red)" }}
                    labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                  />
                  <Bar dataKey="count" name="Frequency" fill="url(#mistakeRedGlowPerf)" filter="url(#mistakeBarGlowPerf)" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlowCard>

        {/* Directional Win Rate */}
        <GlowCard glowColor="purple" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Directional Win Rate</div>
            <span className="badge-purple">DIRECTION</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, height: 260 }}>
            <div
              style={{
                ...RECESSED_BOX_STYLE,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: 20,
                textAlign: "center"
              }}
            >
              <TrendingUp size={24} color="var(--green)" style={{ marginBottom: 12 }} />
              <div className="label" style={{ marginBottom: 8 }}>Buy / Long</div>
              <div className="metric-num" style={{ fontSize: "2rem", color: "var(--green)" }}>
                {charts.winRateByDirection.longWinRate}%
              </div>
              <div style={{ fontFamily: "JetBrains Mono", fontSize: "0.62rem", color: "var(--text-secondary)", marginTop: 8 }}>
                Win rate on bullish entries
              </div>
            </div>

            <div
              style={{
                ...RECESSED_BOX_STYLE,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: 20,
                textAlign: "center"
              }}
            >
              <TrendingDown size={24} color="var(--red)" style={{ marginBottom: 12 }} />
              <div className="label" style={{ marginBottom: 8 }}>Sell / Short</div>
              <div className="metric-num" style={{ fontSize: "2rem", color: "var(--red)" }}>
                {charts.winRateByDirection.shortWinRate}%
              </div>
              <div style={{ fontFamily: "JetBrains Mono", fontSize: "0.62rem", color: "var(--text-secondary)", marginTop: 8 }}>
                Win rate on bearish entries
              </div>
            </div>
          </div>
        </GlowCard>

        {/* Trade Outcomes */}
        <GlowCard glowColor="purple" className="chart-scanlines" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Trade Outcomes</div>
            <span className="badge-purple">DISTRIBUTION</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-around", minHeight: 260 }}>
            {donutData.length === 0 ? (
              <div className="label" style={{ color: "var(--text-muted)" }}>No outcome records</div>
            ) : (
              <>
                <div style={{ height: 220, width: 220 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <defs>
                        <filter id="donutGlow" x="-20%" y="-20%" width="140%" height="140%">
                          <feGaussianBlur stdDeviation="3" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                      </defs>
                      <Pie
                        data={donutData}
                        innerRadius={55}
                        outerRadius={80}
                        paddingAngle={4}
                        dataKey="value"
                        filter="url(#donutGlow)"
                      >
                        {donutData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        itemStyle={{ color: "var(--accent-light)" }}
                        labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 180, fontFamily: "JetBrains Mono", fontSize: "0.72rem" }}>
                  {charts.outcomeDistribution.map((item) => {
                    const color = DONUT_COLORS[item.outcome] || "#524b6b";
                    return (
                      <div
                        key={item.outcome}
                        style={{
                          ...RECESSED_BOX_STYLE,
                          padding: "8px 12px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 20
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: color, flexShrink: 0 }} />
                          <span style={{ color: "var(--text-secondary)", fontWeight: 600 }}>{item.outcome}</span>
                        </div>
                        <div style={{ color: "var(--text-primary)", fontWeight: 700 }}>
                          {item.count}{" "}
                          <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>({item.percentage}%)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </GlowCard>

        {/* Confluences Performance */}
        <GlowCard glowColor="purple" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Confluences Performance</div>
            <span className="badge-purple">EDGES</span>
          </div>
          <div style={{ ...RECESSED_BOX_STYLE, overflowY: "auto", height: 260, padding: "4px 10px" }}>
            <table style={{ width: "100%", fontSize: "0.75rem", textAlign: "left", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", fontFamily: "JetBrains Mono", fontSize: "0.6rem", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  <th style={{ padding: "10px 8px" }}>Confluence</th>
                  <th style={{ padding: "10px 8px", textAlign: "center" }}>Frequency</th>
                  <th style={{ padding: "10px 8px", textAlign: "right" }}>Win Rate</th>
                </tr>
              </thead>
              <tbody>
                {charts.confluencesPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="label" style={{ textAlign: "center", padding: "40px 8px", color: "var(--text-muted)" }}>
                      No confluences tracked
                    </td>
                  </tr>
                ) : (
                  charts.confluencesPerformance.map((conf) => (
                    <tr key={conf.confluence} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "8px", fontFamily: "Inter", fontWeight: 600, color: "var(--text-primary)" }}>
                        {conf.confluence}
                      </td>
                      <td style={{ padding: "8px", textAlign: "center", fontFamily: "JetBrains Mono", color: "var(--text-secondary)" }}>
                        {conf.count}
                      </td>
                      <td style={{ padding: "8px", textAlign: "right", fontFamily: "JetBrains Mono", fontWeight: 700, color: "var(--green)" }}>
                        {conf.winRate}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </GlowCard>
      </div>
    </div>
  );
}
