import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Clipboard,
  Coins,
  Download,
  MessageCircle,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  api,
  dateLabel,
  integer,
  money,
  percent,
  trend,
  useCommand,
  useResource,
  type Experiment,
  type GoldEntry,
  type GoldInput,
  type Order,
  type Portfolio,
  type Quote,
} from "./model";
import {
  Action,
  Badge,
  Chart,
  Empty,
  HoldConfirm,
  Issue,
  Metric,
  Modal,
  PageTitle,
  Panel,
  Skeleton,
} from "./ui";

function FillModal({
  order,
  reload,
  close,
}: {
  order: Order;
  reload: () => void;
  close: () => void;
}) {
  const command = useCommand();
  const [details, setDetails] = useState<{
    quantity: number;
    price: string;
    fee: string;
    origin: string;
  } | null>(null);
  function record() {
    if (!details) return;
    void command.run(async () => {
      await api("/paper/orders/" + order.id + "/fills", details);
      reload();
      close();
    });
  }
  const remaining = order.quantity - (order.filled_quantity || 0);
  return (
    <Modal
      title={"Record " + order.symbol + " paper fill"}
      close={() => {
        if (!command.busy) close();
      }}
    >
      <form
        className="form-body"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setDetails({
            quantity: Number(data.get("quantity")),
            price: String(data.get("price")),
            fee: String(data.get("fee")),
            origin: String(data.get("origin")),
          });
        }}
      >
        <p>
          {order.side.toUpperCase()} · {integer(remaining)} shares remaining
        </p>
        {details ? (
          <>
            <div className="inline-info">
              <b>
                {integer(details.quantity)} shares at{" "}
                {money(Number(details.price))}
              </b>
              <span>
                {money(Number(details.fee))} fee · {details.origin} fill
              </span>
            </div>
            <Issue>{command.error}</Issue>
            {command.busy ? (
              <Action busy working="Recording fill…">
                Record fill
              </Action>
            ) : (
              <HoldConfirm confirm={record} disabled={false} />
            )}
            <button
              type="button"
              className="button subtle"
              disabled={command.busy}
              onClick={() => setDetails(null)}
            >
              Edit fill
            </button>
          </>
        ) : (
          <>
            <div className="fields">
              <label>
                Quantity
                <input
                  name="quantity"
                  type="number"
                  min={1}
                  max={remaining}
                  defaultValue={remaining}
                  required
                />
              </label>
              <label>
                Fill price (USD)
                <input
                  name="price"
                  type="number"
                  min={0.000001}
                  max={1000000}
                  step="0.000001"
                  defaultValue={order.reference_price}
                  required
                />
              </label>
              <label>
                Fee (USD)
                <input
                  name="fee"
                  type="number"
                  min={0}
                  max={1000000}
                  step="0.000001"
                  defaultValue={0}
                  required
                />
              </label>
              <label>
                Origin
                <select name="origin">
                  <option value="simulated">Simulated fill</option>
                  <option value="manual">
                    Manually recorded external fill
                  </option>
                </select>
              </label>
            </div>
            <button type="submit" className="button primary">
              <ShieldCheck size={16} /> Review fill
            </button>
          </>
        )}
      </form>
    </Modal>
  );
}

