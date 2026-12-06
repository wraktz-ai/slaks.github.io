"""SMA crossover strategy.

Pure, side-effect-free functions over a pandas DataFrame so the signal logic
is trivial to unit test. Nothing here touches the network, the clock, or disk.

Signal convention
------------------
* ``position``: target exposure for the *next* bar: 1 = long, 0 = flat.
  Long whenever the fast SMA is strictly above the slow SMA (and both exist).
* ``signal``: the change in target position:
    +1  -> fast SMA crossed above slow SMA  -> BUY / enter long
    -1  -> fast SMA crossed below slow SMA  -> SELL / exit long
     0  -> no change
"""

from __future__ import annotations

import pandas as pd

BUY = 1
SELL = -1
HOLD = 0

REQUIRED_COLUMNS = ("close",)


def compute_smas(
    close: pd.Series, fast_period: int, slow_period: int
) -> tuple[pd.Series, pd.Series]:
    """Return (fast_sma, slow_sma) as simple moving averages of ``close``."""
    if fast_period < 1 or slow_period < 1:
        raise ValueError("periods must be >= 1")
    if fast_period >= slow_period:
        raise ValueError("fast_period must be < slow_period")
    fast = close.rolling(window=fast_period, min_periods=fast_period).mean()
    slow = close.rolling(window=slow_period, min_periods=slow_period).mean()
    return fast, slow


def generate_signals(
    df: pd.DataFrame, fast_period: int, slow_period: int
) -> pd.DataFrame:
    """Augment ``df`` with ``sma_fast``, ``sma_slow``, ``position`` and ``signal``.

    The input DataFrame must contain a ``close`` column. The original frame is
    not mutated; a copy is returned.
    """
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"DataFrame missing required columns: {missing}")

    out = df.copy()
    fast, slow = compute_smas(out["close"], fast_period, slow_period)
    out["sma_fast"] = fast
    out["sma_slow"] = slow

    # Long only while both SMAs are defined and fast > slow.
    both_defined = fast.notna() & slow.notna()
    out["position"] = ((fast > slow) & both_defined).astype(int)

    # Signal is the bar-over-bar change in target position.
    out["signal"] = out["position"].diff().fillna(0).astype(int)

    return out


def latest_signal(df: pd.DataFrame, fast_period: int, slow_period: int) -> int:
    """Convenience: signal for the most recent (last) row. Returns BUY/SELL/HOLD."""
    signals = generate_signals(df, fast_period, slow_period)
    if signals.empty:
        return HOLD
    return int(signals["signal"].iloc[-1])
