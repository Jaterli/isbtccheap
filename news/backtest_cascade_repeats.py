"""¿Avisa mejor la alerta de riesgo de cascada de largos cuando salta varias veces sobre el mismo mínimo?

La alerta de la web (web/src/lib/cascade.ts, backtest_cascades_daily.py): el 70 % o más de las cuentas de Binance en
largo y el precio cerca de su mínimo de 7 días o 3 días así. Aquí, en velas diarias (lo que se sabía al empezar el día):
para cada racha de avisos, su nivel, el mínimo de 7 días de ese momento, y cuántas rachas anteriores (en los LOOKBACK
días previos) tenían su nivel a menos de SAME_ATR ATR diarios: la primera vez en ese mínimo, la segunda, la tercera o
más. Resultado, en los FOLLOW días desde el inicio de la racha:
  - si el precio perfora ese mínimo y, además, con una cascada (definición A de backtest_cascades_daily: caída del 5 % o
    más en el día con liquidaciones de largos de 3 veces su media y el doble que las de cortos; o B: caída del 7 %)
  - cuánto cae por debajo del mínimo (mediana)
Si los mínimos tocados por más avisos acaban más a menudo en cascada, el número de avisos en un nivel importa.

Resultado (15 dic 2026, 80 rachas): no. La primera vez sobre un mínimo lo perfora tanto o más que las siguientes (71 %
frente a 68 % y 67 % con A; 69 % frente a 67 % y 57 % con B) y acaba en cascada más a menudo (38 % frente a 32 % y 33 %
con A; 31 % frente a 17 % y 29 % con B). Con 3 avisos o más, si lo perfora cae más por debajo (mediana −10 % frente a
−5,4 %), pero son 6-7 rachas: no se puede sacar nada. Repetir el aviso en el mismo nivel no lo hace más peligroso.

Solo librería estándar. Clave de Coinalyze (COINALYZE_API_KEY) en news/.env, vía news/run.sh.
Uso: news/run.sh backtest_cascade_repeats.py
"""

import statistics
from collections import defaultdict
from datetime import date, timedelta

from backtest_cascades_daily import LIQ_SPIKE, LONGS, NEAR_PCT, load

LOOKBACK = 60
SAME_ATR = 0.5
FOLLOW = 7
DROP_A, DROP_B = 0.05, 0.07


def main() -> None:
    bars, longs, shorts, ls = load()
    days = sorted(bars)
    idx = {d: i for i, d in enumerate(days)}
    liq_start = min(longs)

    def atr(d: date) -> float:
        i = idx[d]
        tr = [max(bars[days[j]]["h"], bars[days[j - 1]]["c"]) - min(bars[days[j]]["l"], bars[days[j - 1]]["c"]) for j in range(i - 14, i)]
        return sum(tr) / len(tr)

    def low7(d: date) -> float:
        i = idx[d]
        return min(bars[days[k]]["l"] for k in range(i - 7, i))  # los 7 días anteriores, cerrados

    def near_low(d: date) -> bool:
        i = idx[d]
        dist = lambda j: bars[days[j]]["c"] / min(bars[days[k]]["l"] for k in range(j - 6, j + 1)) - 1
        now = dist(i - 1)
        past = [dist(j) for j in range(i - 31, i - 1)]
        return sum(x < now for x in past) / len(past) <= NEAR_PCT

    def alert(d: date) -> bool:
        prev = [ls.get(d - timedelta(k)) for k in (1, 2, 3)]
        if prev[0] is None or prev[0] < LONGS:
            return False
        return near_low(d) or all(v is not None and v >= LONGS for v in prev)

    def cascade(d: date, kind: str) -> bool:
        b = bars[d]
        if kind == "B":
            return b["l"] / b["o"] - 1 <= -DROP_B
        mean = sum(longs.get(d - timedelta(k), 0) for k in range(1, 91)) / 90
        return (d >= liq_start + timedelta(90) and b["l"] / b["o"] - 1 <= -DROP_A and mean > 0
                and longs.get(d, 0) >= LIQ_SPIKE * mean and longs.get(d, 0) >= 2 * shorts.get(d, 0))

    sel = [d for d in days if idx[d] >= 40 and d - timedelta(1) in ls and idx[d] + FOLLOW <= len(days)]
    on = {d for d in sel if alert(d)}
    starts = [d for d in sel if d in on and (d - timedelta(1)) not in on]
    level = {d: (low7(d), atr(d)) for d in starts}

    res: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for d in starts:
        lvl, a = level[d]
        prior = sum(1 for p in starts if d - timedelta(LOOKBACK) <= p < d and abs(level[p][0] - lvl) <= SAME_ATR * a)
        group = "1.ª vez en ese mínimo" if prior == 0 else "2.ª vez" if prior == 1 else "3.ª vez o más"
        nxt = [days[j] for j in range(idx[d], idx[d] + FOLLOW)]
        broke = min(bars[x]["l"] for x in nxt) < lvl
        for kind in ("A", "B"):
            if kind == "A" and d < liq_start + timedelta(90):
                continue
            hit = any(cascade(x, kind) and bars[x]["l"] < lvl for x in nxt)
            r = res[kind][group]
            r.append((broke, hit, min(bars[x]["l"] for x in nxt) / lvl - 1))

    print(f"Rachas de la alerta (velas diarias): {len(starts)}; mismo mínimo: a menos de {SAME_ATR:g} ATR diario de otra racha"
          f" de los {LOOKBACK} días anteriores. Resultado en los {FOLLOW} días desde el inicio de la racha.\n")
    for kind, label in (("A", "cascada A (con liquidaciones)"), ("B", "cascada B (caída del 7 %, desde 2020)")):
        print(f"== {label}")
        for g in ("1.ª vez en ese mínimo", "2.ª vez", "3.ª vez o más"):
            r = res[kind][g]
            if not r:
                continue
            n = len(r)
            broke = sum(x[0] for x in r)
            hit = sum(x[1] for x in r)
            depth = statistics.median(x[2] for x in r if x[0]) * 100 if broke else 0
            print(f"  {g:24} {n:4} rachas | perfora el mínimo {broke / n:5.0%} | con cascada {hit / n:5.0%} ({hit})"
                  f" | si lo perfora, cae por debajo (mediana) {depth:+.1f} %")
        print()


if __name__ == "__main__":
    main()
