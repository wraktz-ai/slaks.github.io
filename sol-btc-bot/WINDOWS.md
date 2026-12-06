# Running sol-btc-bot on Windows 11

Step-by-step to run the bot on a Windows PC. Do the paper (simulated) run first;
only move to live once you trust it.

> ⚠️ A home PC must be kept awake. Set **Settings → System → Power → Screen and
> sleep → "When plugged in, put device to sleep" = Never.** If the PC sleeps
> while a position is open, the bot can miss the sell. A small always-on cloud
> VPS is more reliable for 24/7.

## 1. Install Python

1. Download Python 3.11+ from <https://www.python.org/downloads/>.
2. Run the installer and **tick "Add python.exe to PATH"** before clicking Install.
3. Open **PowerShell** and confirm: `python --version`

## 2. Get the code

```powershell
cd $HOME\Documents
git clone https://github.com/wraktz-ai/slaks.github.io
cd slaks.github.io
git checkout claude/fervent-hopper-emdoyd
cd sol-btc-bot
pip install -r requirements.txt
```

(No git? Download the repo ZIP from GitHub, extract it, and open the
`sol-btc-bot` folder in PowerShell.)

## 3. Dry-run with real market data (no orders)

```powershell
powershell -File scripts\run_paper.ps1
```

Let it run and watch the decisions. This uses live prices but a simulated
broker — no money moves. Press **Ctrl+C** to stop.

## 4. Create exchange API keys (OKX example)

1. Log in to OKX → profile menu → **API** (Account → API keys).
2. **Create a new API key.**
3. Permissions: enable **Trade** only. **Do NOT enable Withdraw.**
4. Set an **API passphrase** (you choose it — this is `EXCHANGE_API_PASSWORD`).
5. If offered, **restrict to your IP**.
6. Save the **API Key**, **Secret Key**, and **Passphrase**.

Fund the account with only a small amount to start.

## 5. Set the keys as environment variables

Use the GUI so secrets don't sit in your command history:

1. Start menu → search **"Edit the system environment variables"** → **Environment Variables**.
2. Under **User variables**, add:
   - `EXCHANGE_API_KEY` = your API key
   - `EXCHANGE_API_SECRET` = your secret key
   - `EXCHANGE_API_PASSWORD` = your passphrase (OKX)
3. Click OK and **open a new PowerShell window** so they load.

Verify (should print your key):

```powershell
echo $env:EXCHANGE_API_KEY
```

## 6. Go live

```powershell
powershell -File scripts\run_live.ps1
```

It refuses to start without keys, prints a large LIVE banner, and begins
trading SOL/USDT. **Start small.** Stop any time with **Ctrl+C**, or create a
file named `STOP` in the `sol-btc-bot` folder to halt immediately.

## 7. Keep it running / auto-start (optional)

- Simplest: leave the PowerShell window open (and sleep disabled).
- Auto-start on boot: **Task Scheduler → Create Task → Trigger: At startup →
  Action: Start a program →** `powershell.exe` with arguments
  `-File "C:\path\to\sol-btc-bot\scripts\run_live.ps1"`. Tick "Run whether user
  is logged on or not."

The bot saves its open position to `logs\live_state_SOL-USDT.json`, so a
restart resumes without losing track.

## Tuning

Edit `config.yaml`: `position_fraction` (risk per trade), `daily_loss_cap`,
`fast_period`/`slow_period`, `timeframe`, `symbol`.
