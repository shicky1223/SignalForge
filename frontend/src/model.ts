import { useCallback, useEffect, useRef, useState } from "react";

export type PageId =
  | "overview"
  | "data"
  | "strategy"
  | "backtest"
  | "experiments"
  | "paper"
  | "orders"
  | "learn"
  | "report"
  | "gold";
export type Dataset = {
  id: string;
  symbol: string;
  name: string;
  source: string;
  adjustment: string;
  fingerprint: string;
  count: number;
  first: string;
  last: string;
  created_at: string;
};
export type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
export type DataDetail = Dataset & {
  bars: Bar[];
  gaps: [string, string][];
  outliers: number;
  distribution: { label: string; count: number }[];
};
export type Indicator = {
  date: string;
  close: number;
  fast: number | null;
  slow: number | null;
  target: number | null;
  daily_return: number | null;
  volatility: number | null;
  drawdown: number;
};
export type Strategy = Dataset & { points: Indicator[]; version: string };
type SmaParameters = { fast: number; slow: number };
type ZScoreParameters = { lookback: number; entry_z: number; exit_z: number };
export type StrategyId = "sma" | "zscore";
export const strategyNames: Record<StrategyId, string> = {
  sma: "SMA crossover",
  zscore: "Z-score mean reversion",
};
export type Config = {
  dataset_id: string;
  hypothesis: string;
  capital: number;
  commission: number;
  slippage_bps: number;
  start: string | null;
  end: string | null;
} & (
  | ({ strategy?: "sma" } & SmaParameters)
  | ({ strategy: "zscore" } & ZScoreParameters)
);
export function strategySummary(config: Config) {
  return config.strategy === "zscore"
    ? `${config.lookback} sessions · z ≤ −${config.entry_z} / z ≥ ${config.exit_z}`
    : `${config.fast} / ${config.slow} sessions`;
}
export type Point = {
  date: string;
  equity: number;
  benchmark: number;
  drawdown: number;
  cash: number;
  shares: number;
  zscore?: number | null;
};
export type Trade = {
  side: "buy" | "sell";
  quantity: number;
  price: number;
  pnl: number | null;
  signal_date: string;
  order_date: string;
  fill_date: string;
  commission: number;
  slippage_cost: number;
  cash: number;
  shares: number;
  fast?: number;
  slow?: number;
  zscore?: number | null;
  mean?: number;
  stddev?: number;
};
export type Metrics = Record<string, number | null>;
export type Split = {
  name: string;
  start: string;
  end: string;
  metrics: Metrics;
};
export type Experiment = {
  id: string;
  dataset_id: string;
  symbol: string;
  dataset_name: string;
  adjustment: string;
  source: string;
  fingerprint: string;
  created_at: string;
  config: Config;
  note: string;
  strategy_version: string;
  metrics?: Metrics;
  result?: {
    series: Point[];
    trades: Trade[];
    metrics: Metrics;
    splits: Split[];
    sensitivity: ((SmaParameters | ZScoreParameters) & {
      total_return: number;
    })[];
    warnings: string[];
    latest_signal: Pick<Indicator, "date" | "close" | "target">;
    environment: { python: string; strategy: string };
  };
};
export type FullExperiment = Experiment & {
  result: NonNullable<Experiment["result"]>;
};
export type Order = {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  quantity: number;
  reference_price: number;
  status: string;
  rationale: string;
  created_at: string;
  filled_quantity: number;
  target_weight: number | null;
};
export type Fill = {
  id: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  fee: number;
  origin: string;
  occurred_at: string;
  cash_after: number;
};
export type Portfolio = {
  cash: number;
  opening_cash: number;
  equity: number;
  reconciled: boolean;
  realized: number;
  positions: {
    symbol: string;
    quantity: number;
    average_cost: number;
    mark: number;
    mark_date: string;
    mark_source: string;
    value: number;
    unrealized: number;
    weight: number;
  }[];
  orders: Order[];
  fills: Fill[];
  journal: { id: string; note: string; created_at: string }[];
};
export type Quote = { price: string; source: string; observed_at: string };
export type GoldInput = {
  spot: Quote;
  retail: Quote;
  product: string;
  sku: string;
  context: string;
  availability: string;
  fine_weight: string;
  tax: string | null;
  shipping: string | null;
  fees: string | null;
  reward_percent: string;
  reward_cap: string | null;
};
export type GoldEntry = {
  id: string;
  input: GoldInput;
  created_at: string;
  result: {
    spot_value: number;
    upfront: number;
    reward: number;
    effective: number;
    premium_pct: number;
    warnings: string[];
    message: string;
  };
};

export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api" + path, {
    method,
    signal,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const message = Array.isArray(result?.detail)
      ? result.detail
          .map((issue: { loc?: string[]; msg: string }) => {
            const field = issue.loc?.slice(1).join(" ");
            return field ? field + " · " + issue.msg : issue.msg;
          })
          .join(" ")
      : result?.detail;
    throw new Error(message || "Request failed (" + response.status + ").");
  }
  return response.json() as Promise<T>;
}

export function useResource<T>(path: string | null) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
    pending: boolean;
  }>({ path, data: null, error: "", pending: !!path });
  const [version, reload] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setState((old) => ({
      path,
      data: old.path === path ? old.data : null,
      error: "",
      pending: true,
    }));
    api<T>(path, undefined, "GET", controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setState({ path, data, error: "", pending: false });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted)
          setState((old) => ({
            ...old,
            path,
            error: error.message,
            pending: false,
          }));
      });
    return () => controller.abort();
  }, [path, version]);
  return {
    data: path && state.path === path ? state.data : null,
    error: path && state.path === path ? state.error : "",
    loading: !!path && (state.path !== path || state.pending),
    reload: useCallback(() => reload((value) => value + 1), []),
  };
}

export function useCommand() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function run<T>(work: () => Promise<T>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      return await work();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const whole = new Intl.NumberFormat("en-US");
const sessionDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const sessionYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const localDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});
export const money = (value: number | null | undefined) =>
  value == null ? "—" : usd.format(value);
export const compact = (value: number) => compactUsd.format(value);
export const integer = (value: number) => whole.format(value);
export const percent = (value: number | null | undefined, signed = false) =>
  value == null
    ? "—"
    : (signed && value > 0 ? "+" : "") + (value * 100).toFixed(2) + "%";
export const decimal = (value: number | null | undefined) =>
  value == null ? "—" : value.toFixed(2);
export const dateLabel = (value: string) =>
  (value.includes("T") ? localDate : sessionDate).format(new Date(value));
export const sessionRange = (start: string, end: string) => {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return (
    (sameYear ? sessionDate : sessionYear).format(new Date(start)) +
    " – " +
    sessionYear.format(new Date(end))
  );
};
export const sourceLabel = (adjustment: string) =>
  adjustment === "synthetic"
    ? "Synthetic data"
    : adjustment === "raw"
      ? "Raw data"
      : "Adjusted data";
export const trend = (value: number | null | undefined) =>
  value == null || value === 0 ? "" : value > 0 ? "positive" : "negative";
