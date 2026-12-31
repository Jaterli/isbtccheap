"""Histórico de los análisis publicados, con el resultado de cada escenario, para la web (out/analysis_history.json).

Lee los registros del análisis diario (state/analysis_log.jsonl) y de la tendencia semanal (state/trend_log.jsonl) y
juzga cada escenario con las velas de 1 h de Binance, con las mismas reglas que eval_analysis.py:

- Análisis de corto plazo, escenario principal (en sus horizon_hours: hasta el próximo análisis, 48-72 h, desde el 13 dic
  2026; antes, las próximas horas, 4-24 h) y, en los anteriores, el de 1-2 días (en 48 h): acierta si el precio toca el
  objetivo antes que la invalidación, falla si toca antes la invalidación, dudoso si toca los dos en la misma vela de
  1 h, sin resolver si no toca ninguno en el plazo (un lateral sin tocar la invalidación acierta) y pendiente si el plazo
  no ha terminado. El alternativo, solo si toca su objetivo en el plazo de las próximas horas.
- Semanal, escenario de las próximas 2-4 semanas (en WEEK_DAYS días desde que se propuso): acierta si el precio toca el
  objetivo antes de un cierre diario más allá del nivel de revisión del otro lado (el que tenía al proponerse); falla si
  llega antes ese cierre. Un lateral acierta si ningún cierre diario sale de los dos niveles de revisión en el plazo. Cada
  escenario cuenta una vez: las revisiones que lo mantienen (desde el 18 dic 2026, outlook.since; antes, la misma
  dirección y el mismo objetivo dentro de su plazo) se agrupan con él. Uno sustituido por otro antes de resolverse se
  sigue evaluando sus WEEK_DAYS días (replaced: cuándo se sustituyó).

Junto a cada uno, su azar: el acierto que tendría un precio que se moviera al azar con esas distancias al objetivo y a la
invalidación (en un lateral con rango, el empírico de eval_analysis.range_chance). El resumen solo cuenta los resueltos
(acierta o falla) y da el azar medio de esos mismos.

Solo cuentan los análisis que estuvieron publicados al menos MIN_LIVE_MINUTES: uno sustituido enseguida por otro era
una prueba o una repetición a mano.

Los textos (titular y resumen) solo están en los registros desde que build_analysis.py los guarda: los análisis
anteriores salen sin texto. No llama a ningún modelo. Lo lanza el cron del droplet cada hora (README).

Uso: python build_history.py
"""

import json
import logging
from datetime import datetime, timezone

from build_news import OUT_DIR, STATE_DIR, write_json
from eval_analysis import DAYS_HOURS, HOUR, RANGE_HISTORY_DAYS, candles, chance, judge, judge_at, range_chance, since_start, when

log = logging.getLogger("build_history")
WEEK_DAYS = 28  # plazo del escenario semanal: 2-4 semanas
DAY = 24 * HOUR
OUT_FILE = "analysis_history.json"
# Un análisis sustituido por otro en menos de esto no llegó a estar publicado de verdad (pruebas y repeticiones a mano en
# noviembre de 2026: 24 diarios y 4 semanales): no se cuenta
MIN_LIVE_MINUTES = 60


def read_log(name: str) -> list[dict]:
    path = STATE_DIR / name
    if not path.exists():
        return []
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return sorted((r for r in rows if "outlook" in r), key=when)


def lived(rows: list[dict]) -> list[dict]:
    """Los análisis que estuvieron publicados al menos MIN_LIVE_MINUTES (el último, siempre)."""
    return [r for r, nxt in zip(rows, rows[1:] + [None]) if nxt is None or when(nxt) - when(r) >= MIN_LIVE_MINUTES * 60_000]


def iso(ms: int | None) -> str | None:
    return None if ms is None else datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec="minutes")


