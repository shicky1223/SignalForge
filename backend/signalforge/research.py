"""Single-asset educational backtester. All decisions use completed daily bars."""

import itertools
from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from datetime import date
from math import floor, isfinite, sqrt
from statistics import mean, stdev
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

VERSION = "sma-1.0.0"


class BacktestConfig(BaseModel):
    dataset_id: UUID
    hypothesis: str = Field(min_length=1, max_length=2000)
    fast: int = Field(default=20, ge=2, le=250)
    slow: int = Field(default=100, ge=3, le=500)
    capital: float = Field(default=100_000, ge=100, le=100_000_000)
    commission: float = Field(default=1, ge=0, le=500)
    slippage_bps: float = Field(default=5, ge=0, le=500)
    start: date | None = None
    end: date | None = None

    @model_validator(mode="after")
    def validate_windows(self):
        if not self.hypothesis.strip():
            raise ValueError("State a hypothesis before running an experiment.")
        if self.fast >= self.slow:
            raise ValueError("Fast window must be shorter than the slow window.")
        if self.start and self.end and self.start >= self.end:
            raise ValueError("Start date must be earlier than end date.")
        return self


def signals(bars, fast, slow):
    closes = [row["close"] for row in bars]
    points = []
    for end, row in enumerate(bars, start=1):
        short_sma = mean(closes[end - fast : end]) if end >= fast else None
        long_sma = mean(closes[end - slow : end]) if end >= slow else None
        points.append(
            {
                "date": row["date"],
                "close": row["close"],
                "fast": short_sma,
                "slow": long_sma,
                "target": None if long_sma is None else int(short_sma > long_sma),
            }
        )
    return points


def indicators(bars, fast, slow):
    points = signals(bars, fast, slow)
    returns = [current["close"] / prior["close"] - 1 for prior, current in itertools.pairwise(bars)]
    peak = 0.0
    for index, point in enumerate(points):
        close = point["close"]
        peak = max(peak, close)
        point.update(
            daily_return=returns[index - 1] if index else None,
            volatility=stdev(returns[index - 20 : index]) * sqrt(252) if index >= 20 else None,
            drawdown=close / peak - 1,
        )
    return points


@dataclass
class Position:
    cash: float
    quantity: int = 0
    entry_cost: float = 0.0

    def execute(self, target, opening, commission, slippage):
        if target and not self.quantity:
            price = opening * (1 + slippage)
            quantity = floor(max(0, self.cash - commission) / price)
            while quantity and quantity * price + commission > self.cash:
                quantity -= 1
            if quantity:
                self.entry_cost = quantity * price + commission
                self.cash -= self.entry_cost
                self.quantity = quantity
                return "buy", quantity, price, None
        elif not target and self.quantity:
            quantity, price = self.quantity, opening * (1 - slippage)
            proceeds = quantity * price - commission
            self.cash += proceeds
            self.quantity = 0
            return "sell", quantity, price, proceeds - self.entry_cost
        return None


def simulate(bars, points, config, first, last):
    strategy = Position(config.capital)
    benchmark = Position(config.capital)
    trades, series = [], []
    peak = config.capital
    slip = config.slippage_bps / 10_000
    benchmark.execute(1, bars[first]["open"], config.commission, slip)
    for index in range(first, last):
        bar = bars[index]
        previous = points[index - 1] if index else None
        if previous and previous["target"] is not None:
            event = strategy.execute(previous["target"], bar["open"], config.commission, slip)
            if event:
                side, quantity, price, pnl = event
                trades.append(
                    {
                        "side": side,
                        "quantity": quantity,
                        "price": price,
                        "pnl": pnl,
                        "signal_date": previous["date"],
                        "order_date": bar["date"],
                        "fill_date": bar["date"],
                        "commission": config.commission,
                        "slippage_cost": abs(price - bar["open"]) * quantity,
                        "cash": strategy.cash,
                        "shares": strategy.quantity,
                        "fast": previous["fast"],
                        "slow": previous["slow"],
                    }
                )
        equity = strategy.cash + strategy.quantity * bar["close"]
        benchmark_equity = benchmark.cash + benchmark.quantity * bar["close"]
        if not isfinite(equity) or strategy.cash < 0 or not isfinite(benchmark_equity):
            raise ValueError("Positions cannot reconcile on these inputs. Review prices and costs.")
        peak = max(peak, equity)
        series.append(
            {
                "date": bar["date"],
                "equity": equity,
                "benchmark": benchmark_equity,
                "drawdown": equity / peak - 1,
                "cash": strategy.cash,
                "shares": strategy.quantity,
                "close": bar["close"],
                "target": points[index]["target"],
            }
        )
    return series, trades


