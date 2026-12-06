"""Logging: a rotating text log plus a CSV ledger of trades and decisions."""

from __future__ import annotations

import csv
import logging
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path

CSV_HEADER = [
    "ts_utc",
    "event",        # DECISION | TRADE | RISK | INFO
    "symbol",
    "signal",       # BUY | SELL | HOLD | ""
    "action",       # bought | sold | skipped | halted | ""
    "price",
    "amount",
    "fee",
    "cash",
    "position",
    "equity",
    "note",
]


def setup_logger(log_dir: str | Path, name: str = "sol_btc_bot") -> logging.Logger:
    """Create a logger writing to console and a rotating file in ``log_dir``."""
    log_dir = Path(log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)

    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    logger.propagate = False

    fmt = logging.Formatter("%(asctime)s %(levelname)-7s %(message)s")

    file_handler = RotatingFileHandler(
        log_dir / "bot.log", maxBytes=1_000_000, backupCount=5, encoding="utf-8"
    )
    file_handler.setFormatter(fmt)
    logger.addHandler(file_handler)

    console = logging.StreamHandler()
    console.setFormatter(fmt)
    logger.addHandler(console)

    return logger


class TradeLedger:
    """Append-only CSV of every decision and trade."""

    def __init__(self, log_dir: str | Path, filename: str = "trades.csv") -> None:
        self.path = Path(log_dir) / filename
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            with open(self.path, "w", newline="", encoding="utf-8") as fh:
                csv.writer(fh).writerow(CSV_HEADER)

    def record(
        self,
        event: str,
        symbol: str = "",
        signal: str = "",
        action: str = "",
        price: float | str = "",
        amount: float | str = "",
        fee: float | str = "",
        cash: float | str = "",
        position: float | str = "",
        equity: float | str = "",
        note: str = "",
    ) -> None:
        row = [
            datetime.now(timezone.utc).isoformat(timespec="seconds"),
            event, symbol, signal, action,
            price, amount, fee, cash, position, equity, note,
        ]
        with open(self.path, "a", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerow(row)
