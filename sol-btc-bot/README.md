# sol-btc-bot

A small, **paper-trading-first** crypto trading bot built around a classic
20/50 simple-moving-average (SMA) crossover. It trades SOL/USDT by default and
any ccxt-supported spot pair via config. It uses [ccxt](https://github.com/ccxt/ccxt)
for market data/exchange access, pandas for data handling, and matplotlib for
the backtest equity-curve chart.

> ⚠️ **Not financial advice. No warranty.** Crypto trading carries real risk of
> loss. **Backtest results do NOT guarantee future performance** — past edge can
> vanish or reverse. Run in paper mode until you understand exactly what the bot
> does, and only risk money you can afford to lose.

## Safety model

- **Paper trading is the default.** No real order is ever placed unless **both**:
  1. `live_mode: true` in `config.yaml` (or `LIVE_MODE=true` in the environment), **and**
  2. API keys are present in the environment (`EXCHANGE_API_KEY` / `EXCHANGE_API_SECRET`).
- **API keys are never hardcoded and never read from the config file** — only
  from environment variables.
- A **kill switch**: create a file named `STOP` in the project root and the bot
  halts trading immediately on its next check.
- A **daily loss cap** (default 3% of the day's starting equity) stops trading
  for the rest of the day once hit.
- Fixed-fraction **position sizing** (default 25% of equity per entry).

This project deliberately contains **no** market-manipulation behavior (no
spoofing, wash trading, or layering) and **nothing to hide bot activity** from an
exchange. It places plain market orders only.

## Requirements

- Python 3.11+
- See `requirements.txt` (`ccxt`, `pandas`, `matplotlib`, `PyYAML`, `pytest`)

## Setup

```bash
cd sol-btc-bot
python -m venv .venv && source .venv/bin/activate   # optional but recommended
pip install -r requirements.txt
```

## Configuration — `config.yaml`

| Key | Default | Meaning |
|-----|---------|---------|
| `symbol` | `SOL/USDT` | Trading pair (e.g. `BTC/USDT`, or any ccxt spot pair) |
| `timeframe` | `1h` | Candle size (`1m`,`5m`,`15m`,`1h`,`4h`,`1d`, …) |
| `fast_period` | `20` | Fast SMA length |
| `slow_period` | `50` | Slow SMA length (must be > fast) |
| `fees` | `0.001` | Trading fee per trade (0.1%) |
| `slippage` | `0.0005` | Assumed slippage per fill (0.05%) |
| `position_fraction` | `0.25` | Fraction of equity per entry (25%) |
| `daily_loss_cap` | `0.03` | Stop for the day after a 3% equity loss |
| `poll_interval_seconds` | `60` | Poll cadence for paper/live loops |
| `exchange` | `okx` | ccxt exchange id (see note below) |
| `starting_cash` | `10000` | Paper/backtest starting cash (quote currency) |
| `live_mode` | `false` | Must be true (plus keys) to place real orders |

**Exchange note:** the default is `okx` because it is widely accessible and
serves deep SOL/USDT spot history. `binance` returns HTTP 451 in some regions
(including the US), and `kraken` caps OHLC history to ~720 candles — both are
poor choices for long backtests. Change `exchange` to suit your location.

## Setting API keys (live mode only)

Keys come **only** from the environment. Never commit them; never put them in
`config.yaml`.

```bash
export EXCHANGE_API_KEY="your_api_key"
export EXCHANGE_API_SECRET="your_api_secret"
# Some exchanges (e.g. kraken/coinbase) also need a passphrase:
export EXCHANGE_API_PASSWORD="your_api_passphrase"
export LIVE_MODE=true        # or set live_mode: true in config.yaml
```

For live trading, create API keys **scoped to spot trading only** (no
withdrawal permission) and, where supported, IP-restrict them.

## Usage

Run as a module from the project directory.

### Backtest

```bash
python -m sol_btc_bot backtest --symbol SOL/USDT --days 365
python -m sol_btc_bot backtest --symbol BTC/USDT --days 180 --timeframe 4h
python -m sol_btc_bot backtest --fast 10 --slow 30 --out logs/my_curve.png
```

Reports total return, number of trades, win rate, max drawdown, and a
buy-and-hold comparison, and saves an equity-curve PNG (default
`logs/equity_<SYMBOL>.png`).

### Paper trading (simulated)

```bash
python -m sol_btc_bot paper
python -m sol_btc_bot paper --symbol BTC/USDT --iterations 10
```

Polls for candles, computes signals, applies risk rules, and simulates fills
with fees/slippage. Logs every decision. Ctrl+C exits cleanly.

### Live trading (real orders — use with extreme caution)

```bash
python -m sol_btc_bot live
```

Refuses to start unless `live_mode` is true **and** API keys are set. Prints a
large banner showing the active mode.

## Running live 24/7 on an always-on machine

A live bot must stay running to see both the entry and the exit. **Do not run it
on a phone or laptop that sleeps** — use an always-on box (a home mini-PC, a
Raspberry Pi, or a cheap cloud VPS). Recommended order:

1. **Use a dedicated account/subaccount** holding only the quote currency (e.g.
   USDT) you intend to trade. The bot tracks only the position *it* opens, but a
   clean account removes all ambiguity.
2. **Create API keys with _spot trading only_ — no withdrawal permission.**
   IP-restrict them to the machine if your exchange supports it.
3. **Dry-run with real data first** (no orders placed):
   ```bash
   python -m sol_btc_bot paper --symbol SOL/USDT
   ```
   Watch the decisions for a while. `paper` uses live market data but a
   simulated broker.
4. **Start tiny.** Lower `starting_cash` isn't used in live (real balances are),
   so instead fund the account with a small amount and/or lower
   `position_fraction` for the first real runs. Make sure the order clears the
   exchange minimum (shown if it doesn't).
5. **Go live:**
   ```bash
   export EXCHANGE_API_KEY="..."      # from the environment only
   export EXCHANGE_API_SECRET="..."
   export EXCHANGE_API_PASSWORD="..." # only if your exchange needs it
   export LIVE_MODE=true
   python -m sol_btc_bot live --symbol SOL/USDT
   ```
6. **Keep it running** with a process manager so it restarts on reboot/crash —
   e.g. `systemd`, `tmux`/`screen`, `pm2`, or `nohup ... &`. The live broker
   persists its open position to `logs/live_state_<symbol>.json`, so a restart
   resumes without losing track.

Live-trading safeguards built in:
- Refuses to start unless `live_mode` **and** keys are set; prints a loud banner.
- Tracks only the bot's own position — never sells coins it didn't buy.
- Rounds orders to the market's precision and checks minimum amount/notional.
- `STOP` kill switch and daily loss cap apply in live exactly as in paper.

> Order mechanics (market-buy base vs. quote, fees, min sizes) vary by exchange.
> The paper-on-live-data dry run in step 3 is your safety net — use it.

## Kill switch

```bash
touch STOP     # bot halts trading on its next check
rm STOP        # resume (restart the bot)
```

## Logs

Written under `logs/`:

- `trades.csv` — append-only ledger of decisions and trades.
- `bot.log` — rotating text log (1 MB × 5 backups).

## Strategy

Long-only SMA crossover on closing prices:

- **Buy** when the fast SMA crosses **above** the slow SMA.
- **Sell** (exit to flat) when the fast SMA crosses **below** the slow SMA.

Periods and timeframe are configurable. The signal logic (`strategy.py`) is
pure and side-effect free, so it is easy to test.

## Project layout

```
sol-btc-bot/
├── config.yaml              # settings (no secrets)
├── sol_btc_bot/
│   ├── config.py            # config loading + env/key handling
│   ├── data.py              # ccxt OHLCV fetch w/ pagination + retries
│   ├── strategy.py          # pure SMA crossover signals
│   ├── backtest.py          # historical simulation + metrics + chart
│   ├── paper_broker.py      # simulated broker (cash/position/P&L)
│   ├── live_broker.py       # ccxt live broker (same interface)
│   ├── risk.py              # sizing, daily loss cap, STOP kill switch
│   ├── bot.py               # main poll loop (paper/live)
│   ├── journal.py           # CSV ledger + rotating log
│   └── __main__.py          # CLI (backtest / paper / live)
├── tests/                   # pytest: strategy, paper broker, risk
├── dashboard/               # UI placeholder (styling TBD)
└── logs/                    # trades.csv, bot.log, equity PNGs
```

## Tests

```bash
python -m pytest
```

Covers the strategy signals, the paper broker's P&L math, and the risk rules
(including the daily loss cap and the STOP kill switch).

## Backtest results — SOL/USDT (1h, SMA 20/50)

Example run over the most recent 365 days (OKX data; `fees=0.1%`,
`slippage=0.05%`, `position_fraction=25%`, `starting_cash=10,000`):

| Metric | Value |
|--------|-------|
| Period | ~365 days of 1h candles (8,760 bars) |
| Total return (strategy) | **−12.3%** |
| Buy & hold return | **−53.4%** |
| Edge vs buy & hold | **+41.1 pts** |
| Round-trip trades | 100 |
| Win rate | 33% |
| Max drawdown | −17.2% |
| Fees paid | ~449 |

Interpretation: over this window SOL fell sharply. The strategy still *lost*
money, but far less than holding — the crossover moved to cash during downtrends
and the 25% sizing limited exposure. **This is one backtest over one window on
one pair; it is not predictive.** Numbers will differ by exchange, window,
pair, and parameters, and live results will differ again due to real fills,
latency, and fees. **Past performance does not guarantee future results.**
