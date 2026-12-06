"""Tests for the pure SMA crossover signal logic."""

import pandas as pd
import pytest

from sol_btc_bot.strategy import BUY, HOLD, SELL, compute_smas, generate_signals, latest_signal


def _frame(closes):
    idx = pd.date_range("2024-01-01", periods=len(closes), freq="1h", tz="UTC")
    return pd.DataFrame({"close": closes}, index=idx)


def test_compute_smas_values():
    close = pd.Series([1, 2, 3, 4, 5], dtype=float)
    fast, slow = compute_smas(close, fast_period=2, slow_period=3)
    # fast(2) at idx1 = mean(1,2)=1.5 ; slow(3) at idx2 = mean(1,2,3)=2.0
    assert fast.iloc[1] == pytest.approx(1.5)
    assert slow.iloc[2] == pytest.approx(2.0)
    # warmup region is NaN
    assert pd.isna(fast.iloc[0])
    assert pd.isna(slow.iloc[1])


def test_compute_smas_rejects_bad_periods():
    close = pd.Series([1.0, 2.0, 3.0])
    with pytest.raises(ValueError):
        compute_smas(close, fast_period=5, slow_period=5)
    with pytest.raises(ValueError):
        compute_smas(close, fast_period=0, slow_period=3)


def test_buy_signal_on_cross_up():
    # Prices rise so the fast SMA crosses above the slow SMA exactly once.
    closes = [10, 10, 10, 10, 10, 11, 12, 13, 14, 15, 16, 17]
    df = generate_signals(_frame(closes), fast_period=2, slow_period=4)
    buys = df.index[df["signal"] == BUY]
    sells = df.index[df["signal"] == SELL]
    assert len(buys) == 1
    assert len(sells) == 0
    # After the cross the target position is long and stays long.
    assert df["position"].iloc[-1] == 1


def test_sell_signal_on_cross_down():
    # Rise then fall -> one buy then one sell.
    closes = [10, 11, 12, 13, 14, 15, 14, 13, 12, 11, 10, 9]
    df = generate_signals(_frame(closes), fast_period=2, slow_period=4)
    buys = df.index[df["signal"] == BUY]
    sells = df.index[df["signal"] == SELL]
    assert len(buys) == 1
    assert len(sells) == 1
    assert buys[0] < sells[0]
    assert df["position"].iloc[-1] == 0


def test_no_signal_when_flat():
    df = generate_signals(_frame([10.0] * 20), fast_period=5, slow_period=10)
    assert (df["signal"] == HOLD).all()
    assert (df["position"] == 0).all()


def test_signal_is_only_at_transitions():
    closes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    df = generate_signals(_frame(closes), fast_period=2, slow_period=3)
    # At most one buy, no repeated buy signals while already long.
    assert (df["signal"] == BUY).sum() <= 1
    # Signal values are only in {-1,0,1}.
    assert set(df["signal"].unique()).issubset({-1, 0, 1})


def test_does_not_mutate_input():
    df_in = _frame([1, 2, 3, 4, 5])
    cols_before = list(df_in.columns)
    generate_signals(df_in, 2, 3)
    assert list(df_in.columns) == cols_before  # no new columns leaked back


def test_missing_close_column_raises():
    df = pd.DataFrame({"open": [1, 2, 3]})
    with pytest.raises(ValueError):
        generate_signals(df, 2, 3)


def test_latest_signal():
    closes = [10, 10, 10, 10, 11, 12, 13]
    assert latest_signal(_frame(closes), 2, 4) in (BUY, HOLD)
