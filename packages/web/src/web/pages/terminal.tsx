import { useEffect, useState, type ReactNode } from "react";
import { Link, Redirect, useLocation } from "wouter";
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Bot,
  ChartCandlestick,
  ChevronDown,
  CircleHelp,
  Clock3,
  Command,
  Copy,
  Crosshair,
  ExternalLink,
  Gauge,
  History,
  Layers3,
  LayoutDashboard,
  List,
  LockKeyhole,
  LogOut,
  Play,
  Power,
  Radio,
  RefreshCw,
  Server,
  Settings,
  Shield,
  Sparkles,
  Square,
  Target,
  TrendingUp,
  UserRound,
  Wallet,
  Waves,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useTerminal } from "../queries/terminal";

const sections = [
  ["", "Overview", LayoutDashboard],
  ["chart", "Live Chart + AI", ChartCandlestick],
  ["trade", "Trade", Zap],
  ["auto", "Auto Trade", Bot],
  ["strategies", "Strategies", Layers3],
  ["risk", "Lot Size + Risk", Shield],
  ["target", "Profit Target", Target],
  ["open-trades", "Open Trades", List],
  ["history", "History", History],
  ["copy", "Copy Trading", Copy],
  ["account", "Account", UserRound],
  ["settings", "Settings", Settings],
] as const;
const descriptions = [
  "Monitor your account, trading activity, and market signals in one place.",
  "Follow the live market and inspect the signals behind each analysis.",
  "Configure a contract, review its live proposal, and execute a manual order.",
  "Manage automated strategy runs and background execution.",
  "Browse the strategies and parameters available from Deriv.",
  "Set your stake and define the limits that protect your account.",
  "Manage your profit target and monitor progress across your trading session.",
  "Inspect your live contracts and manage individual exits.",
  "Review your settled contracts and trade performance.",
  "Manage linked accounts and review copy execution status.",
  "Review your Deriv accounts, balances, and connection status.",
  "Manage execution preferences, account access, and safety settings.",
];
const analyzers = [
  ["Market Structure", "BOS · CHoCH", AudioLines],
  ["Liquidity", "Sweeps · Order blocks", Waves],
  ["Price Action", "FVG · Rejection blocks", ChartCandlestick],
  ["Spike Detection", "Boom / Crash momentum", Zap],
] as const;
const waiting = "Waiting for data...";
const prefixes = (preview: boolean) => (preview ? "/preview" : "/dashboard");
const store = (k: string, d: number) => {
  const v = localStorage.getItem(k);
  return v === null || !Number.isFinite(Number(v)) ? d : Number(v);
};
const money = (v: number | null | undefined, c?: string) =>
  v == null
    ? "—"
    : new Intl.NumberFormat("en-US", { style: "currency", currency: c || "USD" }).format(v);
