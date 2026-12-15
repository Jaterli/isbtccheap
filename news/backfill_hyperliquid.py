"""Reconstruye el historial de posiciones en BTC de las wallets que sigue collect_hyperliquid.py, con sus operaciones
pasadas (userFillsByTime de la API pública de Hyperliquid, sin clave).

Cada operación trae la posición que había justo antes (startPosition): con ella y el tamaño, la posición tras cada una,
sin necesidad de conocer las anteriores. Límite de la API: solo guarda las 10.000 operaciones más recientes de cada
wallet (de todas las monedas). Para las que operan mucho eso son días; para las que operan poco, meses o años: cada
wallet tiene su cobertura (desde su operación más antigua disponible), que se guarda aparte para que el backtest solo use
cada una en su tramo cubierto.

Sesgo: la lista de wallets es la de hoy (las más rentables hasta hoy). Elegirlas así y mirar su pasado siempre
«acertaría». Para el backtest, mejor elegirlas en cada fecha por el beneficio realizado de sus operaciones anteriores
(closedPnl, que se guarda), sabiendo que las que acabaron arruinadas ya no están en la lista.

Salida, en state/hyperliquid/backfill/:
  fills_btc.csv.gz  dirección, hora (ms), precio, tamaño, lado (B compra, A venta), posición antes y después (en BTC),
                    beneficio realizado, comisión y descripción (Open Long, Close Short…)
  coverage.json     por wallet: operaciones de todas las monedas y de BTC, primera y última hora disponibles y si se cortó
                    en el límite de la API
Se puede relanzar: salta las wallets que ya tiene. No llama a ningún modelo.
Uso: python backfill_hyperliquid.py [--wallets AAAA-MM-DD] [--limit N]
"""

import argparse
import csv
import gzip
import json
import logging
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

from build_news import STATE_DIR

log = logging.getLogger("hyperliquid_backfill")

INFO = "https://api.hyperliquid.xyz/info"
UA = {"User-Agent": "isbtccheap/0.1 (+https://isbtccheap.com)", "Content-Type": "application/json"}
DIR = STATE_DIR / "hyperliquid"
OUT = DIR / "backfill"
API_CAP = 10_000
MAX_FILLS = 30_000  # tope de seguridad
PAGE = 2000
PAUSE = 1.0
FIELDS = ["address", "time", "px", "sz", "side", "pos_before", "pos_after", "closed_pnl", "fee", "dir"]


def post(body: dict):
    for attempt in range(5):
        try:
            req = urllib.request.Request(INFO, data=json.dumps(body).encode(), headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(10 * (attempt + 1))  # límite de peticiones: se espera y se reintenta
    raise RuntimeError("demasiadas peticiones")


def fills(address: str) -> list[dict]:
    """Todas las operaciones disponibles de la wallet, de la más antigua a la más reciente."""
    out, start = [], 0
    while True:
        page = post({"type": "userFillsByTime", "user": address, "startTime": start, "aggregateByTime": True})
        time.sleep(PAUSE)
        if not page:
            return out
        out += page
        # Hasta una página incompleta: la API guarda unas API_CAP operaciones recientes, pero al paginar da algunas más
        # (cortar en API_CAP perdía las últimas)
        if len(page) < PAGE or len(out) >= MAX_FILLS:
            return out
        start = page[-1]["time"] + 1


def drop_partial(coverage: dict) -> None:
    """Si una ejecución se cortó mientras escribía una wallet, sus filas están en el archivo pero no en coverage: se
    quitan (se volverá a descargar entera)."""
    out = OUT / "fills_btc.csv.gz"
    if not out.exists():
        return
    with gzip.open(out, "rt", encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    # Y sin filas repetidas (dos ejecuciones a la vez escribían las mismas wallets: 15.000 filas dobles el 15 dic 2026)
    seen, keep = set(), []
    for r in rows:
        k = (r["address"], r["time"], r["px"], r["sz"], r["side"], r["pos_before"])
        if r["address"] in coverage and k not in seen:
            seen.add(k)
            keep.append(r)
    if len(keep) < len(rows):
        with gzip.open(out, "wt", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=FIELDS)
            w.writeheader()
            w.writerows(keep)
        log.info("Quitadas %d filas (de descargas a medias o repetidas)", len(rows) - len(keep))


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--wallets", help="la lista de qué día (por defecto, la más reciente)")
    ap.add_argument("--limit", type=int, help="solo las N primeras wallets (para probar)")
    args = ap.parse_args()
    lists = sorted((DIR / "wallets").glob("*.json.gz"))
    if not lists:
        raise SystemExit("No hay listas de wallets: antes, collect_hyperliquid.py")
    path = DIR / "wallets" / f"{args.wallets}.json.gz" if args.wallets else lists[-1]
    with gzip.open(path, "rt", encoding="utf-8") as f:
        addresses = [w["address"] for w in json.load(f)["wallets"]][: args.limit]

    OUT.mkdir(parents=True, exist_ok=True)
    cov_path = OUT / "coverage.json"
    coverage = json.loads(cov_path.read_text()) if cov_path.exists() else {}
    drop_partial(coverage)
    todo = [a for a in addresses if a not in coverage]
    log.info("%d wallets de %s, %d por descargar", len(addresses), path.name, len(todo))
    for n, a in enumerate(todo, 1):
        try:
            fs = fills(a)
        except Exception as e:
            log.warning("%s: %s", a, e)
            continue
        btc = [f for f in fs if f["coin"] == "BTC"]
        rows = []
        for f in btc:
            before, sz = float(f["startPosition"]), float(f["sz"])
            after = before + sz if f["side"] == "B" else before - sz
            rows.append({"address": a, "time": f["time"], "px": f["px"], "sz": f["sz"], "side": f["side"],
                         "pos_before": f["startPosition"], "pos_after": round(after, 6), "closed_pnl": f["closedPnl"],
                         "fee": f["fee"], "dir": f["dir"]})
        out = OUT / "fills_btc.csv.gz"
        new = not out.exists()
        with gzip.open(out, "at", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=FIELDS)
            if new:
                w.writeheader()
            w.writerows(rows)
        coverage[a] = {"fills": len(fs), "btc_fills": len(btc), "first": fs[0]["time"] if fs else None,
                       "last": fs[-1]["time"] if fs else None, "capped": len(fs) >= API_CAP}
        cov_path.write_text(json.dumps(coverage))
        if n % 10 == 0 or n == len(todo):
            log.info("%d/%d wallets", n, len(todo))

    # Cobertura: desde cuándo hay historial de cada wallet
    now = datetime.now(timezone.utc).timestamp() * 1000
    days = sorted((now - c["first"]) / 86_400_000 for c in coverage.values() if c["first"])
    with_btc = sum(1 for c in coverage.values() if c["btc_fills"])
    if days:
        q = lambda p: days[min(len(days) - 1, int(p * len(days)))]
        log.info("Cobertura de %d wallets (%d con operaciones en BTC): días de historial, mediana %.0f; el 25 %% menos de %.0f;"
                 " el 25 %% más de %.0f; cortadas en el límite de la API: %d", len(days), with_btc, q(0.5), q(0.25), q(0.75),
                 sum(c["capped"] for c in coverage.values()))


if __name__ == "__main__":
    main()
