"""¿Se pueden anticipar los estrujones de cortos? El espejo de backtest_cascades_daily.py (la alerta de riesgo de cascada
de largos de la web) para el caso contrario, en velas diarias.

Estrujones, dos definiciones:
  A  con liquidaciones (desde octubre de 2022): un día que sube RISE_A o más de la apertura al máximo, con liquidaciones
     de cortos de LIQ_SPIKE veces su media de 90 días o más y el doble que las de largos (los perpetuos de
     build_liquidations.py)
  B  solo con el precio (desde 2020): un día que sube RISE_B o más de la apertura al máximo
Posibles avisos, con lo que se sabía al empezar el día (datos del día anterior):
  - pocas cuentas en largo en Binance (Coinalyze, BTCUSDT perpetuo): por debajo de un umbral fijo o en el 20 % más bajo
    de sus 90 días anteriores (en Binance suele haber más cuentas en largo: un 70 % en corto casi no se da)
  - financiación negativa o en el 20 % más bajo de sus 90 días anteriores (los cortos pagan: están apalancados)
  - el precio cerca de su máximo de 7 días (en el 40 % más cercano de sus 30 días anteriores): justo encima, los stops de
    los cortos
y sus combinaciones. Se mide, como en el de largos: qué parte de los días con aviso trae un estrujón (frente a todos los
días), qué parte de los estrujones avisa y, desde el primer día de cada racha de avisos, si hubo uno en los 7 días
siguientes y si antes cayó (lo contrario de lo esperado). Todo el periodo y por tipo de mercado (precio sobre o bajo su
media de 200 días). Criterio para una alerta en la web, el de la de largos: unas 2-3 veces la base, en los dos tipos de
mercado y con una parte razonable de los estrujones avisados.

Resultado (15 dic 2026): ninguna regla cumple el criterio. La mejor, pocas cuentas en largo (el 20 % más bajo de sus
90 días) y el precio cerca de su máximo de 7 días: con A, 2,2 veces la base y 18 de 55 estrujones avisados, pero solo en
mercado alcista (3,2 veces; en bajista, 1,2); con B, 1,4 veces. Desde el primer día de sus rachas, un estrujón en los 7
días siguientes en el 21 % (A) y el 24 % (B), frente al 16 % y el 21 % desde cualquier día. La financiación negativa, sola,
1,3 (A) y 1,7 veces (B); con las otras, casos sueltos. A diferencia de la cascada de largos (unas 3 veces, en los dos
mercados), aquí no hay una señal estable: no se añade a la web.

Solo librería estándar. Clave de Coinalyze (COINALYZE_API_KEY) en news/.env, vía news/run.sh.
Uso: news/run.sh backtest_short_squeeze_daily.py
"""

from collections import Counter
from datetime import date, timedelta

from backtest_cascades_daily import coinalyze, day, load

RISE_A = 0.05
RISE_B = 0.07
LIQ_SPIKE = 3
NEAR_PCT = 0.4
FOLLOW = 7
DROP = 0.03
LOW_LONGS = (55, 50)  # % de cuentas en largo
PCT = 0.2  # el 20 % más bajo de los 90 días anteriores