type Terminal = ReturnType<typeof useTerminal>;
type Model = Terminal & {
  stake: number;
  setStake: (n: number) => void;
  target: number;
  setTarget: (n: number) => void;
  max: number;
  setMax: (n: number) => void;
  risk: number;
  setRisk: (n: number) => void;
  symbol: string;
  setSymbol: (s: string) => void;
  duration: number;
  setDuration: (s: number) => void;
  kind: "CALL" | "PUT";
  setKind: (s: "CALL" | "PUT") => void;
  tradeMode: string;
  setTradeMode: (s: string) => void;
};

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <Activity size={23} />
      </div>
      <div>
        <strong>
          Deriv Scalper<span> Pro</span>
        </strong>
        <small>TRADING TERMINAL</small>
      </div>
    </div>
  );
}
function Badge({
  children,
  color = "gray",
  dot = false,
}: {
  children: ReactNode;
  color?: string;
  dot?: boolean;
}) {
  return (
    <span className={`badge ${color}`}>
      {dot && <i />}
      {children}
    </span>
  );
}
function Panel({
  title,
  icon: Icon,
  extra,
  children,
  cls = "",
}: {
  title: string;
  icon: LucideIcon;
  extra?: ReactNode;
  children: ReactNode;
  cls?: string;
}) {
  return (
    <section className={`panel ${cls}`}>
      <div className="panel-head">
        <div>
          <Icon size={18} />
          <h2>{title}</h2>
        </div>
        {extra}
      </div>
      {children}
    </section>
  );
}
function DataEmpty({
  icon: Icon = Activity,
  title = waiting,
  detail = "Connect your Deriv account to see live data.",
}: {
  icon?: LucideIcon;
  title?: string;
  detail?: string;
}) {
  return (
    <output className="empty">
      <span>
        <Icon size={21} />
      </span>
      <strong>{title}</strong>
      <small>{detail}</small>
    </output>
  );
}
function Metric({
  icon: Icon,
  label,
  value,
  detail,
  color = "mint",
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  detail: string;
  color?: string;
}) {
  return (
    <article className="panel metric">
      <div className="metric-top">
        <span className={`icon-box ${color}`}>
          <Icon size={18} />
        </span>
        <span className="eyebrow">{label}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="muted">{detail}</div>
    </article>
  );
}
function Readings({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="readings">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="notice">
      <CircleHelp size={17} />
      <span>{children}</span>
    </div>
  );
}
function LoginAction({ t }: { t: Terminal }) {
  return (
    <button
      className="button primary"
      disabled={t.starting || t.sessionFetching || !t.oauthReady}
      onClick={t.login}
    >
      {t.starting ? (
        "Opening Deriv…"
      ) : (
        <>
          <ExternalLink size={15} />
          Connect Deriv
        </>
      )}
    </button>
  );
}
export function Login() {
  const t = useTerminal(false);
  if (t.signedIn) return <Redirect to="/dashboard" />;
  return (
    <div className="login-page">
      <div className="login-orbit" />
      <div className="login-card">
        <Brand />
        <div className="login-line" />
        <span className="eyebrow green-text">
          <LockKeyhole size={13} /> SECURE ACCOUNT ACCESS
        </span>
        <h1>Sign in to your terminal</h1>
        <p>
          Connect your Deriv account to view live markets, manage positions, and access the trading
          dashboard.
        </p>
        <LoginAction t={t} />
        {t.error && <Notice>{t.error}</Notice>}
        {!t.oauthReady && !t.sessionFetching && (
          <Notice>Deriv sign-in isn’t configured on this deployment.</Notice>
        )}
        <Link className="button ghost" href="/preview">
          Explore read-only preview <ArrowRight size={16} />
        </Link>
        <small>
          <Shield size={14} /> Trading involves risk. Start with a demo account.
        </small>
      </div>
    </div>
  );
}
export function Callback() {
  const [loc] = useLocation();
  const q = new URLSearchParams(location.search);
  const code = q.get("code");
  const state = q.get("state");
  const rejected = q.has("error");
  const message = rejected
    ? "Deriv did not authorize the sign-in."
    : !code || !state
      ? "No authorization response was received from Deriv."
      : "Verifying your Deriv sign-in…";
  useEffect(() => {
    if (loc !== "/callback" || rejected || !code || !state) return;
    window.location.replace(`/api/deriv/oauth/complete?${new URLSearchParams({ code, state })}`);
  }, [loc, rejected, code, state]);
  return (
    <div className="login-page">
      <div className="login-card">
        <Brand />
        <h1>Deriv sign-in</h1>
        <p>
          <output>{message}</output>
        </p>
        <Link href="/login" className="button ghost">
          Back to sign-in
        </Link>
      </div>
    </div>
  );
}

