import { useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CandlestickChart,
  CircleDollarSign,
  Coins,
  Database,
  FlaskConical,
  Play,
  Wallet,
} from "lucide-react";
import {
  type Experiment,
  type FullExperiment,
  type GoldEntry,
  type PageId,
  type Portfolio,
  dateLabel,
  decimal,
  money,
  percent,
  sessionRange,
  sourceLabel,
  strategyNames,
  strategySummary,
  useResource,
} from "./model";
import { lessons } from "./labs";
import {
  Badge,
  Chart,
  Empty,
  Issue,
  Metric,
  Move,
  PageTitle,
  Panel,
  Pills,
  Skeleton,
  Toggle,
} from "./ui";

type Navigate = (page: PageId, experiment?: string) => void;

export function Performance({
  run,
  compact = false,
}: {
  run: FullExperiment;
  compact?: boolean;
}) {
  const [mode, setMode] = useState<"equity" | "drawdown">("equity");
  const [bench, setBench] = useState(true);
  const { series, metrics } = run.result;
  return (
    <Panel
      title="Strategy performance"
      subtitle={
        run.symbol +
        " · " +
        sessionRange(series[0].date, series.at(-1)!.date) +
        " · " +
        sourceLabel(run.adjustment)
      }
      aside={
        <Pills
          value={mode}
          onChange={setMode}
          label="Chart view"
          options={[
            { value: "equity", label: "Equity" },
            { value: "drawdown", label: "Drawdown" },
          ]}
        />
      }
      className="performance"
    >
      <div className="chart-value">
        <strong>
          {mode === "equity"
            ? money(metrics.ending_equity)
            : percent(metrics.max_drawdown)}
        </strong>
        {mode === "equity" && <Move value={metrics.total_return} />}
      </div>
      <Chart
        data={series}
        height={compact ? 230 : 284}
        mode={mode === "equity" ? "money" : "percent"}
        lines={
          mode === "equity"
            ? [
                {
                  key: "equity",
                  name: strategyNames[run.config.strategy ?? "sma"],
                  area: true,
                },
                ...(bench
                  ? [{ key: "benchmark", name: "Buy and hold", dashed: true }]
                  : []),
              ]
            : [
                {
                  key: "drawdown",
                  name: "Drawdown",
                  area: true,
                  color: "#f2868b",
                },
              ]
        }
      />
      <div className="chart-foot">
        <span>
          <i className={mode === "equity" ? "legend mint" : "legend coral"} />
          {mode === "equity"
            ? strategyNames[run.config.strategy ?? "sma"]
            : "Peak-to-trough drawdown"}
        </span>
        {mode === "equity" && (
          <>
            <span>
              <i className="legend gray" />
              Buy and hold
            </span>
            <Toggle on={bench} onChange={setBench} label="Benchmark" />
          </>
        )}
      </div>
    </Panel>
  );
}

