import { Fragment, useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Download,
  FileText,
  Play,
  RotateCcw,
  Save,
} from "lucide-react";
import {
  api,
  dateLabel,
  decimal,
  integer,
  money,
  percent,
  sourceLabel,
  strategyNames,
  strategySummary,
  useCommand,
  useResource,
  type Config,
  type Dataset,
  type Experiment,
  type FullExperiment,
  type StrategyId,
} from "./model";
import {
  Action,
  Badge,
  Chart,
  Empty,
  Issue,
  Menu,
  Move,
  PageTitle,
  Panel,
  Skeleton,
} from "./ui";
import { DatasetMenu } from "./labs";
import { ExperimentTable, Performance } from "./overview";

type Setup = { fast: number; slow: number; id?: string };
const metricNames = {
  starting_equity: "Starting equity",
  ending_equity: "Ending equity",
  total_return: "Total return",
  cagr: "CAGR",
  daily_volatility: "Daily volatility",
  annual_volatility: "Annual volatility",
  sharpe: "Sharpe ratio",
  sortino: "Sortino ratio",
  max_drawdown: "Max drawdown",
  drawdown_duration: "Drawdown duration",
  calmar: "Calmar ratio",
  hit_rate: "Hit rate",
  average_win: "Average win",
  average_loss: "Average loss",
  profit_factor: "Profit factor",
  exposure: "Exposure",
  turnover: "Turnover",
  trade_count: "Fill count",
  benchmark_return: "Benchmark return",
  active_return: "Active return",
  beta: "Beta",
  alpha: "Alpha",
  costs: "Modeled costs",
};
const moneyMetrics = new Set([
  "starting_equity",
  "ending_equity",
  "average_win",
  "average_loss",
  "costs",
]);
const ratioMetrics = new Set([
  "sharpe",
  "sortino",
  "calmar",
  "profit_factor",
  "beta",
]);
const definitions = [
  [
    "Annualization",
    "252 sessions per year. CAGR uses compounded total return over session count.",
  ],
  [
    "Volatility and Sharpe",
    "Sample standard deviation of daily equity returns. Annualized by √252. Sharpe uses mean daily return divided by daily volatility at a 0% risk-free rate.",
  ],
  [
    "Sortino and Calmar",
    "Sortino annualizes mean daily return divided by the root mean square of negative returns over all observations. Calmar divides CAGR by absolute maximum drawdown.",
  ],
  [
    "Drawdown and duration",
    "Equity divided by the running peak minus one. Duration is the longest streak below that peak in trading sessions.",
  ],
  [
    "Win, loss, hit rate and profit factor",
    "For completed round trips, hit rate is the fraction with positive P&L. Profit factor is total wins divided by the magnitude of total losses.",
  ],
  [
    "Exposure and turnover",
    "Fraction of marked sessions with shares, and gross traded notional divided by mean equity.",
  ],
  [
    "Benchmark, active return, beta and alpha",
    "Buy and hold uses identical dates and entry costs. Active return subtracts benchmark return. Beta is covariance divided by benchmark variance. Alpha is the regression intercept annualized by 252. Both require at least 30 observations.",
  ],
  [
    "Missing values",
    "A dash indicates insufficient observations or a zero denominator. Open positions are marked to close and excluded from closed-trade statistics.",
  ],
];