export function Dashboard({ preview = false }: { preview?: boolean }) {
  const [loc, nav] = useLocation();
  const [symbol, setSymbol] = useState("");
  const t = useTerminal(preview, symbol);
  const [stake, setStake] = useState(() => store("d-stake", 1));
  const [target, setTarget] = useState(() => store("d-target", 500));
  const [risk, setRisk] = useState(() => store("d-risk", 1));
  const [max, setMax] = useState(() => store("d-max", 10));
  const [duration, setDuration] = useState(60);
  const [kind, setKind] = useState<"CALL" | "PUT">("CALL");
  const [tradeMode, setTradeMode] = useState("Normal");
  const { clearProposal, mode } = t;
  useEffect(() => {
    clearProposal();
  }, [kind, symbol, stake, duration, mode, clearProposal]);
  useEffect(() => {
    for (const [k, v] of Object.entries({ stake, target, risk, max }))
      localStorage.setItem(`d-${k}`, String(v));
  }, [stake, target, risk, max]);
  useEffect(() => {
    if (!t.symbols.some((v) => v.code === symbol && v.open))
      setSymbol(
        t.symbols.find((v) => v.code === "1HZ100V" && v.open)?.code ||
          t.symbols.find((v) => v.open)?.code ||
          "",
      );
  }, [t.symbols, symbol]);
  const m: Model = {
    ...t,
    stake,
    setStake,
    target,
    setTarget,
    risk,
    setRisk,
    max,
    setMax,
    symbol,
    setSymbol,
    duration,
    setDuration,
    kind,
    setKind,
    tradeMode,
    setTradeMode,
  };
  const base = prefixes(preview);
  const slug = loc.split("/")[2] || "";
  const idx = Math.max(
    0,
    sections.findIndex((s) => s[0] === slug),
  );
  const current = sections[idx];
  useEffect(() => {
    document.title = `${current[1]} · Deriv Scalper Pro`;
  }, [current]);
  if (!preview && t.sessionFetching)
    return (
      <div className="login-page">
        <div className="login-card">
          <Brand />
          <p>Checking your Deriv session…</p>
        </div>
      </div>
    );
  if (!preview && !t.signedIn) return <Redirect to="/login" />;
  const health = m.health?.deriv ?? "Checking";
  const railway = m.health?.railway ?? "Checking";
  const pnl = m.account?.realizedPnl;
  return (
    <div className="terminal">
      <header className="shell">
        <div className="mast">
          <div className="wrap mast-inner">
            <Link href={base} aria-label="Deriv Scalper Pro overview">
              <Brand />
            </Link>
            <div className="header-right">
              <div className="balance">
                <small>ACCOUNT BALANCE</small>
                <strong>{money(m.account?.balance, m.account?.currency)}</strong>
              </div>
              <button
                aria-label="Account and mode"
                className="mode-btn"
                onClick={() => nav(`${base}/account`)}
              >
                <span className={`badge ${m.mode === "demo" ? "green" : "red"}`}>
                  <i />
                  {m.mode.toUpperCase()}
                </span>
                <ChevronDown size={13} />
              </button>
              <span className="sep" />
              <button
                className="avatar"
                aria-label="Account"
                onClick={() => nav(`${base}/account`)}
              >
                <UserRound size={16} />
              </button>
            </div>
          </div>
        </div>
        <nav className="navigation" aria-label="Dashboard sections">
          <div className="wrap nav-inner">
            {sections.map(([s, label, Icon]) => (
              <Link
                key={s}
                href={`${base}${s ? `/${s}` : ""}`}
                aria-current={current[0] === s ? "page" : undefined}
                className={current[0] === s ? "active" : ""}
              >
                <Icon size={15} />
                {label}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      <main className="wrap main-area">
        <div className="statusbar">
          <div>
            <span>
              <Wifi size={14} /> Deriv API{" "}
              <Badge
                dot
                color={health === "Online" ? "green" : health === "Offline" ? "red" : "gold"}
              >
                {health}
              </Badge>
            </span>
            <span>
              <Server size={14} /> Railway{" "}
              <Badge
                dot
                color={railway === "Online" ? "green" : railway === "Offline" ? "red" : "gray"}
              >
                {railway}
              </Badge>
            </span>
            <span className="status-target">
              <Target size={14} /> Target{" "}
              <b>
                {money(pnl, m.account?.currency)} / {money(target, m.account?.currency)}
              </b>
            </span>
          </div>
          <button className="sync" onClick={m.refresh} aria-label="Refresh connection status">
            <RefreshCw size={13} className={m.healthLoading ? "spin" : ""} />
            {m.healthLoading ? "Checking…" : "Refresh status"}
          </button>
        </div>
        {m.account?.runId && (
          <div className="connection">
            <div>
              <Radio size={18} />
              <div>
                <strong>Auto Trade ON · {m.account.runId}</strong>
                <p>Run status: {m.account.runStatus ?? waiting}</p>
              </div>
            </div>
            <div className="button-row">
              <Action m={m} label="Pause" op="pause" />
              <Action m={m} label="Stop" op="stop" />
            </div>
          </div>
        )}
        <div className="page-title">
          <div>
            <div className="eyebrow breadcrumb">
              <Command size={13} /> WORKSPACE <span>/</span>{" "}
              <b>{String(idx + 1).padStart(2, "0")}</b>
            </div>
            <h1>{current[1]}</h1>
            <p>{descriptions[idx]}</p>
          </div>
          <span className="mode-label">
            <i className={m.mode === "real" ? "real-dot" : ""} />
            {m.mode === "demo" ? "Demo environment" : "Real money environment"}
          </span>
        </div>
        {preview && (
          <div className="connection">
            <div>
              <Radio size={18} />
              <div>
                <strong>Account not connected</strong>
                <p>Read-only preview. Connect Deriv to load your balance, signals, and trades.</p>
              </div>
            </div>
            <Link href="/login" className="button primary">
              <ExternalLink size={15} /> Connect Deriv
            </Link>
          </div>
        )}
        {m.error && (
          <div className="action-error">
            <output>{m.error}</output>
            <button className="sync" onClick={m.clearError}>
              Dismiss
            </button>
          </div>
        )}
        {idx === 0 ? (
          <Overview m={m} base={base} />
        ) : idx === 1 ? (
          <Chart m={m} />
        ) : idx === 2 ? (
          <Trade m={m} />
        ) : idx === 3 ? (
          <Auto m={m} base={base} />
        ) : idx === 4 ? (
          <Strategies m={m} />
        ) : idx === 5 ? (
          <Risk m={m} />
        ) : idx === 6 ? (
          <TargetPage m={m} />
        ) : idx === 7 ? (
          <Trades m={m} />
        ) : idx === 8 ? (
          <Trades m={m} settled />
        ) : idx === 9 ? (
          <CopyPage m={m} />
        ) : idx === 10 ? (
          <Account m={m} />
        ) : (
          <SettingsPage m={m} />
        )}
        <footer>
          <span>
            <Activity size={14} /> Deriv Scalper Pro
            <span className="footer-divider" /> Trading involves risk.
          </span>
          <span>
            <Radio size={13} /> {preview ? "Read-only preview" : "Live Deriv session"}
          </span>
        </footer>
      </main>
    </div>
  );
}
function Action({
  m,
  label,
  op,
  cls = "",
  icon: Icon,
  id,
  direction,
}: {
  m: Model;
  label: string;
  op: "start" | "stop" | "pause" | "resume" | "buy" | "sell" | "auto";
  cls?: string;
  icon?: LucideIcon;
  id?: string;
  direction?: "CALL" | "PUT";
}) {
  const active = Boolean(m.account?.runId);
  const enabled =
    op === "stop" || op === "pause" || op === "resume"
      ? m.canControl && active
      : op === "sell"
        ? m.canSell && Boolean(id)
        : m.canBuy && Boolean(m.symbol) && (op !== "auto" || (m.canRun && Boolean(m.strategy)));
  const busy = m.pending === (direction ? `${op}-${direction}` : op);
  return (
    <button
      title={!enabled ? m.blockReason || "Required live data is missing." : undefined}
      className={`button ${cls || "secondary"}`}
      disabled={!enabled || Boolean(m.pending)}
      onClick={() =>
        m.act(op, {
          symbol: m.symbol,
          stake: m.stake,
          kind: direction ?? m.kind,
          duration: m.duration,
          tradeMode: m.tradeMode,
          contractId: id,
          target: m.target,
          max: m.max,
          risk: m.risk,
          strategy: m.strategy,
        })
      }
    >
      {Icon && <Icon size={15} />} {busy ? `${label}…` : label}
    </button>
  );
}
function SignalGrid({ m }: { m: Model }) {
  return (
    <div className="signal-grid">
      {analyzers.map(([name, tag, Icon], i) => (
        <div className="signal" key={name}>
          <div>
            <span className="icon-box purple">
              <Icon size={16} />
            </span>
            <Badge color={m.signals[i] ? "purple" : "gold"} dot>
              {m.signals[i]?.label ?? "Waiting"}
            </Badge>
          </div>
          <strong>{name}</strong>
          <small>{m.signals[i]?.detail ?? tag}</small>
        </div>
      ))}
    </div>
  );
}
function TargetCard({ m, base }: { m: Model; base?: string }) {
  const pnl = m.account?.realizedPnl;
  const percent =
    pnl == null ? "—" : `${Math.min(100, Math.max(0, (pnl / m.target) * 100)).toFixed(1)}%`;
  return (
    <Panel
      title="Profit target"
      icon={Target}
      cls="target-panel"
      extra={<Badge color="mint">SESSION</Badge>}
    >
      <div className="panel-body">
        <span className="eyebrow">REALIZED PROFIT</span>
        <div className="target-amount">
          {money(pnl, m.account?.currency)} <small>/ {money(m.target, m.account?.currency)}</small>
        </div>
        <progress
          className="progress"
          aria-label="Profit target progress"
          max={100}
          value={pnl == null ? undefined : Math.min(100, Math.max(0, (pnl / m.target) * 100))}
        />
        <div className="progress-label">
          <span>Target progress</span>
          <span>{percent}</span>
        </div>
        <div className="tracker">
          <div>
            <Clock3 size={14} /> 2-DAY TRACKER
          </div>
          <div>
            <span>
              Day 1 <b>—</b>
            </span>
            <span>
              Day 2 <b>—</b>
            </span>
          </div>
        </div>
        {base && (
          <Link href={`${base}/target`} className="text-link">
            Manage target <ArrowRight size={15} />
          </Link>
        )}
      </div>
    </Panel>
  );
}
function Overview({ m, base }: { m: Model; base: string }) {
  return (
    <>
      <div className="metrics">
        <Metric
          icon={Wallet}
          label="Demo balance"
          value={money(
            m.accounts.find((a) => a.mode === "demo")?.balance,
            m.accounts.find((a) => a.mode === "demo")?.currency,
          )}
          detail="Virtual funds"
        />
        <Metric
          icon={Wallet}
          label="Real balance"
          value={money(
            m.accounts.find((a) => a.mode === "real")?.balance,
            m.accounts.find((a) => a.mode === "real")?.currency,
          )}
          detail="Real funds"
          color="blue"
        />
        <Metric
          icon={Layers3}
          label="Open trades"
          value={m.account?.open?.length ?? "—"}
          detail="Active contracts"
          color="purple"
        />
        <Metric
          icon={Gauge}
          label="Win rate"
          value={m.account?.winRate == null ? "—" : `${m.account.winRate.toFixed(1)}%`}
          detail={m.account?.today == null ? "Trades today: —" : `Trades today: ${m.account.today}`}
          color="gold"
        />
      </div>
      <div className="layout-grid">
        <Panel
          title="Combined AI signal"
          icon={Sparkles}
          cls="ai-panel"
          extra={
            <Badge color="purple">
              <Sparkles size={12} /> AI ANALYSIS
            </Badge>
          }
        >
          <div className="panel-body">
            <div className="signal-banner">
              <div className="radar">
                <Crosshair size={25} />
              </div>
              <div>
                <small className="eyebrow">MARKET CONSENSUS</small>
                <strong>{m.consensus ?? waiting}</strong>
                <p>
                  {m.consensus
                    ? "Based on the latest Deriv ticks. Not a trade recommendation."
                    : "Live market data is required before a signal can be generated."}
                </p>
              </div>
            </div>
            <SignalGrid m={m} />
          </div>
        </Panel>
        <TargetCard m={m} base={base} />
      </div>
      <div className="layout-grid">
        <Panel
          title="Recent activity"
          icon={History}
          extra={
            <Link className="text-link" href={`${base}/history`}>
              View history <ArrowUpRight size={14} />
            </Link>
          }
        >
          <TradeTable m={m} settled brief />
        </Panel>
        <Panel
          title="Quick controls"
          icon={Zap}
          extra={
            <Badge color={m.account?.runId ? "green" : "gray"} dot>
              {m.account?.runId ? "Active" : "Inactive"}
            </Badge>
          }
        >
          <div className="panel-body">
            <Readings
              rows={[
                ["Lot Size / Stake", money(m.stake, m.account?.currency)],
                ["Execution mode", m.tradeMode],
              ]}
            />
            <div className="button-row">
              <Action m={m} label="Start" op="start" cls="primary" icon={Play} />
              <Action m={m} label="Stop" op="stop" icon={Square} />
            </div>
            <p className="hint">
              {m.blockReason || "Review execution settings before placing a trade."}
            </p>
          </div>
        </Panel>
      </div>
    </>
  );
}
function SymbolField({ m }: { m: Model }) {
  return (
    <Field label="Market symbol">
      <select
        value={m.symbol}
        disabled={!m.symbols.length || Boolean(m.account?.runId)}
        onChange={(e) => m.setSymbol(e.target.value)}
      >
        <option value="">{waiting}</option>
        {m.symbols.map((s) => (
          <option value={s.code} key={s.code} disabled={!s.open}>
            {s.name} · {s.code}
            {!s.open ? " (closed)" : ""}
          </option>
        ))}
      </select>
    </Field>
  );
}
function Chart({ m }: { m: Model }) {
  return (
    <>
      <Panel
        title="Market chart"
        icon={ChartCandlestick}
        extra={
          <Badge dot color={m.ticks.length ? "green" : "gray"}>
            {m.ticks.length ? "Live" : "No live feed"}
          </Badge>
        }
      >
        <div className="panel-body">
          <SymbolField m={m} />
          <div className="market-grid">
            {m.ticks.length > 1 ? (
              <svg
                viewBox="0 0 900 240"
                className="live-ticks"
                aria-labelledby="tick-chart-title"
                preserveAspectRatio="none"
              >
                <title id="tick-chart-title">Latest live Deriv ticks</title>
                <polyline fill="none" stroke="#42e9ba" strokeWidth="2" points={m.plot} />
              </svg>
            ) : (
              <DataEmpty
                icon={ChartCandlestick}
                detail="A live tick series will appear here once a feed is available."
              />
            )}
          </div>
        </div>
      </Panel>
      <Panel title="Signal analysis" icon={Sparkles} cls="space-top">
        <div className="panel-body">
          <SignalGrid m={m} />
        </div>
      </Panel>
    </>
  );
}
function StakeFields({ m }: { m: Model }) {
  return (
    <>
      <Field label="Lot Size / Stake">
        <input
          aria-label="Lot Size / Stake"
          type="number"
          min=".1"
          step=".05"
          value={Number.isFinite(m.stake) ? m.stake : ""}
          onChange={(e) => m.setStake(Number(e.target.value))}
        />
      </Field>
      <div className="chips" aria-label="Stake presets">
        {[0.1, 0.25, 0.5, 1, 2, 5, 10].map((n) => (
          <button
            key={n}
            className={`chip ${m.stake === n ? "selected" : ""}`}
            onClick={() => m.setStake(n)}
          >
            {n.toFixed(2)}
          </button>
        ))}
      </div>
    </>
  );
}
function Trade({ m }: { m: Model }) {
  const p = m.proposal;
  return (
    <div className="layout-grid trade-grid">
      <Panel title="Order ticket" icon={Zap} extra={<Badge color="mint">MANUAL</Badge>}>
        <div className="panel-body">
          <SymbolField m={m} />
          <div className="field">
            <span>Execution mode</span>
            <div className="segmented">
              {["Normal", "Scalping", "Boom / Crash"].map((v) => (
                <button
                  key={v}
                  onClick={() => m.setTradeMode(v)}
                  className={m.tradeMode === v ? "selected" : ""}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <StakeFields m={m} />
          <div className="field-grid">
            <Field label="Duration (seconds)">
              <input
                aria-label="Duration (seconds)"
                type="number"
                min="1"
                max="86400"
                value={m.duration}
                onChange={(e) => m.setDuration(Number(e.target.value))}
              />
            </Field>
            <Field label="Direction">
              <select value={m.kind} onChange={(e) => m.setKind(e.target.value as Model["kind"])}>
                <option value="CALL">Up</option>
                <option value="PUT">Down</option>
              </select>
            </Field>
          </div>
          <Notice>
            {m.blockReason || "Deriv contract terms determine whether early exits are available."}
          </Notice>
          <div className="button-row">
            <button
              className="button secondary"
              disabled={!m.canQuote || !m.symbol || !!m.pending}
              onClick={() =>
                m.quote({ symbol: m.symbol, stake: m.stake, duration: m.duration, kind: m.kind })
              }
            >
              <RefreshCw size={15} /> {m.pending === "quote" ? "Requesting…" : "Get proposal"}
            </button>
            <Action
              m={m}
              op="buy"
              label="Buy Up"
              direction="CALL"
              cls="primary"
              icon={TrendingUp}
            />
            <Action m={m} op="buy" label="Buy Down" direction="PUT" icon={ArrowDownLeft} />
            <Action m={m} op="stop" label="Stop" icon={Square} />
          </div>
        </div>
      </Panel>
      <div className="stack">
        <Panel
          title="Live proposal"
          icon={Radio}
          extra={
            <Badge dot color={p ? "green" : "gold"}>
              {p ? "Received" : "Waiting"}
            </Badge>
          }
        >
          <div className="panel-body">
            <Readings
              rows={[
                ["Ask price", money(p?.ask, m.account?.currency)],
                ["Payout", money(p?.payout, m.account?.currency)],
                ["Spot", p?.spot ?? "—"],
                ["Expiry", p?.expiry ? new Date(p.expiry * 1000).toLocaleString() : "—"],
              ]}
            />
            <p className="hint">
              {p?.description ?? "Waiting for data... Request a proposal once Deriv is connected."}
            </p>
          </div>
        </Panel>
        <Panel title="Open position" icon={Layers3}>
          <TradeTable m={m} brief />
        </Panel>
      </div>
    </div>
  );
}
function StrategyField({ m }: { m: Model }) {
  return (
    <Field label="Strategy">
      <select
        value={m.strategy}
        disabled={!m.strategies.length}
        onChange={(e) => m.setStrategy(e.target.value)}
      >
        <option value="">{waiting}</option>
        {m.strategies.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
function Auto({ m, base }: { m: Model; base: string }) {
  return (
    <div className="layout-grid trade-grid">
      <Panel
        title="Automation setup"
        icon={Bot}
        extra={
          <Badge dot color={m.account?.runId ? "green" : "gray"}>
            {m.account?.runStatus ?? "OFF"}
          </Badge>
        }
      >
        <div className="panel-body">
          <div className="feature-intro">
            <span className="icon-box purple">
              <Bot size={22} />
            </span>
            <div>
              <strong>Background execution</strong>
              <p>Runs only when an authenticated Railway worker accepts the job.</p>
            </div>
          </div>
          <StrategyField m={m} />
          <SymbolField m={m} />
          <div className="field-grid">
            <Field label="Stake">
              <input
                aria-label="Stake"
                type="number"
                min=".1"
                step=".05"
                value={m.stake}
                onChange={(e) => m.setStake(Number(e.target.value))}
              />
            </Field>
            <Field label="Max trades per session">
              <input
                aria-label="Max trades per session"
                type="number"
                min="3"
                max="20"
                value={m.max}
                onChange={(e) => m.setMax(Number(e.target.value))}
                onBlur={() => m.setMax(Math.max(3, Math.min(20, Math.trunc(m.max))))}
              />
            </Field>
          </div>
          <Notice>
            {m.canRun
              ? "Verify that your strategy and risk settings are supported before starting."
              : "Automation is disabled until the trading service is connected and ready."}
          </Notice>
          <div className="button-row">
            <Action m={m} op="auto" label="Start auto trade" cls="primary" icon={Play} />
            <Action m={m} op="pause" label="Pause" />
            <Action m={m} op="resume" label="Resume" />
            <Action m={m} op="stop" label="Stop" icon={Square} />
          </div>
        </div>
      </Panel>
      <div className="stack">
        <Panel title="Run status" icon={Activity}>
          <div className="panel-body">
            <Readings
              rows={[
                ["Run ID", m.account?.runId],
                ["State", m.account?.runStatus ?? "Off"],
                ["Account mode", m.mode.toUpperCase()],
                ["Trades executed", m.account?.today],
              ]}
            />
            <p className="hint">
              {m.account?.runId
                ? "Showing the active run."
                : "Waiting for data... No active run is available."}
            </p>
          </div>
        </Panel>
        <Panel title="Execution safeguards" icon={Shield}>
          <div className="panel-body">
            <Readings
              rows={[
                ["Max open contracts", 3],
                ["Session trade limit", m.max],
                ["Profit target", money(m.target, m.account?.currency)],
              ]}
            />
            <Link href={`${base}/risk`} className="text-link">
              Review risk settings <ArrowRight size={14} />
            </Link>
          </div>
        </Panel>
      </div>
    </div>
  );
}
function Strategies({ m }: { m: Model }) {
  return (
    <Panel title="Strategy library" icon={Layers3} extra={<Badge>DERIV</Badge>}>
      {m.strategies.length ? (
        <div className="panel-body">
          {m.strategies.map((s) => (
            <div className="strategy-row" key={s.id}>
              <div>
                <strong>{s.name}</strong>
                <small>{s.description ?? s.id}</small>
              </div>
              <button className="button secondary" onClick={() => m.setStrategy(s.id)}>
                {m.strategy === s.id ? "Selected" : "Select"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <DataEmpty icon={Layers3} detail="Strategies are shown only when returned by Deriv." />
      )}
    </Panel>
  );
}
function Risk({ m }: { m: Model }) {
  const [saved, setSaved] = useState(false);
  return (
    <div className="layout-grid trade-grid">
      <Panel title="Stake and exposure" icon={Shield}>
        <div className="panel-body">
          <StakeFields m={m} />
          <div className="field-grid">
            <Field label="Risk per trade (%)">
              <input
                aria-label="Risk per trade (%)"
                type="number"
                min=".5"
                max="2"
                step=".1"
                value={m.risk}
                onChange={(e) => {
                  m.setRisk(Number(e.target.value));
                  setSaved(false);
                }}
              />
            </Field>
            <Field label="Max trades per session">
              <input
                aria-label="Max trades per session"
                type="number"
                min="3"
                max="20"
                value={m.max}
                onChange={(e) => {
                  m.setMax(Number(e.target.value));
                  setSaved(false);
                }}
              />
            </Field>
          </div>
          <Notice>
            Preview preferences are saved on this device. Execution limits must also be accepted by
            the trading service.
          </Notice>
          <button
            className="button primary"
            onClick={() => {
              m.setRisk(Math.min(2, Math.max(0.5, m.risk)));
              m.setMax(Math.min(20, Math.max(3, Math.trunc(m.max))));
              setSaved(true);
            }}
          >
            {saved ? "Preferences saved" : "Save preferences"}
          </button>
        </div>
      </Panel>
      <Panel title="Risk snapshot" icon={Gauge}>
        <div className="panel-body">
          <Readings
            rows={[
              ["Balance", money(m.account?.balance, m.account?.currency)],
              [
                "Suggested stake",
                m.account?.balance == null
                  ? "—"
                  : money((m.account.balance * m.risk) / 100, m.account.currency),
              ],
              ["Daily realized P/L", money(m.account?.realizedPnl, m.account?.currency)],
              ["Trades today", m.account?.today],
              ["Maximum open trades", 3],
            ]}
          />
        </div>
      </Panel>
    </div>
  );
}
function TargetPage({ m }: { m: Model }) {
  const [value, setValue] = useState(m.target);
  const [saved, setSaved] = useState(false);
  return (
    <div className="layout-grid trade-grid">
      <Panel title="Target settings" icon={Target}>
        <form
          className="panel-body"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number.isFinite(value) && value > 0) {
              m.setTarget(value);
              setSaved(true);
            }
          }}
        >
          <Field label="Session profit target">
            <input
              aria-label="Session profit target"
              type="number"
              min="1"
              step=".01"
              value={value}
              onChange={(e) => {
                setValue(Number(e.target.value));
                setSaved(false);
              }}
              required
            />
          </Field>
          <Notice>The target is a limit, not a forecast or guarantee of profit.</Notice>
          <button className="button primary" type="submit">
            {saved ? "Target saved on this device" : "Save target"}
          </button>
        </form>
      </Panel>
      <TargetCard m={m} />
    </div>
  );
}
function TradeTable({
  m,
  settled = false,
  brief = false,
}: {
  m: Model;
  settled?: boolean;
  brief?: boolean;
}) {
  const data = settled ? m.account?.history : m.account?.open;
  return (
    <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>CONTRACT</th>
              <th>MARKET</th>
              <th>STAKE</th>
              <th>{settled ? "P/L" : "STATUS"}</th>
              {!settled && <th>ACTION</th>}
            </tr>
          </thead>
          {!!data?.length && (
            <tbody>
              {data.slice(0, brief ? 5 : 100).map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.symbol || "—"}</td>
                  <td>{money(r.stake, m.account?.currency)}</td>
                  <td>{settled ? money(r.profit, m.account?.currency) : "Open"}</td>
                  {!settled && (
                    <td>
                      <Action m={m} op="sell" label="Close" id={r.id} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      {!data?.length && (
        <DataEmpty
          icon={settled ? History : Layers3}
          title={data ? (settled ? "No settled trades" : "No open trades") : waiting}
          detail={
            data
              ? "Verified Deriv contracts will be listed here."
              : settled
                ? "Settled trades will appear after your account is connected."
                : "Open contracts will appear after your account is connected."
          }
        />
      )}
    </>
  );
}
function Trades({ m, settled = false }: { m: Model; settled?: boolean }) {
  return (
    <Panel
      title={settled ? "Trade history" : "Open contracts"}
      icon={settled ? History : List}
      extra={<Badge>{m.mode.toUpperCase()}</Badge>}
    >
      <TradeTable m={m} settled={settled} />
    </Panel>
  );
}
function CopyPage({ m }: { m: Model }) {
  return (
    <div className="layout-grid trade-grid">
      <Panel title="Copy execution" icon={Copy} extra={<Badge>OFF</Badge>}>
        <div className="panel-body">
          <div className="feature-intro">
            <span className="icon-box blue">
              <Copy size={20} />
            </span>
            <div>
              <strong>Linked accounts</strong>
              <p>Copy execution requires verified accounts in the same account mode.</p>
            </div>
          </div>
          <Notice>
            Copy trading is not enabled on this deployment. Account tokens should never be entered
            into this dashboard.
          </Notice>
        </div>
      </Panel>
      <Panel title="Copy activity" icon={History}>
        <DataEmpty
          icon={Copy}
          detail={`${m.mode.toUpperCase()} copy activity will appear after the service is enabled.`}
        />
      </Panel>
    </div>
  );
}
function Account({ m }: { m: Model }) {
  return (
    <>
      <div className="metrics two">
        {(["demo", "real"] as const).map((mode) => {
          const a = m.accounts.find((x) => x.mode === mode);
          return (
            <Metric
              key={mode}
              icon={Wallet}
              label={`${mode} balance`}
              value={money(a?.balance, a?.currency)}
              detail={a?.id ?? (mode === "demo" ? "Virtual money account" : "Real money account")}
              color={mode === "demo" ? "mint" : "blue"}
            />
          );
        })}
      </div>
      <div className="layout-grid trade-grid">
        <Panel title="Account mode" icon={UserRound}>
          <div className="panel-body">
            <div className="button-row">
              <button
                className={`button ${m.mode === "demo" ? "primary" : "secondary"}`}
                disabled={!m.signedIn}
                onClick={() => m.switchMode("demo")}
              >
                Demo · Virtual money
              </button>
              <button
                className={`button ${m.mode === "real" ? "danger" : "secondary"}`}
                disabled={!m.signedIn || !m.accounts.some((a) => a.mode === "real")}
                onClick={() => {
                  if (
                    window.confirm(
                      "Switch to the real-money account? Orders remain locked unless real execution is enabled.",
                    )
                  )
                    m.switchMode("real");
                }}
              >
                Real · Real money
              </button>
            </div>
            <Readings
              rows={[
                ["Account ID", m.account?.id],
                ["Currency", m.account?.currency],
                ["Mode", m.mode.toUpperCase()],
              ]}
            />
          </div>
        </Panel>
        <Panel title="Connection status" icon={Wifi}>
          <div className="panel-body">
            <Readings
              rows={[
                ["OAuth", m.signedIn ? "Connected" : "Not connected"],
                ["Deriv", m.health?.deriv],
                ["Railway", m.health?.railway],
                [
                  "Last health check",
                  m.health?.checked ? new Date(m.health.checked).toLocaleTimeString() : "—",
                ],
              ]}
            />
            <button className="button secondary" onClick={m.refresh}>
              <RefreshCw size={15} /> Refresh status
            </button>
          </div>
        </Panel>
      </div>
    </>
  );
}
function SettingsPage({ m }: { m: Model }) {
  const [sound, ss] = useState(localStorage.getItem("d-sound") === "on");
  const [loc, nav] = useLocation();
  return (
    <div className="layout-grid trade-grid">
      <Panel title="Preferences" icon={Settings}>
        <div className="panel-body">
          <Readings
            rows={[
              ["Default account mode", "Demo"],
              ["Operating currency", m.account?.currency],
              ["Default trade limit", m.max],
              ["Current route", loc],
            ]}
          />
          <label className="toggle">
            <input
              type="checkbox"
              aria-label="Sound preference"
              checked={sound}
              onChange={(e) => {
                ss(e.target.checked);
                localStorage.setItem("d-sound", e.target.checked ? "on" : "off");
              }}
            />{" "}
            Sound preference
          </label>
        </div>
      </Panel>
      <Panel title="Session safety" icon={Shield}>
        <div className="panel-body">
          <Notice>Stopping a run prevents new orders; it does not close existing contracts.</Notice>
          <div className="button-row">
            <Action m={m} label="Stop all trading" op="stop" cls="danger" icon={Power} />
            <button
              className="button secondary"
              disabled={!m.signedIn}
              onClick={async () => {
                if (await m.logout()) nav("/login", { replace: true });
              }}
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
