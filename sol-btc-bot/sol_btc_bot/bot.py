"""Main trading loop: poll candles, compute signal, check risk, execute, log.

Works identically for paper and live brokers (same interface). Ctrl+C exits
cleanly. The STOP kill-switch file and the daily loss cap are checked before
every action.
"""

from __future__ import annotations

import signal as signal_module
import time
from datetime import date, datetime, timezone
from pathlib import Path

from .config import Config
from .data import fetch_recent, make_exchange
from .journal import TradeLedger, setup_logger
from .paper_broker import PaperBroker
from .risk import RiskManager
from .strategy import BUY, HOLD, SELL, latest_signal

_SIGNAL_NAME = {BUY: "BUY", SELL: "SELL", HOLD: "HOLD"}


class TradingBot:
    def __init__(self, config: Config, broker, data_exchange=None) -> None:
        self.config = config
        self.broker = broker
        # A public (keyless) exchange handle is enough for candle data.
        self.data_exchange = data_exchange or make_exchange(config.exchange)

        log_dir = Path(config.project_root) / "logs"
        self.log = setup_logger(log_dir)
        self.ledger = TradeLedger(log_dir)
        self.risk = RiskManager(
            position_fraction=config.position_fraction,
            daily_loss_cap=config.daily_loss_cap,
            stop_file=config.stop_file,
        )
        self._running = False
        # Enough candles to warm up the slow SMA with headroom.
        self._lookback = config.slow_period * 3 + 10

    # -- lifecycle ---------------------------------------------------------
    def _install_signal_handlers(self) -> None:
        def _handle(signum, _frame):
            self.log.info("received signal %s — shutting down cleanly", signum)
            self._running = False
        signal_module.signal(signal_module.SIGINT, _handle)
        signal_module.signal(signal_module.SIGTERM, _handle)

    def run(self, max_iterations: int | None = None) -> None:
        """Run the poll loop. ``max_iterations`` bounds it for tests/demos."""
        self._install_signal_handlers()
        self._running = True

        # Anchor the daily loss baseline at startup.
        try:
            price0 = self._latest_price()
            self.risk.start_day(self.broker.equity(price0))
        except Exception as err:  # pragma: no cover - network dependent
            self.log.warning("could not fetch initial price: %s", err)

        self.log.info(
            "starting %s bot on %s %s  SMA %d/%d  fraction %.0f%%  daily-cap %.0f%%",
            self.broker.name, self.config.symbol, self.config.timeframe,
            self.config.fast_period, self.config.slow_period,
            self.config.position_fraction * 100, self.config.daily_loss_cap * 100,
        )
        self.ledger.record("INFO", symbol=self.config.symbol, note=f"{self.broker.name} start")

        iterations = 0
        while self._running:
            try:
                self.step()
            except Exception as err:  # pragma: no cover - network dependent
                self.log.error("iteration error: %s", err)
            iterations += 1
            if max_iterations is not None and iterations >= max_iterations:
                break
            if not self._running:
                break
            self._sleep(self.config.poll_interval_seconds)

        self.log.info("bot stopped after %d iterations", iterations)

    def _sleep(self, seconds: float) -> None:
        # Sleep in small slices so Ctrl+C is responsive.
        end = time.time() + seconds
        while self._running and time.time() < end:
            time.sleep(min(0.5, max(0.0, end - time.time())))

    # -- one poll iteration ------------------------------------------------
    def step(self) -> None:
        df = fetch_recent(
            self.data_exchange,
            self.config.symbol,
            self.config.timeframe,
            days=self._lookback_days(),
        )
        if len(df) < self.config.slow_period + 1:
            self.log.info("not enough candles yet (%d) — waiting", len(df))
            return

        price = float(df["close"].iloc[-1])
        sig = latest_signal(df, self.config.fast_period, self.config.slow_period)
        equity = self.broker.equity(price)
        today = date.today()

        decision = self.risk.check(equity, today)
        self.log.info(
            "candle %s  price %.6f  signal %s  equity %.2f  pos %.6f",
            df.index[-1], price, _SIGNAL_NAME.get(sig, "?"), equity, self.broker.position,
        )
        self.ledger.record(
            "DECISION", symbol=self.config.symbol, signal=_SIGNAL_NAME.get(sig, "?"),
            price=price, equity=round(equity, 2), position=self.broker.position,
            note=decision.reason,
        )

        if not decision.allowed:
            self.log.warning("risk gate blocks trading: %s", decision.reason)
            self.ledger.record("RISK", symbol=self.config.symbol, action="halted", note=decision.reason)
            return

        self._act_on_signal(sig, price, equity)

    def _act_on_signal(self, sig: int, price: float, equity: float) -> None:
        if sig == BUY and self.broker.position == 0.0:
            size = self.risk.position_size(equity, price)
            if size <= 0:
                return
            fill = self.broker.buy(price, size)
            self._log_fill("bought", sig, fill)
        elif sig == SELL and self.broker.position > 0.0:
            fill = self.broker.close(price)
            if fill is not None:
                self._log_fill("sold", sig, fill)
        else:
            self.log.info("no action (signal %s, position %.6f)", _SIGNAL_NAME.get(sig), self.broker.position)

    def _log_fill(self, action: str, sig: int, fill) -> None:
        self.log.info(
            "%s %.6f %s @ %.6f (fee %.4f)  cash %.2f  pos %.6f",
            action, fill.base_amount, self.config.symbol, fill.fill_price,
            fill.fee, fill.cash_after, fill.position_after,
        )
        self.ledger.record(
            "TRADE", symbol=self.config.symbol, signal=_SIGNAL_NAME.get(sig, "?"),
            action=action, price=round(fill.fill_price, 8), amount=fill.base_amount,
            fee=round(fill.fee, 6), cash=round(fill.cash_after, 2),
            position=fill.position_after, note=f"realized={fill.realized_pnl:.4f}",
        )

    # -- helpers -----------------------------------------------------------
    def _latest_price(self) -> float:
        df = fetch_recent(
            self.data_exchange, self.config.symbol, self.config.timeframe,
            days=self._lookback_days(),
        )
        return float(df["close"].iloc[-1])

    def _lookback_days(self) -> float:
        from .data import timeframe_ms
        ms = timeframe_ms(self.config.timeframe)
        return (ms * self._lookback) / 86_400_000.0


def build_paper_bot(config: Config) -> TradingBot:
    broker = PaperBroker(
        starting_cash=config.starting_cash,
        fees=config.fees,
        slippage=config.slippage,
        symbol=config.symbol,
    )
    return TradingBot(config, broker)
