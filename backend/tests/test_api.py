from datetime import UTC, datetime, timedelta
from os import getenv
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo
from signalforge.api import app
from signalforge.market import demo_bars, to_csv


@pytest.fixture
def client(monkeypatch):
    dsn = getenv("SIGNALFORGE_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("Set SIGNALFORGE_TEST_DATABASE_URL to run PostgreSQL integration tests.")
    schema = "test_" + uuid4().hex
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        monkeypatch.setenv("DATABASE_URL", make_conninfo(dsn, options=f"-c search_path={schema}"))
        try:
            with TestClient(app) as test_client:
                yield test_client
        finally:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


def test_import_run_report_and_rerun(client):
    dataset = {
        "symbol": "TEST",
        "name": "Test series",
        "source": "Synthetic fixture",
        "adjustment": "raw",
        "csv_text": to_csv(demo_bars()),
    }
    first = client.post("/api/datasets", json=dataset)
    assert first.status_code == 201, first.text
    item = first.json()
    assert client.post("/api/datasets", json=dataset).json()["id"] == item["id"]
    assert client.get("/api/datasets/" + item["id"] + "/csv").text == dataset["csv_text"]
    config = {"dataset_id": item["id"], "hypothesis": "A reproducible test", "fast": 12, "slow": 38}
    first_run = client.post("/api/experiments", json=config)
    another = client.post("/api/experiments", json=config)
    assert first_run.status_code == another.status_code == 201, first_run.text
    experiment = first_run.json()
    assert experiment["result"] == another.json()["result"]
    path = "/api/experiments/" + experiment["id"]
    assert client.put(path + "/note", json={"note": "Test conclusion"}).status_code == 200
    report = client.get(path + "/report?download=true")
    assert report.status_code == 200
    assert "Test conclusion" in report.text and item["fingerprint"] in report.text


def test_paper_requires_review_and_preserves_cash_and_inventory(client):
    draft = {"symbol": "TEST", "side": "buy", "quantity": 4, "reference_price": "50", "rationale": "Test"}
    proposed = client.post("/api/paper/orders", json=draft)
    assert proposed.status_code == 201, proposed.text
    path = "/api/paper/orders/" + proposed.json()["id"]
    fill = {"quantity": 2, "price": "50", "fee": "1"}
    assert client.post(path + "/fills", json=fill).status_code == 422
    assert client.patch(path, json={"action": "approved"}).status_code == 200
    assert client.post(path + "/fills", json=fill | {"price": "1000000"}).status_code == 422
    assert client.post(path + "/fills", json=fill).status_code == 201
    partial = client.get("/api/paper").json()
    assert partial["orders"][0]["status"] == "partially filled"
    assert client.post(path + "/fills", json=fill).status_code == 201
    assert client.post(path + "/fills", json=fill).status_code == 422
    portfolio = client.get("/api/paper").json()
    assert portfolio["cash"] == 99798
    assert portfolio["positions"][0]["quantity"] == 4
    assert portfolio["reconciled"]
    assert client.get("/api/paper/orders.csv").status_code == 200
    sell = client.post("/api/paper/orders", json=draft | {"side": "sell", "quantity": 5})
    sell_path = "/api/paper/orders/" + sell.json()["id"]
    assert client.patch(sell_path, json={"action": "approved"}).status_code == 200
    assert client.post(sell_path + "/fills", json=fill | {"quantity": 5}).status_code == 422
    assert client.post(sell_path + "/fills", json=fill | {"quantity": 4, "price": "55"}).status_code == 201
    portfolio = client.get("/api/paper").json()
    assert portfolio["cash"] == 100017
    assert portfolio["realized"] == 17
    assert not portfolio["positions"]


def test_gold_history_and_cross_origin_write_rejection(client):
    now = (datetime.now(UTC) - timedelta(seconds=5)).isoformat()
    payload = {
        "spot": {"price": "3000", "source": "Manual", "observed_at": now},
        "retail": {"price": "3120", "source": "Costco", "observed_at": now},
        "product": "Gold bar",
        "fine_weight": "1",
        "reward_percent": "4",
        "tax": "0",
        "shipping": "0",
        "fees": "0",
        "availability": "In stock",
    }
    assert (
        client.post("/api/gold", json=payload, headers={"origin": "https://example.com"}).status_code == 403
    )
    assert client.get("/api/gold").json() == []
    saved = client.post("/api/gold", json=payload)
    assert saved.status_code == 201, saved.text
    row = saved.json()
    assert row["result"]["effective"] == 2995.2
    assert "Gold update" in row["result"]["message"]
    assert client.get("/api/gold").json()[0]["id"] == row["id"]
