"""¿Se adelantan al precio las wallets más rentables de Hyperliquid?

Con el historial reconstruido (backfill_hyperliquid.py): la posición en BTC de cada wallet en cada momento de su tramo
cubierto (tras cada operación, su posición de después; antes de su primera operación en BTC, la de antes de esa; sin
operaciones en BTC, la que tiene hoy). Cada día a las 00:00 UTC:
  - las wallets disponibles: con historia cubierta desde LOOKBACK días antes
  - las elegidas: las TOP con más beneficio realizado en BTC (cierres menos comisiones) en esos LOOKBACK días, con más de
    cero, solo con lo que se sabía entonces
  - la señal: su posición neta conjunta en BTC (en dólares): en largo o en corto, y su cambio en las 24 h anteriores
  - el resultado: el precio de BTC a 1, 3 y 7 días (cierres de 1 h de Binance)
Referencia, para descontar el mercado (en una caída larga, casi cualquiera en corto «acierta»): lo mismo con TOP wallets
al azar entre las disponibles ese día, RANDOM veces; el resultado de las elegidas, en el percentil de esas.

Sesgos que quedan: la lista de partida es la de hoy (las wallets arruinadas no están), y cuanto más atrás, menos wallets
tienen historia. Con pocas, el resultado es ruido.

Resultado (15 dic 2026; 408 días, de marzo de 2025 a diciembre de 2026, mediana de 52 wallets disponibles): ninguna
ventaja. Las elegidas estuvieron en corto neto 386 de 400 días (pesan unas pocas posiciones enormes): su dirección
acertó a 7 días un 53,0 %, frente al 54,7 % de wallets al azar el mismo día. Por mayoría (sin pesar el tamaño), 57,0 % a
7 días, con el precio a la baja en el 55 % de los días. Sus operaciones que aumentan la exposición (una por wallet y día)
acertaron a 7 días un 62,1 %, pero cualquiera en esa dirección en esas fechas habría acertado un 60,4 %: +1,7 puntos (+2,5
a 1 día, +3,0 a 3), dentro del ruido con unas 600 operaciones; las de wallets no rentables, +2,0. Con unos 20 meses y
unas 50 wallets, no hay rastro de que se adelanten al precio. Repetirlo con más historia (collect_hyperliquid.py la va
guardando cada hora).

Solo librería estándar. Uso: python3 news/backtest_hyperliquid_wallets.py
"""

import bisect
import csv
import gzip
import json
import random
import statistics
from collections import defaultdict
from datetime import datetime, timezone

import backtest_zones as bz
from build_news import STATE_DIR

DIR = STATE_DIR / "hyperliquid"
HOUR, DAY = 3_600_000, 86_400_000
LOOKBACK = 90
TOP = 10
MIN_AVAILABLE = 15
HORIZONS = (1, 3, 7)
RANDOM = 200


