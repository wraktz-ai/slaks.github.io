"""Live ccxt broker. Only ever used when live_mode is true AND keys are set.

Mirrors the PaperBroker interface (buy/sell/close/equity/position) so bot.py
treats the two identically. Placing real orders moves real money, so a loud
startup banner always prints the active mode.
"""

from __future__ import annotations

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
        self.exchange.load_markets()
        print_mode_banner(live=True)

    # -- orders ------------------------------------------------------------
    def buy(self, price: float, base_amount: float) -> Fill:
        order = self.exchange.create_market_buy_order(self.symbol, base_amount)
        return self._order_to_fill("buy", price, order, base_amount)

    def sell(self, price: float, base_amount: float) -> Fill:
        order = self.exchange.create_market_sell_order(self.symbol, base_amount)
        return self._order_to_fill("sell", price, order, base_amount)

    def close(self, price: float) -> Fill | None:
        amount = self.position
        if amount <= 0:
            return None
        return self.sell(price, amount)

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
            position_after=self.position,
            realized_pnl=0.0,
        )

    # -- accounting --------------------------------------------------------
    @property
    def _balance(self) -> dict:
        return self.exchange.fetch_balance()

    @property
    def base_ccy(self) -> str:
        return self.symbol.split("/")[0]

    @property
    def quote_ccy(self) -> str:
        return self.symbol.split("/")[1]

    @property
    def position(self) -> float:
        return float(self._balance.get(self.base_ccy, {}).get("free", 0.0) or 0.0)

    @property
    def cash(self) -> float:
        return float(self._balance.get(self.quote_ccy, {}).get("free", 0.0) or 0.0)

    def equity(self, price: float) -> float:
        return self.cash + self.position * price
