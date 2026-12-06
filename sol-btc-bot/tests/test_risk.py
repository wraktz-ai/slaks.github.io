"""Tests for risk controls: sizing, daily loss cap, and the STOP kill switch."""

from datetime import date, timedelta

import pytest

from sol_btc_bot.risk import RiskManager


def _mgr(tmp_path, fraction=0.25, cap=0.03):
    return RiskManager(position_fraction=fraction, daily_loss_cap=cap, stop_file=tmp_path / "STOP")


# -- position sizing -------------------------------------------------------
def test_position_size_is_fraction_of_equity(tmp_path):
    m = _mgr(tmp_path, fraction=0.25)
    # 25% of 10,000 = 2,500 ; at price 50 -> 50 base units
    assert m.position_size(equity=10_000, price=50.0) == pytest.approx(50.0)


def test_position_size_zero_for_nonpositive_inputs(tmp_path):
    m = _mgr(tmp_path)
    assert m.position_size(0, 50) == 0.0
    assert m.position_size(10_000, 0) == 0.0


def test_full_fraction(tmp_path):
    m = _mgr(tmp_path, fraction=1.0)
    assert m.position_size(1_000, 10) == pytest.approx(100.0)


# -- kill switch -----------------------------------------------------------
def test_kill_switch_inactive_when_no_file(tmp_path):
    m = _mgr(tmp_path)
    assert m.kill_switch_active() is False


def test_kill_switch_active_when_file_present(tmp_path):
    m = _mgr(tmp_path)
    (tmp_path / "STOP").write_text("halt")
    assert m.kill_switch_active() is True


def test_check_blocks_when_kill_switch_present(tmp_path):
    m = _mgr(tmp_path)
    m.start_day(10_000, today=date(2024, 1, 1))
    (tmp_path / "STOP").touch()
    decision = m.check(10_000, today=date(2024, 1, 1))
    assert decision.allowed is False
    assert "kill switch" in decision.reason.lower()


# -- daily loss cap --------------------------------------------------------
def test_daily_loss_not_exceeded_small_drop(tmp_path):
    m = _mgr(tmp_path, cap=0.03)
    day = date(2024, 1, 1)
    m.start_day(10_000, today=day)
    # 2% down < 3% cap
    assert m.daily_loss_exceeded(9_800, today=day) is False


def test_daily_loss_exceeded_at_cap(tmp_path):
    m = _mgr(tmp_path, cap=0.03)
    day = date(2024, 1, 1)
    m.start_day(10_000, today=day)
    # exactly 3% down triggers
    assert m.daily_loss_exceeded(9_700, today=day) is True


def test_daily_loss_latches_for_rest_of_day(tmp_path):
    m = _mgr(tmp_path, cap=0.03)
    day = date(2024, 1, 1)
    m.start_day(10_000, today=day)
    assert m.daily_loss_exceeded(9_600, today=day) is True  # trip it
    # Even if equity recovers above the threshold, stays halted for the day.
    assert m.daily_loss_exceeded(9_950, today=day) is True


def test_daily_loss_resets_next_day(tmp_path):
    m = _mgr(tmp_path, cap=0.03)
    day1 = date(2024, 1, 1)
    m.start_day(10_000, today=day1)
    assert m.daily_loss_exceeded(9_600, today=day1) is True
    # New day: baseline re-anchors to current equity, halt clears.
    day2 = day1 + timedelta(days=1)
    assert m.daily_loss_exceeded(9_600, today=day2) is False
    assert m.day_start_equity == pytest.approx(9_600)


def test_check_blocks_when_daily_loss_hit(tmp_path):
    m = _mgr(tmp_path, cap=0.03)
    day = date(2024, 1, 1)
    m.start_day(10_000, today=day)
    decision = m.check(9_600, today=day)
    assert decision.allowed is False
    assert "daily loss" in decision.reason.lower()


def test_check_allows_when_healthy(tmp_path):
    m = _mgr(tmp_path, cap=0.03)
    day = date(2024, 1, 1)
    m.start_day(10_000, today=day)
    decision = m.check(9_900, today=day)
    assert decision.allowed is True


# -- construction validation ----------------------------------------------
def test_rejects_bad_params(tmp_path):
    with pytest.raises(ValueError):
        RiskManager(position_fraction=0.0, daily_loss_cap=0.03, stop_file=tmp_path / "STOP")
    with pytest.raises(ValueError):
        RiskManager(position_fraction=0.25, daily_loss_cap=1.0, stop_file=tmp_path / "STOP")
