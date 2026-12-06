"""Market data access via ccxt: OHLCV candles with pagination and retries."""

from __future__ import annotations

import os
import time
from datetime import datetime, timedelta, timezone

import ccxt
import pandas as pd

OHLCV_COLUMNS = ["timestamp", "open", "high", "low", "close", "volume"]

# ccxt timeframe -> milliseconds
_TF_MS = {
    "1m": 60_000,
    "3m": 180_000,
    "5m": 300_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "1h": 3_600_000,
    "2h": 7_200_000,
    "4h": 14_400_000,
    "6h": 21_600_000,
    "12h": 43_200_000,
    "1d": 86_400_000,
    "1w": 604_800_000,
}


def timeframe_ms(timeframe: str) -> int:
    if timeframe not in _TF_MS:
        raise ValueError(f"unsupported timeframe {timeframe!r}; known: {sorted(_TF_MS)}")
    return _TF_MS[timeframe]


def make_exchange(
    exchange_id: str,
    api_key: str | None = None,
    api_secret: str | None = None,
    api_password: str | None = None,
    enable_rate_limit: bool = True,
) -> "ccxt.Exchange":
    """Instantiate a ccxt exchange. Credentials are optional (public data needs none)."""
    if not hasattr(ccxt, exchange_id):
        raise ValueError(f"unknown ccxt exchange id: {exchange_id!r}")
    klass = getattr(ccxt, exchange_id)
    params: dict = {"enableRateLimit": enable_rate_limit}
    if api_key and api_secret:
        params["apiKey"] = api_key
        params["secret"] = api_secret
        if api_password:
            params["password"] = api_password
    exchange = klass(params)
    _apply_env_proxy(exchange)
    return exchange


def _apply_env_proxy(exchange: "ccxt.Exchange") -> None:
    """Honor standard HTTP(S)_PROXY / CA-bundle environment variables.

    ccxt's synchronous session sets ``trust_env = False`` by default, so it
    ignores the environment's proxy and CA configuration. When the environment
    defines a proxy or custom CA bundle (common behind corporate / inspecting
    proxies), re-enable ``trust_env`` and point the session at the CA bundle so
    requests route correctly and TLS verifies. This is a no-op in a plain
    environment and never disables verification.
    """
    session = getattr(exchange, "session", None)
    if session is None:
        return
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY")
    ca_bundle = os.environ.get("REQUESTS_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE")
    if proxy or ca_bundle:
        session.trust_env = True
    if ca_bundle:
        session.verify = ca_bundle


def _ohlcv_to_frame(rows: list[list]) -> pd.DataFrame:
    df = pd.DataFrame(rows, columns=OHLCV_COLUMNS)
    df["datetime"] = pd.to_datetime(df["timestamp"], unit="ms", utc=True)
    df = df.set_index("datetime")
    for col in ("open", "high", "low", "close", "volume"):
        df[col] = pd.to_numeric(df[col], errors="coerce")
    return df


def fetch_ohlcv(
    exchange: "ccxt.Exchange",
    symbol: str,
    timeframe: str = "1h",
    since: int | None = None,
    limit: int | None = None,
    page_limit: int = 1000,
    max_retries: int = 4,
    retry_backoff: float = 1.5,
    sleep_fn=time.sleep,
) -> pd.DataFrame:
    """Fetch OHLCV candles, paginating forward from ``since`` until now.

    Parameters
    ----------
    since : epoch milliseconds to start from. If None, the exchange returns its
        most recent ``page_limit`` candles (single page).
    limit : stop once this many candles have been collected (None = all to now).
    page_limit : candles requested per API call.
    max_retries : attempts per page on transient network/exchange errors.

    Returns a DataFrame indexed by UTC datetime with open/high/low/close/volume.
    Duplicate timestamps are dropped and the result is sorted ascending.
    """
    tf_ms = timeframe_ms(timeframe)
    all_rows: list[list] = []
    cursor = since
    prev_last_ts: int | None = None
    # Hard cap on pages to guarantee termination even on a misbehaving exchange.
    max_pages = 10_000

    for _ in range(max_pages):
        rows = _fetch_page_with_retry(
            exchange, symbol, timeframe, cursor, page_limit,
            max_retries, retry_backoff, sleep_fn,
        )
        if not rows:
            break
        all_rows.extend(rows)

        last_ts = rows[-1][0]

        # Stop if the exchange is not advancing (it returned only candles we
        # have already passed). Note: exchanges cap page size well below
        # page_limit, so a short page does NOT mean we are done.
        if prev_last_ts is not None and last_ts <= prev_last_ts:
            break
        prev_last_ts = last_ts

        # Advance cursor past the last candle to avoid refetching it.
        cursor = last_ts + tf_ms

        if limit is not None and len(all_rows) >= limit:
            break
        # Single-page mode: caller gave no start time -> one page is enough.
        if since is None:
            break
        # Reached present time: last candle is within one timeframe of now.
        now_ms = exchange.milliseconds()
        if last_ts + tf_ms >= now_ms:
            break

    if not all_rows:
        return _ohlcv_to_frame([]).iloc[0:0]

    df = _ohlcv_to_frame(all_rows)
    df = df[~df.index.duplicated(keep="first")].sort_index()
    if limit is not None:
        df = df.iloc[:limit]
    return df


def _fetch_page_with_retry(
    exchange, symbol, timeframe, since, page_limit,
    max_retries, retry_backoff, sleep_fn,
) -> list[list]:
    last_err: Exception | None = None
    for attempt in range(1, max_retries + 1):
        try:
            return exchange.fetch_ohlcv(symbol, timeframe, since=since, limit=page_limit)
        except (ccxt.NetworkError, ccxt.ExchangeNotAvailable, ccxt.RequestTimeout) as err:
            last_err = err
            if attempt == max_retries:
                break
            wait = retry_backoff ** attempt
            sleep_fn(wait)
        except ccxt.ExchangeError:
            # Non-transient (bad symbol, auth, etc.) -> do not retry.
            raise
    raise RuntimeError(
        f"failed to fetch OHLCV for {symbol} after {max_retries} attempts: {last_err}"
    )


def fetch_recent(
    exchange: "ccxt.Exchange",
    symbol: str,
    timeframe: str,
    days: float,
    **kwargs,
) -> pd.DataFrame:
    """Fetch roughly the last ``days`` of candles (paginated)."""
    now = datetime.now(timezone.utc)
    since = int((now - timedelta(days=days)).timestamp() * 1000)
    return fetch_ohlcv(exchange, symbol, timeframe, since=since, **kwargs)