export function ExperimentTable({
  rows,
  navigate,
}: {
  rows: Experiment[];
  navigate: Navigate;
}) {
  if (!rows.length) return <Empty>No saved experiments yet.</Empty>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Experiment</th>
            <th>Dataset</th>
            <th>Return</th>
            <th>Drawdown</th>
            <th>Run date</th>
            <th>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <button
                  className="table-link"
                  onClick={() => navigate("experiments", row.id)}
                >
                  <span className="table-icon">
                    <FlaskConical size={15} />
                  </span>
                  <span>
                    <b>{strategyNames[row.config.strategy ?? "sma"]}</b>
                    <small>{strategySummary(row.config)}</small>
                  </span>
                </button>
              </td>
              <td>
                <span className="symbol">{row.symbol}</span>
              </td>
              <td>
                <Move
                  value={(row.metrics ?? row.result?.metrics)?.total_return}
                />
              </td>
              <td className="mono">
                {percent((row.metrics ?? row.result?.metrics)?.max_drawdown)}
              </td>
              <td className="muted">{dateLabel(row.created_at)}</td>
              <td>
                <button
                  title="Open experiment"
                  aria-label={"Open experiment " + row.symbol}
                  className="icon-button"
                  onClick={() => navigate("experiments", row.id)}
                >
                  <ArrowUpRight size={17} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Overview({
  navigate,
  experiments,
  lessonIndex,
}: {
  navigate: Navigate;
  experiments: Experiment[] | null;
  lessonIndex: number;
}) {
  const run = useResource<FullExperiment>(
    experiments?.[0] ? "/experiments/" + experiments[0].id : null,
  );
  const portfolio = useResource<Portfolio>("/paper");
  const gold = useResource<GoldEntry[]>("/gold");
  const metrics = run.data?.result.metrics;
  const lesson = lessons[lessonIndex];
  const goldLast = gold.data?.[0];
  const current = run.data?.result.latest_signal;
  const openOrders = portfolio.data?.orders.filter((order) =>
    ["proposed", "approved", "partially filled"].includes(order.status),
  ).length;
  return (
    <>
      <PageTitle
        label="WORKSPACE"
        title="Research overview"
        description="From hypothesis to paper trade."
      >
        <button className="button primary" onClick={() => navigate("backtest")}>
          <Play size={15} fill="currentColor" /> New backtest
        </button>
      </PageTitle>
      <div className="metrics">
        <Metric
          label="Paper equity"
          value={money(portfolio.data?.equity)}
          icon={<Wallet size={16} />}
          detail={<span>Simulated portfolio · USD</span>}
        />
        <Metric
          label="Strategy return"
          value={percent(metrics?.total_return, true)}
          icon={<Activity size={16} />}
          tone={
            metrics?.total_return != null && metrics.total_return >= 0
              ? "positive"
              : "negative"
          }
          detail={
            <>
              <span>vs. </span>
              <Move value={metrics?.benchmark_return} />
              <span> buy &amp; hold</span>
            </>
          }
        />
        <Metric
          label="Max drawdown"
          value={percent(metrics?.max_drawdown)}
          icon={<ArrowDownRight size={16} />}
          detail="Latest experiment"
        />
        <Metric
          label="Sharpe ratio"
          value={decimal(metrics?.sharpe)}
          icon={<CandlestickChart size={16} />}
          detail="Annualized · 0% risk-free rate"
        />
      </div>
      <div className="overview-grid">
        <div className="stack">
          {run.data ? (
            <Performance run={run.data} compact />
          ) : run.loading || !experiments ? (
            <Skeleton size="tall" />
          ) : (
            <Panel title="Strategy performance">
              <Issue>{run.error}</Issue>
              <Empty>Run a backtest to see performance.</Empty>
            </Panel>
          )}
          <Panel
            title="Recent experiments"
            aside={
              <button
                className="text-button"
                onClick={() => navigate("experiments")}
              >
                View registry <ArrowRight size={15} />
              </button>
            }
          >
            {experiments ? (
              <ExperimentTable
                rows={experiments.slice(0, 4)}
                navigate={navigate}
              />
            ) : (
              <Skeleton />
            )}
          </Panel>
        </div>
        <aside className="stack">
          <section className="panel lesson-card">
            <div className="card-top">
              <span className="tile-icon mint-tile">
                <BookOpen size={19} />
              </span>
              <Badge tone="mint">Active lesson</Badge>
            </div>
            <h2>{lesson.title}</h2>
            <p>
              {lessonIndex === 0
                ? "Work through rolling averages, signal timing, and next-open execution."
                : lesson.text.split(". ")[0] + "."}
            </p>
            <div className="course-line" aria-hidden="true">
              {lessons.map((item, index) => (
                <span
                  key={item.title}
                  className={index <= lessonIndex ? "viewed" : ""}
                />
              ))}
            </div>
            <small>
              MODULE {lessonIndex + 1} OF {lessons.length}
            </small>
            <button className="text-button" onClick={() => navigate("learn")}>
              Continue learning <ArrowRight size={15} />
            </button>
          </section>
          <section className="panel gold-card">
            <div className="card-top">
              <span className="tile-icon gold-tile">
                <Coins size={20} />
              </span>
              <Badge tone="gold">GOLD DESK</Badge>
            </div>
            <h2>Gold tracker</h2>
            {goldLast ? (
              <>
                <strong className="gold-amount">
                  {money(Number(goldLast.input.spot.price))}
                </strong>
                <p>
                  USD / fine troy oz · saved {dateLabel(goldLast.created_at)}
                </p>
              </>
            ) : (
              <p>
                Compare spot gold with retail pricing and prepare a WhatsApp
                update.
              </p>
            )}
            <button
              className="text-button gold-text"
              onClick={() => navigate("gold")}
            >
              Open Gold Desk <ArrowRight size={15} />
            </button>
          </section>
          <section className="panel workspace-status">
            <div>
              <Database size={15} />
              <span>Latest source</span>
              <Badge>{run.data ? sourceLabel(run.data.adjustment) : "—"}</Badge>
            </div>
            <div>
              <CircleDollarSign size={15} />
              <span>Latest target</span>
              <b>
                {current?.target == null
                  ? "—"
                  : current.target
                    ? "Long"
                    : "Cash"}
              </b>
            </div>
            <div>
              <Activity size={15} />
              <span>Paper orders</span>
              <button
                className="text-button"
                onClick={() => navigate("orders")}
              >
                {openOrders == null ? "—" : openOrders + " open"}{" "}
                <ArrowRight size={13} />
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
