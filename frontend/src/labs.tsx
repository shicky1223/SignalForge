import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  Download,
  FlaskConical,
  Upload,
} from "lucide-react";
import {
  api,
  integer,
  money,
  percent,
  sourceLabel,
  useCommand,
  useResource,
  type DataDetail,
  type Dataset,
  type Strategy,
} from "./model";
import {
  Action,
  Badge,
  Chart,
  Empty,
  Histogram,
  Issue,
  Menu,
  Metric,
  Modal,
  PageTitle,
  Panel,
  Pills,
  Skeleton,
} from "./ui";

export function DatasetMenu({
  rows,
  value,
  change,
}: {
  rows: Dataset[];
  value: string;
  change: (id: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <Menu
      label="Dataset"
      value={value}
      onChange={change}
      options={rows.map((row) => ({
        value: row.id,
        label: row.symbol + " · " + row.name,
      }))}
    />
  );
}

export function DataLab({
  rows,
  imported,
}: {
  rows: Dataset[];
  imported: () => void;
}) {
  const [id, setId] = useState("");
  const dataId = id || rows[0]?.id;
  const detail = useResource<DataDetail>(dataId ? "/datasets/" + dataId : null);
  const [showImport, setShowImport] = useState(false);
  const [mode, setMode] = useState<"price" | "returns">("price");
  const command = useCommand();
  const data = detail.data;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("csv");
    if (!(file instanceof File)) return;
    const saved = await command.run(async () => {
      if (file.size > 2_000_000) throw new Error("Choose a CSV up to 2 MB.");
      return api<Dataset>("/datasets", {
        symbol: String(form.get("symbol")).trim().toUpperCase(),
        name: String(form.get("name")).trim(),
        source: String(form.get("source")).trim(),
        adjustment: form.get("adjustment"),
        csv_text: await file.text(),
      });
    });
    if (saved) {
      setId(saved.id);
      setShowImport(false);
      imported();
    }
  }
  return (
    <>
      <PageTitle
        label="RESEARCH"
        title="Data lab"
        description="Inspect the price series, coverage, and provenance behind your experiments."
      >
        <button className="button primary" onClick={() => setShowImport(true)}>
          <Upload size={16} /> Import CSV
        </button>
      </PageTitle>
      <Issue>{detail.error}</Issue>
      {detail.loading && !data ? (
        <Skeleton size="tall" />
      ) : data ? (
        <div className="stack">
          <div className="metrics">
            <Metric
              label="Price series"
              value={data.symbol}
              detail={data.name}
            />
            <Metric
              label="Daily bars"
              value={integer(data.count)}
              detail={data.first + " → " + data.last}
            />
            <Metric
              label="Source"
              value={
                <span className="compact-metric">
                  {sourceLabel(data.adjustment)}
                </span>
              }
              detail={data.source}
            />
            <Metric
              label="Data checks"
              value={data.gaps.length + data.outliers}
              detail="Gaps over four days and close moves ≥15%"
            />
          </div>
          <Panel
            title="Market data"
            subtitle="Daily OHLCV · exchange session date"
            aside={<DatasetMenu rows={rows} value={dataId} change={setId} />}
          >
            <div className="toolbar">
              <Pills
                options={[
                  { value: "price", label: "Price" },
                  { value: "returns", label: "Returns" },
                ]}
                value={mode}
                onChange={setMode}
                label="Data view"
              />
              <a
                href={"/api/datasets/" + data.id + "/csv"}
                className="button subtle"
              >
                <Download size={15} /> Original CSV
              </a>
            </div>
            {mode === "price" ? (
              <Chart
                data={data.bars}
                lines={[{ key: "close", name: "Close", area: true }]}
              />
            ) : (
              <Histogram data={data.distribution} />
            )}
            <div className="panel-pad muted small">
              Dates represent daily sessions. Close is assumed available at
              session end. Review holiday closures and corporate actions before
              treating flagged gaps or jumps as errors.
            </div>
            {data.gaps.length > 0 && (
              <div className="panel-pad small">
                <b>First flagged gaps</b>
                <p className="mono">
                  {data.gaps
                    .slice(0, 8)
                    .map((gap) => gap.join(" → "))
                    .join(" · ")}
                </p>
              </div>
            )}
          </Panel>
          <Panel
            title="Latest observations"
            subtitle="Prices reflect the imported adjustment convention."
          >
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Session</th>
                    <th>Open</th>
                    <th>High</th>
                    <th>Low</th>
                    <th>Close</th>
                    <th>Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bars
                    .slice(-10)
                    .reverse()
                    .map((row) => (
                      <tr key={row.date}>
                        <td>{row.date}</td>
                        <td>{money(row.open)}</td>
                        <td>{money(row.high)}</td>
                        <td>{money(row.low)}</td>
                        <td>{money(row.close)}</td>
                        <td>{integer(row.volume)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="panel-pad small muted">
              <span className="mono">SHA-256 {data.fingerprint}</span>
            </div>
          </Panel>
        </div>
      ) : (
        <Empty>Import a CSV to start inspecting data.</Empty>
      )}
      {showImport && (
        <Modal
          title="Import daily OHLCV"
          close={() => {
            if (!command.busy) setShowImport(false);
          }}
        >
          <form onSubmit={submit} className="form-body">
            <p>
              Use the columns <code>date,open,high,low,close,volume</code> in
              ascending session order.
            </p>
            <div className="fields">
              <label>
                Symbol
                <input
                  name="symbol"
                  placeholder="SPY"
                  required
                  maxLength={12}
                />
              </label>
              <label>
                Dataset name
                <input name="name" required maxLength={100} />
              </label>
              <label>
                Source
                <input
                  name="source"
                  required
                  maxLength={150}
                  placeholder="Provider or export name"
                />
              </label>
              <label>
                Price adjustment
                <select name="adjustment">
                  <option value="raw">Raw OHLC</option>
                  <option value="adjusted">Adjusted OHLC</option>
                </select>
              </label>
            </div>
            <label>
              CSV file
              <input type="file" name="csv" accept=".csv,text/csv" required />
            </label>
            <Issue>{command.error}</Issue>
            <Action busy={command.busy} working="Validating CSV…" type="submit">
              <Upload size={15} /> Import dataset
            </Action>
          </form>
        </Modal>
      )}
    </>
  );
}

export function StrategyLab({
  rows,
  backtest,
}: {
  rows: Dataset[];
  backtest: (id: string, fast: number, slow: number) => void;
}) {
  const [id, setId] = useState("");
  const [windows, setWindows] = useState({ fast: 12, slow: 38 });
  const [session, setSession] = useState("");
  const dataId = id || rows[0]?.id;
  const result = useResource<Strategy>(
    dataId
      ? "/datasets/" +
          dataId +
          "/strategy?fast=" +
          windows.fast +
          "&slow=" +
          windows.slow
      : null,
  );
  const command = useCommand();
  const series = result.data?.points;
  const inspected =
    series?.find((row) => row.date === session) ?? series?.at(-1);
  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fast = Number(form.get("fast")),
      slow = Number(form.get("slow"));
    void command.run(async () => {
      if (fast >= slow)
        throw new Error("Fast SMA must be shorter than slow SMA.");
      setWindows({ fast, slow });
    });
  }
  return (
    <>
      <PageTitle
        label="RESEARCH"
        title="Strategy lab"
        description="Inspect exactly how the moving-average crossover turns prices into targets."
      >
        <button
          className="button primary"
          disabled={!dataId}
          onClick={() => backtest(dataId, windows.fast, windows.slow)}
        >
          <FlaskConical size={16} /> Test this strategy
        </button>
      </PageTitle>
      <div className="workbench-grid">
        <div className="stack">
          <Panel
            title="SMA crossover"
            subtitle="Fast and slow averages on daily closes"
            aside={
              <DatasetMenu
                rows={rows}
                value={dataId}
                change={(value) => {
                  setId(value);
                  setSession("");
                }}
              />
            }
          >
            <Issue>{result.error}</Issue>
            {series ? (
              <>
                <Chart
                  data={series}
                  height={330}
                  lines={[
                    { key: "close", name: "Close", color: "#a0a9ae" },
                    { key: "fast", name: "Fast SMA", color: "#72efb2" },
                    { key: "slow", name: "Slow SMA", color: "#f3c578" },
                  ]}
                />
                <div className="chart-foot">
                  <span>
                    <i className="legend gray" />
                    Close
                  </span>
                  <span>
                    <i className="legend mint" />
                    Fast SMA
                  </span>
                  <span>
                    <i className="legend amber" />
                    Slow SMA
                  </span>
                </div>
              </>
            ) : result.loading ? (
              <Skeleton size="tall" />
            ) : (
              <Empty>Select a dataset.</Empty>
            )}
          </Panel>
          {inspected && series && (
            <Panel
              title="Session inspection"
              aside={
                <Badge tone={inspected.target ? "mint" : ""}>
                  {inspected.target == null
                    ? "Warming up"
                    : inspected.target
                      ? "Long target"
                      : "Cash target"}
                </Badge>
              }
            >
              <div className="panel-pad stack">
                <label>
                  Observed at session close
                  <select
                    value={inspected.date}
                    onChange={(event) => setSession(event.target.value)}
                  >
                    {series
                      .slice()
                      .reverse()
                      .map((row) => (
                        <option key={row.date}>{row.date}</option>
                      ))}
                  </select>
                </label>
                <div className="mini-metrics">
                  <div>
                    <span>Close</span>
                    <b>{money(inspected.close)}</b>
                  </div>
                  <div>
                    <span>Fast SMA</span>
                    <b>{money(inspected.fast)}</b>
                  </div>
                  <div>
                    <span>Slow SMA</span>
                    <b>{money(inspected.slow)}</b>
                  </div>
                  <div>
                    <span>Daily return</span>
                    <b>{percent(inspected.daily_return)}</b>
                  </div>
                  <div>
                    <span>20d volatility</span>
                    <b>{percent(inspected.volatility)}</b>
                  </div>
                  <div>
                    <span>Drawdown</span>
                    <b>{percent(inspected.drawdown)}</b>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </div>
        <div className="stack">
          <Panel title="Strategy parameters">
            <form className="form-body" onSubmit={update}>
              <div className="fields">
                <label>
                  Fast SMA
                  <input
                    type="number"
                    name="fast"
                    min={2}
                    max={250}
                    required
                    defaultValue={windows.fast}
                  />
                </label>
                <label>
                  Slow SMA
                  <input
                    type="number"
                    name="slow"
                    min={3}
                    max={500}
                    required
                    defaultValue={windows.slow}
                  />
                </label>
              </div>
              <Issue>{command.error}</Issue>
              <Action
                busy={result.loading}
                type="submit"
                className="button subtle"
              >
                Apply windows <ArrowRight size={15} />
              </Action>
            </form>
          </Panel>
          <Panel
            title="Signal rule"
            subtitle="SMA = sum of the last n closes ÷ n"
          >
            <div className="panel-pad form-body">
              <p>
                After a full slow window, the target is long when the fast SMA
                is higher. Otherwise it is cash. An exposure change can fill at
                the next open.
              </p>
              <a
                className="text-button"
                href="/api/strategy/source"
                target="_blank"
                rel="noreferrer"
              >
                Python implementation <ArrowRight size={14} />
              </a>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

export const lessons = [
  {
    title: "Moving-average crossover",
    text: "A moving average smooths a series of closes. Comparing a fast and a slow window identifies when recent prices sit above or below a longer reference level.",
    math: "SMA(t, n) = (close[t] + … + close[t − n + 1]) / n",
    example:
      "Closes 10, 12, 14, 16 give a fast two-day SMA of (14 + 16) / 2 = 15 and a slow four-day SMA of (10 + 12 + 14 + 16) / 4 = 13. The long target becomes available once the 16 close is observed.",
    exercise:
      "Compute the fast and slow values after the next close is 9. When can any resulting order fill?",
  },
  {
    title: "Signals and fills",
    text: "A signal describes desired exposure. A fill records an order that actually traded in the simulation, with a date, price, quantity, and fee.",
    math: "target[t] = 1 if fast[t] > slow[t], otherwise 0",
    example:
      "An order generated after Friday’s close can execute at Monday’s open in a normal trading week. A price gap changes the cash required.",
    exercise:
      "Explain why filling on Friday’s closing price would use unavailable information.",
  },
  {
    title: "Costs and benchmarks",
    text: "Slippage moves both buy and sell fills against the strategy. Commission reduces cash on each fill. Buy and hold starts with the same cash and entry-cost assumptions.",
    math: "buy price = open × (1 + slippage bps / 10,000)",
    example:
      "At a $100 open, 5 bps adds $0.05 per share. Buying 10 shares with $1 commission debits $1,001.50.",
    exercise: "Re-run a backtest at 0 and 25 bps. Compare costs and turnover.",
  },
  {
    title: "Evaluation and holdouts",
    text: "A chronological split keeps later observations out of earlier decisions. Compare parameter sensitivity on training data, reserve validation for decisions, and keep the test period untouched until the end.",
    math: "drawdown[t] = equity[t] / max(equity[0…t]) − 1",
    example:
      "A drop from a $120,000 peak to $102,000 produces a drawdown of −15%. A choppy market may generate frequent losing crosses.",
    exercise:
      "Compare drawdown in the training and test segments. Write one reason the result might fail to generalize.",
  },
  {
    title: "Z-score mean reversion",
    text: "Compare today's close with the mean and population standard deviation of the preceding closes. Take a long target below the entry threshold and hold until the exit threshold is reached. A flat reference window leaves the target unchanged.",
    math: "z[t] = (close[t] − mean of preceding closes) / population standard deviation",
    example:
      "The preceding closes 10, 11 and 12 have mean 11 and standard deviation about 0.82. A new close of 9 gives z ≈ −2.45. With an entry threshold of 2, the long target is observed at that close for the next open.",
    exercise:
      "Use the same asset and execution costs for an SMA run and a mean-reversion run. Compare their turnover and drawdown in the test segment.",
  },
];

export function Learn({
  index,
  setIndex,
}: {
  index: number;
  setIndex: (index: number) => void;
}) {
  const lesson = lessons[index];
  return (
    <>
      <PageTitle
        label="CURRICULUM"
        title="Learning lab"
        description="Work through the formulas, assumptions, and edge cases behind each strategy."
      />
      <div className="workbench-grid">
        <Panel
          title={lesson.title}
          aside={
            <Badge tone="mint">
              Module {index + 1} / {lessons.length}
            </Badge>
          }
        >
          <div className="lesson-body">
            <p>{lesson.text}</p>
            <div className="code-block">{lesson.math}</div>
            <h3>Worked example</h3>
            <p>{lesson.example}</p>
            {index === 0 && (
              <>
                <h3>Pseudocode</h3>
                <pre className="code-block">
                  {
                    "for each completed session:\n    if at least slow_window closes exist:\n        fast = average(last fast_window closes)\n        slow = average(last slow_window closes)\n        target = long if fast > slow else cash\n        review position change at next open"
                  }
                </pre>
                <h3>Common mistakes</h3>
                <p>
                  Incomplete windows, mismatched adjusted prices, same-close
                  fills, and testing only during a sustained trend can distort
                  results.
                </p>
              </>
            )}
            <h3>Exercise</h3>
            <p>{lesson.exercise}</p>
            {index === lessons.length - 1 && (
              <a
                className="text-button"
                href="/api/strategy/source?strategy=zscore"
                target="_blank"
                rel="noreferrer"
              >
                Python implementation <ArrowRight size={14} />
              </a>
            )}
            {index < lessons.length - 1 && (
              <button
                className="button primary"
                onClick={() => setIndex(index + 1)}
              >
                Next module <ArrowRight size={16} />
              </button>
            )}
          </div>
        </Panel>
        <Panel title="Research curriculum">
          <div className="module-list">
            {lessons.map((entry, i) => (
              <button
                className={i === index ? "selected" : ""}
                aria-current={i === index ? "step" : undefined}
                key={entry.title}
                onClick={() => setIndex(i)}
              >
                <BookOpen size={16} />
                {entry.title}
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
