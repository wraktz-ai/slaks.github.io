"""Backtest the SMA crossover strategy over historical candles.

Replays candles through the *same* PaperBroker and RiskManager the live/paper
loop uses, so backtest behaviour matches runtime behaviour (including the 25%
position sizing). Reports total return, trade count, win rate, max drawdown,
and a buy-and-hold comparison, and saves an equity-curve PNG.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, asdict
from pathlib import Path

import pandas as pd

from .config import Config
from .paper_broker import PaperBroker
from .risk import RiskManager
from .strategy import BUY, SELL, generate_signals


@dataclass
class BacktestResult:
    symbol: str
    timeframe: str
    fast_period: int
    slow_period: int
    start: str
    end: str
    candles: int
    starting_equity: float
    final_equity: float
    total_return: float          # fraction, e.g. 0.42 == +42%
    num_trades: int              # completed round trips (sells)
    wins: int
    win_rate: float              # fraction of round trips that were profitable
    max_drawdown: float          # fraction, negative or zero
    buy_hold_return: float       # fraction
    fees_paid: float
    equity_png: str | None = None

    def as_dict(self) -> dict:
        return asdict(self)


def _max_drawdown(equity: pd.Series) -> float:
    if equity.empty:
        return 0.0
    running_max = equity.cummax()
    drawdown = equity / running_max - 1.0
    return float(drawdown.min())


def run_backtest(
    df: pd.DataFrame,
    config: Config,
    equity_png: str | os.PathLike | None = None,
) -> tuple[BacktestResult, pd.DataFrame]:
    """Run the strategy over ``df`` and return (result, per-bar frame).

    The returned frame carries the signals plus an ``equity`` column and a
    ``buy_hold`` benchmark column, suitable for plotting or inspection.
    """
    if df.empty:
        raise ValueError("no candles to backtest")

    signals = generate_signals(df, config.fast_period, config.slow_period)

    broker = PaperBroker(
        starting_cash=config.starting_cash,
        fees=config.fees,
        slippage=config.slippage,
        symbol=config.symbol,
    )
    # Kill switch / daily cap are runtime concerns; the backtest exercises the
    # position sizing only (no STOP file lookups against the live filesystem).
    risk = RiskManager(
        position_fraction=config.position_fraction,
        daily_loss_cap=config.daily_loss_cap,
        stop_file=Path(config.project_root) / "__backtest_no_stop__",
    )

    equities: list[float] = []
    fees_paid = 0.0

    for row in signals.itertuples():
        price = float(row.close)
        signal = int(row.signal)

        if signal == BUY and broker.position == 0.0:
            equity_now = broker.equity(price)
            size = risk.position_size(equity_now, price)
            if size > 0:
                fill = broker.buy(price, size)
                fees_paid += fill.fee
        elif signal == SELL and broker.position > 0.0:
            fill = broker.close(price)
            if fill is not None:
                fees_paid += fill.fee

        equities.append(broker.equity(price))

    signals = signals.copy()
    signals["equity"] = equities

    first_close = float(signals["close"].iloc[0])
    last_close = float(signals["close"].iloc[-1])
    signals["buy_hold"] = config.starting_cash * (signals["close"] / first_close)

    equity_series = signals["equity"]
    starting_equity = config.starting_cash
    final_equity = float(equity_series.iloc[-1])

    num_trades = sum(1 for f in broker.fills if f.side == "sell")
    wins = sum(1 for f in broker.fills if f.side == "sell" and f.realized_pnl > 0)

    result = BacktestResult(
        symbol=config.symbol,
        timeframe=config.timeframe,
        fast_period=config.fast_period,
        slow_period=config.slow_period,
        start=str(signals.index[0]),
        end=str(signals.index[-1]),
        candles=len(signals),
        starting_equity=starting_equity,
        final_equity=final_equity,
        total_return=final_equity / starting_equity - 1.0,
        num_trades=num_trades,
        wins=wins,
        win_rate=(wins / num_trades) if num_trades else 0.0,
        max_drawdown=_max_drawdown(equity_series),
        buy_hold_return=last_close / first_close - 1.0,
        fees_paid=fees_paid,
    )

    if equity_png is not None:
        result.equity_png = _plot_equity(signals, config, equity_png)

    return result, signals


def _plot_equity(signals: pd.DataFrame, config: Config, out_path: str | os.PathLike) -> str:
    # Import here so matplotlib is only required when actually plotting.
    import matplotlib
    matplotlib.use("Agg")  # headless
    import matplotlib.pyplot as plt

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    fig, ax = plt.subplots(figsize=(11, 6))
    ax.plot(signals.index, signals["equity"], label="Strategy equity", linewidth=1.6)
    ax.plot(
        signals.index,
        signals["buy_hold"],
        label="Buy & hold",
        linewidth=1.2,
        alpha=0.7,
        linestyle="--",
    )
    ax.set_title(
        f"{config.symbol} {config.timeframe} — SMA {config.fast_period}/{config.slow_period} "
        f"(fees {config.fees:.2%}, slippage {config.slippage:.2%})"
    )
    ax.set_xlabel("Date (UTC)")
    ax.set_ylabel(f"Equity ({config.symbol.split('/')[-1]})")
    ax.legend(loc="best")
    ax.grid(True, alpha=0.3)
    fig.autofmt_xdate()
    fig.tight_layout()
    fig.savefig(out_path, dpi=120)
    plt.close(fig)
    return str(out_path)


def format_report(result: BacktestResult) -> str:
    """Human-readable, fixed-width summary of a backtest."""
    r = result
    edge = r.total_return - r.buy_hold_return
    lines = [
        "=" * 56,
        f" Backtest: {r.symbol}  {r.timeframe}  SMA {r.fast_period}/{r.slow_period}",
        "=" * 56,
        f" Period            : {r.start}  ->  {r.end}",
        f" Candles           : {r.candles}",
        f" Starting equity   : {r.starting_equity:,.2f}",
        f" Final equity      : {r.final_equity:,.2f}",
        f" Total return      : {r.total_return:+.2%}",
        f" Buy & hold return : {r.buy_hold_return:+.2%}",
        f" Edge vs B&H       : {edge:+.2%}",
        f" Trades (round trip): {r.num_trades}",
        f" Win rate          : {r.win_rate:.1%}  ({r.wins}/{r.num_trades})",
        f" Max drawdown      : {r.max_drawdown:.2%}",
        f" Fees paid         : {r.fees_paid:,.2f}",
    ]
    if r.equity_png:
        lines.append(f" Equity curve      : {r.equity_png}")
    lines.append("=" * 56)
    return "\n".join(lines)
