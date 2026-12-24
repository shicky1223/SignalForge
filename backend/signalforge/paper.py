"""Long-only paper accounting reconstructed from an append-only fill ledger."""

from dataclasses import dataclass
from datetime import datetime, time, timedelta
from decimal import Decimal
from math import floor
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field

from signalforge.research import STRATEGY_NAMES

MAX_ORDER_QUANTITY = 1_000_000_000
REVIEW_TRANSITIONS = {
    "proposed": {"approved", "rejected", "canceled"},
    "approved": {"canceled"},
    "partially filled": {"canceled"},
}
NEW_YORK = ZoneInfo("America/New_York")


class OrderInput(BaseModel):
    symbol: str = Field(pattern=r"^[A-Z][A-Z0-9.\-]{0,11}$")
    side: str = Field(pattern=r"^(buy|sell)$")
    quantity: int = Field(ge=1, le=MAX_ORDER_QUANTITY)
    reference_price: Decimal = Field(gt=0, le=1_000_000, decimal_places=6)
    rationale: str = Field(min_length=1, max_length=1000)


class FillInput(BaseModel):
    id: UUID = Field(default_factory=uuid4)
    quantity: int = Field(ge=1, le=MAX_ORDER_QUANTITY)
    price: Decimal = Field(gt=0, le=1_000_000, decimal_places=6)
    fee: Decimal = Field(default=Decimal(0), ge=0, le=1_000_000, decimal_places=6)
    origin: str = Field(default="simulated", pattern=r"^(simulated|manual)$")


class OrderAction(BaseModel):
    action: str = Field(pattern=r"^(approved|rejected|canceled)$")


class SignalOrder(BaseModel):
    experiment_id: UUID


class Note(BaseModel):
    note: str = Field(max_length=10000)


class FillConflict(ValueError):
    """An existing fill identifier was reused for a different instruction."""


@dataclass
class Holding:
    latest_fill: dict
    quantity: int = 0
    basis: Decimal = Decimal(0)


@dataclass
class Ledger:
    opening_cash: Decimal
    cash: Decimal
    holdings: dict[str, Holding]
    realized: Decimal
    fills: list[dict]

    def quantity(self, symbol):
        holding = self.holdings.get(symbol)
        return holding.quantity if holding else 0


def orders(conn):
    return conn.execute("""
        SELECT o.*, COALESCE(sum(f.quantity),0) AS filled_quantity
        FROM paper_orders o LEFT JOIN paper_fills f ON f.order_id=o.id
        GROUP BY o.id ORDER BY o.created_at DESC, o.id
    """).fetchall()


def ledger(conn):
    fills = conn.execute("""
        SELECT f.*,o.symbol,o.side FROM paper_fills f JOIN paper_orders o ON f.order_id=o.id
        ORDER BY f.occurred_at,f.id
    """).fetchall()
    opening = conn.execute("SELECT opening_cash FROM paper_account WHERE id=1").fetchone()["opening_cash"]
    cash, realized = opening, Decimal(0)
    holdings = {}
    for fill in fills:
        holding = holdings.setdefault(fill["symbol"], Holding(fill))
        quantity = fill["quantity"]
        principal = fill["price"] * quantity
        if fill["side"] == "buy":
            cost = principal + fill["fee"]
            cash -= cost
            holding.basis += cost
            holding.quantity += quantity
        else:
            released = (
                holding.basis if quantity == holding.quantity else holding.basis * quantity / holding.quantity
            )
            proceeds = principal - fill["fee"]
            holding.basis -= released
            holding.quantity -= quantity
            cash += proceeds
            realized += proceeds - released
        fill["cash_after"] = cash
        holding.latest_fill = fill
    return Ledger(opening, cash, holdings, realized, fills)


def close_at_or_before(conn, symbols, day):
    return {
        row["symbol"]: row
        for row in conn.execute(
            """
            SELECT DISTINCT ON (d.symbol) d.symbol,b.close,b.date,d.adjustment
            FROM datasets d JOIN bars b ON b.dataset_id=d.id
            WHERE d.symbol=ANY(%s) AND b.date<=%s
              AND d.adjustment=CASE WHEN d.symbol='DEMO' THEN 'synthetic' ELSE 'raw' END
            ORDER BY d.symbol,b.date DESC,d.created_at DESC,d.id
        """,
            (symbols, day),
        ).fetchall()
    }


def portfolio(conn):
    state = ledger(conn)
    active = {symbol: holding for symbol, holding in state.holdings.items() if holding.quantity}
    now = datetime.now(NEW_YORK)
    latest_session = now.date() if now.time() >= time(16) else now.date() - timedelta(days=1)
    closes = close_at_or_before(conn, list(active), latest_session)
    positions = []
    for symbol, holding in active.items():
        last_fill = holding.latest_fill
        last_fill_time = last_fill["occurred_at"].astimezone(NEW_YORK)
        mark = closes.get(symbol)
        mark_is_stale = (
            not mark
            or mark["date"] < last_fill_time.date()
            or (mark["date"] == last_fill_time.date() and last_fill_time.time() >= time(16))
        )
        if mark_is_stale:
            mark = {"close": last_fill["price"], "date": last_fill_time.date(), "adjustment": "fill"}
        value = mark["close"] * holding.quantity
        positions.append(
            {
                "symbol": symbol,
                "quantity": holding.quantity,
                "basis": holding.basis,
                "average_cost": holding.basis / holding.quantity,
                "mark": mark["close"],
                "mark_date": mark["date"],
                "mark_source": mark["adjustment"],
                "value": value,
                "unrealized": value - holding.basis,
            }
        )
    equity = state.cash + sum(position["value"] for position in positions)
    for position in positions:
        position["weight"] = position["value"] / equity if equity else Decimal(0)
    return {
        "cash": state.cash,
        "opening_cash": state.opening_cash,
        "equity": equity,
        "realized": state.realized,
        "positions": positions,
        "fills": state.fills,
        "reconciled": state.cash >= 0 and all(holding.quantity >= 0 for holding in state.holdings.values()),
    }


