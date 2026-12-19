import { useState } from "react";
import { Calculator, Target } from "lucide-react";
import { GlowCard } from "../GlowCard";
import { RECESSED_BOX_STYLE } from "./utils/constants";
import { ASSET_PRESETS, calculateAssetPosition } from "./utils/positionSizing";

export default function CalculatorView() {
  const [activeTab, setActiveTab] = useState("position");
  const [accountBalance, setAccountBalance] = useState(() => {
    const cached = localStorage.getItem("profile_capital");
    const parsed = cached ? parseFloat(cached) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10000;
  });
  const [riskPercent, setRiskPercent] = useState(1);
  const [assetId, setAssetId] = useState("GBPUSD");
  const [contractSize, setContractSize] = useState(100000);
  const [customQuoteToUsd, setCustomQuoteToUsd] = useState(1);
  const [entryPrice, setEntryPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [result, setResult] = useState(null);

  const [rrEntry, setRrEntry] = useState("");
  const [rrStop, setRrStop] = useState("");
  const [rrTarget, setRrTarget] = useState("");
  const [stopDistance, setStopDistance] = useState(null);
  const [targetDistance, setTargetDistance] = useState(null);
  const [rrRatio, setRrRatio] = useState(null);

  const selectedAsset = ASSET_PRESETS.find((a) => a.id === assetId) || ASSET_PRESETS[0];

  const handleAssetChange = (nextId) => {
    const next = ASSET_PRESETS.find((a) => a.id === nextId) || ASSET_PRESETS[0];
    setAssetId(next.id);
    setContractSize(next.contractSize);
    setCustomQuoteToUsd(1);
    setResult(null);
  };

  const calculatePositionSizing = (e) => {
    e.preventDefault();
    const computed = calculateAssetPosition({
      accountBalance: parseFloat(accountBalance) || 0,
      riskPercent: parseFloat(riskPercent) || 0,
      entryPrice: parseFloat(entryPrice) || 0,
      stopLoss: parseFloat(stopLoss) || 0,
      contractSize: parseFloat(contractSize) || 0,
      quoteType: selectedAsset.quoteType,
      customQuoteToUsd: parseFloat(customQuoteToUsd) || 0,
      pipSize: selectedAsset.pipSize
    });
    setResult(computed);
  };

  const calculateRR = (e) => {
    e.preventDefault();
    const entryVal = parseFloat(rrEntry) || 0;
    const stopVal = parseFloat(rrStop) || 0;
    const targetVal = parseFloat(rrTarget) || 0;
    if (entryVal <= 0 || stopVal <= 0 || targetVal <= 0) return;
    const riskDistance = Math.abs(entryVal - stopVal);
    const profitDistance = Math.abs(targetVal - entryVal);
    if (riskDistance <= 0) return;
    const ratio = profitDistance / riskDistance;
    setStopDistance(parseFloat(riskDistance.toFixed(5)));
    setTargetDistance(parseFloat(profitDistance.toFixed(5)));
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
                    gridTemplateColumns: selectedAsset.quoteType === "CUSTOM" ? "1.4fr 1fr 1fr" : "1.5fr 1fr",
                    gap: 12,
                    borderTop: "1px solid var(--border)",
                    paddingTop: 14
                  }}
                >
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Asset / Instrument</div>
                    <select
                      value={assetId}
                      onChange={(e) => handleAssetChange(e.target.value)}
                      className="input-field"
                    >
                      {ASSET_PRESETS.map((asset) => (
                        <option key={asset.id} value={asset.id}>{asset.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Contract Size / Lot</div>
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      value={contractSize}
                      onChange={(e) => setContractSize(parseFloat(e.target.value) || 0)}
                      className="input-field"
                      required
                    />
                  </div>
                  {selectedAsset.quoteType === "CUSTOM" && (
                    <div>
                      <div className="label" style={{ marginBottom: 6 }}>Quote -&gt; USD Rate</div>
                      <input
                        type="number"
                        step="any"
                        min="0.0001"
                        value={customQuoteToUsd}
                        onChange={(e) => setCustomQuoteToUsd(parseFloat(e.target.value) || 0)}
                        className="input-field"
                        required
                      />
                    </div>
                  )}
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
                    <div className="label" style={{ marginBottom: 6 }}>Entry Price</div>
                    <input
                      type="number"
                      step="any"
                      value={entryPrice}
                      placeholder={`e.g. ${selectedAsset.placeholderEntry}`}
                      onChange={(e) => setEntryPrice(e.target.value)}
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Stop Loss</div>
                    <input
                      type="number"
                      step="any"
                      value={stopLoss}
                      placeholder={`e.g. ${selectedAsset.placeholderSl}`}
                      onChange={(e) => setStopLoss(e.target.value)}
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

              {result === null ? (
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
                  Select an asset and enter entry / stop loss to calculate lot size
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {[
                    {
                      label: "Recommended Lot Size",
                      value: `${result.lots.toFixed(2)} Lots`,
                      sub: `${result.units.toLocaleString()} units (${selectedAsset.id})`,
                      color: "var(--green)"
                    },
                    {
                      label: "Total Capital Risked",
                      value: `$${result.cashRisked.toFixed(2)}`,
                      sub: `1.00 lot risks $${result.riskPerLotUsd.toFixed(2)}`,
                      color: "var(--red)"
                    },
                    {
                      label: "Stop Distance",
                      value: result.pips !== null && selectedAsset.pipSize < 1 ? `${result.pips} pips` : `${result.priceDistance}`,
                      sub: `Price delta: ${result.priceDistance}`,
                      color: "var(--text-primary)"
                    },
                    {
                      label: "Notional & Min Leverage",
                      value: `$${result.notionalUsd.toLocaleString()}`,
                      sub: `${result.leverageRequired}x effective leverage`,
                      color: "var(--accent-light)"
                    }
                  ].map((item) => (
                    <div key={item.label} style={{ ...RECESSED_BOX_STYLE, padding: "16px 14px" }}>
                      <div className="label" style={{ fontSize: "0.58rem", marginBottom: 8 }}>{item.label}</div>
                      <div className="metric-num" style={{ fontSize: "1.4rem", lineHeight: 1, color: item.color }}>
                        {item.value}
                      </div>
                      <div style={{ fontFamily: "JetBrains Mono", fontSize: "0.6rem", color: "var(--text-secondary)", marginTop: 8 }}>
                        {item.sub}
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
                    value={rrEntry}
                    onChange={(e) => setRrEntry(e.target.value)}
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
                      value={rrStop}
                      onChange={(e) => setRrStop(e.target.value)}
                      className="input-field"
                      required
                    />
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>Target Price ($)</div>
                    <input
                      type="number"
                      step="any"
                      value={rrTarget}
                      onChange={(e) => setRrTarget(e.target.value)}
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
