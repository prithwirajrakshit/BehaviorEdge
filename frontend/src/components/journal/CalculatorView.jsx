import { useState } from "react";
import { Calculator, Target } from "lucide-react";
import { GlowCard } from "../GlowCard";

const RECESSED_BOX_STYLE = {
  background: "var(--bg-base)",
  border: "1px solid var(--border)",
  borderRadius: 10
};

export default function CalculatorView() {
  const [activeTab, setActiveTab] = useState("position");
  const [accountBalance, setAccountBalance] = useState(10000);
  const [riskPercent, setRiskPercent] = useState(1);
  const [entryPrice, setEntryPrice] = useState(0);
  const [stopLoss, setStopLoss] = useState(0);
  const [cashRisked, setCashRisked] = useState(null);
  const [positionSize, setPositionSize] = useState(null);
  const [notionalSize, setNotionalSize] = useState(null);
  const [leverageRequired, setLeverageRequired] = useState(null);

  const [rrEntry, setRrEntry] = useState(0);
  const [rrStop, setRrStop] = useState(0);
  const [rrTarget, setRrTarget] = useState(0);
  const [stopDistance, setStopDistance] = useState(null);
  const [targetDistance, setTargetDistance] = useState(null);
  const [rrRatio, setRrRatio] = useState(null);

  const calculatePositionSizing = (e) => {
    e.preventDefault();
    if (entryPrice <= 0 || stopLoss <= 0 || accountBalance <= 0) return;
    const riskCash = (accountBalance * riskPercent) / 100;
    const distance = Math.abs(entryPrice - stopLoss);
    if (distance <= 0) return;
    const units = riskCash / distance;
    const totalNotionalVal = units * entryPrice;
    const lev = totalNotionalVal / accountBalance;
    setCashRisked(parseFloat(riskCash.toFixed(2)));
    setPositionSize(parseFloat(units.toFixed(4)));
    setNotionalSize(parseFloat(totalNotionalVal.toFixed(2)));
    setLeverageRequired(parseFloat(lev.toFixed(1)));
  };

  const calculateRR = (e) => {
    e.preventDefault();
    if (rrEntry <= 0 || rrStop <= 0 || rrTarget <= 0) return;
    const riskDistance = Math.abs(rrEntry - rrStop);
    const profitDistance = Math.abs(rrTarget - rrEntry);
    if (riskDistance <= 0) return;
    const ratio = profitDistance / riskDistance;
    setStopDistance(parseFloat(riskDistance.toFixed(4)));
    setTargetDistance(parseFloat(profitDistance.toFixed(4)));
    setRrRatio(parseFloat(ratio.toFixed(2)));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }} className="animate-fade-in">
      {/* Header & Mode Switcher */}
      <GlowCard
        size="sm"
        glowColor="purple"
        style={{
          padding: "20px 24px",
          minHeight: "auto",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16
        }}
      >
        <div>
          <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: "1.85rem", fontWeight: 500, color: "var(--text-primary)", margin: 0 }}>
            Position Calculator
          </h2>
          <p style={{ fontFamily: "JetBrains Mono", fontSize: "0.65rem", color: "var(--text-secondary)", marginTop: 4, letterSpacing: "0.04em" }}>
            Calculate position size, margin requirements, and risk-to-reward before entering a trade.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: 4,
            background: "var(--bg-base)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: 4
          }}
        >
          {[
            { id: "position", label: "Position Size" },
            { id: "rr", label: "Risk / Reward" }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "8px 16px",
                borderRadius: 8,
                cursor: "pointer",
                fontFamily: "JetBrains Mono",
                fontSize: "0.7rem",
                letterSpacing: "0.04em",
                transition: "all 0.15s",
                border: "none",
                background:
                  activeTab === tab.id ? "linear-gradient(135deg, #6d28d9, #7c3aed)" : "transparent",
                color: activeTab === tab.id ? "white" : "var(--text-secondary)",
                boxShadow: activeTab === tab.id ? "0 2px 12px rgba(124,58,237,0.3)" : "none"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </GlowCard>

      <div className="grid-charts">
        {activeTab === "position" ? (
          <>
            <GlowCard glowColor="purple" style={{ padding: "22px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
                <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Calculator size={12} color="var(--accent-light)" />
                  <span>Sizing Parameters</span>
                </div>
                <span className="badge-purple">INPUT</span>
              </div>

              <form onSubmit={calculatePositionSizing} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Account Balance ($)</div>
                    <input
                      type="number"
                      value={accountBalance}
                      onChange={(e) => setAccountBalance(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Risk Percent (%)</div>
                    <input
                      type="number"
                      step="0.01"
                      value={riskPercent}
                      onChange={(e) => setRiskPercent(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="label" style={{ marginBottom: 8 }}>Risk Presets</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {[
                      { label: "Conservative (0.5%)", pct: 0.5 },
                      { label: "Standard (1.0%)", pct: 1 },
                      { label: "Aggressive (2.5%)", pct: 2.5 }
                    ].map((preset) => {
                      const active = riskPercent === preset.pct;
                      return (
                        <button
                          key={preset.pct}
                          type="button"
                          onClick={() => setRiskPercent(preset.pct)}
                          style={{
                            ...RECESSED_BOX_STYLE,
                            padding: "6px 12px",
                            fontFamily: "JetBrains Mono",
                            fontSize: "0.65rem",
                            cursor: "pointer",
                            borderColor: active ? "var(--accent)" : "var(--border)",
                            color: active ? "var(--accent-light)" : "var(--text-secondary)",
                            background: active ? "var(--accent-dim)" : "var(--bg-base)"
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 12,
                    borderTop: "1px solid var(--border)",
                    paddingTop: 14
                  }}
                >
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Entry Price ($)</div>
                    <input
                      type="number"
                      step="any"
                      placeholder="e.g. 67500"
                      onChange={(e) => setEntryPrice(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Stop Loss ($)</div>
                    <input
                      type="number"
                      step="any"
                      placeholder="e.g. 66800"
                      onChange={(e) => setStopLoss(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                  <button type="submit" className="btn-neon btn-neon-sm cursor-pointer">
                    Calculate Position Size
                  </button>
                </div>
              </form>
            </GlowCard>

            <GlowCard glowColor="purple" style={{ padding: "22px", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
                <div className="label">Position Size Results</div>
                <span className="badge-green">OUTPUT</span>
              </div>

              {cashRisked === null ? (
                <div
                  className="label"
                  style={{
                    ...RECESSED_BOX_STYLE,
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    padding: "48px 16px",
                    color: "var(--text-muted)"
                  }}
                >
                  Enter account parameters to calculate position size
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {[
                    { label: "Total Capital Risked", value: `$${cashRisked.toFixed(2)}`, color: "var(--red)" },
                    { label: "Position Size", value: `${positionSize} Units`, color: "var(--text-primary)" },
                    { label: "Notional Value", value: `$${notionalSize?.toFixed(2)}`, color: "var(--text-primary)" },
                    { label: "Min Leverage", value: `${leverageRequired}x`, color: "var(--accent-light)" }
                  ].map((item) => (
                    <div key={item.label} style={{ ...RECESSED_BOX_STYLE, padding: "16px 14px" }}>
                      <div className="label" style={{ fontSize: "0.58rem", marginBottom: 8 }}>{item.label}</div>
                      <div className="metric-num" style={{ fontSize: "1.4rem", lineHeight: 1, color: item.color }}>
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlowCard>
          </>
        ) : (
          <>
            <GlowCard glowColor="purple" style={{ padding: "22px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
                <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Target size={12} color="var(--accent-light)" />
                  <span>Risk / Reward Inputs</span>
                </div>
                <span className="badge-purple">INPUT</span>
              </div>

              <form onSubmit={calculateRR} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <div className="label" style={{ marginBottom: 6 }}>Entry Price ($)</div>
                  <input
                    type="number"
                    step="any"
                    onChange={(e) => setRrEntry(parseFloat(e.target.value) || 0)}
                    className="input-field"
                    required
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Stop Loss ($)</div>
                    <input
                      type="number"
                      step="any"
                      onChange={(e) => setRrStop(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Target Price ($)</div>
                    <input
                      type="number"
                      step="any"
                      onChange={(e) => setRrTarget(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                  <button type="submit" className="btn-neon btn-neon-sm cursor-pointer">
                    Calculate Risk / Reward
                  </button>
                </div>
              </form>
            </GlowCard>

            <GlowCard glowColor="purple" style={{ padding: "22px", display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
                <div className="label">Risk / Reward Breakdown</div>
                <span className="badge-green">RATIO</span>
              </div>

              {rrRatio === null ? (
                <div
                  className="label"
                  style={{
                    ...RECESSED_BOX_STYLE,
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    padding: "48px 16px",
                    color: "var(--text-muted)"
                  }}
                >
                  Enter entry, stop loss, and take profit to calculate R:R
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div style={{ ...RECESSED_BOX_STYLE, padding: "16px 14px" }}>
                      <div className="label" style={{ fontSize: "0.58rem", marginBottom: 8 }}>Stop Distance</div>
                      <div className="metric-num" style={{ fontSize: "1.35rem", color: "var(--red)" }}>
                        {stopDistance}
                      </div>
                    </div>
                    <div style={{ ...RECESSED_BOX_STYLE, padding: "16px 14px" }}>
                      <div className="label" style={{ fontSize: "0.58rem", marginBottom: 8 }}>Target Distance</div>
                      <div className="metric-num" style={{ fontSize: "1.35rem", color: "var(--green)" }}>
                        {targetDistance}
                      </div>
                    </div>
                  </div>
                  <div
                    style={{
                      ...RECESSED_BOX_STYLE,
                      padding: "18px 16px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      borderLeft: "3px solid var(--accent)"
                    }}
                  >
                    <div className="label">Risk / Reward Ratio</div>
                    <div className="metric-num" style={{ fontSize: "1.8rem", color: "var(--accent-light)" }}>
                      1 : {rrRatio} R
                    </div>
                  </div>
                </div>
              )}
            </GlowCard>
          </>
        )}
      </div>
    </div>
  );
}
