"""Configuration loading for sol-btc-bot.

Settings come from ``config.yaml`` (or built-in defaults). API keys and the
live-mode switch can additionally be provided through environment variables.

Security rules enforced here:
  * API keys are ONLY read from the environment, never from the YAML file.
  * ``live_mode`` defaults to false. It can be turned on in YAML, and can also
    be forced on/off by the ``LIVE_MODE`` environment variable (env wins).
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field, fields
from pathlib import Path
from typing import Any

import yaml

# Environment variable names (documented in the README).
ENV_API_KEY = "EXCHANGE_API_KEY"
ENV_API_SECRET = "EXCHANGE_API_SECRET"
ENV_API_PASSWORD = "EXCHANGE_API_PASSWORD"  # some exchanges (e.g. kraken/coinbase) need this
ENV_LIVE_MODE = "LIVE_MODE"

_TRUE_STRINGS = {"1", "true", "yes", "on"}


def _as_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in _TRUE_STRINGS


@dataclass
class Config:
    """Resolved runtime configuration."""

    symbol: str = "SOL/USDT"
    timeframe: str = "1h"
    fast_period: int = 20
    slow_period: int = 50
    fees: float = 0.001
    slippage: float = 0.0005
    position_fraction: float = 0.25
    daily_loss_cap: float = 0.03
    poll_interval_seconds: int = 60
    exchange: str = "binance"
    starting_cash: float = 10_000.0
    live_mode: bool = False

    watchlist: list[str] = field(
        default_factory=lambda: ["SOL/USDT", "BTC/USDT", "ETH/USDT", "XRP/USDT", "DOGE/USDT"]
    )

    # Populated from the environment only; never serialized back to disk.
    api_key: str | None = None
    api_secret: str | None = None
    api_password: str | None = None

    # Absolute path of the project root (used to locate the STOP kill-switch file).
    project_root: Path = Path(".")

    def validate(self) -> None:
        if self.fast_period < 1 or self.slow_period < 1:
            raise ValueError("fast_period and slow_period must be >= 1")
        if self.fast_period >= self.slow_period:
            raise ValueError(
                f"fast_period ({self.fast_period}) must be < slow_period ({self.slow_period})"
            )
        if not 0 < self.position_fraction <= 1:
            raise ValueError("position_fraction must be in (0, 1]")
        if not 0 <= self.daily_loss_cap < 1:
            raise ValueError("daily_loss_cap must be in [0, 1)")
        if self.fees < 0 or self.slippage < 0:
            raise ValueError("fees and slippage must be >= 0")
        if self.starting_cash <= 0:
            raise ValueError("starting_cash must be > 0")
        if self.poll_interval_seconds <= 0:
            raise ValueError("poll_interval_seconds must be > 0")
        if "/" not in self.symbol:
            raise ValueError(f"symbol must look like BASE/QUOTE, got {self.symbol!r}")

    @property
    def has_api_keys(self) -> bool:
        return bool(self.api_key) and bool(self.api_secret)

    @property
    def stop_file(self) -> Path:
        return Path(self.project_root) / "STOP"


def default_config_path() -> Path:
    """Return the path to the bundled config.yaml (project root)."""
    return Path(__file__).resolve().parent.parent / "config.yaml"


def load_config(
    path: str | os.PathLike[str] | None = None,
    overrides: dict[str, Any] | None = None,
    env: dict[str, str] | None = None,
) -> Config:
    """Load configuration from YAML, then apply CLI overrides, then env.

    Precedence (lowest to highest): dataclass defaults -> YAML file ->
    ``overrides`` (e.g. CLI flags) -> environment variables.

    ``env`` defaults to ``os.environ`` but may be injected for testing.
    """
    env = dict(os.environ if env is None else env)

    cfg_path = Path(path) if path is not None else default_config_path()

    data: dict[str, Any] = {}
    if cfg_path.exists():
        with open(cfg_path, "r", encoding="utf-8") as fh:
            loaded = yaml.safe_load(fh) or {}
        if not isinstance(loaded, dict):
            raise ValueError(f"Config file {cfg_path} must contain a mapping")
        data.update(loaded)

    if overrides:
        data.update({k: v for k, v in overrides.items() if v is not None})

    # Never accept API keys from the YAML file.
    for forbidden in ("api_key", "api_secret", "api_password"):
        data.pop(forbidden, None)

    known = {f.name for f in fields(Config)}
    kwargs = {k: v for k, v in data.items() if k in known}

    cfg = Config(**kwargs)

    # Project root is the directory containing config.yaml (or cwd fallback).
    cfg.project_root = cfg_path.resolve().parent if cfg_path.exists() else Path.cwd()

    # Environment overrides (highest precedence).
    if ENV_LIVE_MODE in env:
        cfg.live_mode = _as_bool(env[ENV_LIVE_MODE])

    cfg.api_key = env.get(ENV_API_KEY) or None
    cfg.api_secret = env.get(ENV_API_SECRET) or None
    cfg.api_password = env.get(ENV_API_PASSWORD) or None

    # Coerce numeric types that YAML may have left as strings.
    cfg.fast_period = int(cfg.fast_period)
    cfg.slow_period = int(cfg.slow_period)
    cfg.poll_interval_seconds = int(cfg.poll_interval_seconds)
    cfg.fees = float(cfg.fees)
    cfg.slippage = float(cfg.slippage)
    cfg.position_fraction = float(cfg.position_fraction)
    cfg.daily_loss_cap = float(cfg.daily_loss_cap)
    cfg.starting_cash = float(cfg.starting_cash)

    cfg.validate()
    return cfg
