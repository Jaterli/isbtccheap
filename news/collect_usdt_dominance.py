"""Guarda cada día la dominancia de USDT (USDT.D: capitalización de USDT / capitalización total del mercado cripto).

No hay una fuente gratuita con su histórico (el de la capitalización total es de pago en CoinGecko y CoinMarketCap), así
que este script lo va formando con el dato del momento de CoinGecko (/global, gratis y sin clave; con COINGECKO_API_KEY,
la clave Demo gratuita, si está en .env). CoinGecko suma miles de monedas y TradingView (CRYPTOCAP:USDT.D) las 125
mayores, pero la diferencia es mínima: el 13 dic 2026, 9,98 % en CoinGecko y 9,97 % en TradingView.

Añade una fila por día UTC a state/usdt_dominance.csv (si ya está la del día, no hace nada). El cron lo lanza a las
00:05 UTC, recién cerrada la vela diaria (README). El histórico anterior, aproximado, está en
data/usdt_dominance_approx.csv (leído de capturas de TradingView: ver su cabecera).

Columnas: fecha (UTC), hora de la lectura, USDT.D y BTC.D (%), capitalización total y de USDT (USD).

Después publica out/usdt_dominance.json para la web (página de liquidez): el histórico aproximado y, desde que hay, el
dato de CoinGecko (que manda si coinciden fechas), como [fecha, USDT.D, fuente] con fuente "w" (aproximado semanal),
"d" (aproximado diario) o "cg" (CoinGecko).
No llama a ningún modelo. Uso: python collect_usdt_dominance.py
"""

import csv
import json
import logging
import os
import urllib.request
from datetime import datetime, timezone

from pathlib import Path

from build_news import OUT_DIR, STATE_DIR, write_json

log = logging.getLogger("usdt_dominance")

URL = "https://api.coingecko.com/api/v3/global"
UA = {"User-Agent": "isbtccheap/0.1 (+https://isbtccheap.com)"}
FILE = "usdt_dominance.csv"
FIELDS = ["date", "read_at", "usdt_d", "btc_d", "total_mcap_usd", "usdt_mcap_usd"]
APPROX = Path(__file__).resolve().parent / "data" / "usdt_dominance_approx.csv"
OUT_FILE = "usdt_dominance.json"


def publish() -> None:
    """out/usdt_dominance.json: el histórico aproximado y el de CoinGecko, por fecha."""
    points: dict[str, tuple[float, str]] = {}
    with APPROX.open(encoding="utf-8") as f:
        for r in csv.DictReader(line for line in f if not line.startswith("#")):
            points[r["date"]] = (float(r["usdt_d"]), "w" if r["resolution"] == "weekly" else "d")
    path = STATE_DIR / FILE
    if path.exists():
        for r in csv.DictReader(path.open(encoding="utf-8")):
            points[r["date"]] = (float(r["usdt_d"]), "cg")
    write_json(OUT_DIR / OUT_FILE, {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                                    "points": [[d, round(v, 3), src] for d, (v, src) in sorted(points.items())]})


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    path = STATE_DIR / FILE
    now = datetime.now(timezone.utc)
    today = now.date().isoformat()
    if path.exists() and any(r["date"] == today for r in csv.DictReader(path.open(encoding="utf-8"))):
        return publish()
    headers = dict(UA)
    if key := os.environ.get("COINGECKO_API_KEY"):
        headers["x-cg-demo-api-key"] = key
    with urllib.request.urlopen(urllib.request.Request(URL, headers=headers), timeout=30) as r:
        data = json.loads(r.read())["data"]
    pct, total = data["market_cap_percentage"], data["total_market_cap"]["usd"]
    if "usdt" not in pct or not total:
        raise SystemExit("CoinGecko no dio la dominancia de USDT")
    row = {"date": today, "read_at": now.isoformat(timespec="seconds"), "usdt_d": round(pct["usdt"], 4),
           "btc_d": round(pct["btc"], 4), "total_mcap_usd": round(total), "usdt_mcap_usd": round(total * pct["usdt"] / 100)}
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    with path.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        if new:
            w.writeheader()
        w.writerow(row)
    log.info("%s: USDT.D %.2f %%, BTC.D %.2f %%", FILE, row["usdt_d"], row["btc_d"])
    publish()


if __name__ == "__main__":
    main()
