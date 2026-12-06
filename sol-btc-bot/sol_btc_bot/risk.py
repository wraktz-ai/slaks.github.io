"""Risk controls: position sizing, daily loss cap, and a file kill switch.

All rules are deterministic and testable. The clock (``today``) is injectable
so the daily-loss logic can be exercised without waiting a day.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from pathlib import Path


@dataclass
class RiskDecision:
    allowed: bool
    reason: str = ""


class RiskManager:
    def __init__(
        self,
        position_fraction: float,
        daily_loss_cap: float,
        stop_file: str | Path,
    ) -> None:
        if not 0 < position_fraction <= 1:
            raise ValueError("position_fraction must be in (0, 1]")
        if not 0 <= daily_loss_cap < 1:
            raise ValueError("daily_loss_cap must be in [0, 1)")
        self.position_fraction = float(position_fraction)
        self.daily_loss_cap = float(daily_loss_cap)
        self.stop_file = Path(stop_file)

        self._current_day: date | None = None
        self._day_start_equity: float | None = None
        self._halted_today = False

    # -- position sizing ---------------------------------------------------
    def position_size(self, equity: float, price: float) -> float:
        """Base-currency amount to buy: a fixed fraction of equity / price."""
        if equity <= 0 or price <= 0:
            return 0.0
        return (equity * self.position_fraction) / price

    # -- kill switch -------------------------------------------------------
    def kill_switch_active(self) -> bool:
        """True if a file named ``STOP`` exists in the project root."""
        return self.stop_file.exists()

    # -- daily loss cap ----------------------------------------------------
    def start_day(self, equity: float, today: date | None = None) -> None:
        """Begin (or roll over to) a trading day, anchoring the loss baseline."""
        self._current_day = today or date.today()
        self._day_start_equity = float(equity)
        self._halted_today = False

    def _maybe_rollover(self, equity: float, today: date) -> None:
        if self._current_day is None or today != self._current_day:
            self.start_day(equity, today)

    def daily_loss_exceeded(self, equity: float, today: date | None = None) -> bool:
        """True once equity has fallen by >= daily_loss_cap from the day's start."""
        today = today or date.today()
        self._maybe_rollover(equity, today)
        assert self._day_start_equity is not None
        if self._day_start_equity <= 0:
            return False
        drawdown = (self._day_start_equity - equity) / self._day_start_equity
        if drawdown >= self.daily_loss_cap:
            self._halted_today = True
        return self._halted_today

    # -- combined gate -----------------------------------------------------
    def check(self, equity: float, today: date | None = None) -> RiskDecision:
        """Single gate the bot consults before acting on any signal."""
        if self.kill_switch_active():
            return RiskDecision(False, f"kill switch active ({self.stop_file} exists)")
        if self.daily_loss_exceeded(equity, today):
            return RiskDecision(
                False,
                f"daily loss cap hit "
                f"(>= {self.daily_loss_cap:.1%} down from day start {self._day_start_equity:.2f})",
            )
        return RiskDecision(True, "ok")

    @property
    def day_start_equity(self) -> float | None:
        return self._day_start_equity