def load():
    cov = json.loads((DIR / "backfill" / "coverage.json").read_text())
    fills = defaultdict(list)
    with gzip.open(DIR / "backfill" / "fills_btc.csv.gz", "rt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            fills[r["address"]].append((int(r["time"]), float(r["pos_before"]), float(r["pos_after"]),
                                        float(r["closed_pnl"]) - float(r["fee"])))
    for a in fills:
        fills[a].sort()
    # La posición de hoy de las que no operaron en BTC en su tramo cubierto
    today = {}
    snaps = sorted((DIR / "positions").glob("*.csv*"))
    if snaps:
        op = gzip.open if snaps[-1].suffix == ".gz" else open
        with op(snaps[-1], "rt", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                today[r["address"]] = float(r["size_btc"])
    return cov, fills, today


def main() -> None:
    cov, fills, today = load()
    wallets = [a for a, c in cov.items() if c["first"]]

    def position(a: str, t: int) -> float | None:
        if t < cov[a]["first"]:
            return None
        fs = fills.get(a)
        if not fs:
            return today.get(a, 0.0)
        i = bisect.bisect_right([x[0] for x in fs], t) - 1
        return fs[0][1] if i < 0 else fs[i][2]

    def pnl(a: str, t0: int, t1: int) -> float:
        return sum(x[3] for x in fills.get(a, []) if t0 <= x[0] < t1)

    h1 = bz.klines("1h", int(datetime(2023, 1, 1, tzinfo=timezone.utc).timestamp() * 1000))
    times, closes = [r[0] for r in h1], [float(r[4]) for r in h1]
    px = lambda t: closes[max(0, bisect.bisect_right(times, t) - 1)]

    first_day = min(cov[a]["first"] for a in wallets) // DAY * DAY + (LOOKBACK + 1) * DAY
    last_day = times[-1] // DAY * DAY - max(HORIZONS) * DAY
    rng = random.Random(1)
    rows = []
    t = first_day
    while t <= last_day:
        avail = [a for a in wallets if cov[a]["first"] <= t - LOOKBACK * DAY]
        if len(avail) >= MIN_AVAILABLE:
            score = {a: pnl(a, t - LOOKBACK * DAY, t) for a in avail}
            top = [a for a in sorted(avail, key=lambda a: -score[a]) if score[a] > 0][:TOP]
            if len(top) >= 3:
                p = px(t)
                fwd = {h: px(t + h * DAY) / p - 1 for h in HORIZONS}
                net = lambda ws, tt: sum((position(a, tt) or 0) for a in ws) * px(tt)
                rand = [net(rng.sample(avail, len(top)), t) for _ in range(RANDOM)]
                rows.append({"t": t, "n": len(avail), "top": len(top), "net": net(top, t),
                             "flow": net(top, t) - net(top, t - DAY), "rand": rand, "fwd": fwd})
        t += DAY

    print(f"{len(rows)} días evaluados, del {datetime.fromtimestamp(rows[0]['t'] / 1000, timezone.utc):%Y-%m-%d} al"
          f" {datetime.fromtimestamp(rows[-1]['t'] / 1000, timezone.utc):%Y-%m-%d}; wallets disponibles por día: mediana"
          f" {statistics.median(r['n'] for r in rows):.0f} (mín. {min(r['n'] for r in rows)}); elegidas: hasta {TOP}"
          f" con más beneficio realizado en BTC en {LOOKBACK} días.\n")
    for h in HORIZONS:
        up = [r["fwd"][h] for r in rows]
        base_up = sum(x > 0 for x in up) / len(up)
        long_ = [r for r in rows if r["net"] > 0]
        short = [r for r in rows if r["net"] < 0]
        hit = (sum(r["fwd"][h] > 0 for r in long_) + sum(r["fwd"][h] < 0 for r in short)) / max(1, len(long_) + len(short))
        # El acierto de la dirección de las elegidas frente al de wallets al azar el mismo día
        rand_hit = [(sum((x > 0) == (r["fwd"][h] > 0) for x in r["rand"] if x) / max(1, sum(1 for x in r["rand"] if x))) for r in rows]
        mean_rand = statistics.mean(rand_hit)
        ml = statistics.mean(r["fwd"][h] for r in long_) * 100 if long_ else float("nan")
        ms = statistics.mean(r["fwd"][h] for r in short) * 100 if short else float("nan")
        flow_hit = [r for r in rows if r["flow"]]
        fh = sum((r["flow"] > 0) == (r["fwd"][h] > 0) for r in flow_hit) / max(1, len(flow_hit))
        print(f"== a {h} día{'s' if h > 1 else ''}: el precio subió en el {base_up:.0%} de los días")
        print(f"  elegidas en largo {len(long_):4} días: rentabilidad media {ml:+.2f} % | en corto {len(short):4} días: {ms:+.2f} %")
        print(f"  acierto de su dirección: {hit:.1%} | wallets al azar el mismo día: {mean_rand:.1%} | ventaja {100 * (hit - mean_rand):+.1f} puntos")
        print(f"  acierto del cambio de su posición en 24 h (aumentan largo o corto): {fh:.1%} ({len(flow_hit)} días)")
    # Por año, a 7 días
    print("\nPor año, a 7 días (acierto de las elegidas frente al azar):")
    by = defaultdict(list)
    for r in rows:
        by[datetime.fromtimestamp(r["t"] / 1000, timezone.utc).year].append(r)
    for y, rs in sorted(by.items()):
        d = [r for r in rs if r["net"]]
        hit = sum((r["net"] > 0) == (r["fwd"][7] > 0) for r in d) / max(1, len(d))
        rnd = statistics.mean(sum((x > 0) == (r["fwd"][7] > 0) for x in r["rand"] if x) / max(1, sum(1 for x in r["rand"] if x)) for r in rs)
        print(f"  {y}: {len(rs):4} días, {statistics.median(r['n'] for r in rs):.0f} wallets disponibles | elegidas {hit:.1%} | azar {rnd:.1%}")


if __name__ == "__main__":
    main()


def extra() -> None:
    """Dos variantes: el voto de las elegidas (cuántas en largo frente a en corto, sin pesar el tamaño) y sus
    operaciones (cuando una aumenta su exposición, ¿va el precio después en esa dirección?), frente a las demás."""
    cov, fills, today = load()
    wallets = [a for a, c in cov.items() if c["first"]]
    h1 = bz.klines("1h", int(datetime(2023, 1, 1, tzinfo=timezone.utc).timestamp() * 1000))
    times, closes = [r[0] for r in h1], [float(r[4]) for r in h1]
    px = lambda t: closes[max(0, bisect.bisect_right(times, t) - 1)]
    end = times[-1] - max(HORIZONS) * DAY

    def position(a, t):
        fs = fills.get(a)
        if t < cov[a]["first"]:
            return None
        if not fs:
            return today.get(a, 0.0)
        i = bisect.bisect_right([x[0] for x in fs], t) - 1
        return fs[0][1] if i < 0 else fs[i][2]

    # Voto
    print("\nVoto de las elegidas (mayoría en largo o en corto, sin pesar el tamaño):")
    t = min(cov[a]["first"] for a in wallets) // DAY * DAY + (LOOKBACK + 1) * DAY
    res = defaultdict(lambda: [0, 0])
    while t <= end:
        avail = [a for a in wallets if cov[a]["first"] <= t - LOOKBACK * DAY]
        if len(avail) >= MIN_AVAILABLE:
            score = {a: sum(x[3] for x in fills.get(a, []) if t - LOOKBACK * DAY <= x[0] < t) for a in avail}
            top = [a for a in sorted(avail, key=lambda a: -score[a]) if score[a] > 0][:TOP]
            votes = [1 if (position(a, t) or 0) > 0 else -1 if (position(a, t) or 0) < 0 else 0 for a in top]
            v = sum(votes)
            if v:
                for h in HORIZONS:
                    r = px(t + h * DAY) / px(t) - 1
                    res[h][0] += 1
                    res[h][1] += (v > 0) == (r > 0)
        t += DAY
    for h in HORIZONS:
        print(f"  a {h} d: {res[h][0]} días, acierto {res[h][1] / max(1, res[h][0]):.1%}")

    # Operaciones que aumentan la exposición (abren o amplían), de las wallets con beneficio realizado en BTC en sus
    # LOOKBACK días anteriores frente a las demás
    print("\nOperaciones que aumentan la exposición (más largo o más corto), ¿va el precio después en esa dirección?")
    stats = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    for a, fs in fills.items():
        last_day = None
        for tt, before, after, _ in fs:
            if tt > end or abs(after) <= abs(before) or (before and after and (before > 0) != (after > 0) and abs(after) < 1e-9):
                continue
            d = tt // DAY  # como mucho una por wallet y día: las operaciones van en ráfagas
            if d == last_day:
                continue
            last_day = d
            direction = 1 if after > before else -1
            good = sum(x[3] for x in fs if tt - LOOKBACK * DAY <= x[0] < tt) > 0
            group = "rentables en sus 90 días anteriores" if good else "no rentables"
            for h in HORIZONS:
                r = px(tt + h * DAY) / px(tt) - 1
                stats[group][h][0] += 1
                stats[group][h][1] += (direction > 0) == (r > 0)
    for g, s in stats.items():
        print(f"  {g:38} " + " | ".join(f"a {h} d: {s[h][1] / max(1, s[h][0]):.1%} de {s[h][0]}" for h in HORIZONS))


if __name__ == "__main__" and __import__("sys").argv[-1] == "--extra":
    extra()
