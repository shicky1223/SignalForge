"""Daily OHLCV validation, immutable data snapshots, and offline fixtures."""

import csv
import hashlib
import io
import json
import math
import random
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from pydantic import BaseModel, Field

COLUMNS = ("date", "open", "high", "low", "close", "volume")
MAX_BARS = 10_000
DEMO_CSV = "Synthetic research series v1"


class DatasetImport(BaseModel):
    symbol: str = Field(pattern=r"^[A-Z][A-Z0-9.\-]{0,11}$")
    name: str = Field(min_length=1, max_length=100)
    source: str = Field(min_length=1, max_length=150)
    adjustment: str = Field(pattern=r"^(raw|adjusted)$")
    csv_text: str = Field(min_length=1, max_length=2_000_000)


def read_csv(raw):
    try:
        reader = csv.DictReader(io.StringIO(raw.removeprefix("\ufeff"), newline=""), strict=True)
        if len(reader.fieldnames or []) != len(COLUMNS) or set(reader.fieldnames or []) != set(COLUMNS):
            raise ValueError("CSV headers must be date, open, high, low, close, volume.")
        bars = []
        for row in reader:
            try:
                if None in row or any(value is None for value in row.values()):
                    raise ValueError
                day = date.fromisoformat(row["date"])
                if row["date"] != day.isoformat() or (bars and day.isoformat() <= bars[-1]["date"]):
                    raise ValueError("dates must be YYYY-MM-DD, unique, and strictly ascending")
                o, h, low, c = (Decimal(row[key]) for key in COLUMNS[1:5])
                volume = int(row["volume"])
                if not all(
                    value.is_finite() and Decimal("0.000001") <= value <= 1_000_000
                    for value in (o, h, low, c)
                ):
                    raise ValueError("prices must be finite and between 0.000001 and 1,000,000")
                if h < max(o, c) or low > min(o, c) or not 0 <= volume < 2**63:
                    raise ValueError("OHLC bounds or volume are invalid")
                bars.append(
                    dict(zip(COLUMNS, (day.isoformat(), float(o), float(h), float(low), float(c), volume)))
                )
            except (ValueError, InvalidOperation) as error:
                raise ValueError(
                    f"Invalid CSV row {reader.line_num}: {error or 'check all six fields'}."
                ) from error
            if len(bars) > MAX_BARS:
                raise ValueError(f"Import up to {MAX_BARS:,} rows per dataset.")
    except csv.Error as error:
        raise ValueError(f"Invalid CSV: {error}") from error
    if len(bars) < 2:
        raise ValueError("Import at least two daily bars.")
    return bars


def demo_bars():
    rng = random.Random(17)
    day = date(2025, 1, 2)
    close = 100.0
    bars = []
    for index in range(390):
        while day.weekday() >= 5:
            day += timedelta(days=1)
        opening = close * (1 + rng.uniform(-0.004, 0.004))
        drift = 0.0016 + 0.0044 * math.sin(index / 20)
        close = opening * (1 + drift + rng.uniform(-0.011, 0.011))
        prices = opening, max(opening, close) * 1.004, min(opening, close) * 0.996, close
        bars.append(
            dict(
                zip(
                    COLUMNS,
                    (day.isoformat(), *(round(x, 4) for x in prices), rng.randrange(800_000, 2_000_000)),
                )
            )
        )
        day += timedelta(days=1)
    return bars


def to_csv(rows, columns=COLUMNS):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue()


def save_dataset(conn, symbol, name, source, adjustment, raw, bars):
    fingerprint = hashlib.sha256(
        json.dumps([symbol, name, source, adjustment, raw], ensure_ascii=False).encode()
    ).hexdigest()
    row = conn.execute(
        """INSERT INTO datasets (symbol,name,source,adjustment,fingerprint,original_csv)
        VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (fingerprint) DO NOTHING RETURNING id""",
        (symbol, name, source, adjustment, fingerprint, raw),
    ).fetchone()
    if not row:
        return conn.execute("SELECT id FROM datasets WHERE fingerprint=%s", (fingerprint,)).fetchone()["id"]
    with conn.cursor() as cursor:
        cursor.executemany(
            "INSERT INTO bars VALUES (%s,%s,%s,%s,%s,%s,%s)",
            [(row["id"], *[bar[key] for key in COLUMNS]) for bar in bars],
        )
    return row["id"]


def load_bars(conn, dataset_id):
    rows = conn.execute(
        "SELECT date,open,high,low,close,volume FROM bars WHERE dataset_id=%s ORDER BY date",
        (dataset_id,),
    ).fetchall()
    return [
        {
            key: (value.isoformat() if key == "date" else float(value) if key != "volume" else value)
            for key, value in row.items()
        }
        for row in rows
    ]
