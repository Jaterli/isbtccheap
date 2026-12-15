"""Recoge las posiciones en BTC de las wallets más rentables de Hyperliquid, para comprobar más adelante si se adelantan a
los grandes movimientos del precio (backtest pendiente: elegir las wallets con lo que se sabía hasta una fecha y medir si
sus posiciones anticipan el precio después; elegirlas por cómo les fue y mirar su pasado siempre «acertaría»).

Hyperliquid es un exchange descentralizado de perpetuos: sus posiciones son públicas por dirección (API gratuita y sin
clave, https://api.hyperliquid.xyz/info). Solo es una parte del mercado (los fondos grandes operan sobre todo en CME y en
exchanges centralizados, donde no se ven las cuentas) y una posición aquí puede ser la cobertura de otra en otro sitio.
Son datos públicos y seudónimos: se usan en agregado, sin intentar saber de quién es cada wallet.

Cada ejecución (el cron, cada hora):
  1. Si aún no está la de hoy, la lista de wallets que seguir, de la clasificación pública (stats-data.hyperliquid.xyz,
     unos 40 MB, una vez al día): las TOP_N con más beneficio en el mes y las TOP_N con más desde siempre, con al menos
     MIN_ACCOUNT de cuenta. Se guarda la de cada día (state/hyperliquid/wallets/AAAA-MM-DD.json.gz), con su beneficio y su
     cuenta de ese momento: así el backtest puede elegirlas sin mirar al futuro.
  2. La posición en BTC de cada una (clearinghouseState): tamaño con signo (en BTC; negativo, en corto), precio de
     entrada, valor, apalancamiento, precio de liquidación, beneficio no realizado y valor de la cuenta. Solo las que
     tienen posición, en state/hyperliquid/positions/AAAA-MM-DD.csv (una fila por wallet y hora), que se comprime
     entero (.csv.gz) al día siguiente: comprimido cada hora por separado ocupaba más del doble.
  3. Un resumen de la hora en state/hyperliquid/btc_summary.csv: precio medio de BTC, wallets en largo y en corto, sus
     valores en dólares y el neto.
Ocupa unos 10-15 MB al año. Leer la clasificación usa unos 300 MB de memoria, una vez al día. No llama a ningún modelo. Uso: python collect_hyperliquid.py
"""

import csv
import gzip
import json
import logging
import time
import urllib.request
from datetime import datetime, timezone

from build_news import STATE_DIR

log = logging.getLogger("hyperliquid")

INFO = "https://api.hyperliquid.xyz/info"
LEADERBOARD = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard"
UA = {"User-Agent": "isbtccheap/0.1 (+https://isbtccheap.com)", "Content-Type": "application/json"}
TOP_N = 100
MIN_ACCOUNT = 100_000
PAUSE = 0.15  # entre peticiones: unas 200 por hora, muy por debajo del límite de la API
DIR = STATE_DIR / "hyperliquid"
POS_FIELDS = ["time", "address", "size_btc", "entry_px", "value_usd", "leverage", "liq_px", "upnl_usd", "account_usd"]
SUM_FIELDS = ["time", "btc_mid", "wallets", "with_btc", "long_n", "short_n", "long_usd", "short_usd", "net_usd"]


def post(body: dict):
    req = urllib.request.Request(INFO, data=json.dumps(body).encode(), headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def wallets(today: str) -> list[str]:
    """La lista del día: de su archivo si ya está; si no, de la clasificación."""
    path = DIR / "wallets" / f"{today}.json.gz"
    if path.exists():
        with gzip.open(path, "rt", encoding="utf-8") as f:
            return [w["address"] for w in json.load(f)["wallets"]]
    with urllib.request.urlopen(urllib.request.Request(LEADERBOARD, headers=UA), timeout=120) as r:
        rows = json.loads(r.read())["leaderboardRows"]
    perf = lambda r, w: float(dict(r["windowPerformances"])[w]["pnl"])
    rows = [r for r in rows if float(r["accountValue"]) >= MIN_ACCOUNT]
    chosen: dict[str, dict] = {}
    for window in ("month", "allTime"):
        for rank, r in enumerate(sorted(rows, key=lambda r: -perf(r, window))[:TOP_N], 1):
            w = chosen.setdefault(r["ethAddress"], {"address": r["ethAddress"], "account_usd": round(float(r["accountValue"])),
                                                    "pnl_month": round(perf(r, "month")), "pnl_all": round(perf(r, "allTime"))})
            w[f"rank_{window}"] = rank
    del rows
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt", encoding="utf-8") as f:
        json.dump({"date": today, "criteria": f"top {TOP_N} por beneficio del mes y desde siempre, cuenta ≥ {MIN_ACCOUNT} $",
                   "wallets": list(chosen.values())}, f)
    log.info("Lista de wallets del %s: %d", today, len(chosen))
    return list(chosen)


def compress_past(today: str) -> None:
    """Comprime las posiciones de los días anteriores (el de hoy sigue abierto)."""
    for path in (DIR / "positions").glob("*.csv"):
        if path.stem < today:
            with path.open("rb") as src, gzip.open(path.with_suffix(".csv.gz"), "wb", compresslevel=9) as dst:
                dst.write(src.read())
            path.unlink()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    stamp, today = now.isoformat(timespec="minutes"), now.date().isoformat()
    addresses = wallets(today)
    mid = float(post({"type": "allMids"})["BTC"])
    rows, failed = [], 0
    for a in addresses:
        try:
            s = post({"type": "clearinghouseState", "user": a})
        except Exception as e:  # una wallet que falla no para el resto
            failed += 1
            log.debug("%s: %s", a, e)
            continue
        finally:
            time.sleep(PAUSE)
        p = next((x["position"] for x in s.get("assetPositions", []) if x["position"]["coin"] == "BTC"), None)
        if not p or not float(p["szi"]):
            continue
        rows.append({"time": stamp, "address": a, "size_btc": p["szi"], "entry_px": p["entryPx"],
                     "value_usd": round(float(p["positionValue"])), "leverage": p["leverage"]["value"],
                     "liq_px": round(float(p["liquidationPx"])) if p.get("liquidationPx") else "",
                     "upnl_usd": round(float(p["unrealizedPnl"])), "account_usd": round(float(s["marginSummary"]["accountValue"]))})

    pos = DIR / "positions" / f"{today}.csv"
    pos.parent.mkdir(parents=True, exist_ok=True)
    compress_past(today)
    new = not pos.exists()
    with pos.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=POS_FIELDS)
        if new:
            w.writeheader()
        w.writerows(rows)

    longs = [r for r in rows if float(r["size_btc"]) > 0]
    shorts = [r for r in rows if float(r["size_btc"]) < 0]
    lu, su = sum(r["value_usd"] for r in longs), sum(r["value_usd"] for r in shorts)
    summary = {"time": stamp, "btc_mid": round(mid, 1), "wallets": len(addresses) - failed, "with_btc": len(rows),
               "long_n": len(longs), "short_n": len(shorts), "long_usd": lu, "short_usd": su, "net_usd": lu - su}
    path = DIR / "btc_summary.csv"
    new = not path.exists()
    with path.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SUM_FIELDS)
        if new:
            w.writeheader()
        w.writerow(summary)
    log.info("Hyperliquid: %d wallets (%d sin respuesta), %d con BTC: %d en largo (%.1f M$), %d en corto (%.1f M$), neto %+.1f M$",
             len(addresses), failed, len(rows), len(longs), lu / 1e6, len(shorts), su / 1e6, (lu - su) / 1e6)


if __name__ == "__main__":
    main()
