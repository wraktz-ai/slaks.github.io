"""Live ccxt broker. Only ever used when live_mode is true AND keys are set.

Mirrors the PaperBroker interface (buy/sell/close/equity/position) so bot.py
treats the two identically. Placing real orders moves real money, so a loud
startup banner always prints the active mode.
"""

from __future__ import annotations

import json
from pathlib import Path

from .config import Config
from .data import make_exchange
from .paper_broker import Fill

_BANNER = r"""
################################################################
#                                                              #
#   #       # #   #  #####     #     #  ###  ####   #####       #
#   #       # #   #  #         ##   ## #   # #   #  #           #
#   #       # #   #  ####      # # # # #   # #   #  ####        #
#   #       #  # #   #         #  #  # #   # #   #  #           #
#   #####   #   #    #####     #     #  ###  ####   #####       #
#                                                              #
#        REAL ORDERS WILL BE PLACED WITH REAL FUNDS            #
#                                                              #
################################################################
"""

_PAPER_BANNER = r"""
################################################################
#      PAPER MODE  —  simulated only, no real orders           #
################################################################
"""


def print_mode_banner(live: bool) -> None:
    print(_BANNER if live else _PAPER_BANNER, flush=True)


class LiveBroker:
    """Thin wrapper over a ccxt exchange placing market orders."""

    name = "LIVE"

    def __init__(self, config: Config) -> None:
        if not config.live_mode:
            raise RuntimeError("LiveBroker requires live_mode=true")
        if not config.has_api_keys:
            raise RuntimeError(
                "LiveBroker requires API keys in the environment "
                "(EXCHANGE_API_KEY / EXCHANGE_API_SECRET)"
            )
        self.config = config
        self.symbol = config.symbol
        self.exchange = make_exchange(
            config.exchange,
            api_key=config.api_key,
            api_secret=config.api_secret,
            api_password=config.api_password,
        )
        # Treat market-buy `amount` as base currency uniformly across exchanges
        # (some default to quote/cost for market buys).
        self.exchange.options["createMarketBuyOrderRequiresPrice"] = False
        self.exchange.load_markets()
        self._market = self.exchange.market(self.symbol)

        # IMPORTANT: track ONLY the position this bot opened — never the whole
        # wallet — so the bot never sells coins it did not buy. Persisted to
        # disk so a restart resumes knowing its open position.
        self._state_path = (
            Path(config.project_root) / "logs"
            / f"live_state_{self.symbol.replace('/', '-')}.json"
        )
        self._position = 0.0
        self._avg_entry = 0.0
        self._load_state()
        print_mode_banner(live=True)

    # -- state persistence (restart safety) --------------------------------
    def _load_state(self) -> None:
        try:
            data = json.loads(self._state_path.read_text())
            self._position = float(data.get("position", 0.0))
            self._avg_entry = float(data.get("avg_entry", 0.0))
        except (FileNotFoundError, ValueError, OSError):
            pass

    def _save_state(self) -> None:
        self._state_path.parent.mkdir(parents=True, exist_ok=True)
        self._state_path.write_text(
            json.dumps({"position": self._position, "avg_entry": self._avg_entry})
        )

    # -- order helpers -----------------------------------------------------
    def _round_amount(self, amount: float) -> float:
        return float(self.exchange.amount_to_precision(self.symbol, amount))

    def _check_min(self, amount: float, price: float) -> None:
        limits = (self._market or {}).get("limits", {})
        min_amt = (limits.get("amount") or {}).get("min")
        min_cost = (limits.get("cost") or {}).get("min")
        if min_amt is not None and amount < float(min_amt):
            raise ValueError(
                f"order amount {amount} below exchange minimum {min_amt} {self.base_ccy}"
            )
        if min_cost is not None and amount * price < float(min_cost):
            raise ValueError(
                f"order notional {amount * price:.4f} below exchange minimum "
                f"{min_cost} {self.quote_ccy}"
            )

    # -- orders ------------------------------------------------------------
    def buy(self, price: float, base_amount: float) -> Fill:
        amount = self._round_amount(base_amount)
        self._check_min(amount, price)
        order = self.exchange.create_market_buy_order(self.symbol, amount)
        fill = self._order_to_fill("buy", price, order, amount)
        new_pos = self._position + fill.base_amount
        if new_pos > 0:
            cost = fill.fill_price * fill.base_amount + fill.fee
            self._avg_entry = (self._avg_entry * self._position + cost) / new_pos
        self._position = new_pos
        self._save_state()
        return fill

    def sell(self, price: float, base_amount: float) -> Fill:
        amount = self._round_amount(min(base_amount, self._position))
        self._check_min(amount, price)
        order = self.exchange.create_market_sell_order(self.symbol, amount)
        fill = self._order_to_fill("sell", price, order, amount)
        proceeds = fill.fill_price * fill.base_amount - fill.fee
        fill.realized_pnl = proceeds - self._avg_entry * fill.base_amount
        self._position = max(0.0, self._position - fill.base_amount)
        if self._position == 0.0:
            self._avg_entry = 0.0
        self._save_state()
        return fill

    def close(self, price: float) -> Fill | None:
        if self._position <= 0:
            return None
        return self.sell(price, self._position)

    def _order_to_fill(self, side: str, price: float, order: dict, requested: float) -> Fill:
        avg = order.get("average") or order.get("price") or price
        filled = order.get("filled") or requested
        fee = 0.0
        fee_info = order.get("fee") or {}
        if isinstance(fee_info, dict):
            fee = float(fee_info.get("cost") or 0.0)
        return Fill(
            side=side,
            requested_price=price,
            fill_price=float(avg),
            base_amount=float(filled),
            fee=fee,
            cash_after=self.cash,
            position_after=self._position,
            realized_pnl=0.0,
        )

    # -- accounting --------------------------------------------------------
    @property
    def base_ccy(self) -> str:
        return self.symbol.split("/")[0]

    @property
    def quote_ccy(self) -> str:
        return self.symbol.split("/")[1]

    @property
    def position(self) -> float:
        """The bot's own position only — NOT the account's full base balance."""
        return self._position

    @property
    def cash(self) -> float:
        balance = self.exchange.fetch_balance()
        return float(balance.get(self.quote_ccy, {}).get("free", 0.0) or 0.0)

    def equity(self, price: float) -> float:
        return self.cash + self._position * price
