"""Adelanta el análisis si el precio toca el objetivo o la invalidación de su escenario antes del próximo programado.

El análisis se publica los lunes, miércoles y viernes a las 12:00 de Madrid y su escenario cubre hasta el siguiente
(build_analysis.py). Si el escenario se resuelve antes, el publicado queda superado: este script lo comprueba con las
velas de 1 h de Binance (las mismas que juzgan el acierto; la en curso incluida) y, si el precio tocó uno de los dos,
lanza build_analysis.py --trigger target|invalidation.

Como mucho uno adelantado entre dos programados (si el publicado ya lo es, no hace nada), no antes de MIN_AGE_HOURS desde
el publicado (que el escenario tenga algo de recorrido) ni con menos de MIN_LEFT_HOURS hasta el siguiente programado
(entonces se espera a ese). Un lateral con rango se adelanta si un cierre de 1 h sale del rango (como invalidación). No llama a ningún modelo: solo lo
hace build_analysis.py, si toca. Lo lanza el cron del droplet cada 15 minutos (README).

También revisa antes la tendencia de fondo semanal si un cierre diario supera uno de sus niveles de revisión o alcanza
su objetivo (lo hacía el análisis diario): build_analysis.py --review-trend, una vez por cierre.

Uso: python check_analysis.py [--dry-run]   (--dry-run dice si lo adelantaría, sin lanzarlo)
"""

import argparse
import json
import logging
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

from build_news import OUT_DIR, STATE_DIR, write_json
from build_analysis import SPOT, get, load_trend, next_analysis, review_trigger
from eval_analysis import HOUR, candles, since_start

log = logging.getLogger("check_analysis")
HERE = Path(__file__).resolve().parent
MIN_AGE_HOURS = 6
MIN_LEFT_HOURS = 12
# La última revisión anticipada de la tendencia que se intentó: una sola vez por cierre (si el modelo falla, no se
# reintenta cada 15 minutos; la próxima, con el siguiente cierre o el lunes)
TREND_ATTEMPT = "trend_review_attempt.json"
# Igual con el análisis adelantado: un intento por análisis publicado (si ningún modelo sirve, el publicado sigue igual y
# sin esto se reintentaría cada 15 minutos, con sus llamadas)
EARLY_ATTEMPT = "early_analysis_attempt.json"


def attempted(name: str, key: str) -> bool:
    try:
        return json.loads((STATE_DIR / name).read_text(encoding="utf-8")).get("key") == key
    except (FileNotFoundError, ValueError):
        return False


def mark(name: str, key: str) -> None:
    write_json(STATE_DIR / name, {"key": key, "at": datetime.now(timezone.utc).isoformat(timespec="seconds")})


def check_trend(dry_run: bool) -> None:
    """La tendencia de fondo, revisada antes si un cierre diario posterior a ella superó uno de sus niveles de revisión
    o alcanzó su objetivo (build_analysis.review_trigger, solo velas cerradas). Lo hacía el análisis diario; ahora, con
    el análisis lunes, miércoles y viernes, se comprueba aquí."""
    trend = load_trend()
    if not trend:
        return  # sin tendencia la crea el análisis (o el lunes): no se reintenta aquí
    trigger = review_trigger(trend, get(f"{SPOT}/klines?symbol=BTCUSDT&interval=1d&limit=10"))
    if not trigger:
        return
    key = f"{trend['generated_at']} {trigger.get('date')} {trigger['reason']}"
    if attempted(TREND_ATTEMPT, key):
        return
    log.info("Tendencia de fondo superada (%s): %s", trigger, "se revisaría" if dry_run else "se revisa")
    if dry_run:
        return
    mark(TREND_ATTEMPT, key)
    subprocess.run([str(HERE / "run.sh"), "build_analysis.py", "--review-trend"], check=False)


def touched(analysis: dict, bars) -> str | None:
    """'target' o 'invalidation', lo primero que tocó el precio desde que se publicó el análisis; None si ninguno."""
    o, p = analysis["outlook"], analysis["price"]
    start = int(datetime.fromisoformat(analysis["generated_at"]).timestamp() * 1000)
    inval = o.get("invalidation")
    now_ms = datetime.now(timezone.utc).timestamp() * 1000
    # La vela de la publicación, solo desde que se publicó (since_start): lo de antes no cuenta
    for t, high, low, _close in since_start(bars, start):
        if o.get("range"):  # lateral con rango: se rompe con un cierre de 1 h fuera de él (solo velas cerradas, como al evaluarlo)
            if t + HOUR <= now_ms and not o["range"][0] <= _close <= o["range"][1]:
                return "invalidation"
            continue
        if o["direction"] == "lateral":
            if inval and ((inval < p and low <= inval) or (inval > p and high >= inval)):
                return "invalidation"
            continue
        up = o["direction"] == "alcista"
        if high >= o["target"] if up else low <= o["target"]:
            return "target"
        if inval and (low <= inval if up else high >= inval):
            return "invalidation"
    return None


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="solo dice si lo adelantaría")
    args = ap.parse_args()
    check_trend(args.dry_run)

    try:
        a = json.loads((OUT_DIR / "analysis.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return
    if a.get("trigger", "scheduled") != "scheduled" or "outlook" not in a:
        return  # ya adelantado: hasta el siguiente programado no se adelanta otro
    now = datetime.now(timezone.utc)
    at = datetime.fromisoformat(a["generated_at"])
    horizon = a["outlook"].get("horizon_hours") or 0
    left = (next_analysis(now - timedelta(hours=1)) - now).total_seconds() / 3600  # el siguiente programado, sin margen
    if now - at < timedelta(hours=MIN_AGE_HOURS) or left < MIN_LEFT_HOURS or now > at + timedelta(hours=horizon):
        return
    if attempted(EARLY_ATTEMPT, a["generated_at"]):
        return  # ya se intentó adelantar este y no salió: hasta el siguiente programado
    reason = touched(a, candles(int(at.timestamp() * 1000) - HOUR))
    if not reason:
        return
    log.info("El precio tocó %s del análisis del %s (%s hacia %s): %s", "el objetivo" if reason == "target" else "la invalidación",
             a["generated_at"], a["outlook"]["direction"], a["outlook"]["target"],
             "se adelantaría" if args.dry_run else "se adelanta el análisis")
    if not args.dry_run:
        mark(EARLY_ATTEMPT, a["generated_at"])
        # Con run.sh, como el cron: la clave de .env y el mismo cerrojo (si ya hay un análisis en marcha, no se lanza otro)
        subprocess.run([str(HERE / "run.sh"), "build_analysis.py", "--trigger", reason], check=False)


if __name__ == "__main__":
    main()