def lock_account(conn):
    conn.execute("SELECT id FROM paper_account WHERE id=1 FOR UPDATE")


def propose(conn, order, experiment_id=None, target=None):
    return conn.execute(
        """
        INSERT INTO paper_orders (symbol,side,quantity,reference_price,rationale,experiment_id,target_weight)
        VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING *
    """,
        (
            order.symbol,
            order.side,
            order.quantity,
            order.reference_price,
            order.rationale,
            experiment_id,
            target,
        ),
    ).fetchone()


def propose_from_signal(conn, run):
    signal = run["result"]["latest_signal"]
    target = signal["target"]
    symbol = run["symbol"]
    if target is None:
        raise ValueError("This strategy still needs more warm-up data.")

    last = conn.execute(
        "SELECT max(date) AS date FROM bars WHERE dataset_id=%s", (run["dataset_id"],)
    ).fetchone()["date"]
    if signal["date"] != last.isoformat():
        raise ValueError("Run through the dataset’s latest session before proposing a paper order.")

    lock_account(conn)
    existing = conn.execute(
        """
        SELECT 1 FROM paper_orders WHERE symbol=%s AND status IN ('proposed','approved','partially filled')
    """,
        (symbol,),
    ).fetchone()
    if existing:
        raise ValueError("Review or close the existing order for this symbol first.")

    state = ledger(conn)
    held = state.quantity(symbol)
    close = Decimal(str(signal["close"]))
    config = run["config"]
    strategy_name = STRATEGY_NAMES[config.get("strategy", "sma")]
    available = state.cash - Decimal(str(config["commission"]))
    modeled_price = close * (1 + Decimal(str(config["slippage_bps"])) / 10000)
    quantity = floor(available / modeled_price) if target else held
    if (target and held) or quantity <= 0:
        raise ValueError(
            "There is no position change at the latest target with current paper holdings and cash."
        )

    order = OrderInput(
        symbol=symbol,
        side="buy" if target else "sell",
        quantity=min(quantity, MAX_ORDER_QUANTITY),
        reference_price=close.quantize(Decimal("0.000001")),
        rationale=f"{strategy_name} target from {signal['date']}. Reference is the observed close.",
    )
    return propose(conn, order, run["id"], target)


def review(conn, order, action):
    if action not in REVIEW_TRANSITIONS.get(order["status"], ()):
        raise ValueError("This order cannot transition to that status.")
    return conn.execute(
        "UPDATE paper_orders SET status=%s WHERE id=%s RETURNING *", (action, order["id"])
    ).fetchone()


def record_fill(conn, order, fill):
    order_id = order["id"]
    existing = conn.execute("SELECT * FROM paper_fills WHERE id=%s", (fill.id,)).fetchone()
    if existing:
        if existing["order_id"] != order_id or any(
            existing[key] != getattr(fill, key) for key in ("quantity", "price", "fee", "origin")
        ):
            raise FillConflict("This fill ID already belongs to a different instruction.")
        return existing

    if order["status"] not in {"approved", "partially filled"}:
        raise ValueError("Approve the order before recording a fill.")
    filled = conn.execute(
        "SELECT COALESCE(sum(quantity),0) AS quantity FROM paper_fills WHERE order_id=%s", (order_id,)
    ).fetchone()["quantity"]
    if filled + fill.quantity > order["quantity"]:
        raise ValueError("Fill quantity exceeds the remaining order quantity.")

    state = ledger(conn)
    amount = fill.price * fill.quantity
    if order["side"] == "buy" and amount + fill.fee > state.cash:
        raise ValueError("Fill exceeds available paper cash.")
    if order["side"] == "sell":
        if fill.quantity > state.quantity(order["symbol"]):
            raise ValueError("Fill exceeds available shares.")
        if state.cash + amount < fill.fee:
            raise ValueError("Sale fees exceed proceeds and available cash.")

    row = conn.execute(
        """
        INSERT INTO paper_fills (id,order_id,quantity,price,fee,origin)
        VALUES (%s,%s,%s,%s,%s,%s) RETURNING *
    """,
        (fill.id, order_id, fill.quantity, fill.price, fill.fee, fill.origin),
    ).fetchone()
    status = "filled" if filled + fill.quantity == order["quantity"] else "partially filled"
    conn.execute("UPDATE paper_orders SET status=%s WHERE id=%s", (status, order_id))
    return row
