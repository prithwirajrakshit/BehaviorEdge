import { authFetch } from "./utils/authFetch";
import { useState, useEffect } from "react";
import { Award, Calendar, Zap, CheckCircle, ShieldCheck } from "lucide-react";
import { GlowCard } from "../GlowCard";

const RECESSED_BOX_STYLE = {
  background: "var(--bg-base)",
  border: "1px solid var(--border)",
  borderRadius: 10
};

export default function GoalsView({ trades = [], showToast }) {
  const [goals, setGoals] = useState([]);
  const [weekStart, setWeekStart] = useState("");
  const [goalText, setGoalText] = useState("");
  const [pnlTarget, setPnlTarget] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchGoals = async () => {
    try {
      const res = await authFetch("/api/weekly_goals");
      if (res.ok) {
        const data = await res.json();
        setGoals(data);
      }
    } catch {
      // Ignore initial weekly goals fetch failure
    }
  };

  useEffect(() => {
    fetchGoals();
  }, []);

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    if (!weekStart || !goalText) {
      showToast("Please provide a week start date and goal description.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch("/api/weekly_goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          week_start: weekStart,
          goal_text: goalText,
          pnl_target: parseFloat(pnlTarget || "0"),
          actual_pnl: 0,
          status: "Pending"
        })
      });
      if (res.ok) {
        showToast("Weekly goal saved.", "success");
        setGoalText("");
        setPnlTarget("");
        setWeekStart("");
        fetchGoals();
      } else {
        throw new Error("Unable to save goal.");
      }
    } catch (err) {
      showToast(err.message || "Unable to save goal.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (id, newStatus) => {
    try {
      const g = goals.find((x) => x.id === id);
      if (!g) return;
      const res = await authFetch("/api/weekly_goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...g,
          status: newStatus
        })
      });
      if (res.ok) {
        showToast(`Goal marked as ${newStatus}.`, "success");
        fetchGoals();
      }
    } catch {
      showToast("Unable to update goal status.", "error");
    }
  };

  const greenWeek = trades.filter((t) => t.outcome === "Win").length >= 3;
  const highYield = trades.some((t) => (t.net_pnl_usd || 0) >= 1000);
  const totalTradesCount = trades.length;
  const winCount = trades.filter((t) => t.outcome === "Win").length;
  const sniperAccuracy = totalTradesCount >= 5 && winCount / totalTradesCount >= 0.65;
  const last5Trades = trades.slice(-5);
  const absoluteDiscipline =
    last5Trades.length >= 3 &&
    !last5Trades.some((t) => t.mistakes && t.mistakes.length > 0 && !t.mistakes.includes("No Mistake"));

  const achievements = [
    {
      title: "Green Week Catalyst",
      desc: "Win 3 or more total trades on record",
      unlocked: greenWeek,
      color: "var(--green)",
      glow: "var(--green-glow)",
      icon: Zap
    },
    {
      title: "High Yield Tactician",
      desc: "Capture a single payout exceeding $1,000",
      unlocked: highYield,
      color: "var(--amber)",
      glow: "rgba(245, 158, 11, 0.14)",
      icon: Award
    },
    {
      title: "Sniper Accuracy",
      desc: "Win rate above 65% with 5+ trades completed",
      unlocked: sniperAccuracy,
      color: "var(--accent-light)",
      glow: "var(--accent-dim)",
      icon: CheckCircle
    },
    {
      title: "Absolute Discipline",
      desc: "No mistakes logged in your last 5 trades",
      unlocked: absoluteDiscipline,
      color: "var(--green)",
      glow: "var(--green-glow)",
      icon: ShieldCheck
    }
  ];

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }} className="animate-fade-in">
      {/* Header */}
      <GlowCard size="sm" glowColor="purple" style={{ padding: "20px 24px", minHeight: "auto" }}>
        <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: "1.85rem", fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
          Weekly Goals
        </h2>
        <p style={{ fontFamily: "JetBrains Mono", fontSize: "0.65rem", color: "var(--text-secondary)", marginTop: 4, letterSpacing: "0.04em" }}>
          Set weekly execution benchmarks and track milestone badges.
        </p>
      </GlowCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Form + Goal List */}
        <div className="lg:col-span-8" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <GlowCard glowColor="purple" style={{ padding: "22px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Calendar size={12} color="var(--accent-light)" />
                <span>Set Weekly Target</span>
              </div>
              <span className="badge-purple">NEW</span>
            </div>

            <form onSubmit={handleCreateGoal} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <div>
                <div className="label" style={{ marginBottom: 6 }}>Week Start Date</div>
                <input
                  type="date"
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                  className="input-field"
                  required
                />
              </div>

              <div>
                <div className="label" style={{ marginBottom: 6 }}>PnL Target ($)</div>
                <input
                  type="number"
                  value={pnlTarget}
                  onChange={(e) => setPnlTarget(e.target.value)}
                  placeholder="e.g. 500"
                  className="input-field"
                />
              </div>

              <div style={{ gridColumn: "1 / -1" }}>
                <div className="label" style={{ marginBottom: 6 }}>Goal / Process Rule</div>
                <input
                  type="text"
                  value={goalText}
                  onChange={(e) => setGoalText(e.target.value)}
                  placeholder="e.g. Hold setups to 1.5R minimum, zero FOMO entries"
                  className="input-field"
                  required
                />
              </div>

              <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                <button type="submit" disabled={saving} className="btn-neon btn-neon-sm cursor-pointer">
                  {saving ? "Saving..." : "Save Weekly Goal"}
                </button>
              </div>
            </form>
          </GlowCard>

          <GlowCard glowColor="purple" style={{ padding: "22px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <div className="label">Weekly Benchmarks</div>
              <span className="badge-purple">{goals.length} TARGETS</span>
            </div>

            {goals.length === 0 ? (
              <div
                className="label"
                style={{
                  ...RECESSED_BOX_STYLE,
                  padding: "36px 16px",
                  textAlign: "center",
                  color: "var(--text-muted)"
                }}
              >
                No weekly goals set yet
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {goals.map((g) => (
                  <div
                    key={g.week_start}
                    style={{
                      ...RECESSED_BOX_STYLE,
                      padding: "14px 16px",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <span style={{ fontFamily: "JetBrains Mono", fontSize: "0.68rem", color: "var(--accent-light)", fontWeight: 700 }}>
                          Week of {g.week_start}
                        </span>
                        <span
                          className={
                            g.status === "Achieved"
                              ? "badge-green"
                              : g.status === "Failed"
                              ? "badge-red"
                              : "badge-amber"
                          }
                        >
                          {g.status.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontFamily: "Inter", fontSize: "0.84rem", fontWeight: 600, color: "var(--text-primary)" }}>
                        {g.goal_text}
                      </div>
                      {g.pnl_target > 0 && (
                        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
                          <span className="label" style={{ fontSize: "0.58rem" }}>Target:</span>
                          <span className="metric-num" style={{ fontSize: "0.95rem", color: "var(--green)" }}>
                            +${g.pnl_target.toFixed(0)}
                          </span>
                        </div>
                      )}
                    </div>

                    {g.status === "Pending" && (
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(g.id, "Achieved")}
                          className="badge-green"
                          style={{ cursor: "pointer", padding: "6px 12px" }}
                        >
                          Achieved
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(g.id, "Failed")}
                          className="badge-red"
                          style={{ cursor: "pointer", padding: "6px 12px" }}
                        >
                          Failed
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlowCard>
        </div>

        {/* Right Column: Achievement Badges */}
        <div className="lg:col-span-4">
          <GlowCard glowColor="purple" style={{ padding: "22px", height: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Award size={12} color="var(--amber)" />
                <span>Achievements</span>
              </div>
              <span className="badge-amber">{unlockedCount} / {achievements.length}</span>
            </div>
            <p style={{ fontFamily: "JetBrains Mono", fontSize: "0.62rem", color: "var(--text-secondary)", marginBottom: 16 }}>
              Unlocked automatically through trade discipline
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {achievements.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    style={{
                      ...RECESSED_BOX_STYLE,
                      padding: "12px 14px",
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      opacity: item.unlocked ? 1 : 0.55,
                      borderColor: item.unlocked ? "var(--border-bright)" : "var(--border)"
                    }}
                  >
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 9,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        background: item.unlocked ? item.glow : "var(--bg-card)",
                        border: "1px solid var(--border)",
                        color: item.unlocked ? item.color : "var(--text-muted)"
                      }}
                    >
                      <Icon size={16} />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Inter", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-primary)" }}>
                        {item.title}
                      </div>
                      <div style={{ fontFamily: "JetBrains Mono", fontSize: "0.62rem", color: "var(--text-secondary)", marginTop: 2 }}>
                        {item.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </GlowCard>
        </div>
      </div>
    </div>
  );
}
