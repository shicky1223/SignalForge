"""Local SignalForge API for research, paper trading and Gold Desk."""

import itertools
import math
import os
import platform
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from http.client import HTTPException as ProviderHTTPError
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from psycopg.types.json import Jsonb
from starlette.middleware.trustedhost import TrustedHostMiddleware

from signalforge import gold, market, paper, research
from signalforge.db import connect, migrate


def dependency():
    with connect() as conn:
        yield conn


DB = Depends(dependency, scope="function")


@asynccontextmanager
async def lifespan(_app):
    with connect() as conn:
        migrate(conn)
        rows = market.demo_bars()
        dataset_id = market.save_dataset(
            conn,
            "DEMO",
            "Synthetic equity study",
            "SignalForge fixture v1",
            "synthetic",
            market.to_csv(rows),
            rows,
        )
        if not conn.execute("SELECT id FROM experiments LIMIT 1").fetchone():
            config = research.BacktestConfig(
                dataset_id=dataset_id,
                fast=12,
                slow=38,
                hypothesis="A fast/slow crossover can reduce drawdowns in a synthetic series with shifting trends.",
            )
            save_run(conn, config, rows)
    yield


app = FastAPI(title="SignalForge", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])


@app.middleware("http")
async def local_writes(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        if origin and urlsplit(origin).netloc != request.headers.get("host"):
            return JSONResponse({"detail": "Cross-origin writes are disabled."}, status_code=403)
    return await call_next(request)


@app.exception_handler(ValueError)
async def validation_error(_request, error):
    return JSONResponse({"detail": str(error)}, status_code=422)


@app.exception_handler(psycopg.OperationalError)
async def unavailable_database(_request, _error):
    return JSONResponse({"detail": "PostgreSQL is unavailable."}, status_code=503)


def require(row, label):
    if not row:
        raise HTTPException(404, f"{label} was not found.")
    return row


def dataset(conn, dataset_id):
    return require(
        conn.execute(
            """
        SELECT d.id,d.symbol,d.name,d.source,d.adjustment,d.fingerprint,d.created_at,
               count(b.date) AS count,min(b.date) AS first,max(b.date) AS last
        FROM datasets d LEFT JOIN bars b ON d.id=b.dataset_id
        WHERE d.id=%s GROUP BY d.id
    """,
            (dataset_id,),
        ).fetchone(),
        "Dataset",
    )


def experiment(conn, experiment_id):
    return require(
        conn.execute(
            """
        SELECT e.*,d.symbol,d.name AS dataset_name,d.fingerprint,d.source,d.adjustment
        FROM experiments e JOIN datasets d ON e.dataset_id=d.id WHERE e.id=%s
    """,
            (experiment_id,),
        ).fetchone(),
        "Experiment",
    )


def save_run(conn, config, rows):
    try:
        result = research.run_backtest(rows, config)
    except (OverflowError, ArithmeticError) as error:
        raise ValueError("The observed price range cannot be represented by these metrics.") from error
    result["environment"] = {"python": platform.python_version(), "strategy": research.VERSION}
    joined = conn.execute(
        """
        INSERT INTO experiments (dataset_id,config,result,strategy_version)
        VALUES (%s,%s,%s,%s) RETURNING id
    """,
        (config.dataset_id, Jsonb(config.model_dump(mode="json")), Jsonb(result), research.VERSION),
    ).fetchone()
    return experiment(conn, joined["id"])


@app.get("/api/health")
def health(conn=DB):
    return conn.execute("""
        SELECT current_database() AS database,
        EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector') AS vector,
        'ready' AS status
    """).fetchone()


@app.get("/api/datasets")
def datasets(conn=DB):
    return conn.execute("""
        SELECT d.id,d.symbol,d.name,d.source,d.adjustment,d.fingerprint,d.created_at,
               count(b.date) AS count,min(b.date) AS first,max(b.date) AS last
        FROM datasets d LEFT JOIN bars b ON d.id=b.dataset_id
        GROUP BY d.id ORDER BY d.created_at DESC
    """).fetchall()


@app.post("/api/datasets", status_code=201)
def import_dataset(payload: market.DatasetImport, conn=DB):
    bars = market.read_csv(payload.csv_text)
    dataset_id = market.save_dataset(
        conn, payload.symbol, payload.name, payload.source, payload.adjustment, payload.csv_text, bars
    )
    return dataset(conn, dataset_id)


@app.get("/api/datasets/{dataset_id}")
def inspect_dataset(dataset_id: UUID, conn=DB):
    meta = dataset(conn, dataset_id)
    rows = market.load_bars(conn, dataset_id)
    returns = [row["close"] / old["close"] - 1 for old, row in itertools.pairwise(rows)]
    candidates = [
        (before["date"], after["date"])
        for before, after in itertools.pairwise(rows)
        if (date.fromisoformat(after["date"]) - date.fromisoformat(before["date"])).days > 4
    ]
    bins = [0] * 12
    lo, hi = min(returns), max(returns)
    step = (hi - lo) / len(bins) or 0.0001
    for value in returns:
        bins[min(len(bins) - 1, int((value - lo) / step))] += 1
    return dict(
        **meta,
        bars=rows,
        gaps=candidates,
        outliers=sum(abs(value) >= 0.15 for value in returns),
        distribution=[{"label": f"{(lo + i * step):.2%}", "count": count} for i, count in enumerate(bins)],
    )


@app.get("/api/datasets/{dataset_id}/csv")
def download_dataset(dataset_id: UUID, conn=DB):
    row = require(
        conn.execute("SELECT symbol,original_csv FROM datasets WHERE id=%s", (dataset_id,)).fetchone(),
        "Dataset",
    )
    return PlainTextResponse(
        row["original_csv"],
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{row["symbol"]}.csv"'},
    )


@app.get("/api/strategy/source")
def strategy_source():
    return PlainTextResponse(Path(research.__file__).read_text(encoding="utf-8"))


@app.get("/api/datasets/{dataset_id}/strategy")
def strategy(
    dataset_id: UUID, fast: int = Query(20, ge=2, le=250), slow: int = Query(100, ge=3, le=500), conn=DB
):
    if fast >= slow:
        raise ValueError("Fast window must be shorter than the slow window.")
    meta = dataset(conn, dataset_id)
    return dict(
        **meta,
        points=research.indicators(market.load_bars(conn, dataset_id), fast, slow),
        version=research.VERSION,
    )


@app.get("/api/experiments")
def experiments(conn=DB):
    return conn.execute("""
        SELECT e.id,e.config,e.note,e.strategy_version,e.created_at,e.dataset_id,d.symbol,d.adjustment,
               d.fingerprint,e.result->'metrics' AS metrics
        FROM experiments e JOIN datasets d ON e.dataset_id=d.id ORDER BY e.created_at DESC,e.id
    """).fetchall()


@app.post("/api/experiments", status_code=201)
def create_experiment(config: research.BacktestConfig, conn=DB):
    dataset(conn, config.dataset_id)
    return save_run(conn, config, market.load_bars(conn, config.dataset_id))


@app.get("/api/experiments/{experiment_id}")
def inspect_experiment(experiment_id: UUID, conn=DB):
    return experiment(conn, experiment_id)


@app.put("/api/experiments/{experiment_id}/note")
def save_note(experiment_id: UUID, payload: paper.Note, conn=DB):
    require(
        conn.execute(
            "UPDATE experiments SET note=%s WHERE id=%s RETURNING id", (payload.note, experiment_id)
        ).fetchone(),
        "Experiment",
    )
    return {"note": payload.note}


def percent(value):
    return f"{value:.2%}" if value is not None else "—"


def report_text(run):
    config, result = run["config"], run["result"]
    metrics = result["metrics"]
    splits = "\n".join(
        f"| {part['name']} | {part['start']} – {part['end']} | {percent(part['metrics']['total_return'])} "
        f"| {percent(part['metrics']['benchmark_return'])} | {percent(part['metrics']['max_drawdown'])} |"
        for part in result["splits"]
    )
    grid = (
        "\n".join(
            f"| {row['fast']} | {row['slow']} | {percent(row['total_return'])} |"
            for row in result["sensitivity"]
        )
        or "| — | — | Warm-up exceeds training window |"
    )
    warnings = "\n".join(f"- {warning}" for warning in result["warnings"])
    return f"""# {run["symbol"]} · Moving-average crossover

Run {run["id"]} · {run["created_at"].date()}

## Hypothesis

{config["hypothesis"]}

## Data and methodology

Dataset {run["dataset_name"]} ({run["adjustment"]}) from {run["source"]}.
Range {result["series"][0]["date"]} to {result["series"][-1]["date"]}.
SMA windows of {config["fast"]} and {config["slow"]} sessions.
Long when the fast SMA exceeds the slow SMA at close. Execute at the following open.
Whole shares, starting equity USD {config["capital"]:,.2f}, commission USD {config["commission"]:.2f},
and {config["slippage_bps"]:g} bps adverse slippage. Buy-and-hold uses the same entry costs.

## Results

Return {percent(metrics["total_return"])}. Buy-and-hold {percent(metrics["benchmark_return"])}.
Maximum drawdown {percent(metrics["max_drawdown"])}. Annualized volatility {percent(metrics["annual_volatility"])}.
Fill count {metrics["trade_count"]}. Modeled costs USD {metrics["costs"]:,.2f}.

| Split | Dates | Strategy | Benchmark | Max drawdown |
| --- | --- | ---: | ---: | ---: |
{splits}

## Training sensitivity

| Fast | Slow | Return |
| ---: | ---: | ---: |
{grid}

## Limitations

{warnings}
- This report provides descriptive metrics. Statistical significance is unevaluated.

## Conclusion

{run["note"] or "Record a conclusion in the experiment registry after reviewing drawdowns and robustness."}

## Reproduction

Dataset fingerprint: {run["fingerprint"]}
Strategy version: {run["strategy_version"]}
Python: {result["environment"]["python"]}
Deterministic execution.
"""


@app.get("/api/experiments/{experiment_id}/report")
def report(experiment_id: UUID, download: bool = False, conn=DB):
    content = report_text(experiment(conn, experiment_id))
    if download:
        return PlainTextResponse(
            content,
            media_type="text/markdown",
            headers={"Content-Disposition": f'attachment; filename="signalforge-{experiment_id}.md"'},
        )
    return {"markdown": content}


@app.get("/api/paper")
def portfolio(conn=DB):
    result = paper.portfolio(conn)
    result.update(
        orders=paper.orders(conn),
        journal=conn.execute("SELECT * FROM paper_journal ORDER BY created_at DESC").fetchall(),
    )
    return result


@app.post("/api/paper/orders", status_code=201)
def propose(order: paper.OrderInput, conn=DB):
    return paper.propose(conn, order)


@app.post("/api/paper/order-from-signal", status_code=201)
def propose_signal(payload: paper.SignalOrder, conn=DB):
    run = experiment(conn, payload.experiment_id)
    signal = run["result"]["latest_signal"]
    if signal["target"] is None:
        raise ValueError("This strategy still needs more warm-up data.")
    paper.lock_account(conn)
    cash, _, positions, _, _ = paper.ledger(conn)
    existing = conn.execute(
        """
        SELECT id FROM paper_orders WHERE symbol=%s AND status IN ('proposed','approved','partially filled')
    """,
        (run["symbol"],),
    ).fetchone()
    if existing:
        raise ValueError("Review or close the existing order for this symbol first.")
    held = positions.get(run["symbol"], {}).get("quantity", 0)
    close = paper.D(str(signal["close"]))
    config = run["config"]
    available = cash - paper.D(str(config["commission"]))
    modeled_price = close * (1 + paper.D(str(config["slippage_bps"])) / 10000)
    quantity = math.floor(available / modeled_price) if signal["target"] else held
    if (signal["target"] and held) or quantity <= 0:
        raise ValueError(
            "There is no position change at the latest target with current paper holdings and cash."
        )
    order = paper.OrderInput(
        symbol=run["symbol"],
        side="buy" if signal["target"] else "sell",
        quantity=min(quantity, 1_000_000_000),
        reference_price=close,
        rationale=f"SMA target from {signal['date']}. Reference is the observed close.",
    )
    return paper.propose(conn, order, run["id"], signal["target"])


@app.patch("/api/paper/orders/{order_id}")
def review_order(order_id: UUID, payload: paper.OrderAction, conn=DB):
    paper.lock_account(conn)
    order = require(conn.execute("SELECT * FROM paper_orders WHERE id=%s", (order_id,)).fetchone(), "Order")
    allowed = {
        "proposed": {"approved", "rejected", "canceled"},
        "approved": {"canceled"},
        "partially filled": {"canceled"},
    }
    if payload.action not in allowed.get(order["status"], set()):
        raise ValueError("This order cannot transition to that status.")
    return conn.execute(
        "UPDATE paper_orders SET status=%s WHERE id=%s RETURNING *", (payload.action, order_id)
    ).fetchone()


@app.post("/api/paper/orders/{order_id}/fills", status_code=201)
def fill_order(order_id: UUID, payload: paper.FillInput, conn=DB):
    paper.lock_account(conn)
    order = require(conn.execute("SELECT * FROM paper_orders WHERE id=%s", (order_id,)).fetchone(), "Order")
    return paper.record_fill(conn, order, payload)


@app.get("/api/paper/orders.csv")
def export_orders(conn=DB):
    columns = (
        "id",
        "symbol",
        "side",
        "quantity",
        "filled_quantity",
        "reference_price",
        "status",
        "created_at",
    )
    return PlainTextResponse(
        market.to_csv(paper.orders(conn), columns),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="paper-orders.csv"'},
    )


@app.post("/api/paper/journal", status_code=201)
def journal(payload: paper.Note, conn=DB):
    if not payload.note.strip():
        raise ValueError("Write a journal note first.")
    return conn.execute(
        "INSERT INTO paper_journal (note) VALUES (%s) RETURNING *", (payload.note,)
    ).fetchone()


@app.post("/api/gold/spot")
def refresh_spot():
    try:
        observation = gold.quote()
        if observation.observed_at > datetime.now(UTC):
            raise ValueError("Quote timestamp is in the future.")
        return observation
    except (OSError, ProviderHTTPError, ValueError, TypeError, KeyError, AttributeError) as error:
        raise HTTPException(502, "Gold API is unavailable. Enter a spot observation manually.") from error


@app.get("/api/gold")
def gold_history(conn=DB):
    return conn.execute("SELECT * FROM gold_comparisons ORDER BY created_at DESC LIMIT 100").fetchall()


@app.post("/api/gold", status_code=201)
def compare_gold(payload: gold.GoldInput, conn=DB):
    result = gold.compare(payload)
    return conn.execute(
        "INSERT INTO gold_comparisons (input,result) VALUES (%s,%s) RETURNING *",
        (Jsonb(jsonable_encoder(payload)), Jsonb(result)),
    ).fetchone()


frontend = Path(os.environ.get("SIGNALFORGE_WEB", Path(__file__).resolve().parents[2] / "frontend" / "dist"))
if frontend.is_dir():
    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
