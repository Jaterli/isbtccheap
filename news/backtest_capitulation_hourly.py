"""Backtest de la capitulación con ventanas de 24 h cada hora frente a días naturales (pipeline/metrics.py,
capitulation_hourly, y build_analysis.py, capitulation_hourly).

El dato diario de Bitview de la pérdida realizada y del SOPR de los holders de corto plazo es la ventana de 24 h que
acaba a medianoche UTC: una sola de las 24 de cada día. Una capitulación que cruza la medianoche puede no llegar al umbral
en ninguno de los dos días. Aquí se aplica la misma regla a cada hora (la ventana de las 24 h anteriores) y se compara
con la de días naturales:

  niveles: pérdida realizada de RATIO veces la media de los 90 días completos anteriores o más, con SOPR por debajo de 1
  intensa: además, SOPR de INTENSE_SOPR o menos y ventas que llegan al contado de Binance en esas 24 h (volumen de
           SPOT_VOLUME veces la media diaria de los 30 días anteriores, o SPOT_SELL de ventas a mercado)

Para cada versión (días naturales; horaria exigiendo 1, 3, 6 o 12 horas seguidas): cuántos episodios da, cuáles
comparte con la diaria y cuántas horas antes avisa en ellos, cuáles son nuevos y qué hizo BTC después (7, 30 y 90 días,
caída en 30 días y distancia al mínimo de los 90 días siguientes), frente a cualquier momento. Resultado de diciembre de
2026, desde 2018: la intensa, con 1 h (los 11 episodios diarios, 10 h antes de mediana, y 6 nuevos con +27 % a 90 días);
los niveles, con 6 h seguidas (sin duración, 20 episodios nuevos que salieron peor que cualquier día).

Solo librería estándar. Datos: Bitview (series horarias y diarias, sin clave) y Binance (velas de 1 h y 1 día del
contado, BTCUSDT). Uso: python3 news/backtest_capitulation_hourly.py
"""

import json
import statistics
import time
import urllib.request
from datetime import datetime, timedelta, timezone

UA = {"User-Agent": "isbtccheap/0.1 (+https://isbtccheap.com)"}
BITVIEW = "https://bitview.space/api/series/{s}/{i}?start={a}&end={b}"
BINANCE = "https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval={tf}&limit=1000&startTime={start}"
GENESIS = datetime(2009, 1, 1, tzinfo=timezone.utc)
FROM = datetime(2018, 1, 1, tzinfo=timezone.utc)
RATIO = 5
INTENSE_SOPR = 0.97
SPOT_VOLUME = 1.5
SPOT_SELL = 0.52
PERSIST = (1, 3, 6, 12)
CHUNK = 15000  # datos por petición a Bitview (limita el peso: unos 20.000 de las series de 8 bytes)
H = timedelta(hours=1)


def get(url: str, tries: int = 4):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return json.load(r)
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(3 * (k + 1))


def bitview(series: str, index: str, since: datetime) -> dict[datetime, float]:
    """{inicio de la hora o del día: valor} desde `since`, por tramos"""
    step = H if index == "hour1" else timedelta(days=1)
    a = int((since - GENESIS) / step)
    out: dict[datetime, float] = {}
    while True:
        d = get(BITVIEW.format(s=series, i=index, a=a, b=a + CHUNK))
        for k, v in enumerate(d["data"]):
            if v is not None:
                out[GENESIS + (d["start"] + k) * step] = float(v)
        if len(d["data"]) < CHUNK:
            return out
        a += CHUNK


def binance(tf: str) -> dict[datetime, tuple[float, float, float]]:
    """{inicio de la vela: (cierre, volumen, compras a mercado)} desde agosto de 2017"""
    out, start = {}, 0
    while True:
        rows = get(BINANCE.format(tf=tf, start=start))
        for r in rows:
            out[datetime.fromtimestamp(r[0] / 1000, timezone.utc)] = (float(r[4]), float(r[5]), float(r[9]))
        if len(rows) < 1000:
            return out
        start = rows[-1][0] + 1