function RunResults({
  run,
  full = false,
}: {
  run: FullExperiment;
  full?: boolean;
}) {
  const result = run.result;
  const config = run.config;
  const zscore = config.strategy === "zscore";
  return (
    <div className="stack">
      <Performance run={run} />
      {config.strategy === "zscore" && (
        <Panel
          title="Z-score history"
          subtitle="Prior closes set the mean and population standard deviation."
        >
          <Chart
            data={result.series.map((point) => ({
              date: point.date,
              zscore:
                point.zscore == null ? null : Number(point.zscore.toFixed(3)),
              entry: -config.entry_z,
              exit: config.exit_z,
            }))}
            mode="number"
            lines={[
              { key: "zscore", name: "Z-score" },
              { key: "entry", name: "Enter long", dashed: true },
              { key: "exit", name: "Exit to cash", dashed: true },
            ]}
          />
        </Panel>
      )}
      <Panel
        title="Data splits"
        subtitle="Chronological 60 / 20 / 20 · positions carry across boundaries"
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Sessions</th>
                <th>Return</th>
                <th>Buy and hold</th>
                <th>Drawdown</th>
                <th>Fills</th>
              </tr>
            </thead>
            <tbody>
              {result.splits.map((split) => (
                <tr key={split.name}>
                  <td>
                    <b>{split.name}</b>
                  </td>
                  <td>
                    {split.start} – {split.end}
                  </td>
                  <td>
                    <Move value={split.metrics.total_return} />
                  </td>
                  <td>{percent(split.metrics.benchmark_return)}</td>
                  <td>{percent(split.metrics.max_drawdown)}</td>
                  <td>{split.metrics.trade_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel
        title="Training sensitivity"
        subtitle="Each row is evaluated on the training window."
      >
        {result.sensitivity.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{zscore ? "Prior closes" : "Fast SMA"}</th>
                  <th>{zscore ? "Entry threshold (−z)" : "Slow SMA"}</th>
                  {zscore && <th>Exit z</th>}
                  <th>Training return</th>
                </tr>
              </thead>
              <tbody>
                {result.sensitivity.map((row) => (
                  <tr
                    key={
                      "lookback" in row
                        ? row.lookback + "/" + row.entry_z
                        : row.fast + "/" + row.slow
                    }
                  >
                    <td>{"lookback" in row ? row.lookback : row.fast}</td>
                    <td>{"lookback" in row ? row.entry_z : row.slow}</td>
                    {"lookback" in row && <td>{row.exit_z}</td>}
                    <td>
                      <Move value={row.total_return} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Increase the training window to compare parameters.</Empty>
        )}
      </Panel>
      <Panel
        title="Trade inspection"
        subtitle="Signal close → next-session open"
      >
        {result.trades.length ? (
          <div className="table-wrap trade-table">
            <table>
              <thead>
                <tr>
                  <th>Side</th>
                  <th>Signal</th>
                  <th>Order / fill</th>
                  <th>{zscore ? "Z-score" : "Fast / slow"}</th>
                  <th>Quantity</th>
                  <th>Price</th>
                  <th>Costs</th>
                  <th>Cash</th>
                  <th>Realized P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {result.trades.map((trade) => (
                  <tr key={trade.fill_date}>
                    <td>
                      <Badge tone={trade.side === "buy" ? "mint" : ""}>
                        {trade.side}
                      </Badge>
                    </td>
                    <td>{trade.signal_date}</td>
                    <td>{trade.fill_date}</td>
                    <td>
                      {zscore
                        ? decimal(trade.zscore)
                        : decimal(trade.fast) + " / " + decimal(trade.slow)}
                    </td>
                    <td>{trade.quantity}</td>
                    <td>{money(trade.price)}</td>
                    <td>{money(trade.commission + trade.slippage_cost)}</td>
                    <td>{money(trade.cash)}</td>
                    <td>{money(trade.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>The selected period has no fills.</Empty>
        )}
      </Panel>
      {full && (
        <Panel
          title="Performance metrics"
          subtitle="Full run · daily, close-marked equity"
        >
          <div className="metric-table">
            {Object.entries(metricNames).map(([key, name]) => {
              const value = result.metrics[key];
              return (
                <div key={key}>
                  <span>{name}</span>
                  <b>
                    {moneyMetrics.has(key)
                      ? money(value)
                      : ratioMetrics.has(key)
                        ? decimal(value)
                        : key === "trade_count" || key === "drawdown_duration"
                          ? value != null
                            ? integer(value)
                            : "—"
                          : percent(value)}
                  </b>
                </div>
              );
            })}
          </div>
          <details className="panel-pad">
            <summary>Metric definitions</summary>
            <dl className="definitions">
              {definitions.map(([label, description]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{description}</dd>
                </div>
              ))}
            </dl>
          </details>
        </Panel>
      )}
      {result.warnings.map((warning) => (
        <Issue key={warning}>{warning}</Issue>
      ))}
    </div>
  );
}

export function Backtest({
  datasets,
  initial,
  saved,
}: {
  datasets: Dataset[];
  initial?: Setup;
  saved: (run: FullExperiment) => void;
}) {
  const [id, setId] = useState(initial?.id || "");
  const [strategy, setStrategy] = useState<StrategyId>("sma");
  const hypotheses: Record<StrategyId, string> = {
    sma: "An SMA crossover can reduce peak-to-trough drawdown compared with buy and hold.",
    zscore:
      "A sharp decline relative to recent closes can be followed by a rebound after costs.",
  };
  const [hypothesis, setHypothesis] = useState(hypotheses.sma);
  const [result, setResult] = useState<FullExperiment | null>(null);
  const command = useCommand();
  const dataId = id || datasets[0]?.id;
  const dataset = datasets.find((row) => row.id === dataId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const execution = {
      dataset_id: dataId,
      hypothesis: String(form.get("hypothesis")),
      capital: Number(form.get("capital")),
      commission: Number(form.get("commission")),
      slippage_bps: Number(form.get("slippage")),
      start: String(form.get("start")) || null,
      end: String(form.get("end")) || null,
    };
    const config: Config =
      strategy === "zscore"
        ? {
            ...execution,
            strategy,
            lookback: Number(form.get("lookback")),
            entry_z: Number(form.get("entry_z")),
            exit_z: Number(form.get("exit_z")),
          }
        : {
            ...execution,
            strategy,
            fast: Number(form.get("fast")),
            slow: Number(form.get("slow")),
          };
    const run = await command.run(() =>
      api<FullExperiment>("/experiments", config),
    );
    if (run) {
      setResult(run);
      saved(run);
    }
  }
  return (
    <>
      <PageTitle
        label="RESEARCH"
        title="Backtest workspace"
        description="Test a hypothesis with explicit data, execution, and cost assumptions."
      />
      <div className="workbench-grid reversed">
        <Panel
          title="Experiment settings"
          subtitle={strategyNames[strategy]}
          aside={dataset && <Badge>{sourceLabel(dataset.adjustment)}</Badge>}
        >
          <form className="form-body" onSubmit={submit}>
            <label>
              Strategy
              <select
                value={strategy}
                onChange={(event) => {
                  const selected = event.target.value as StrategyId;
                  if (hypothesis === hypotheses[strategy])
                    setHypothesis(hypotheses[selected]);
                  setStrategy(selected);
                }}
              >
                <option value="sma">{strategyNames.sma}</option>
                <option value="zscore">{strategyNames.zscore}</option>
              </select>
            </label>
            <label>
              Dataset
              <DatasetMenu rows={datasets} value={dataId} change={setId} />
            </label>
            <label>
              Hypothesis
              <textarea
                name="hypothesis"
                required
                maxLength={2000}
                value={hypothesis}
                onChange={(event) => setHypothesis(event.target.value)}
              />
            </label>
            <div className="fields">
              {strategy === "zscore" ? (
                <Fragment key="zscore">
                  <label>
                    Prior closes
                    <input
                      name="lookback"
                      type="number"
                      required
                      min={2}
                      max={500}
                      defaultValue={20}
                    />
                  </label>
                  <label>
                    Entry threshold (−z)
                    <input
                      name="entry_z"
                      type="number"
                      required
                      min={0.25}
                      max={10}
                      step="0.01"
                      defaultValue={2}
                    />
                  </label>
                  <label>
                    Exit z-score
                    <input
                      name="exit_z"
                      type="number"
                      required
                      min={-5}
                      max={5}
                      step="0.01"
                      defaultValue={0}
                    />
                  </label>
                </Fragment>
              ) : (
                <Fragment key="sma">
                  <label>
                    Fast SMA
                    <input
                      type="number"
                      name="fast"
                      required
                      min={2}
                      max={250}
                      defaultValue={initial?.fast || 12}
                    />
                  </label>
                  <label>
                    Slow SMA
                    <input
                      type="number"
                      name="slow"
                      required
                      min={3}
                      max={500}
                      defaultValue={initial?.slow || 38}
                    />
                  </label>
                </Fragment>
              )}
              <label>
                Start date
                <input
                  type="date"
                  name="start"
                  min={dataset?.first}
                  max={dataset?.last}
                />
              </label>
              <label>
                End date
                <input
                  type="date"
                  name="end"
                  min={dataset?.first}
                  max={dataset?.last}
                />
              </label>
              <label>
                Capital (USD)
                <input
                  type="number"
                  name="capital"
                  required
                  min={100}
                  max={100000000}
                  defaultValue={100000}
                  step="0.01"
                />
              </label>
              <label>
                Commission (USD)
                <input
                  type="number"
                  name="commission"
                  required
                  min={0}
                  max={500}
                  defaultValue={1}
                  step="0.01"
                />
              </label>
              <label>
                Slippage (bps)
                <input
                  type="number"
                  name="slippage"
                  required
                  min={0}
                  max={500}
                  defaultValue={5}
                  step="0.01"
                />
              </label>
            </div>
            <div className="inline-info">
              <b>Next-open execution</b>
              <span>Buy-and-hold benchmark · long or cash · whole shares</span>
            </div>
            <Issue>{command.error}</Issue>
            <Action
              busy={command.busy}
              working="Running backtest…"
              type="submit"
              disabled={!dataset}
            >
              <Play size={15} /> Run and save
            </Action>
          </form>
        </Panel>
        {command.busy ? (
          <Skeleton size="tall" />
        ) : result ? (
          <RunResults run={result} full />
        ) : (
          <Panel title="Results">
            <Empty>
              <FileText size={27} />
              <strong>Run an experiment</strong>
              <span>
                Equity, data splits, sensitivity, and trades will appear here.
              </span>
            </Empty>
          </Panel>
        )}
      </div>
    </>
  );
}

export function Registry({
  rows,
  id,
  select,
  report,
  reload,
}: {
  rows: Experiment[];
  id?: string;
  select: (id?: string) => void;
  report: (id: string) => void;
  reload: () => void;
}) {
  const run = useResource<FullExperiment>(id ? "/experiments/" + id : null);
  const command = useCommand();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (run.data) setNote(run.data.note);
    setMessage("");
  }, [run.data]);
  const current = run.data;
  return (
    <>
      <PageTitle
        label="RESEARCH"
        title="Experiment registry"
        description="Reproduce results, record conclusions, and export research reports."
      >
        {id && (
          <button className="button subtle" onClick={() => select()}>
            All experiments
          </button>
        )}
        {id && (
          <button className="button primary" onClick={() => report(id)}>
            <FileText size={16} /> Research report
          </button>
        )}
      </PageTitle>
      <Issue>{run.error}</Issue>
      {id ? (
        run.loading && !current ? (
          <Skeleton size="tall" />
        ) : (
          current && (
            <div className="workbench-grid">
              <RunResults run={current} full />
              <div className="stack">
                <Panel
                  title={
                    current.symbol +
                    " · " +
                    strategyNames[current.config.strategy ?? "sma"]
                  }
                  subtitle={dateLabel(current.created_at)}
                  aside={<Badge>{sourceLabel(current.adjustment)}</Badge>}
                >
                  <div className="panel-pad stack">
                    <p className="muted">{current.config.hypothesis}</p>
                    <div className="mini-metrics">
                      <div>
                        <span>Parameters</span>
                        <b>{strategySummary(current.config)}</b>
                      </div>
                      <div>
                        <span>Version</span>
                        <b>{current.strategy_version}</b>
                      </div>
                      <div>
                        <span>Slippage</span>
                        <b>{current.config.slippage_bps} bps</b>
                      </div>
                      <div>
                        <span>Commission</span>
                        <b>{money(current.config.commission)}</b>
                      </div>
                    </div>
                    <code className="fingerprint">{current.fingerprint}</code>
                    <Action
                      busy={command.busy}
                      working="Re-running…"
                      className="button subtle"
                      onClick={() =>
                        void command.run(async () => {
                          const rerun = await api<FullExperiment>(
                            "/experiments",
                            current.config,
                          );
                          reload();
                          select(rerun.id);
                        })
                      }
                    >
                      <RotateCcw size={15} /> Re-run experiment
                    </Action>
                  </div>
                </Panel>
                <Panel title="Research conclusion">
                  <form
                    className="form-body"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setMessage("");
                      void command.run(async () => {
                        await api(
                          "/experiments/" + current.id + "/note",
                          { note },
                          "PUT",
                        );
                        setMessage("Conclusion saved.");
                      });
                    }}
                  >
                    <label>
                      Notes
                      <textarea
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        maxLength={10000}
                        placeholder="What did the test show? What could invalidate it?"
                      />
                    </label>
                    <Issue>{command.error}</Issue>
                    <Action
                      busy={command.busy}
                      type="submit"
                      className="button subtle"
                    >
                      <Save size={15} /> Save conclusion
                    </Action>
                    <span className="positive small" role="status">
                      {message}
                    </span>
                  </form>
                </Panel>
              </div>
            </div>
          )
        )
      ) : (
        <Panel
          title="Saved experiments"
          subtitle="Includes the seeded offline experiment."
        >
          <ExperimentTable
            rows={rows}
            navigate={(_page, experiment) => select(experiment)}
          />
        </Panel>
      )}
    </>
  );
}

export function Report({
  rows,
  id,
  select,
}: {
  rows: Experiment[];
  id?: string;
  select: (id: string) => void;
}) {
  const chosen = id || rows[0]?.id;
  const report = useResource<{ markdown: string }>(
    chosen ? "/experiments/" + chosen + "/report" : null,
  );
  const run = rows.find((row) => row.id === chosen);
  return (
    <>
      <PageTitle
        label="RESEARCH"
        title="Research report"
        description="A Markdown record of the hypothesis, methodology, diagnostics, and conclusion."
      >
        {run && (
          <a
            className="button primary"
            href={"/api/experiments/" + chosen + "/report?download=true"}
          >
            <Download size={16} /> Download Markdown
          </a>
        )}
      </PageTitle>
      <Panel
        title={
          run
            ? run.symbol + " · " + strategyNames[run.config.strategy ?? "sma"]
            : "Report preview"
        }
        aside={
          rows.length ? (
            <Menu
              label="Experiment"
              value={chosen}
              onChange={select}
              options={rows.map((row) => ({
                value: row.id,
                label:
                  row.symbol +
                  " · " +
                  dateLabel(row.created_at) +
                  " · " +
                  row.id.slice(0, 6),
              }))}
            />
          ) : undefined
        }
      >
        <Issue>{report.error}</Issue>
        {report.data ? (
          <pre className="report">{report.data.markdown}</pre>
        ) : report.loading ? (
          <Skeleton size="tall" />
        ) : (
          <Empty>
            <ArrowRight size={18} /> Save a backtest to generate a report.
          </Empty>
        )}
      </Panel>
    </>
  );
}
