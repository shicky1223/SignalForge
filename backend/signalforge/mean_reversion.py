"""Long-or-cash targets from a close relative to the preceding closes."""

from statistics import mean, pstdev


def signals(bars, lookback, entry_z, exit_z):
    closes = [bar["close"] for bar in bars]
    points = []
    target = 0

    for index, bar in enumerate(bars):
        center = spread = zscore = None
        if index >= lookback:
            prior = closes[index - lookback : index]
            center, spread = mean(prior), pstdev(prior)
            if spread:
                zscore = (bar["close"] - center) / spread
                if zscore <= -entry_z:
                    target = 1
                elif zscore >= exit_z:
                    target = 0

        points.append(
            {
                "date": bar["date"],
                "close": bar["close"],
                "mean": center,
                "stddev": spread,
                "zscore": zscore,
                "target": target if index >= lookback else None,
            }
        )
    return points