def daily_move(bars, r: dict, o: dict, hours: float) -> dict:
    t, p = when(r), r["price"]
    if rng := o.get("range"):
        res, at = judge_at(bars, t, hours, p, "lateral", o["target"], None, rng)
        base = range_chance(bars, t, p, rng, hours)
    else:
        res, at = judge_at(bars, t, hours, p, o["direction"], o["target"], o.get("invalidation"))
        base = chance(p, o["direction"], o["target"], o.get("invalidation"))
    out = {"direction": o["direction"], "target": o["target"], "invalidation": o.get("invalidation"), "hours": hours,
           "result": res, "at": iso(at), "chance": None if base is None else round(base, 3)}
    if rng:
        out["range"] = rng
    return out


def judge_week(bars, start: int, price: float, direction: str, target: float, above: float, below: float) -> tuple[str, int | None]:
    """El escenario semanal: el objetivo (con mecha) frente a un cierre diario más allá del nivel de revisión contrario."""
    end = start + WEEK_DAYS * DAY
    # La primera y la última vela de 1 h, solo con lo que cae en el plazo (since_start, como el diario)
    for t, high, low, close in since_start(bars, start, end):
        day_close = (t + HOUR) % DAY == 0  # la vela de 1 h de las 23:00 UTC cierra el día
        if direction == "lateral":
            if day_close and not below <= close <= above:
                return "falla", t
            continue
        up = direction == "alcista"
        if high >= target if up else low <= target:
            return "acierta", t
        if day_close and (close <= below if up else close >= above):
            return "falla", t
    if end > bars[-1][0] + HOUR:
        return "pendiente", None
    return ("acierta" if direction == "lateral" else "sin resolver"), None


def scenarios(rows: list[dict]) -> list[list[dict]]:
    """Las revisiones semanales agrupadas por escenario más probable: las que lo mantienen van con la que lo propuso.
    Con outlook.since (desde el 18 dic 2026), por esa fecha; antes, la misma dirección y el mismo objetivo que el
    escenario anterior, dentro de su plazo."""
    groups: list[list[dict]] = []
    for r in rows:
        o, prev = r["outlook"], groups[-1] if groups else None
        if prev:
            p0 = prev[0]["outlook"]
            if o.get("since"):
                same = o["since"] == (p0.get("since") or prev[0]["generated_at"])
            else:
                same = (o["direction"] == p0["direction"] and o["target"] == p0["target"]
                        and when(r) < when(prev[0]) + WEEK_DAYS * DAY)
            if same:
                prev.append(r)
                continue
        groups.append([r])
    return groups


def week_chance(price: float, direction: str, target: float, above: float, below: float) -> float | None:
    if direction == "lateral":
        return None
    inval = below if direction == "alcista" else above
    return chance(price, direction, target, inval)


def texts(r: dict, keys: tuple[str, ...]) -> dict | None:
    t = r.get("text")
    if not isinstance(t, dict):
        return None
    out = {lang: {k: t[lang][k] for k in keys if t.get(lang, {}).get(k)} for lang in ("es", "en") if isinstance(t.get(lang), dict)}
    return out or None


# Desde el 13 dic 2026 el escenario principal cubre hasta el próximo análisis (48-72 h, o menos si se adelantó); antes, las
# próximas horas (4-24 h). Se separan por la fecha, no por el plazo: uno adelantado poco antes del siguiente cubre 12-24 h
MAIN_FROM = "2026-12-13T12:00:00+00:00"


