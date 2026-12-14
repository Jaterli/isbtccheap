"""Backtest: ¿el barrido de un punto de liquidez con un pico de liquidaciones acaba más a menudo en giro?

Los puntos de liquidez del análisis (build_analysis.liquidity_pools: máximos y mínimos de la estructura que el precio no
ha vuelto a superar) se calculan solo con las velas. Aquí se cruzan con las liquidaciones de Coinalyze (las que publica
build_liquidations.py en /news/liquidations.json): cada día, a las 11:00 UTC como el análisis, se calculan los puntos con
las velas hasta entonces (diarias y de 4 h) y, si el precio barre uno en las 72 h siguientes (un máximo de 1 h por
encima de un máximo pendiente, o un mínimo por debajo de un mínimo), se mira:

  - el pico de liquidaciones del lado barrido (de cortos al barrer un máximo, de largos al barrer un mínimo): las del día
    del barrido frente a la mediana de los 90 días anteriores (velas diarias, desde 2023) y, desde que hay velas de 4 h
    (marzo de 2026), las de la vela de 4 h frente a la mediana de las 180 anteriores
  - qué pasa después, desde la vela de 1 h siguiente al barrido: giro si el precio vuelve MOVE_ATR ATR diarios al otro
    lado del nivel antes de pasarlo otros MOVE_ATR en la dirección de la ruptura (continuación); en LIMIT_HOURS

Referencia: los mismos cálculos con niveles cualesquiera a la misma distancia del precio, en un momento al azar de los
30 días antes o después (con la misma semilla). Si los barridos de liquidez con pico de liquidaciones giran más que los
de su referencia, cruzar los datos aporta.

Resultado (14 dic 2026; 1.007 puntos del 1 mar 2023 al 8 dic 2026, 407 barridos en 72 h): ninguna ventaja. Los barridos
de liquidez giran como los de niveles cualesquiera a la misma distancia (49,7 % frente a 48,9 %). Con un pico de
liquidaciones del lado barrido, giran menos, pero igual que la referencia: en el día, con 2 veces o más, 37,1 % frente a
39,8 % (y con menos, 67,9 % frente a 63,7 %); en la vela de 4 h (desde marzo de 2026, pocos casos), con 10 veces o más,
42,1 % frente a 44,6 %, y con 20, 36,8 % frente a 39,3 %. Un pico de liquidaciones al romper un nivel acompaña a las
rupturas que siguen (el precio va con fuerza en esa dirección), sea o no un punto de liquidez: no marca un barrido que
vaya a girar. Ojo: el dato diario incluye las horas posteriores al barrido (mira algo al futuro); el de 4 h, menos.

Usa las velas de news/state/zones_cache (backtest_zones.py) y las liquidaciones publicadas. Solo librería estándar.
Uso: python3 news/backtest_liquidity_sweeps.py
"""

import bisect
import json
import random
import statistics
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone

import build_analysis as ba
import backtest_zones as bz

LIQ_URL = "https://isbtccheap.com/news/liquidations.json"
HOUR, DAY = 3_600_000, 86_400_000
SINCE = "2023-03-01"  # con 90 días de liquidaciones diarias antes
AT_HOUR = 11
REACH_HOURS = 72
LIMIT_HOURS = 72
MOVE_ATR = 0.5
SPIKES = (2.0, 3.0)  # veces la mediana, en el día
SPIKES_4H = (5.0, 10.0, 20.0)  # en la vela de 4 h, casi todos los barridos pasan de 3 veces
TRIALS = 3


def liquidations() -> dict:
    with urllib.request.urlopen(urllib.request.Request(LIQ_URL, headers=bz.UA), timeout=60) as r:
        d = json.loads(r.read())
    out = {}
    for tf in ("1d", "4h"):
        s = d[tf]
        out[tf] = {"t": [s["start"] + i * s["step"] for i in range(len(s["long"]))], "long": s["long"], "short": s["short"],
                   "step": s["step"]}
    return out


def spike(liq: dict, tf: str, t: int, side: str, window: int) -> float | None:
    """Liquidaciones del lado barrido en la vela que contiene t, frente a la mediana de las `window` anteriores."""
    s = liq[tf]
    i = bisect.bisect_right(s["t"], t) - 1
    if i < window or t >= s["t"][i] + s["step"]:
        return None
    key = "short" if side == "above" else "long"  # barrer un máximo liquida cortos; un mínimo, largos
    med = statistics.median(v or 0 for v in s[key][i - window:i])
    return (s[key][i] or 0) / med if med else None