def measure(series, trades, capital, baseline=None):
    benchmark_start = capital if baseline is None else baseline
    equities = [capital, *[row["equity"] for row in series]]
    benchmarks = [benchmark_start, *[row["benchmark"] for row in series]]
    daily = [value / before - 1 for before, value in itertools.pairwise(equities) if before]
    bench_daily = [value / before - 1 for before, value in itertools.pairwise(benchmarks) if before]
    vol = stdev(daily) if len(daily) > 1 else 0
    downside = sqrt(mean(min(0, value) ** 2 for value in daily)) if daily else 0
    total = equities[-1] / capital - 1 if capital else None
    benchmark_return = benchmarks[-1] / benchmark_start - 1 if benchmark_start else None
    # Business-day annualization keeps the same convention for risk and return.
    cagr = (1 + total) ** (252 / len(series)) - 1 if total is not None else None
    peak, drawdown, duration, streak = capital, 0.0, 0, 0
    for equity in equities[1:]:
        peak = max(peak, equity)
        streak = streak + 1 if equity < peak else 0
        duration = max(duration, streak)
        if peak:
            drawdown = min(drawdown, equity / peak - 1)
    pnl = [trade["pnl"] for trade in trades if trade["pnl"] is not None]
    wins, losses = [value for value in pnl if value > 0], [value for value in pnl if value < 0]
    beta = alpha = None
    if len(daily) == len(bench_daily) and len(daily) >= 30:
        market_mean, strategy_mean = mean(bench_daily), mean(daily)
        variance = sum((value - market_mean) ** 2 for value in bench_daily)
        if variance > 0:
            beta = sum((x - strategy_mean) * (y - market_mean) for x, y in zip(daily, bench_daily)) / variance
            alpha = (strategy_mean - beta * market_mean) * 252
    average_equity = mean(equities)
    return {
        "starting_equity": capital,
        "ending_equity": equities[-1],
        "total_return": total,
        "cagr": cagr,
        "daily_volatility": vol if len(daily) > 1 else None,
        "annual_volatility": vol * sqrt(252) if len(daily) > 1 else None,
        "sharpe": mean(daily) / vol * sqrt(252) if vol else None,
        "sortino": mean(daily) / downside * sqrt(252) if downside else None,
        "max_drawdown": drawdown,
        "drawdown_duration": duration,
        "calmar": cagr / -drawdown if drawdown and cagr is not None else None,
        "hit_rate": len(wins) / len(pnl) if pnl else None,
        "average_win": mean(wins) if wins else None,
        "average_loss": mean(losses) if losses else None,
        "profit_factor": sum(wins) / -sum(losses) if losses else None,
        "exposure": sum(row["shares"] > 0 for row in series) / len(series),
        "turnover": sum(trade["quantity"] * trade["price"] for trade in trades) / average_equity
        if average_equity
        else None,
        "trade_count": len(trades),
        "benchmark_return": benchmark_return,
        "active_return": total - benchmark_return
        if total is not None and benchmark_return is not None
        else None,
        "beta": beta,
        "alpha": alpha,
        "costs": sum(trade["commission"] + trade["slippage_cost"] for trade in trades),
    }


def run_backtest(bars, config):
    dates = [bar["date"] for bar in bars]
    first = bisect_left(dates, str(config.start)) if config.start else 0
    last = bisect_right(dates, str(config.end)) if config.end else len(dates)
    if last - first < 10:
        raise ValueError("The selected range must contain at least 10 bars.")
    if last <= config.slow:
        raise ValueError("Use a longer dataset or shorter slow window to warm up the strategy.")
    points = indicators(bars[:last], config.fast, config.slow)
    series, trades = simulate(bars, points, config, first, last)
    train, validation = int(len(series) * 0.60), int(len(series) * 0.80)
    splits = []
    for name, start, end in (
        ("Train", 0, train),
        ("Validation", train, validation),
        ("Test", validation, len(series)),
    ):
        segment = series[start:end]
        start_date, end_date = segment[0]["date"], segment[-1]["date"]
        split_trades = [trade for trade in trades if start_date <= trade["fill_date"] <= end_date]
        capital = series[start - 1]["equity"] if start else config.capital
        benchmark = series[start - 1]["benchmark"] if start else config.capital
        splits.append(
            {
                "name": name,
                "start": start_date,
                "end": end_date,
                "metrics": measure(segment, split_trades, capital, benchmark),
            }
        )

    sensitivity = []
    train_end = first + train
    for fast in sorted({max(2, config.fast // 2), config.fast, min(250, config.fast * 2)}):
        for slow in sorted({max(3, config.slow // 2), config.slow, min(500, config.slow * 2)}):
            if fast >= slow or slow >= train_end:
                continue
            variant = config.model_copy(update={"fast": fast, "slow": slow})
            train_series, _ = simulate(bars, signals(bars[:train_end], fast, slow), variant, first, train_end)
            sensitivity.append(
                {"fast": fast, "slow": slow, "total_return": train_series[-1]["equity"] / config.capital - 1}
            )
    warnings = [
        "Single asset with daily bars. Gaps, liquidity, dividends and survivorship need separate review.",
        "The split is chronological (60/20/20). Tuning on validation or test results invalidates holdout claims.",
    ]
    if first < config.slow:
        warnings.append("The strategy stays in cash during warm-up. Buy and hold starts on the first open.")
    return {
        "series": series,
        "trades": trades,
        "metrics": measure(series, trades, config.capital),
        "splits": splits,
        "sensitivity": sensitivity,
        "warnings": warnings,
        "latest_signal": points[-1],
    }
