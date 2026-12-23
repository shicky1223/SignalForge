import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Clipboard,
  Coins,
  MessageCircle,
  RefreshCw,
  Scale,
} from "lucide-react";
import {
  api,
  dateLabel,
  money,
  percent,
  useCommand,
  useResource,
  type GoldEntry,
  type GoldInput,
  type Quote,
} from "./model";
import {
  Action,
  Chart,
  Empty,
  Issue,
  Metric,
  PageTitle,
  Panel,
  Skeleton,
} from "./ui";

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
