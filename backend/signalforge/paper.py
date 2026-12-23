"""Long-only paper accounting reconstructed from an append-only fill ledger."""

from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field

Money = Decimal
D = Decimal


class OrderInput(BaseModel):
    symbol: str = Field(pattern=r"^[A-Z][A-Z0-9.\-]{0,11}$")
    side: str = Field(pattern=r"^(buy|sell)$")
    quantity: int = Field(ge=1, le=1_000_000_000)
    reference_price: Money = Field(gt=0, le=1_000_000, decimal_places=6)
    rationale: str = Field(min_length=1, max_length=1000)


class FillInput(BaseModel):
    quantity: int = Field(ge=1, le=1_000_000_000)
    price: Money = Field(gt=0, le=1_000_000, decimal_places=6)
    fee: Money = Field(default=D(0), ge=0, le=1_000_000, decimal_places=6)
    origin: str = Field(default="simulated", pattern=r"^(simulated|manual)$")


class OrderAction(BaseModel):
    action: str = Field(pattern=r"^(approved|rejected|canceled)$")


class SignalOrder(BaseModel):
    experiment_id: UUID


class Note(BaseModel):
    note: str = Field(max_length=10000)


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
    cash = conn.execute("SELECT opening_cash FROM paper_account WHERE id=1").fetchone()["opening_cash"]
    opening = cash
    positions = {}
    realized = D(0)
    for fill in fills:
        row = positions.setdefault(fill["symbol"], {"quantity": 0, "basis": D(0), "realized": D(0)})
        principal = fill["price"] * fill["quantity"]
        if fill["side"] == "buy":
            cost = principal + fill["fee"]
            cash -= cost
            row["basis"] += cost
            row["quantity"] += fill["quantity"]
        else:
            released = row["basis"] * fill["quantity"] / row["quantity"]
            proceeds = principal - fill["fee"]
            row["basis"] -= released
            row["quantity"] -= fill["quantity"]
            cash += proceeds
            row["realized"] += proceeds - released
            realized += proceeds - released
        fill["cash_after"] = cash
    return cash, opening, positions, realized, fills


def portfolio(conn):
    cash, opening, holdings, realized, fills = ledger(conn)
    positions = []
    for symbol, row in holdings.items():
        if not row["quantity"]:
            continue
        mark = conn.execute(
            """
            SELECT b.close,b.date,d.adjustment FROM datasets d JOIN bars b ON b.dataset_id=d.id
            WHERE d.symbol=%s ORDER BY b.date DESC,d.created_at DESC LIMIT 1
        """,
            (symbol,),
        ).fetchone()
        if not mark:
            last = next(fill for fill in reversed(fills) if fill["symbol"] == symbol)
            mark = {"close": last["price"], "date": last["occurred_at"].date(), "adjustment": "fill"}
        positions.append(
            {
                "symbol": symbol,
                "quantity": row["quantity"],
                "basis": float(row["basis"]),
                "average_cost": float(row["basis"] / row["quantity"]),
                "mark": float(mark["close"]),
                "mark_date": mark["date"],
                "mark_source": mark["adjustment"],
                "value": float(mark["close"] * row["quantity"]),
                "unrealized": float(mark["close"] * row["quantity"] - row["basis"]),
            }
        )
    equity = float(cash) + sum(position["value"] for position in positions)
    for position in positions:
        position["weight"] = position["value"] / equity if equity else 0
    return {
        "cash": float(cash),
        "opening_cash": float(opening),
        "equity": equity,
        "realized": float(realized),
        "positions": positions,
        "fills": fills,
        "reconciled": cash >= 0 and all(row["quantity"] >= 0 for row in holdings.values()),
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


def record_fill(conn, order, fill):
    if order["status"] not in {"approved", "partially filled"}:
        raise ValueError("Approve the order before recording a fill.")
    filled = conn.execute(
        "SELECT COALESCE(sum(quantity),0) AS quantity FROM paper_fills WHERE order_id=%s",
        (order["id"],),
    ).fetchone()["quantity"]
    if filled + fill.quantity > order["quantity"]:
        raise ValueError("Fill quantity exceeds the remaining order quantity.")
    cash, _, positions, _, _ = ledger(conn)
    amount = fill.price * fill.quantity
    if order["side"] == "buy" and amount + fill.fee > cash:
        raise ValueError("Fill exceeds available paper cash.")
    if order["side"] == "sell":
        if fill.quantity > positions.get(order["symbol"], {}).get("quantity", 0):
            raise ValueError("Fill exceeds available shares.")
        if cash + amount < fill.fee:
            raise ValueError("Sale fees exceed proceeds and available cash.")
    row = conn.execute(
        """
        INSERT INTO paper_fills (order_id,quantity,price,fee,origin)
        VALUES (%s,%s,%s,%s,%s) RETURNING *
    """,
        (order["id"], fill.quantity, fill.price, fill.fee, fill.origin),
    ).fetchone()
    status = "filled" if filled + fill.quantity == order["quantity"] else "partially filled"
    conn.execute("UPDATE paper_orders SET status=%s WHERE id=%s", (status, order["id"]))
    return row
