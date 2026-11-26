import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";
import type { Mode, QuoteInput, Proposal } from "../../api/deriv/provider";

type Command = "start" | "stop" | "pause" | "resume" | "buy" | "sell" | "auto";
type ActionInput = QuoteInput & {
  tradeMode: string;
  contractId?: string;
  target: number;
  max: number;
  risk: number;
  strategy: string;
};
const errors: Record<string, string> = {
  configuration: "Deriv sign-in is not configured on this deployment.",
  callback: "Deriv sign-in could not be verified. Please start again.",
  state: "The sign-in session expired or did not match. Please start again.",
  exchange:
    "Deriv authorization could not be completed. Verify the OAuth app settings and try again.",
};
const message = (e: unknown) => (e instanceof Error ? e.message : "The request did not complete.");
const EMPTY_TICKS: { price: number; epoch: number }[] = [];
const mean = (nums: number[]) => nums.reduce((a, b) => a + b, 0) / nums.length;
export function useTerminal(preview: boolean, symbol = "") {
  const cache = useQueryClient();
  const [mode, setMode] = useState<Mode>("demo");
  const [strategy, setStrategy] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState(false);
  const h = useQuery(
    orpc.terminal.health.queryOptions({
      refetchInterval: (q) => (q.state.data?.railway === "Offline" ? 10000 : 30000),
      retry: false,
      staleTime: 12000,
    }),
  );
  const user = useQuery(
    orpc.terminal.session.queryOptions({
      enabled: !preview,
      retry: false,
      staleTime: 20000,
      refetchInterval: 60000,
    }),
  );
  const signedIn = !preview && Boolean(user.data?.authenticated);
  const list = useQuery(
    orpc.terminal.accounts.queryOptions({
      enabled: signedIn,
      refetchInterval: 30000,
      retry: false,
    }),
  );
  const current = useQuery(
    orpc.terminal.status.queryOptions({
      input: { mode },
      enabled: signedIn && Boolean(list.data?.some((x) => x.mode === mode)),
      refetchInterval: 20000,
      retry: false,
    }),
  );
  const market = useQuery(
    orpc.terminal.markets.queryOptions({ enabled: signedIn, refetchInterval: 60000, retry: false }),
  );
  const series = useQuery(
    orpc.terminal.ticks.queryOptions({
      input: { symbol },
      enabled: signedIn && !!symbol,
      refetchInterval: 6000,
      retry: false,
    }),
  );
  const trade = useMutation(orpc.terminal.command.mutationOptions());
  const quoteRequest = useMutation(orpc.terminal.proposal.mutationOptions());
  const exit = useMutation(orpc.terminal.logout.mutationOptions());
  useEffect(() => {
    if (!market.data?.strategies.some((s) => s.id === strategy))
      setStrategy(
        market.data?.strategies.find((s) => s.id === "martingale")?.id ||
          market.data?.strategies[0]?.id ||
          "",
      );
  }, [market.data, strategy]);
  const active = current.data;
  const accounts = (list.data ?? []).map((a) =>
    a.id === active?.id ? { ...a, balance: active.balance } : a,
  );
  const serviceOK = h.data?.deriv === "Online" || h.data?.deriv === "Slow";
  const canQuote = signedIn && Boolean(active) && serviceOK;
  const canBuy =
    canQuote &&
    mode === "demo" &&
    Boolean(user.data?.executionReady) &&
    !active?.runId &&
    active?.open != null &&
    active?.active != null;
  const canSell = canQuote && mode === "demo" && Boolean(user.data?.executionReady);
  const canControl = canSell;
  const canRun = canBuy && Boolean(user.data?.nativeAutoEnabled);
  const ticks = series.data ?? EMPTY_TICKS;
  const clearProposal = useCallback(() => setProposal(null), []);
  const { plot, signals, consensus } = useMemo(() => {
    if (ticks.length < 2) return { plot: "", signals: [], consensus: null };
    const v = ticks.map((x) => x.price),
      hi = Math.max(...v),
      lo = Math.min(...v),
      range = hi - lo || 1;
    const plot = v
      .map(
        (p, i) =>
          `${((i / (v.length - 1)) * 900).toFixed(2)},${(222 - ((p - lo) / range) * 204).toFixed(2)}`,
      )
      .join(" ");
    if (v.length < 20) return { plot, signals: [], consensus: null };
    const recent = v.slice(-10),
      prior = v.slice(-20, -10),
      last = v.at(-1)!;
    const previous = v.at(-2)!;
    const steps = v.slice(1).map((n, i) => Math.abs(n - v[i]));
    const delta = mean(recent) - mean(prior);
    const dir = delta > 0 ? "Rising" : delta < 0 ? "Falling" : "Flat";
    const signals = [
      { label: dir, detail: "Latest 10-tick mean versus prior 10." },
      {
        label:
          last > Math.max(...prior)
            ? "Above range"
            : last < Math.min(...prior)
              ? "Below range"
              : "In range",
        detail: "Latest price versus prior tick range.",
      },
      {
        label: last > previous ? "Up tick" : last < previous ? "Down tick" : "Flat",
        detail: "Latest price versus previous tick.",
      },
      {
        label: Math.abs(last - previous) > mean(steps) * 3 ? "Outlier" : "No outlier",
        detail: "Move versus 3× mean absolute step.",
      },
    ];
    return { plot, signals, consensus: `${dir} tick bias` };
  }, [ticks]);
  const issue = new URLSearchParams(location.search).get("issue");
  return {
    health: h.data,
    healthLoading: h.isFetching,
    refresh: () => {
      void h.refetch();
      if (signedIn) {
        void list.refetch();
        if (list.data?.some((a) => a.mode === mode)) void current.refetch();
      }
    },
    signedIn,
    sessionFetching: !preview && user.isPending,
    oauthReady: Boolean(user.data?.oauthReady),
    canBuy,
    canSell,
    canControl,
    canRun,
    canQuote,
    accounts,
    account: active,
    mode,
    switchMode: (m: Mode) => {
      setProposal(null);
      setNotice("");
      setMode(m);
    },
    ticks,
    plot,
    signals,
    consensus,
    symbols: market.data?.symbols ?? [],
    strategies: market.data?.strategies ?? [],
    strategy,
    setStrategy,
    startReady: canBuy,
    starting,
    login: () => {
      if (user.data?.oauthReady) {
        setStarting(true);
        window.location.assign("/api/deriv/oauth/start");
      }
    },
    proposal,
    clearProposal,
    pending,
    error:
      notice || (issue ? errors[issue] : null) || (current.isError ? message(current.error) : null),
    clearError: () => setNotice(""),
    blockReason: !signedIn
      ? "Connect Deriv to enable execution."
      : !serviceOK
        ? "Deriv health has not been verified."
        : mode === "real"
          ? "Real-money execution is locked."
          : !user.data?.executionReady
            ? "The Railway trading backend is not enabled."
            : null,
    quote: async (input: QuoteInput) => {
      if (!canQuote) return;
      setPending("quote");
      setNotice("");
      setProposal(null);
      try {
        const p = await quoteRequest.mutateAsync({ ...input, mode });
        setProposal(p);
      } catch (e) {
        setNotice(message(e));
      } finally {
        setPending("");
      }
    },
    act: async (op: Command, input: ActionInput) => {
      if (
        (op === "start" || op === "buy" || op === "auto" || op === "sell") &&
        !window.confirm(
          op === "sell"
            ? `Request a market close for contract ${input.contractId}?`
            : op === "auto"
              ? `Start an automated DEMO run? Stake: ${input.stake}; daily trade limit: ${input.max}; target: ${input.target}. Each run is capped at three contracts or less, with an account-based loss limit.`
              : `Place a DEMO ${input.kind === "CALL" ? "Up" : "Down"} order with a stake of ${input.stake}?`,
        )
      )
        return;
      setPending(op === "buy" ? `${op}-${input.kind}` : op);
      setNotice("");
      try {
        const result = await trade.mutateAsync({
          ...input,
          tradeMode: input.tradeMode as "Normal" | "Scalping" | "Boom / Crash",
          mode,
          op,
          requestId: crypto.randomUUID(),
        });
        setProposal(null);
        setNotice(result.message);
        void current.refetch();
        void list.refetch();
      } catch (e) {
        setNotice(message(e));
        void current.refetch();
      } finally {
        setPending("");
      }
    },
    logout: async () => {
      try {
        await exit.mutateAsync();
        cache.clear();
        for (const k of ["d-stake", "d-target", "d-risk", "d-max", "d-sound"])
          localStorage.removeItem(k);
        return true;
      } catch (e) {
        setNotice(message(e));
        return false;
      }
    },
  };
}
