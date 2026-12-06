"""Tests for the paper broker's cash/position/P&L accounting."""

import pytest

from sol_btc_bot.paper_broker import (
    InsufficientFunds,
    InsufficientPosition,
    PaperBroker,
)


def test_buy_updates_cash_and_position_no_costs():
    b = PaperBroker(starting_cash=10_000, fees=0.0, slippage=0.0)
    fill = b.buy(price=100.0, base_amount=10.0)
    assert fill.fill_price == pytest.approx(100.0)
    assert b.position == pytest.approx(10.0)
    assert b.cash == pytest.approx(9_000.0)
    assert b.avg_entry == pytest.approx(100.0)
    assert b.equity(100.0) == pytest.approx(10_000.0)


def test_round_trip_pnl_no_costs():
    b = PaperBroker(starting_cash=10_000, fees=0.0, slippage=0.0)
    b.buy(price=100.0, base_amount=10.0)
    fill = b.sell(price=120.0, base_amount=10.0)
    assert fill.realized_pnl == pytest.approx(200.0)
    assert b.realized_pnl == pytest.approx(200.0)
    assert b.position == 0.0
    assert b.cash == pytest.approx(10_200.0)
    assert b.equity(120.0) == pytest.approx(10_200.0)


def test_fees_and_slippage_applied():
    b = PaperBroker(starting_cash=10_000, fees=0.001, slippage=0.0005)
    buy = b.buy(price=100.0, base_amount=10.0)
    # buy fills 0.05% higher
    assert buy.fill_price == pytest.approx(100.05)
    assert buy.fee == pytest.approx(1.0005)
    assert b.cash == pytest.approx(10_000 - 1001.5005)
    assert b.avg_entry == pytest.approx(100.15005)

    sell = b.sell(price=110.0, base_amount=10.0)
    # sell fills 0.05% lower
    assert sell.fill_price == pytest.approx(109.945)
    assert sell.fee == pytest.approx(1.09945)
    assert sell.realized_pnl == pytest.approx(96.85005)
    assert b.cash == pytest.approx(10_096.85005)
    assert b.position == 0.0


def test_losing_trade_has_negative_realized():
    b = PaperBroker(starting_cash=10_000, fees=0.0, slippage=0.0)
    b.buy(price=100.0, base_amount=5.0)
    fill = b.sell(price=80.0, base_amount=5.0)
    assert fill.realized_pnl == pytest.approx(-100.0)
    assert b.equity(80.0) == pytest.approx(9_900.0)


def test_average_entry_across_two_buys():
    b = PaperBroker(starting_cash=100_000, fees=0.0, slippage=0.0)
    b.buy(price=100.0, base_amount=10.0)
    b.buy(price=200.0, base_amount=10.0)
    assert b.position == pytest.approx(20.0)
    assert b.avg_entry == pytest.approx(150.0)
    fill = b.sell(price=150.0, base_amount=20.0)
    assert fill.realized_pnl == pytest.approx(0.0)


def test_partial_sell_keeps_position_and_entry():
    b = PaperBroker(starting_cash=100_000, fees=0.0, slippage=0.0)
    b.buy(price=100.0, base_amount=10.0)
    b.sell(price=150.0, base_amount=4.0)
    assert b.position == pytest.approx(6.0)
    assert b.avg_entry == pytest.approx(100.0)  # unchanged by a sell


def test_close_sells_entire_position():
    b = PaperBroker(starting_cash=10_000, fees=0.0, slippage=0.0)
    b.buy(price=100.0, base_amount=3.0)
    fill = b.close(price=110.0)
    assert fill is not None
    assert b.position == 0.0
    assert b.close(110.0) is None  # nothing left to close


def test_insufficient_funds_raises():
    b = PaperBroker(starting_cash=100, fees=0.0, slippage=0.0)
    with pytest.raises(InsufficientFunds):
        b.buy(price=100.0, base_amount=10.0)  # needs 1000, has 100


def test_insufficient_position_raises():
    b = PaperBroker(starting_cash=10_000, fees=0.0, slippage=0.0)
    b.buy(price=100.0, base_amount=1.0)
    with pytest.raises(InsufficientPosition):
        b.sell(price=100.0, base_amount=2.0)


def test_invalid_amounts_and_prices():
    b = PaperBroker(starting_cash=10_000)
    with pytest.raises(ValueError):
        b.buy(price=100.0, base_amount=0.0)
    with pytest.raises(ValueError):
        b.buy(price=0.0, base_amount=1.0)
    with pytest.raises(ValueError):
        PaperBroker(starting_cash=0)
