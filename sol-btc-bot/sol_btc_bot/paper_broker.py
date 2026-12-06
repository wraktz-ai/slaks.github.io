"""Simulated (paper) broker.

Tracks cash, position and P&L with explicit fees and slippage. Exposes the
same interface as :class:`sol_btc_bot.live_broker.LiveBroker` so the main loop
can use either interchangeably.

Interface shared with the live broker:
    buy(price, base_amount)   -> Fill
    sell(price, base_amount)  -> Fill
    close(price)              -> Fill | None   (sell entire position)
    equity(price)             -> float
    position (attribute, base units held)
    name (attribute, human label)
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Fill:
    side: str            # "buy" or "sell"
    requested_price: float
    fill_price: float    # after slippage
    base_amount: float
    fee: float
    cash_after: float
    position_after: float
    realized_pnl: float  # non-zero only on (partial) sells


class InsufficientFunds(Exception):
    """Raised when a buy would cost more cash than is available."""


class InsufficientPosition(Exception):
    """Raised when a sell asks for more base units than are held."""


@dataclass
class PaperBroker:
    starting_cash: float
    fees: float = 0.001
    slippage: float = 0.0005
    symbol: str = "SOL/USDT"
    name: str = "PAPER"

    cash: float = field(init=False)
    position: float = field(init=False, default=0.0)
    avg_entry: float = field(init=False, default=0.0)
    realized_pnl: float = field(init=False, default=0.0)
    fills: list[Fill] = field(init=False, default_factory=list)

    _EPS = 1e-9

    def __post_init__(self) -> None:
        if self.starting_cash <= 0:
            raise ValueError("starting_cash must be > 0")
        self.cash = float(self.starting_cash)

    # -- pricing helpers ---------------------------------------------------
    def _fill_price(self, side: str, price: float) -> float:
        """Apply slippage: buys fill a touch higher, sells a touch lower."""
        if price <= 0:
            raise ValueError("price must be > 0")
        if side == "buy":
            return price * (1.0 + self.slippage)
        return price * (1.0 - self.slippage)

    # -- orders ------------------------------------------------------------
    def buy(self, price: float, base_amount: float) -> Fill:
        if base_amount <= 0:
            raise ValueError("base_amount must be > 0")
        fill_price = self._fill_price("buy", price)
        notional = fill_price * base_amount
        fee = notional * self.fees
        cost = notional + fee
        if cost > self.cash + self._EPS:
            raise InsufficientFunds(
                f"buy needs {cost:.2f} but only {self.cash:.2f} cash available"
            )

        new_position = self.position + base_amount
        # Volume-weighted average entry price (fee included in cost basis).
        self.avg_entry = (self.avg_entry * self.position + cost) / new_position
        self.cash -= cost
        self.position = new_position

        fill = Fill(
            side="buy",
            requested_price=price,
            fill_price=fill_price,
            base_amount=base_amount,
            fee=fee,
            cash_after=self.cash,
            position_after=self.position,
            realized_pnl=0.0,
        )
        self.fills.append(fill)
        return fill

    def sell(self, price: float, base_amount: float) -> Fill:
        if base_amount <= 0:
            raise ValueError("base_amount must be > 0")
        if base_amount > self.position + self._EPS:
            raise InsufficientPosition(
                f"sell of {base_amount} exceeds position {self.position}"
            )

        fill_price = self._fill_price("sell", price)
        notional = fill_price * base_amount
        fee = notional * self.fees
        proceeds = notional - fee

        # Realized P&L against the average entry (which already includes buy fees).
        cost_basis = self.avg_entry * base_amount
        realized = proceeds - cost_basis
        self.realized_pnl += realized

        self.cash += proceeds
        self.position -= base_amount
        if self.position <= self._EPS:
            self.position = 0.0
            self.avg_entry = 0.0

        fill = Fill(
            side="sell",
            requested_price=price,
            fill_price=fill_price,
            base_amount=base_amount,
            fee=fee,
            cash_after=self.cash,
            position_after=self.position,
            realized_pnl=realized,
        )
        self.fills.append(fill)
        return fill

    def close(self, price: float) -> Fill | None:
        """Sell the entire position (if any)."""
        if self.position <= self._EPS:
            return None
        return self.sell(price, self.position)

    # -- accounting --------------------------------------------------------
    def equity(self, price: float) -> float:
        """Total account value marked at ``price``: cash + position value."""
        return self.cash + self.position * price

    def unrealized_pnl(self, price: float) -> float:
        if self.position <= self._EPS:
            return 0.0
        return (price - self.avg_entry) * self.position

    @property
    def num_fills(self) -> int:
        return len(self.fills)
