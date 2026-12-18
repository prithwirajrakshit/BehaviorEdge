import { authFetch } from "./utils/authFetch";
import { useState, useEffect, useCallback } from "react";
import { Scroll, Trash2, Edit, Save, Award, Sliders, ToggleLeft, ToggleRight, CheckSquare, XCircle, Lightbulb } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { GlowCard } from "../GlowCard";
import { RulesListSkeleton } from "../ui/Skeleton";

const CATEGORIES = [
  "Entry Rules",
  "Exit Rules",
  "Risk Rules",
  "Session Rules",
  "Mindset Rules",
  "Setup Rules"
];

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

export default function RulesView({ trades = [], showToast }) {
  const [rules, setRules] = useState([]);
  const [ruleChecks, setRuleChecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [ruleText, setRuleText] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [isActive, setIsActive] = useState(true);

  const fetchRulesAndChecks = useCallback(async () => {
    try {
      setLoading(true);
      const resRules = await authFetch("/api/trading_rules");
      if (!resRules.ok) throw new Error("Unable to load trading rules.");
      const dataRules = await resRules.json();
      setRules(dataRules);
      const resChecks = await authFetch("/api/rule_checks");
      if (resChecks.ok) {
        const dataChecks = await resChecks.json();
        setRuleChecks(dataChecks);
      }
    } catch (err) {
      showToast(err.message || "Unable to load trading rules.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchRulesAndChecks();
  }, [fetchRulesAndChecks]);

  const resetForm = () => {
    setEditingId(null);
    setRuleText("");
    setCategory(CATEGORIES[0]);
    setIsActive(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!ruleText.trim()) {
      showToast("Rule statement cannot be empty.", "error");
      return;
    }
    const payload = {
      rule_text: ruleText.trim(),
      category,
      is_active: isActive
    };
    const endpoint = editingId ? `/api/trading_rules/${editingId}` : "/api/trading_rules";
    const method = editingId ? "PUT" : "POST";
    try {
      const res = await authFetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error("Unable to save rule.");
      showToast(editingId ? "Rule updated." : "Rule created.", "success");
      resetForm();
      fetchRulesAndChecks();
    } catch (err) {
      showToast(err.message || "Unable to save rule.", "error");
    }
  };

  const handleToggleActive = async (rule) => {
    const nextActive = !rule.is_active;
    try {
      const res = await authFetch(`/api/trading_rules/${rule.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive })
      });
      if (!res.ok) throw new Error("Unable to update rule status.");
      showToast(`Rule marked ${nextActive ? "active" : "inactive"}.`, "success");
      fetchRulesAndChecks();
    } catch (err) {
      showToast(err.message || "Unable to update rule status.", "error");
    }
  };

  const handleTriggerEdit = (rule) => {
    setEditingId(rule.id || null);
    setRuleText(rule.rule_text);
    setCategory(rule.category || CATEGORIES[0]);
    setIsActive(!!rule.is_active);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteRule = async (id) => {
    if (!window.confirm("Delete this trading rule?")) return;
    try {
      const res = await authFetch(`/api/trading_rules/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Unable to delete rule.");
      showToast("Rule deleted.", "success");
      if (editingId === id) resetForm();
      fetchRulesAndChecks();
    } catch (err) {
      showToast(err.message || "Unable to delete rule.", "error");
    }
  };

  const calcBrokenRate = (broken, checked) => {
    if (checked === 0) return 0;
    return Math.round((broken / checked) * 100);
  };

  const getVerdict = (rate) => {
    if (rate < 10) return { label: "Well Followed", badgeClass: "badge-green" };
    if (rate <= 30) return { label: "Needs Attention", badgeClass: "badge-amber" };
    return { label: "Frequently Broken", badgeClass: "badge-red" };
  };

  const computePnlWhenBroken = (ruleId) => {
    const brokensForThisRule = ruleChecks.filter((rc) => rc.rule_id === ruleId && !rc.was_followed);
    let sumPnl = 0;
    brokensForThisRule.forEach((c) => {
      const matchedTrade = trades.find((t) => t.id === c.trade_id);
      if (matchedTrade) {
        sumPnl += matchedTrade.net_pnl_usd || 0;
      }
    });
    return sumPnl;
  };

  const performanceRows = rules
    .map((rule) => {
      const checked = rule.times_checked;
      const broken = rule.times_broken;
      const rate = calcBrokenRate(broken, checked);
      const pnlWhenBroken = computePnlWhenBroken(rule.id);
      const verdict = getVerdict(rate);
      return {
        ...rule,
        checked,
        broken,
        rate,
        pnlWhenBroken,
        verdict
      };
    })
    .sort((a, b) => b.rate - a.rate);

  const getComplianceChartData = () => {
    const dates = Array.from({ length: 4 })
      .map((_, i) => {
        const d = /* @__PURE__ */ new Date();
        d.setDate(d.getDate() - i * 7);
        return d;
      })
      .reverse();
    return dates.map((dateStart, idx) => {
      const dateEnd = new Date(dateStart);
      dateEnd.setDate(dateEnd.getDate() + 7);
      const startStr = dateStart.toISOString().substring(0, 10);
      const endStr = dateEnd.toISOString().substring(0, 10);
      const label = `Wk -${3 - idx}`;
      const checksInWeek = ruleChecks.filter((rc) => rc.date >= startStr && rc.date <= endStr);
      const totalChecked = checksInWeek.length;
      const totalBroken = checksInWeek.filter((rc) => !rc.was_followed).length;
      const brokenRate = totalChecked === 0 ? 0 : Math.round((totalBroken / totalChecked) * 100);
      return {
        name: label,
        "Broken Rate (%)": brokenRate,
        "Total Checked": totalChecked
      };
    });
  };

  const chartData = getComplianceChartData();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }} className="animate-fade-in">
      {/* Header */}
      <GlowCard size="sm" glowColor="purple" style={{ padding: "20px 24px", minHeight: "auto" }}>
        <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: "1.85rem", fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
          Trading Rules
        </h2>
        <p style={{ fontFamily: "JetBrains Mono", fontSize: "0.65rem", color: "var(--text-secondary)", marginTop: 4, letterSpacing: "0.04em" }}>
          Define pre-trade rules, monitor compliance, and measure rule-break impact.
        </p>
      </GlowCard>

      {/* Add/Edit Rule + Rules Playbook */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <GlowCard glowColor="purple" className="lg:col-span-5" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Scroll size={12} color="var(--accent-light)" />
              <span>{editingId ? "Edit Trading Rule" : "Add Trading Rule"}</span>
            </div>
            <span className="badge-purple">{editingId ? "EDIT" : "NEW"}</span>
          </div>

          <form onSubmit={handleSaveRule} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <div className="label" style={{ marginBottom: 6 }}>Rule Statement</div>
              <textarea
                value={ruleText}
                onChange={(e) => setRuleText(e.target.value)}
                placeholder="e.g. Do not risk more than 1% per trade. Avoid FOMO entries."
                className="input-field"
                style={{ minHeight: 90, resize: "vertical" }}
                required
              />
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6 }}>Category</div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="input-field"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div
              style={{
                ...RECESSED_BOX_STYLE,
                padding: "12px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12
              }}
            >
              <div>
                <div style={{ fontFamily: "Inter", fontSize: "0.8rem", fontWeight: 600, color: "var(--text-primary)" }}>
                  Active Rule Status
                </div>
                <div style={{ fontFamily: "JetBrains Mono", fontSize: "0.62rem", color: "var(--text-secondary)", marginTop: 2 }}>
                  Inactive rules are hidden from pre-trade checklists
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsActive(!isActive)}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: isActive ? "var(--accent-light)" : "var(--text-muted)",
                  display: "flex"
                }}
              >
                {isActive ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
              </button>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="btn-neon btn-neon-ghost btn-neon-sm cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button type="submit" className="btn-neon btn-neon-sm cursor-pointer">
                <Save size={13} />
                <span>{editingId ? "Update Rule" : "Save Rule"}</span>
              </button>
            </div>
          </form>
        </GlowCard>

        <GlowCard glowColor="purple" className="lg:col-span-7" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div className="label">Rules Playbook</div>
            <span className="badge-purple">{rules.length} RULES</span>
          </div>

          <div style={{ maxHeight: 360, overflowY: "auto", paddingRight: 4, display: "flex", flexDirection: "column", gap: 14 }}>
            {loading ? (
              <RulesListSkeleton />
            ) : rules.length > 0 ? (
              CATEGORIES.map((cat) => {
                const catRules = rules.filter((r) => r.category === cat);
                if (catRules.length === 0) return null;
                return (
                  <div key={cat} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="label" style={{ fontSize: "0.58rem", color: "var(--text-muted)" }}>
                      {cat}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {catRules.map((rule) => (
                        <div
                          key={rule.id}
                          style={{
                            ...RECESSED_BOX_STYLE,
                            padding: "12px 14px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            opacity: rule.is_active ? 1 : 0.55
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div style={{ fontFamily: "Inter", fontSize: "0.82rem", fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
                              {rule.rule_text}
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              <span className="badge-green">CHECKED: {rule.times_checked}</span>
                              <span className="badge-red">BROKEN: {rule.times_broken}</span>
                              <span className="badge-purple">{calcBrokenRate(rule.times_broken, rule.times_checked)}% RATE</span>
                            </div>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(rule)}
                              style={{ background: "none", border: "none", cursor: "pointer", padding: 4, display: "flex" }}
                              title={rule.is_active ? "Disable rule" : "Enable rule"}
                            >
                              {rule.is_active ? (
                                <CheckSquare size={15} color="var(--green)" />
                              ) : (
                                <XCircle size={15} color="var(--text-muted)" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTriggerEdit(rule)}
                              style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "var(--text-secondary)", display: "flex" }}
                            >
                              <Edit size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRule(rule.id)}
                              style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "var(--red)", display: "flex" }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            ) : (
              <div
                className="label"
                style={{
                  ...RECESSED_BOX_STYLE,
                  padding: "36px 16px",
                  textAlign: "center",
                  color: "var(--text-muted)"
                }}
              >
                No rules defined yet. Add your first trading rule on the left.
              </div>
            )}
          </div>
        </GlowCard>
      </div>

      {/* Compliance Ledger & Weekly Break Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <GlowCard glowColor="purple" className="lg:col-span-8" style={{ padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Award size={12} color="var(--accent-light)" />
              <span>Leakage Performance</span>
            </div>
            <span className="badge-purple">COMPLIANCE LEDGER</span>
          </div>

          <div style={{ ...RECESSED_BOX_STYLE, overflowX: "auto", padding: "4px 10px" }}>
            <table style={{ width: "100%", fontSize: "0.75rem", textAlign: "left", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", fontFamily: "JetBrains Mono", fontSize: "0.6rem", color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                  <th style={{ padding: "10px 8px" }}>Rule</th>
                  <th style={{ padding: "10px 8px" }}>Category</th>
                  <th style={{ padding: "10px 8px", textAlign: "center" }}>Checked / Broken</th>
                  <th style={{ padding: "10px 8px", textAlign: "center" }}>Broken Rate</th>
                  <th style={{ padding: "10px 8px", textAlign: "right" }}>PnL Impact</th>
                  <th style={{ padding: "10px 8px", textAlign: "center" }}>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {performanceRows.length > 0 ? (
                  performanceRows.map((row) => (
                    <tr key={row.id} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "9px 8px", fontFamily: "Inter", fontWeight: 600, color: "var(--text-primary)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={row.rule_text}>
                        {row.rule_text}
                      </td>
                      <td style={{ padding: "9px 8px", fontFamily: "JetBrains Mono", fontSize: "0.68rem", color: "var(--text-secondary)" }}>
                        {row.category}
                      </td>
                      <td style={{ padding: "9px 8px", textAlign: "center", fontFamily: "JetBrains Mono", color: "var(--text-primary)" }}>
                        {row.checked} <span style={{ color: "var(--text-muted)" }}>/</span>{" "}
                        <span style={{ color: "var(--red)" }}>{row.broken}</span>
                      </td>
                      <td style={{ padding: "9px 8px", textAlign: "center", fontFamily: "JetBrains Mono", fontWeight: 700, color: "var(--red)" }}>
                        {row.rate}%
                      </td>
                      <td
                        style={{
                          padding: "9px 8px",
                          textAlign: "right",
                          fontFamily: "JetBrains Mono",
                          fontWeight: 700,
                          color:
                            row.pnlWhenBroken < 0
                              ? "var(--red)"
                              : row.pnlWhenBroken > 0
                              ? "var(--green)"
                              : "var(--text-muted)"
                        }}
                      >
                        {row.pnlWhenBroken > 0 ? "+" : ""}${row.pnlWhenBroken.toFixed(2)}
                      </td>
                      <td style={{ padding: "9px 8px", textAlign: "center" }}>
                        <span className={row.verdict.badgeClass}>{row.verdict.label}</span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="label" style={{ textAlign: "center", padding: "32px 8px", color: "var(--text-muted)" }}>
                      No rule checks recorded yet
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </GlowCard>

        <GlowCard glowColor="purple" className="lg:col-span-4 chart-scanlines" style={{ padding: "22px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Sliders size={12} color="var(--red)" />
                <span>Rule Break Trend</span>
              </div>
              <span className="badge-red">4 WKS</span>
            </div>

            <div style={{ height: 180, width: "100%" }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="rulesRedGlow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#be123c" stopOpacity={0.4} />
                    </linearGradient>
                    <filter id="rulesBarGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.2} vertical={false} />
                  <XAxis dataKey="name" stroke="var(--border)" tick={AXIS_TICK} />
                  <YAxis stroke="var(--border)" tick={AXIS_TICK} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    cursor={{ fill: "rgba(124,58,237,0.06)" }}
                    itemStyle={{ color: "var(--red)" }}
                    labelStyle={{ color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}
                  />
                  <Bar dataKey="Broken Rate (%)" fill="url(#rulesRedGlow)" filter="url(#rulesBarGlow)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div
            style={{
              ...RECESSED_BOX_STYLE,
              padding: "10px 12px",
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              fontFamily: "JetBrains Mono",
              fontSize: "0.62rem",
              color: "var(--text-secondary)"
            }}
          >
            <Lightbulb size={13} color="var(--amber)" style={{ flexShrink: 0, marginTop: 1 }} />
            <span>A downward trend means fewer rule breaks across your sessions.</span>
          </div>
        </GlowCard>
      </div>
    </div>
  );
}
