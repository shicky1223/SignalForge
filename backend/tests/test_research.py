from datetime import UTC, date, datetime, timedelta
from uuid import UUID

import pytest
from signalforge import gold, market, research

DEMO_ID = UUID(int=1)


def config(**kwargs):
    values = {
        "dataset_id": DEMO_ID,
        "hypothesis": "Verify execution",
        "fast": 2,
        "slow": 4,
        "capital": 1000,
        "commission": 1,
        "slippage_bps": 0,
    }
    return research.BacktestConfig(**(values | kwargs))


def test_hand_calculated_next_open_and_accounting():
    closes = [10, 12, 14, 16, 9, 8, 7, 6, 7, 8, 9, 10]
    bars = [
        {
            "date": (date(2025, 1, 1) + timedelta(days=i)).isoformat(),
            "open": close if i != 4 else 20,
            "close": close,
        }
        for i, close in enumerate(closes)
    ]
    indicators = research.indicators(bars, 2, 4)
    assert indicators[2]["target"] is None
    assert indicators[3]["fast"] == 15
    assert indicators[3]["slow"] == 13
    result = research.run_backtest(bars, config())
    buy = result["trades"][0]
    assert (buy["side"], buy["price"], buy["quantity"], buy["cash"]) == ("buy", 20, 49, 19)
    assert (buy["signal_date"], buy["fill_date"]) == ("2025-01-04", "2025-01-05")
    assert result["series"][4]["equity"] == 19 + 49 * 9
    assert result["metrics"]["costs"] >= 1
    assert all(
        row["cash"] >= 0 and row["equity"] == row["cash"] + row["shares"] * row["close"]
        for row in result["series"]
    )


def test_repeatability_costs_and_training_handoff():
    bars = market.demo_bars()
    settings = config(fast=12, slow=38, commission=1, slippage_bps=5)
    original = research.run_backtest(bars, settings)
    assert original == research.run_backtest(bars, settings)
    assert original["metrics"]["costs"] > 0
    altered = [bar.copy() for bar in bars]
    altered[-1]["close"] *= 1.2
    rerun = research.run_backtest(altered, settings)
    assert original["splits"][:2] == rerun["splits"][:2]
    assert original["sensitivity"] == rerun["sensitivity"]
    assert original["splits"][-1] != rerun["splits"][-1]
    zero_costs = research.run_backtest(bars, settings.model_copy(update={"commission": 0, "slippage_bps": 0}))
    assert zero_costs["metrics"]["costs"] == 0
    assert zero_costs["metrics"]["ending_equity"] > original["metrics"]["ending_equity"]


@pytest.mark.parametrize(
    "bad",
    [
        "2025-01-03,1,2,0,1,10",
        "2025-01-02,1,2,1,1,10",
        "2025-01-01,1,2,1,1,10",
        "2025-01-03,NaN,2,1,1,10",
        "2025-01-03,1,0.5,1,1,10",
        "2025-01-03,1,2,1,1,-1",
    ],
)
def test_rejects_invalid_csv(bad):
    with pytest.raises(ValueError, match="Invalid CSV row"):
        market.read_csv("date,open,high,low,close,volume\n2025-01-02,1,2,1,1,10\n" + bad)


def test_gold_calculation_uses_decimal_costs_and_preserves_timestamps():
    now = datetime(2025, 5, 5, 18, tzinfo=UTC)
    info = gold.GoldInput(
        spot={"price": "3000", "source": "Test spot", "observed_at": now - timedelta(minutes=20)},
        retail={"price": "3125", "source": "Test retailer", "observed_at": now},
        product="Gold bar",
        fine_weight="1",
        tax="0",
        shipping=None,
        fees="0",
        reward_percent="4",
        reward_cap="80",
        availability="In stock",
    )
    result = gold.compare(info, now)
    assert result["effective"] == 3045
    assert result["reward"] == 80
    assert result["premium_pct"] == 1.5
    assert "shipping" in result["warnings"][0]
    assert "15 minutes" in result["message"]


def test_reward_rounding_cannot_make_gold_cost_negative():
    now = datetime(2025, 5, 5, 18, tzinfo=UTC)
    info = gold.GoldInput(
        spot={"price": "3000", "source": "Test spot", "observed_at": now},
        retail={"price": "10.006", "source": "Test retailer", "observed_at": now},
        product="Gold bar",
        fine_weight="1",
        tax="0",
        shipping="0",
        fees="0",
        reward_percent="100",
        availability="In stock",
    )
    result = gold.compare(info, now)
    assert result["upfront"] == result["reward"] == 10.01
    assert result["effective"] == 0


def test_zscore_uses_prior_closes_and_trades_at_next_open():
    closes = [10, 11, 12, 7, 9, 13, 14, 15, 16, 17, 18, 16]
    bars = [
        {
            "date": (date(2025, 1, 1) + timedelta(days=index)).isoformat(),
            "open": 8 if index == 4 else close,
            "close": close,
        }
        for index, close in enumerate(closes)
    ]
    settings = research.ZScoreConfig(
        dataset_id=DEMO_ID,
        hypothesis="A drop below the rolling reference can revert",
        strategy="zscore",
        lookback=3,
        entry_z=2,
        exit_z=0,
        capital=1000,
        commission=1,
        slippage_bps=0,
    )
    points = settings.signal_points(bars)
    assert [point["target"] for point in points[:6]] == [None, None, None, 1, 1, 0]
    assert points[3]["mean"] == 11
    assert points[3]["zscore"] == pytest.approx(-4 / (2 / 3) ** 0.5)
    flat = [{**row, "close": 10} for row in bars]
    assert all(point["zscore"] is None for point in settings.signal_points(flat))
    assert all(point["target"] == 0 for point in settings.signal_points(flat)[3:])

    result = research.run_backtest(bars, settings)
    buy, sell = result["trades"][:2]
    assert (buy["side"], buy["signal_date"], buy["fill_date"]) == ("buy", "2025-01-04", "2025-01-05")
    assert (buy["price"], buy["quantity"], buy["cash"]) == (8, 124, 7)
    assert buy["zscore"] == points[3]["zscore"]
    assert (sell["side"], sell["signal_date"], sell["fill_date"]) == ("sell", "2025-01-06", "2025-01-07")
    assert (sell["price"], sell["pnl"], sell["cash"]) == (14, 742, 1742)

    altered = [*bars[:-1], bars[-1] | {"close": 200}]
    updated = research.run_backtest(altered, settings)
    assert result["series"][:-1] == updated["series"][:-1]
    assert result["sensitivity"] == updated["sensitivity"]
    assert result["sensitivity"]