def summarize(items: list[dict], key: str) -> dict:
    c = {"acierta": 0, "falla": 0, "dudoso": 0, "sin resolver": 0, "pendiente": 0}
    base = []
    for it in items:
        m = it.get(key)
        if not m:
            continue
        c[m["result"]] = c.get(m["result"], 0) + 1
        if m["result"] in ("acierta", "falla") and m.get("chance") is not None:
            base.append(m["chance"])
    return {"hit": c["acierta"], "miss": c["falla"], "doubtful": c["dudoso"], "unresolved": c["sin resolver"],
            "pending": c["pendiente"], "chance": round(sum(base) / len(base), 3) if base else None}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    daily, weekly = lived(read_log("analysis_log.jsonl")), lived(read_log("trend_log.jsonl"))
    if not daily and not weekly:
        raise SystemExit("No hay análisis en los registros.")
    first = min(when(r) for r in daily + weekly)
    bars = candles(first - RANGE_HISTORY_DAYS * DAY - HOUR)

    d_items = []
    for r in daily:
        o, d, alt = r["outlook"], r.get("outlook_days"), r["alternative"]
        hours = o.get("horizon_hours") or 24
        item = {"at": r["generated_at"], "price": r["price"], "bias": r.get("bias"), "confidence": r.get("confidence"),
                "main": when(r) >= when({"generated_at": MAIN_FROM}),
                # scheduled, o target / invalidation si se adelantó porque el precio tocó uno de los dos del anterior
                "trigger": r.get("trigger", "scheduled"),
                "hours": daily_move(bars, r, o, hours),
                "alternative": {"direction": alt["direction"], "target": alt["target"],
                                "result": judge(bars, when(r), hours, r["price"], alt["direction"], alt["target"], None)}}
        if d:
            item["days"] = daily_move(bars, r, d, DAYS_HOURS)
        if tx := texts(r, ("headline", "summary")):
            item["text"] = tx
        d_items.append(item)

    w_items = []
    groups = scenarios(weekly)
    for k, g in enumerate(groups):
        # El escenario, con el precio, los niveles y el alternativo de la revisión que lo propuso
        r = g[0]
        o, alt = r["outlook"], r["alternative"]
        above, below, t, p = r["review_above"]["price"], r["review_below"]["price"], when(r), r["price"]
        res, at = judge_week(bars, t, p, o["direction"], o["target"], above, below)
        base = week_chance(p, o["direction"], o["target"], above, below)
        # Sustituido: el siguiente escenario empezó dentro de su plazo y antes de que se resolviera
        nxt = when(groups[k + 1][0]) if k + 1 < len(groups) else None
        replaced = nxt if nxt is not None and nxt < t + WEEK_DAYS * DAY and (at is None or nxt < at) else None
        # El alternativo, solo si toca su objetivo en el plazo (sin invalidación)
        alt_res = None if alt["direction"] == "lateral" else judge_week(bars, t, p, alt["direction"], alt["target"],
                                                                        float("inf"), float("-inf"))[0]
        item = {"at": r["generated_at"], "price": p, "direction": r["direction"], "confidence": r.get("confidence"),
                "review_above": above, "review_below": below, "review": (r.get("review") or {}).get("reason"),
                "outlook": {"direction": o["direction"], "target": o["target"], "days": WEEK_DAYS, "result": res,
                            "at": iso(at), "chance": None if base is None else round(base, 3)},
                "alternative": {"direction": alt["direction"], "target": alt["target"], "result": alt_res}}
        # Revisiones que lo mantuvieron después (sin contar la que lo propuso) y cuándo se sustituyó
        if len(g) > 1:
            item["kept"] = [x["generated_at"] for x in g[1:]]
        if replaced is not None:
            item["replaced"] = iso(replaced)
        if tx := texts(r, ("summary",)):
            item["text"] = tx
        w_items.append(item)

    out = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "bars_until": iso(bars[-1][0] + HOUR),
           "daily": {"summary": {"main": summarize([i for i in d_items if i["main"]], "hours"),
                                 "hours": summarize([i for i in d_items if not i["main"]], "hours"),
                                 "days": summarize(d_items, "days")},
                     "items": d_items[::-1]},
           "weekly": {"summary": {"outlook": summarize(w_items, "outlook")}, "items": w_items[::-1]}}
    write_json(OUT_DIR / OUT_FILE, out)
    s = out["daily"]["summary"]["main"]
    log.info("%s: %d análisis (principal: %d aciertos, %d fallos), %d escenarios semanales (%d revisiones)", OUT_FILE,
             len(d_items), s["hit"], s["miss"], len(w_items), len(weekly))


if __name__ == "__main__":
    main()