def main() -> None:
    bars, longs, shorts, ls = load()
    fr = {day(x["t"]): x["c"] for x in coinalyze("funding-rate-history", ["BTCUSDT_PERP.A"])[0]["history"]}
    days = sorted(bars)
    idx = {d: i for i, d in enumerate(days)}
    liq_start = min(longs)

    def squeeze_a(d: date) -> bool:
        mean = sum(shorts.get(d - timedelta(k), 0) for k in range(1, 91)) / 90
        b = bars[d]
        return (d >= liq_start + timedelta(90) and b["h"] / b["o"] - 1 >= RISE_A and mean > 0
                and shorts.get(d, 0) >= LIQ_SPIKE * mean and shorts.get(d, 0) >= 2 * longs.get(d, 0))

    def squeeze_b(d: date) -> bool:
        b = bars[d]
        return b["h"] / b["o"] - 1 >= RISE_B

    def near_high(d: date) -> bool | None:
        i = idx[d]
        if i < 38:
            return None
        dist = lambda j: max(bars[days[k]]["h"] for k in range(j - 6, j + 1)) / bars[days[j]]["c"] - 1
        now = dist(i - 1)
        past = [dist(j) for j in range(i - 31, i - 1)]
        return sum(x < now for x in past) / len(past) <= NEAR_PCT

    def low_pct(series: dict, d: date) -> bool | None:
        """El valor de ayer en el PCT más bajo de sus 90 días anteriores."""
        y = series.get(d - timedelta(1))
        past = [series[d - timedelta(k)] for k in range(2, 92) if d - timedelta(k) in series]
        if y is None or len(past) < 60:
            return None
        return sum(v < y for v in past) / len(past) <= PCT

    def sma200(d: date) -> float | None:
        i = idx[d]
        return None if i < 200 else sum(bars[days[j]]["c"] for j in range(i - 200, i)) / 200

    def feats(d: date) -> dict | None:
        y = ls.get(d - timedelta(1))
        nh, lp, fp = near_high(d), low_pct(ls, d), low_pct(fr, d)
        f = fr.get(d - timedelta(1))
        if y is None or nh is None or lp is None or fp is None or f is None:
            return None
        return {"longs": y, "near_high": nh, "longs_low_rel": lp, "funding_neg": f < 0, "funding_low_rel": fp}

    print("Cuentas en largo de Binance por año: mediana y días por debajo de 55 % y 50 %; financiación negativa")
    by_year: dict[int, list[float]] = {}
    for d, v in ls.items():
        by_year.setdefault(d.year, []).append(v)
    for y, vs in sorted(by_year.items()):
        vs.sort()
        neg = sum(1 for d, v in fr.items() if d.year == y and v < 0)
        print(f"  {y}: mediana {vs[len(vs) // 2]:.1f} %, < 55 %: {sum(v < 55 for v in vs)}, < 50 %: {sum(v < 50 for v in vs)}"
              f" de {len(vs)} días; financiación negativa {neg} días")
    print()

    rules = {
        f"cuentas en largo < {LOW_LONGS[0]} %": lambda f: f["longs"] < LOW_LONGS[0],
        f"cuentas en largo < {LOW_LONGS[1]} %": lambda f: f["longs"] < LOW_LONGS[1],
        "cuentas en largo en su 20 % más bajo (90 d)": lambda f: f["longs_low_rel"],
        "financiación negativa": lambda f: f["funding_neg"],
        "financiación en su 20 % más bajo (90 d)": lambda f: f["funding_low_rel"],
        "cerca del máximo de 7 días": lambda f: f["near_high"],
        "largos 20 % más bajo + cerca del máximo": lambda f: f["longs_low_rel"] and f["near_high"],
        "financiación negativa + cerca del máximo": lambda f: f["funding_neg"] and f["near_high"],
        "largos 20 % más bajo + financiación negativa": lambda f: f["longs_low_rel"] and f["funding_neg"],
        "las tres (largos bajo, financ. negativa, cerca)": lambda f: f["longs_low_rel"] and f["funding_neg"] and f["near_high"],
    }
    for label, is_sq, first in (("A: con liquidaciones (subida del 5 % y cortos ×3 su media)", squeeze_a, liq_start + timedelta(90)),
                                ("B: solo con el precio (subida del 7 % en el día)", squeeze_b, min(ls) + timedelta(95))):
        sel = [d for d in days if d >= first and feats(d) is not None]
        F = {d: feats(d) for d in sel}
        ev = {d for d in sel if is_sq(d)}
        print(f"== {label}: {len(ev)} estrujones en {len(sel)} días ({len(ev) / len(sel):.1%}), del {sel[0]} al {sel[-1]}")
        for regime, cond in (("todo", lambda d: True),
                             ("precio sobre la media de 200 días", lambda d: (m := sma200(d)) is not None and bars[d]["o"] > m),
                             ("precio bajo la media de 200 días", lambda d: (m := sma200(d)) is not None and bars[d]["o"] <= m)):
            sub = [d for d in sel if cond(d)]
            evs = [d for d in sub if d in ev]
            if not sub or not evs:
                continue
            b0 = len(evs) / len(sub)
            print(f"  -- {regime}: {len(evs)} estrujones en {len(sub)} días ({b0:.1%})")
            for name, rule in rules.items():
                on = [d for d in sub if rule(F[d])]
                hit = [d for d in on if d in ev]
                prec = len(hit) / len(on) if on else 0
                print(f"     {name:48} {len(on):5} días, precisión {prec:5.1%} ({prec / b0:4.1f} veces la base),"
                      f" cubre {len(hit)}/{len(evs)}")
        # Tras el primer día de cada racha de las mejores reglas, frente a cualquier día (todo el periodo)
        def follow(ds: list[date]) -> str:
            res, waits, fell = Counter(), [], 0
            for d in ds:
                i = idx[d]
                nxt = [days[j] for j in range(i, min(len(days), i + FOLLOW))]
                if len(nxt) < FOLLOW:
                    continue
                res["n"] += 1
                k = next((n for n, x in enumerate(nxt) if x in ev), None)
                if k is not None:
                    res["sq"] += 1
                    waits.append(k)
                    if min(bars[x]["l"] for x in nxt[: k + 1]) / bars[d]["o"] - 1 <= -DROP:
                        fell += 1
            if not res["n"]:
                return "—"
            waits.sort()
            med = f", mediana el día {waits[len(waits) // 2] + 1}" if waits else ""
            return f"{res['n']:4} | estrujón en {FOLLOW} días: {res['sq'] / res['n']:4.0%}{med}; cayó un {DROP:.0%} antes en {fell} de {res['sq']}"
        for name in ("cuentas en largo en su 20 % más bajo (90 d)", "financiación negativa", "largos 20 % más bajo + cerca del máximo",
                     "las tres (largos bajo, financ. negativa, cerca)"):
            rule = rules[name]
            starts = [d for d in sel if rule(F[d]) and not (d - timedelta(1) in F and rule(F[d - timedelta(1)]))]
            print(f"  tras el primer día de cada racha «{name}»: {follow(starts)}")
        print(f"  desde cualquier día (referencia):{' ' * 26}{follow(sel[::3])}")
        print()


if __name__ == "__main__":
    main()