def mean_back(values: dict[datetime, float], day: datetime, n: int, min_n: int = 1) -> float | None:
    """Media de los n días hasta `day` incluido (con min_n como poco)"""
    xs = [values[d] for d in (day - timedelta(days=k) for k in range(n)) if d in values]
    return sum(xs) / len(xs) if len(xs) >= min_n else None


def main() -> None:
    now = datetime.now(timezone.utc)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    this_hour = now.replace(minute=0, second=0, microsecond=0)
    print("Descargando Bitview y Binance…")
    since_h = datetime(2017, 12, 1, tzinfo=timezone.utc)
    loss_h = bitview("sth_realized_loss_sum_24h", "hour1", since_h)
    sopr_h = bitview("sth_sopr_24h", "hour1", since_h)
    loss_d = {d: v for d, v in bitview("sth_realized_loss_sum_24h", "day1", datetime(2017, 1, 1, tzinfo=timezone.utc)).items() if d < today}
    sopr_d = {d: v for d, v in bitview("sth_sopr_24h", "day1", datetime(2017, 1, 1, tzinfo=timezone.utc)).items() if d < today}
    bh = binance("1h")
    bd = {d: v for d, v in binance("1d").items() if d < today}
    vol_d = {d: v[1] for d, v in bd.items()}

    # ---- días naturales (como pipeline/metrics.py antes de diciembre de 2026)
    days = sorted(d for d in loss_d if d >= FROM)
    lev_d, int_d = {}, {}
    for d in days:
        m = mean_back(loss_d, d, 90)
        ratio = loss_d[d] / m if m else 0
        s = sopr_d.get(d)
        prev30 = mean_back(vol_d, d - timedelta(days=1), 30, 20)
        vr = vol_d[d] / prev30 if d in vol_d and prev30 else None
        sell = 1 - bd[d][2] / bd[d][1] if d in bd and bd[d][1] else None
        conf = (vr is None and sell is None) or (vr is not None and vr >= SPOT_VOLUME) or (sell is not None and sell >= SPOT_SELL)
        lev_d[d] = s is not None and ratio >= RATIO and s < 1
        int_d[d] = lev_d[d] and s <= INTENSE_SOPR and conf

    # ---- cada hora: la ventana de las 24 h que acaba al cierre de la hora
    hours = sorted(t for t in loss_h if FROM <= t < this_hour and t in sopr_h)
    bh_times = sorted(bh)
    bh_idx = {t: i for i, t in enumerate(bh_times)}
    mean90 = {d: mean_back(loss_d, d, 90) for d in {(t - timedelta(days=1)).replace(hour=0) for t in hours}}
    d30 = {d: mean_back(vol_d, d, 30, 20) for d in mean90}
    lev_h, int_h = {}, {}
    for t in hours:
        prev_day = (t - timedelta(days=1)).replace(hour=0)
        m = mean90.get(prev_day)
        ratio = loss_h[t] / m if m else 0
        s = sopr_h[t]
        i = bh_idx.get(t)
        vr = sell = None
        if i is not None and i >= 23:
            win = [bh[bh_times[j]] for j in range(i - 23, i + 1)]
            v24 = sum(w[1] for w in win)
            vr = v24 / d30[prev_day] if d30.get(prev_day) else None
            sell = 1 - sum(w[2] for w in win) / v24 if v24 else None
        conf = (vr is None and sell is None) or (vr is not None and vr >= SPOT_VOLUME) or (sell is not None and sell >= SPOT_SELL)
        lev_h[t] = ratio >= RATIO and s < 1
        int_h[t] = lev_h[t] and s <= INTENSE_SOPR and conf

    def runs(flag: dict[datetime, bool]) -> dict[datetime, int]:
        """Horas seguidas con la condición, hasta cada hora"""
        out, c, prev = {}, 0, None
        for t in hours:
            c = (c + 1 if prev is not None and t - prev == H else 1) if flag[t] else 0
            out[t], prev = c, t
        return out

    price = {t: v[0] for t, v in bh.items()}

    def outcome(t0: datetime) -> dict | None:
        i = bh_idx.get(t0)
        if i is None:
            later = [k for k, t in enumerate(bh_times) if t >= t0][:1]
            if not later:
                return None
            i = later[0]
        p0 = price[bh_times[i]]
        ps = [price[bh_times[j]] for j in range(i, min(len(bh_times), i + 2161))]
        o = {"t": t0}
        for k, hrs in (("7 d", 168), ("30 d", 720), ("90 d", 2160)):
            o[k] = ps[hrs] / p0 - 1 if len(ps) > hrs else None
        o["caída 30 d"] = min(ps[:721]) / p0 - 1
        o["sobre el mín. 90 d"] = p0 / min(ps) - 1
        return o

    def episodes(flags: list[datetime], gap: timedelta, signal_after: timedelta) -> list[tuple[datetime, datetime]]:
        eps: list[list[datetime]] = []
        for t in flags:
            if eps and t - eps[-1][1] <= gap:
                eps[-1][1] = t
            else:
                eps.append([t, t])
        # La señal se conoce al cerrar el día o la hora
        return [(a + signal_after, b + signal_after) for a, b in eps]

    def summary(label: str, eps: list) -> list[dict]:
        rows = [o for o in (outcome(a) for a, _ in eps) if o]
        def med(k):
            xs = [r[k] for r in rows if r[k] is not None]
            return f"{statistics.median(xs):+6.1%} ({sum(x > 0 for x in xs) / len(xs):3.0%})" if xs else "   —   "
        if rows:
            print(f"   {label:46} {len(rows):3} | 7 d {med('7 d')} | 30 d {med('30 d')} | 90 d {med('90 d')} | "
                  f"caída 30 d {statistics.median(r['caída 30 d'] for r in rows):+6.1%} | "
                  f"sobre el mín. 90 d {statistics.median(r['sobre el mín. 90 d'] for r in rows):+6.1%}")
        return rows

    base = [o for o in (outcome(FROM + timedelta(days=7 * k)) for k in range((now - FROM).days // 7)) if o]
    print(f"\nCualquier momento (cada 7 días desde 2018), 30 d y 90 d: "
          f"{statistics.median(o['30 d'] for o in base if o['30 d'] is not None):+.1%} y "
          f"{statistics.median(o['90 d'] for o in base if o['90 d'] is not None):+.1%}")

    slack = timedelta(days=1)
    for name, fd, fh in (("NIVELES DE CAPITULACIÓN", lev_d, lev_h), ("CAPITULACIÓN INTENSA", int_d, int_h)):
        ed = episodes([d for d in days if fd[d]], timedelta(days=1), timedelta(days=1))
        run = runs(fh)
        print(f"\n===== {name}")
        summary("días naturales (la regla anterior)", ed)
        for persist in PERSIST:
            # Desde la hora `persist` seguida con la condición
            hits = [t for t in hours if run[t] >= persist]
            eh = episodes(hits, timedelta(hours=24), H)
            shared = [(a, b) for a, b in eh if any(a <= y + slack and b >= x - slack for x, y in ed)]
            new = [(a, b) for a, b in eh if (a, b) not in shared]
            missed = [(x, y) for x, y in ed if not any(a <= y + slack and b >= x - slack for a, b in eh)]
            lead = [next((x - a).total_seconds() / 3600 for x, y in ed if a <= y + slack and b >= x - slack) for a, b in shared]
            print(f"  -- cada hora, {persist} h seguidas: {len(eh)} episodios = {len(shared)} compartidos + {len(new)} nuevos;"
                  f" la diaria tiene {len(missed)} que esta no da" + (f"; avisa antes: mediana {statistics.median(lead):.0f} h" if lead else ""))
            summary("todos", eh)
            rows = summary("solo los nuevos", new) if new else []
            if rows and persist in (1, 6):
                print("        " + ", ".join(f"{r['t']:%Y-%m-%d %H} h" + (f" ({r['90 d']:+.0%} a 90 d)" if r["90 d"] is not None else "") for r in rows))


if __name__ == "__main__":
    main()