export function PaperDesk({
  blotter,
  experiments,
}: {
  blotter: boolean;
  experiments: Experiment[];
}) {
  const state = useResource<Portfolio>("/paper");
  const command = useCommand();
  const [showOrder, setShowOrder] = useState(false);
  const [fill, setFill] = useState<Order | null>(null);
  const [status, setStatus] = useState("");
  const portfolio = state.data;
  const send = (path: string, body: unknown, method = "POST", success = "") => {
    setStatus("");
    return command.run(async () => {
      await api(path, body, method);
      state.reload();
      setStatus(success);
      return true;
    });
  };
  async function newOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await send(
      "/paper/orders",
      {
        symbol: String(form.get("symbol")).trim().toUpperCase(),
        side: form.get("side"),
        quantity: Number(form.get("quantity")),
        reference_price: form.get("price"),
        rationale: form.get("rationale"),
      },
      "POST",
      "Order proposed.",
    );
    if (ok) setShowOrder(false);
  }
  return (
    <>
      <PageTitle
        label="PAPER TRADING"
        title={blotter ? "Order blotter" : "Paper portfolio"}
        description={
          blotter
            ? "Review proposed orders, record fills, and export your audit trail."
            : "Track simulated cash, positions, exposure, and decisions."
        }
      >
        {blotter && (
          <a className="button subtle" href="/api/paper/orders.csv">
            <Download size={15} /> Export CSV
          </a>
        )}
        <button
          type="button"
          className="button primary"
          onClick={() => {
            setShowOrder(true);
            setStatus("");
          }}
        >
          <Plus size={16} /> Propose order
        </button>
      </PageTitle>
      <Issue>{state.error || (showOrder ? "" : command.error)}</Issue>
      {status && (
        <div className="inline-info positive" role="status">
          {status}
        </div>
      )}
      {!portfolio ? (
        <Skeleton size="tall" />
      ) : blotter ? (
        <div className="stack">
          <Panel
            title="Convert a strategy target"
            subtitle="A proposal is sized against current paper holdings and cash."
          >
            <form
              className="panel-pad inline-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void send(
                  "/paper/order-from-signal",
                  { experiment_id: form.get("run") },
                  "POST",
                  "Strategy order proposed.",
                );
              }}
            >
              <label>
                Experiment
                <select name="run" required>
                  {experiments.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.symbol} · {row.config.fast}/{row.config.slow} SMA ·{" "}
                      {dateLabel(row.created_at)}
                    </option>
                  ))}
                </select>
              </label>
              <Action
                busy={command.busy}
                type="submit"
                className="button subtle"
                disabled={!experiments.length}
              >
                Propose from target <ArrowRight size={15} />
              </Action>
            </form>
          </Panel>
          <Panel
            title="Orders"
            subtitle="Market reference prices · review before recording fills"
          >
            {portfolio.orders.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th>Side</th>
                      <th>Filled / Qty</th>
                      <th>Reference</th>
                      <th>Notional</th>
                      <th>Risk / rationale</th>
                      <th>Status</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {portfolio.orders.map((order) => (
                      <tr key={order.id}>
                        <td>
                          <b>{order.symbol}</b>
                        </td>
                        <td>{order.side}</td>
                        <td>
                          {order.filled_quantity} / {order.quantity}
                        </td>
                        <td>{money(order.reference_price)}</td>
                        <td>{money(order.reference_price * order.quantity)}</td>
                        <td className="order-note">
                          {order.rationale}
                          <small>
                            {order.target_weight == null
                              ? "Manual proposal"
                              : "Target " + percent(order.target_weight)}{" "}
                            ·{" "}
                            {portfolio.equity > 0
                              ? percent(
                                  (order.reference_price * order.quantity) /
                                    portfolio.equity,
                                )
                              : "—"}{" "}
                            of equity
                          </small>
                        </td>
                        <td>
                          <Badge
                            tone={
                              order.status === "filled" ||
                              order.status === "approved"
                                ? "mint"
                                : ""
                            }
                          >
                            {order.status}
                          </Badge>
                        </td>
                        <td>
                          <div className="row-actions">
                            {order.status === "proposed" && (
                              <>
                                <button
                                  className="button tiny"
                                  disabled={command.busy}
                                  onClick={() =>
                                    void send(
                                      "/paper/orders/" + order.id,
                                      { action: "approved" },
                                      "PATCH",
                                      "Order approved.",
                                    )
                                  }
                                >
                                  Approve
                                </button>
                                <button
                                  className="button tiny subtle"
                                  disabled={command.busy}
                                  onClick={() =>
                                    void send(
                                      "/paper/orders/" + order.id,
                                      { action: "rejected" },
                                      "PATCH",
                                      "Order rejected.",
                                    )
                                  }
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {(order.status === "approved" ||
                              order.status === "partially filled") && (
                              <>
                                <button
                                  className="button tiny"
                                  onClick={() => setFill(order)}
                                >
                                  Fill
                                </button>
                                <button
                                  className="button tiny subtle"
                                  disabled={command.busy}
                                  onClick={() =>
                                    void send(
                                      "/paper/orders/" + order.id,
                                      { action: "canceled" },
                                      "PATCH",
                                      "Order canceled.",
                                    )
                                  }
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>
                No paper orders. Propose one manually or from a saved
                experiment.
              </Empty>
            )}
          </Panel>
        </div>
      ) : (
        <div className="stack">
          <div className="metrics">
            <Metric
              label="Paper equity"
              value={money(portfolio.equity)}
              detail="Cash + marked positions"
              icon={<Wallet size={16} />}
            />
            <Metric
              label="Available cash"
              value={money(portfolio.cash)}
              detail="Before pending proposals"
            />
            <Metric
              label="Realized P&L"
              value={money(portfolio.realized)}
              detail="Closed quantity, after fees"
              tone={trend(portfolio.realized)}
            />
            <Metric
              label="Reconciliation"
              value={
                <span className="compact-metric">
                  {portfolio.reconciled ? "Balanced" : "Needs review"}
                </span>
              }
              detail="Rebuilt from the fill ledger"
              icon={<ShieldCheck size={16} />}
            />
          </div>
          <Panel
            title="Positions"
            subtitle="Marked to the latest imported close, with fill price as a fallback."
          >
            {portfolio.positions.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th>Quantity</th>
                      <th>Average cost</th>
                      <th>Mark</th>
                      <th>Market value</th>
                      <th>Unrealized P&amp;L</th>
                      <th>Concentration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {portfolio.positions.map((row) => (
                      <tr key={row.symbol}>
                        <td>
                          <b>{row.symbol}</b>
                        </td>
                        <td>{integer(row.quantity)}</td>
                        <td>{money(row.average_cost)}</td>
                        <td>
                          {money(row.mark)}
                          <small>
                            {row.mark_date} · {row.mark_source}
                          </small>
                        </td>
                        <td>{money(row.value)}</td>
                        <td className={trend(row.unrealized)}>
                          {money(row.unrealized)}
                        </td>
                        <td>{percent(row.weight)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Paper holdings appear after an approved fill.</Empty>
            )}
          </Panel>
          <Panel title="Fill ledger">
            {portfolio.fills.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Symbol</th>
                      <th>Side</th>
                      <th>Quantity</th>
                      <th>Price</th>
                      <th>Fee</th>
                      <th>Cash after</th>
                      <th>Origin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {portfolio.fills
                      .slice()
                      .reverse()
                      .map((row) => (
                        <tr key={row.id}>
                          <td>{dateLabel(row.occurred_at)}</td>
                          <td>{row.symbol}</td>
                          <td>{row.side}</td>
                          <td>{integer(row.quantity)}</td>
                          <td>{money(row.price)}</td>
                          <td>{money(row.fee)}</td>
                          <td>{money(row.cash_after)}</td>
                          <td>{row.origin}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No fills recorded.</Empty>
            )}
          </Panel>
          <Panel title="Decision journal">
            <form
              className="form-body"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                if (
                  await send(
                    "/paper/journal",
                    { note: data.get("note") },
                    "POST",
                    "Journal entry saved.",
                  )
                )
                  form.reset();
              }}
            >
              <label>
                What informed this decision?
                <textarea name="note" required maxLength={10000} />
              </label>
              <Action
                type="submit"
                busy={command.busy}
                className="button subtle"
              >
                Save entry
              </Action>
            </form>
            <div className="journal">
              {portfolio.journal.map((row) => (
                <div key={row.id}>
                  <b>{dateLabel(row.created_at)}</b>
                  <p>{row.note}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
      {showOrder && (
        <Modal
          title="Propose a paper order"
          close={() => {
            if (!command.busy) setShowOrder(false);
          }}
        >
          <form className="form-body" onSubmit={newOrder}>
            <div className="fields">
              <label>
                Symbol
                <input
                  name="symbol"
                  required
                  maxLength={12}
                  placeholder="DEMO"
                />
              </label>
              <label>
                Side
                <select name="side">
                  <option value="buy">Buy</option>
                  <option value="sell">Sell</option>
                </select>
              </label>
              <label>
                Quantity
                <input
                  name="quantity"
                  required
                  type="number"
                  min={1}
                  max={1000000000}
                />
              </label>
              <label>
                Reference price (USD)
                <input
                  name="price"
                  required
                  type="number"
                  min={0.000001}
                  max={1000000}
                  step="0.000001"
                />
              </label>
            </div>
            <label>
              Rationale
              <textarea name="rationale" required maxLength={1000} />
            </label>
            <Issue>{command.error}</Issue>
            <Action busy={command.busy} type="submit">
              <Plus size={16} /> Propose order
            </Action>
          </form>
        </Modal>
      )}
      {fill && (
        <FillModal
          order={fill}
          reload={state.reload}
          close={() => setFill(null)}
        />
      )}
    </>
  );
}

function localMinute(value = new Date()) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function GoldDesk() {
  const history = useResource<GoldEntry[]>("/gold");
  const submit = useCommand();
  const refresh = useCommand();
  const [entry, setEntry] = useState<GoldEntry | null>(null);
  const [spot, setSpot] = useState<Quote>({
    price: "",
    source: "Manual spot quote",
    observed_at: localMinute(),
  });
  const [providerTime, setProviderTime] = useState<string>();
  const [copied, setCopied] = useState(false);
  const copy = useCommand();
  const current = entry || history.data?.[0];
  const result = current?.result;
  async function refreshQuote() {
    const quote = await refresh.run(() => api<Quote>("/gold/spot", {}));
    if (quote) {
      setSpot({
        ...quote,
        observed_at: localMinute(new Date(quote.observed_at)),
      });
      setProviderTime(quote.observed_at);
    }
  }
  function editSpot(field: keyof Quote, value: string) {
    setProviderTime(undefined);
    setSpot((previous) => ({
      ...previous,
      [field]: value,
      source:
        field === "source"
          ? value
          : previous.source === "Gold API"
            ? "Manual spot quote"
            : previous.source,
    }));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const get = (key: string) => String(values.get(key) || "").trim();
    await submit.run(async () => {
      const payload: GoldInput = {
        spot: {
          ...spot,
          observed_at: providerTime ?? new Date(spot.observed_at).toISOString(),
        },
        retail: {
          price: get("retail"),
          source: get("retailer"),
          observed_at: new Date(get("retail_at")).toISOString(),
        },
        product: get("product"),
        sku: get("sku"),
        context: get("context"),
        availability: get("availability"),
        fine_weight: get("weight"),
        tax: get("tax") || null,
        shipping: get("shipping") || null,
        fees: get("fees") || null,
        reward_percent: get("reward") || "0",
        reward_cap: get("cap") || null,
      };
      const saved = await api<GoldEntry>("/gold", payload);
      setEntry(saved);
      setCopied(false);
      history.reload();
    });
  }
  return (
    <>
      <PageTitle
        label="GOLD DESK"
        title="Gold tracker"
        description="Compare bullion prices against spot and share a timestamped gold update."
      >
        <Action
          busy={refresh.busy}
          working="Fetching spot…"
          onClick={() => void refreshQuote()}
          className="button gold-button"
        >
          <RefreshCw size={16} /> Refresh XAU/USD
        </Action>
      </PageTitle>
      <Issue>{refresh.error || history.error}</Issue>
      <div className="metrics gold-metrics">
        <Metric
          label="Spot per fine troy oz"
          value={money(
            spot.price
              ? Number(spot.price)
              : current
                ? Number(current.input.spot.price)
                : null,
          )}
          detail={
            spot.price
              ? spot.source
              : current?.input.spot.source || "Enter or fetch a quote"
          }
          icon={<Coins size={16} />}
        />
        <Metric
          label="Retail quote"
          value={money(current ? Number(current.input.retail.price) : null)}
          detail={current?.input.retail.source || "Manual observation"}
        />
        <Metric
          label="Effective cost"
          value={money(result?.effective)}
          detail="After entered costs and rewards"
        />
        <Metric
          label="Premium vs. spot"
          value={percent(result ? result.premium_pct / 100 : null, true)}
          detail="For the recorded fine weight"
        />
      </div>
      <div className="workbench-grid">
        <Panel
          title="New comparison"
          subtitle="Record a retail quote and checkout assumptions."
          aside={
            <span className="tile-icon gold-tile">
              <Scale size={18} />
            </span>
          }
        >
          <form onSubmit={save} className="form-body">
            <div className="fields">
              <label>
                Spot (USD / fine troy oz)
                <input
                  value={spot.price}
                  onChange={(event) => editSpot("price", event.target.value)}
                  required
                  type="number"
                  step="any"
                  min={0.000001}
                  max={1000000}
                />
              </label>
              <label>
                Spot observed at
                <input
                  type="datetime-local"
                  required
                  value={spot.observed_at}
                  onChange={(event) =>
                    editSpot("observed_at", event.target.value)
                  }
                />
              </label>
              <label>
                Spot source
                <input
                  value={spot.source}
                  onChange={(event) => editSpot("source", event.target.value)}
                  required
                  maxLength={100}
                />
              </label>
              <label>
                Retailer
                <input
                  name="retailer"
                  defaultValue="Costco"
                  required
                  maxLength={100}
                />
              </label>
              <label>
                Retail price (USD)
                <input
                  name="retail"
                  required
                  type="number"
                  min={0.000001}
                  max={1000000}
                  step="any"
                />
              </label>
              <label>
                Retail observed at
                <input
                  name="retail_at"
                  type="datetime-local"
                  required
                  defaultValue={localMinute()}
                />
              </label>
              <label>
                Product
                <input
                  name="product"
                  defaultValue="1 oz gold bar"
                  required
                  maxLength={100}
                />
              </label>
              <label>
                Fine weight (troy oz)
                <input
                  name="weight"
                  defaultValue="1"
                  type="number"
                  step="any"
                  min={0.00000001}
                  max={1000}
                  required
                />
              </label>
              <label>
                SKU
                <input name="sku" maxLength={60} />
              </label>
              <label>
                Location or delivery context
                <input
                  name="context"
                  placeholder="Fremont, CA"
                  maxLength={100}
                />
              </label>
              <label>
                Availability
                <select name="availability">
                  <option>Unknown</option>
                  <option>In stock</option>
                  <option>Out of stock</option>
                </select>
              </label>
            </div>
            <details>
              <summary>Checkout costs and rewards</summary>
              <div className="fields cost-fields">
                <label>
                  Tax (USD)
                  <input
                    name="tax"
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.01"
                    placeholder="Unknown"
                  />
                </label>
                <label>
                  Shipping (USD)
                  <input
                    name="shipping"
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.01"
                    placeholder="Unknown"
                  />
                </label>
                <label>
                  Fees (USD)
                  <input
                    name="fees"
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.01"
                    placeholder="Unknown"
                  />
                </label>
                <label>
                  Eligible rewards (%)
                  <input
                    name="reward"
                    type="number"
                    min={0}
                    max={100}
                    step="0.0001"
                    defaultValue={0}
                  />
                </label>
                <label>
                  Reward cap (USD)
                  <input
                    name="cap"
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.01"
                  />
                </label>
              </div>
              <p>
                Rewards use the observed retail price. Enter zero for confirmed
                zero charges.
              </p>
            </details>
            <Issue>{submit.error}</Issue>
            <Action
              className="button gold-button"
              type="submit"
              busy={submit.busy}
              working="Comparing prices…"
            >
              <Scale size={16} /> Calculate and save
            </Action>
          </form>
        </Panel>
        <div className="stack">
          <Panel
            title="WhatsApp update"
            subtitle="Review the message and choose the recipient in WhatsApp."
            aside={<MessageCircle size={18} className="gold-text" />}
          >
            {result ? (
              <div className="form-body">
                <pre className="message-preview">{result.message}</pre>
                <Issue>{copy.error}</Issue>
                <div className="row-actions">
                  <Action
                    busy={copy.busy}
                    className="button subtle"
                    onClick={() =>
                      void copy.run(async () => {
                        await navigator.clipboard.writeText(result.message);
                        setCopied(true);
                      })
                    }
                  >
                    {copied ? <Check size={15} /> : <Clipboard size={15} />}
                    {copied ? "Copied" : "Copy"}
                  </Action>
                  <a
                    className="button gold-button"
                    href={
                      "https://wa.me/?text=" +
                      encodeURIComponent(result.message)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open WhatsApp <ArrowRight size={15} />
                  </a>
                </div>
              </div>
            ) : history.loading ? (
              <Skeleton />
            ) : (
              <Empty>Save a comparison to preview the update.</Empty>
            )}
          </Panel>
          {history.data && history.data.length > 1 && (
            <Panel title="Recorded spot observations">
              <Chart
                data={Array.from(
                  new Map(
                    history.data
                      .slice()
                      .reverse()
                      .map((row) => [
                        row.input.spot.observed_at,
                        {
                          date: row.input.spot.observed_at,
                          price: Number(row.input.spot.price),
                        },
                      ]),
                  ).values(),
                ).sort((a, b) => a.date.localeCompare(b.date))}
                height={210}
                lines={[
                  { key: "price", name: "Spot", area: true, color: "#f0c66b" },
                ]}
              />
            </Panel>
          )}
          <Panel title="Comparison history">
            {history.data?.length ? (
              <div className="module-list">
                {history.data.map((row) => (
                  <button
                    type="button"
                    key={row.id}
                    className={row.id === current?.id ? "selected" : ""}
                    onClick={() => {
                      setEntry(row);
                      setCopied(false);
                    }}
                  >
                    <Coins size={16} />
                    <span>
                      {row.input.product}
                      <small>
                        {dateLabel(row.created_at)} · {row.input.retail.source}
                      </small>
                    </span>
                    <b>{percent(row.result.premium_pct / 100, true)}</b>
                  </button>
                ))}
              </div>
            ) : (
              <Empty>No saved gold comparisons.</Empty>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