def sweep_and_outcome(bars, times, t0: int, level: float, side: str, move: float) -> tuple[int, str] | None:
    """La hora del barrido (en REACH_HOURS) y el resultado: giro, continuación o sin resolver; None si no lo barre."""
    i = bisect.bisect_left(times, t0)
    end = t0 + REACH_HOURS * HOUR
    while i < len(bars) and bars[i][0] < end:
        t, high, low, _ = bars[i]
        if (high > level) if side == "above" else (low < level):
            back, beyond = (level - move, level + move) if side == "above" else (level + move, level - move)
            lim = t + LIMIT_HOURS * HOUR
            for t2, h2, l2, _ in bars[i + 1:]:
                if t2 >= lim:
                    break
                hit_back = l2 <= back if side == "above" else h2 >= back
                hit_beyond = h2 >= beyond if side == "above" else l2 <= beyond
                if hit_back and hit_beyond:
                    return t, "dudoso"
                if hit_back:
                    return t, "giro"
                if hit_beyond:
                    return t, "continuación"
            return t, "sin resolver" if lim <= bars[-1][0] else "pendiente"
        i += 1
    return None


def main() -> None:
    liq = liquidations()
    t_since = int(datetime.fromisoformat(SINCE).replace(tzinfo=timezone.utc).timestamp() * 1000)
    d1 = bz.klines("1d", t_since - (ba.REACTION_CANDLES["1d"] + 20) * DAY)
    n4 = ba.CANDLES_FOR_INDICATORS.get("4h", ba.DEFAULT_FOR_INDICATORS)
    h4 = bz.klines("4h", t_since - (n4 + 10) * 4 * HOUR)
    h1 = bz.klines("1h", t_since - 40 * DAY)
    bars = [(r[0], float(r[2]), float(r[3]), float(r[4])) for r in h1]
    times, closes = [b[0] for b in bars], [b[3] for b in bars]
    t1d, t4h = [r[0] for r in d1], [r[0] for r in h4]
    last = times[-1] - (REACH_HOURS + LIMIT_HOURS) * HOUR
    rng = random.Random(1)

    res: dict[str, Counter] = defaultdict(Counter)
    seen = set()
    n_pools = n_swept = 0
    t0 = t_since + AT_HOUR * HOUR
    while t0 <= last:
        e1, e4 = bisect.bisect_right(t1d, t0 - DAY), bisect.bisect_right(t4h, t0 - 4 * HOUR)
        raw1d, raw4h = d1[max(0, e1 - 400):e1], h4[max(0, e4 - n4):e4]
        i_now = bisect.bisect_left(times, t0) - 1
        price = closes[i_now]
        atr = ba.indicators(raw1d)["atr14"]
        move = MOVE_ATR * atr
        for tf, raw in (("1d", raw1d), ("4h", raw4h)):
            for p in ba.liquidity_pools(raw, tf):
                key = (p["side"], p["price"])
                if key in seen:
                    continue
                seen.add(key)
                n_pools += 1
                # El punto de liquidez y TRIALS niveles a la misma distancia en momentos al azar (±30 días)
                cases = [("liquidez", t0, p["price"], price)]
                for _ in range(TRIALS):
                    tr = t0 + rng.randint(-30, 30) * DAY
                    j = bisect.bisect_left(times, tr) - 1
                    if 0 <= j and tr <= last:
                        cases.append(("referencia", tr, closes[j] * p["price"] / price, closes[j]))
                for kind, tt, level, _ in cases:
                    out = sweep_and_outcome(bars, times, tt, level, p["side"], move)
                    if not out:
                        continue
                    if kind == "liquidez":
                        n_swept += 1
                    ts, result = out
                    groups = [f"{kind}: todos"]
                    r1d = spike(liq, "1d", ts, p["side"], 90)
                    if r1d is not None:
                        for k in SPIKES:
                            groups.append(f"{kind}: día con {k:g}× o más" if r1d >= k else f"{kind}: día con menos de {k:g}×")
                    r4 = spike(liq, "4h", ts, p["side"], 180)
                    if r4 is not None:
                        groups.append(f"{kind}: 4 h (desde mar 2026), todos")
                        for k in SPIKES_4H:
                            groups.append(f"{kind}: vela de 4 h con {k:g}× o más" if r4 >= k else f"{kind}: vela de 4 h con menos de {k:g}×")
                    for g in groups:
                        res[g][result] += 1
        t0 += DAY

    print(f"Puntos de liquidez (1d y 4h) del {SINCE} al {datetime.fromtimestamp(last / 1000, timezone.utc):%Y-%m-%d}: {n_pools}, "
          f"barridos en {REACH_HOURS} h: {n_swept}. Giro: vuelta de {MOVE_ATR:g} ATR diario al otro lado del nivel antes de "
          f"pasarlo otro tanto, en {LIMIT_HOURS} h desde la vela siguiente al barrido.\n")
    order = sorted(res, key=lambda g: (g.split(": ")[1], g.split(": ")[0] != "liquidez"))
    for g in order:
        c = res[g]
        r = c["giro"] + c["continuación"]
        if r:
            print(f"  {g:48} {r:5d} resueltos | giro {c['giro'] / r * 100:5.1f} % | sin resolver {c['sin resolver']}, dudosos {c['dudoso']}")


if __name__ == "__main__":
    main()
