"""Cálculo de las métricas brutas a partir de los datos descargados.
Todas las series se alinean al índice diario del precio."""

import numpy as np
import pandas as pd

from config import HALVING_PHASE_CURVE, HALVINGS

GENESIS = pd.Timestamp("2009-01-03")
# Coin Metrics publica MVRV y emisión un día después que el precio: sin rellenar, el último día se quedaría sin ellas
CM_LAG_FILL_DAYS = 3


def rsi(price: pd.Series, period: int = 14) -> pd.Series:
    delta = price.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, adjust=False).mean()
    return 100 - 100 / (1 + gain / loss)


def power_law_fit(price: pd.Series) -> tuple[float, float]:
    """Regresión log10(precio) ~ log10(días desde el génesis). Usa todo el histórico: hay algo de lookahead."""
    p = price[price > 0]
    days = (p.index - GENESIS).days.values.astype(float)
    slope, intercept = np.polyfit(np.log10(days), np.log10(p.values), 1)
    return float(slope), float(intercept)


def power_law_deviation(price: pd.Series) -> pd.Series:
    """Residuo log10(precio) frente a la tendencia de la power law."""
    slope, intercept = power_law_fit(price)
    all_days = (price.index - GENESIS).days.values.astype(float)
    fit = intercept + slope * np.log10(all_days)
    return pd.Series(np.log10(price.values) - fit, index=price.index)


# Corredor de la power law: el 95 % central del residuo desde 2013 (los primeros años, muy ilíquidos, lo ensancharían)
PL_BAND_SINCE = "2013-01-01"
PL_BAND_PCT = (2.5, 97.5)
# Días de la desviación típica de la banda de −2σ del coste base de corto plazo (2 años)
STH_SIGMA_DAYS = 730
# Banda de −1σ del MVRV (MVRV Extreme Deviation Pricing Bands): precio realizado × (media − σ del MVRV), con la media y la σ
# de todos los días anteriores desde 2011 (sin mirar al futuro; Glassnode usa todo el histórico). Backtest de diciembre de
# 2026, con cierres diarios: el precio solo cerró por debajo en los suelos de ciclo (2014-2015, nov-2018, jun-2022 y
# dic-2026; en mar-2020 la perforó con la mecha y cerró en el límite: un 2 % por encima con este precio, justo por debajo
# con el cierre de Bitstamp), con otro 16-46 % de caída hasta el mínimo desde el primer cierre por
# debajo; un año después, más arriba en 2018 y 2022, no en 2014 (−25 %)
MVRV_SIGMA_FROM = "2011-01-01"
MVRV_SIGMA_MIN_DAYS = 365


def valuation_bands(cm: pd.DataFrame, sth_realized: pd.Series | None = None, lth_realized: pd.Series | None = None) -> dict:
    """bands.json: precio, precios realizados, la banda de −1σ del MVRV, media de 200 semanas y los parámetros de la power
    law (la web dibuja la recta y su corredor)."""
    price = cm["PriceUSD"].dropna()
    idx = pd.date_range(price.index[0], price.index[-1], freq="D")
    price = price.reindex(idx)
    # Precio realizado = precio / MVRV
    realized = (price / cm["CapMVRVCur"].reindex(idx)).ffill(limit=CM_LAG_FILL_DAYS) if "CapMVRVCur" in cm else None
    sth = sth_realized.reindex(idx).ffill(limit=CM_LAG_FILL_DAYS) if sth_realized is not None else None
    # Precio realizado de largo plazo (monedas de más de ~155 días, de Bitview): el coste de los tenedores pacientes. Solo
    # se perforó en los grandes bajistas (2011, 2015, 2018 y 2022; no en 2020), con otro 17-39 % de caída antes del suelo
    # y el precio siempre más arriba un año después
    lth = lth_realized.reindex(idx).ffill(limit=CM_LAG_FILL_DAYS) if lth_realized is not None else None
    # Banda de −2σ del coste base de corto plazo: σ de log(precio / coste base) alrededor de 0 en los 2 años anteriores
    # (sin el propio día). En el backtest (2013-2026) solo se tocó en suelos o cerca: ene-2015, mar-2020, jun-2022 y
    # feb-2026; con −1σ, en cambio, solía quedar otro 20-50 % de caída
    sth_low = None
    if sth is not None:
        dev = np.log(price / sth)
        sigma = np.sqrt((dev**2).rolling(STH_SIGMA_DAYS, min_periods=STH_SIGMA_DAYS).mean().shift(1))
        sth_low = sth * np.exp(-2 * sigma)
    mvrv_low = None
    if realized is not None:
        mvrv = (price / realized)[MVRV_SIGMA_FROM:]
        mu = mvrv.expanding(MVRV_SIGMA_MIN_DAYS).mean().shift(1)
        sd = mvrv.expanding(MVRV_SIGMA_MIN_DAYS).std().shift(1)
        mvrv_low = (realized * (mu - sd)).reindex(idx)
    wma200 = price.rolling(1400).mean()
    slope, intercept = power_law_fit(price.dropna())
    resid = power_law_deviation(price.dropna())[PL_BAND_SINCE:]
    lo, hi = np.percentile(resid, PL_BAND_PCT)

    def arr(s):
        return [None if s is None or pd.isna(v) else float(f"{v:.5g}") for v in (s if s is not None else [])]

    return {
        "start": idx[0].strftime("%Y-%m-%d"),
        "price": arr(price),
        "realized": arr(realized),
        "sth_realized": arr(sth),
        "lth_realized": arr(lth),
        "sth_low": arr(sth_low),
        "mvrv_low": arr(mvrv_low),
        "wma200": arr(wma200),
        "power_law": {
            "genesis": GENESIS.strftime("%Y-%m-%d"),
            "slope": round(slope, 6),
            "intercept": round(intercept, 6),
            "low": round(float(10**lo), 4),
            "high": round(float(10**hi), 4),
            "since": PL_BAND_SINCE,
        },
    }


def net_liquidity(extra: dict, index: pd.DatetimeIndex) -> pd.Series:
    """Balance de la Fed − cuenta del Tesoro − repos inversos, en millones de USD (RRPONTSYD viene en miles de millones)."""
    return _daily(extra["WALCL"], index) - _daily(extra["WTREGEN"], index) - _daily(extra["RRPONTSYD"], index).fillna(0) * 1000


GLOBAL_SERIES = ("ECBASSETSW", "JPNASSETS", "DEXUSEU", "DEXJPUS")


# Días que tardan en publicarse: el balance del BCE (viernes) sale el martes siguiente y el del Banco de Japón (mensual),
# unas 5 semanas después del mes. Sin este retraso, el histórico usaría datos que aún no se conocían
PUBLICATION_LAG = {"ECBASSETSW": 4, "JPNASSETS": 35}


def global_liquidity(extra: dict, index: pd.DatetimeIndex) -> pd.Series:
    """Liquidez neta de la Fed + balances del BCE y del Banco de Japón en dólares, en millones de USD. Anticipa la
    rentabilidad de BTC mejor que la de la Fed sola (correlación por rangos desde 2015: 0,44 frente a 0,23 a 13 semanas;
    0,23 frente a 0,11 a un año). ECBASSETSW: millones de EUR; JPNASSETS: cientos de millones de JPY, mensual."""
    pub = {k: extra[k].set_axis(extra[k].index + pd.Timedelta(days=d)) for k, d in PUBLICATION_LAG.items()}
    ecb = _daily(pub["ECBASSETSW"], index) * _daily(extra["DEXUSEU"], index)
    boj = _daily(pub["JPNASSETS"], index) * 100 / _daily(extra["DEXJPUS"], index)
    return net_liquidity(extra, index) + ecb + boj


def liquidity_json(extra: dict, price: pd.Series) -> dict:
    """liquidity.json, diario: liquidez global en miles de millones y su variación en 13 semanas hasta el último día con
    dato de las series diarias (repos inversos y tipos de cambio; los balances semanales y mensuales repiten su último
    valor), y el precio de BTC hasta hoy."""
    through = min(extra[k].dropna().index[-1] for k in ("RRPONTSYD", "DEXUSEU", "DEXJPUS"))
    days = pd.date_range("2011-01-01", through, freq="D")
    glob = global_liquidity(extra, pd.date_range("2010-01-01", through, freq="D"))
    prices = price["2011-01-01":]
    # 5 cifras significativas: los precios de 2011 son de céntimos
    sig = lambda v: None if pd.isna(v) else float(f"{v:.5g}")
    return {
        "through": through.strftime("%Y-%m-%d"),
        "start": days[0].strftime("%Y-%m-%d"),
        "net": [sig(v) for v in (glob / 1000).reindex(days)],
        "roc": [None if pd.isna(v) else round(float(v), 4) for v in glob.pct_change(91, fill_method=None).reindex(days)],
        "daily_start": prices.index[0].strftime("%Y-%m-%d"),
        "daily_price": [sig(v) for v in prices.reindex(pd.date_range(prices.index[0], prices.index[-1], freq="D"))],
    }


def halving_phase_score(index: pd.DatetimeIndex) -> pd.Series:
    bounds = [GENESIS] + [pd.Timestamp(h) for h in HALVINGS]
    xs, ys = zip(*HALVING_PHASE_CURVE)
    out = np.full(len(index), np.nan)
    for i, d in enumerate(index):
        for prev, nxt in zip(bounds[:-1], bounds[1:]):
            if prev <= d < nxt:
                out[i] = np.interp((d - prev).days / (nxt - prev).days, xs, ys)
                break
    return pd.Series(out, index=index)


def _daily(s: pd.Series, index: pd.DatetimeIndex) -> pd.Series:
    """Lleva una serie semanal/mensual a diario repitiendo el último dato publicado."""
    full = s.reindex(s.index.union(index)).ffill()
    return full.reindex(index)


def compute(cm: pd.DataFrame, extra: dict[str, pd.Series]) -> pd.DataFrame:
    """cm: Coin Metrics. extra: el resto de fuentes; las que fallaron no están."""
    price = cm["PriceUSD"].dropna()
    idx = price.index
    m = pd.DataFrame(index=idx)
    m["price"] = price

    if "CapMVRVCur" in cm:
        m["mvrv"] = cm["CapMVRVCur"].reindex(idx).ffill(limit=CM_LAG_FILL_DAYS)
    if "IssTotUSD" in cm:
        iss = cm["IssTotUSD"].reindex(idx).ffill(limit=CM_LAG_FILL_DAYS)
        m["puell"] = iss / iss.rolling(365).mean()
    m["mayer"] = price / price.rolling(200).mean()

    m["halving_phase"] = halving_phase_score(idx)
    m["power_law"] = power_law_deviation(price)
    m["wma200_ratio"] = price / price.rolling(1400).mean()

    if all(k in extra for k in ("WALCL", "WTREGEN", "RRPONTSYD", *GLOBAL_SERIES)):
        m["global_liquidity_roc"] = global_liquidity(extra, idx).pct_change(91, fill_method=None)
    if "DTWEXBGS" in extra:
        m["dxy_roc"] = _daily(extra["DTWEXBGS"], idx).pct_change(91, fill_method=None)
    if "DGS2" in extra:
        # Rendimiento del bono a 2 años de EE. UU. (en %): su cambio en 13 semanas, en puntos. El dato de un día se publica
        # al siguiente
        m["us2y_chg"] = _daily(extra["DGS2"].set_axis(extra["DGS2"].index + pd.Timedelta(days=1)), idx).diff(91)
    if "NFCI" in extra:
        # Condiciones financieras de la Fed de Chicago (0 = la media; positivo = más restrictivas). El dato del viernes
        # se publica el miércoles siguiente
        nfci = _daily(extra["NFCI"].set_axis(extra["NFCI"].index + pd.Timedelta(days=5)), idx)
        m["nfci"] = nfci
        m["nfci_chg"] = nfci.diff(91)
    if "T10Y2Y" in extra:
        # Diferencia entre el bono a 10 años y el de 2 de EE. UU. (en puntos): su cambio en 13 semanas. Publicado al día siguiente
        m["curve_chg"] = _daily(extra["T10Y2Y"].set_axis(extra["T10Y2Y"].index + pd.Timedelta(days=1)), idx).diff(91)
    # Rendimiento de cada bono (en %, publicado al día siguiente): no se puntúan, solo se muestran junto a la curva
    for col, sid in (("us2y", "DGS2"), ("us10y", "DGS10")):
        if sid in extra:
            m[col] = _daily(extra[sid].set_axis(extra[sid].index + pd.Timedelta(days=1)), idx)

    if "etf_flows" in extra:
        # En BTC, para que la subida del precio no infle los flujos recientes; fines de semana y festivos repiten
        etf = extra["etf_flows"]
        roll = (etf["flow_usd"] / etf["price"]).rolling(20).sum().dropna()
        m["etf_flows"] = roll.reindex(roll.index.union(idx)).ffill(limit=5).reindex(idx)
    if "sth_sopr" in extra:
        m["sth_sopr"] = extra["sth_sopr"].reindex(idx).ffill(limit=CM_LAG_FILL_DAYS)
    if "sth_realized_price" in extra:
        # MVRV de corto plazo (precio / precio realizado de las monedas de menos de 155 días) frente a su media de 90 días
        sth_mvrv = price / extra["sth_realized_price"].reindex(idx).ffill(limit=CM_LAG_FILL_DAYS)
        m["sth_mvrv_adj"] = sth_mvrv / sth_mvrv.rolling(90).mean() - 1
    if "realized_loss" in extra:
        # Pérdida realizada de todos los holders (USD/día) frente a su media de 90 días; sin el último día, que va en curso
        loss = extra["realized_loss"].iloc[:-1].reindex(idx)
        m["realized_loss_ratio"] = loss / loss.rolling(90, min_periods=60).mean()
    if "fear_greed" in extra:
        fg = extra["fear_greed"]
        m["fear_greed"] = fg.reindex(idx)
        # El último día usa el índice más reciente (Alternative.me publica el de hoy; Coin Metrics va un día por detrás)
        if fg.index[-1] > idx[-1]:
            m.loc[idx[-1], "fear_greed"] = fg.iloc[-1]

    # Mismo técnico que calcula el frontend con las velas
    m["rsi_14"] = rsi(price)
    ma20, sd20 = price.rolling(20).mean(), price.rolling(20).std(ddof=0)
    m["bollinger"] = (price - (ma20 - 2 * sd20)) / (4 * sd20) * 100
    m["ma200_ratio"] = m["mayer"]

    return m.replace([np.inf, -np.inf], np.nan)


# Capitulación de los holders de corto plazo: la misma regla que el análisis de IA (news/build_analysis.py, capitulation),
# calibrada con las capitulaciones de 2018-2026. Si se cambia allí, cambiarla aquí
CAPITULATION_RATIO = 5  # pérdida realizada de corto plazo, veces su media de 90 días (con SOPR por debajo de 1)
# Intensa: además, SOPR de 0,97 o menos y ventas que llegan al contado de Binance (volumen de 1,5 veces su media de 30 días
# o más, o un 52 % o más de ventas a mercado). La cadena solo ve monedas que se mueven, no ventas: el 23 ene 2026 dio
# SOPR 0,946 con el precio plano, volumen normal y ventas al 50 %. Backtest de noviembre de 2026 con días naturales (desde
# 2018; hoy, con ventanas de 24 h cada hora: news/backtest_capitulation_hourly.py): 11 episodios, +25 % a 90 días (8 de 11 positivos) frente a +8 % (14 de 29) con la
# regla anterior (SOPR 0,97 o pérdida en dólares en el 1 % más alto de 4 años, que en los mercados alcistas salta con
# cualquier venta porque crece con el precio). Sin datos del contado (antes de agosto de 2017, o si Binance falla), solo SOPR
CAPITULATION_INTENSE_SOPR = 0.97
CAPITULATION_SPOT_VOLUME = 1.5
CAPITULATION_SPOT_SELL = 0.52
# Con ventanas de 24 h cada hora en lugar de días naturales (diciembre de 2026, backtest con los datos horarios de Bitview
# desde 2018): el día natural es una sola de las 24 ventanas de cada día, y una capitulación que cruza la medianoche UTC
# podía no llegar al umbral en ninguno de los dos días. La intensa, en cuanto se cumple en una hora: los 11 episodios de
# la regla diaria, una mediana de 10 h antes, y 6 más que la diaria no veía (+27 % a 90 días, 5 de 6 positivos). Los
# niveles, cuando llevan CAPITULATION_LEVELS_HOURS horas seguidas: sin esa duración, 20 episodios nuevos (picos breves)
# que fueron peores que cualquier día (−9 % a 90 días); con 6 h, la calidad de la regla diaria, 4 h antes de mediana
CAPITULATION_HOURLY_FROM = "2018-01-01"
CAPITULATION_LEVELS_HOURS = 6
# Umbrales de las otras señales de la tarjeta (estrés y pánico): solo se muestran, no cambian el nivel
STH_LOSS_STRESS_PCT = 75
FEAR_GREED_PANIC = 20


def _spot_selling(spot: pd.DataFrame | None, index: pd.Index) -> pd.DataFrame:
    """Por día: el volumen al contado frente a su media de los 30 días anteriores (con 20 como poco), la parte de ventas a
    mercado y si confirman que la venta llegó al mercado (confirmed: None sin datos)."""
    if spot is None or not len(spot):
        return pd.DataFrame({"vol_ratio": np.nan, "sell": np.nan, "confirmed": None}, index=index)
    vol = spot["volume"]
    ratio = (vol / vol.shift(1).rolling(30, min_periods=20).mean()).reindex(index)
    sell = spot["sell_share"].reindex(index)
    # bool de Python (np.False_ no es False) o None sin datos
    confirmed = pd.Series([None if pd.isna(v) and pd.isna(s) else bool(v >= CAPITULATION_SPOT_VOLUME or s >= CAPITULATION_SPOT_SELL)
                           for v, s in zip(ratio, sell)], index=index, dtype=object)
    return pd.DataFrame({"vol_ratio": ratio, "sell": sell, "confirmed": confirmed}, index=index)


def _capitulation_episodes(loss: pd.Series, sopr: pd.Series, day: pd.Timestamp, spot: pd.DataFrame | None) -> list[dict]:
    """Los episodios (días seguidos) en niveles de capitulación hasta `day`, cada uno con su nivel más alto y su pérdida
    realizada más alta frente a la media. El último es `last` (para que «sin capitulación» no oculte la de ayer) y todos
    se marcan en la gráfica de liquidaciones de la página de sentimiento."""
    loss, sopr = loss[:day], sopr.reindex(loss[:day].index)
    ratio = loss / loss.rolling(90, min_periods=1).mean()
    levels = (ratio >= CAPITULATION_RATIO) & (sopr < 1)
    # Sin datos del contado, solo el SOPR
    confirmed = _spot_selling(spot, loss.index)["confirmed"].map(lambda c: c is not False).astype(bool)
    intense = levels & (sopr <= CAPITULATION_INTENSE_SOPR) & confirmed
    out: list[dict] = []
    start = prev = None
    for t in list(levels[levels].index) + [None]:
        if start is not None and (t is None or t - prev > pd.Timedelta(days=1)):
            out.append({
                "from": start.strftime("%Y-%m-%d"),
                "to": prev.strftime("%Y-%m-%d"),
                "level": "intense_capitulation" if intense[start:prev].any() else "capitulation_levels",
                "max_ratio": round(float(ratio[start:prev].max()), 2),
                # El SOPR más bajo del episodio: lo profunda que fue (la tarjeta lo muestra junto al precedente)
                "min_sopr": round(float(sopr[start:prev].min()), 4),
                # Los días en capitulación intensa: el nivel de cada día, como lo daba la tarjeta ese día
                "intense_days": [d.strftime("%Y-%m-%d") for d in intense[start:prev][intense[start:prev]].index],
            })
            start = None
        if t is not None and start is None:
            start = t
        prev = t
    return out


# Pánico en la bolsa (VIX al cierre) para la tarjeta de capitulación. Backtest de noviembre de 2026 desde 1990: un VIX que
# cierra por encima de 35 (40, extremo) ha marcado zona de suelo de medio plazo, no el día (marzo de 2020: BTC cayó un 44 %
# más antes de girar), sobre todo como pico desde la calma y sin subidas de tipos descontadas; el pánico sostenido con la
# Fed subiendo tipos (marzo de 2022) fue seguido de más caídas. Los episodios se recalculan cada día desde el histórico:
# los nuevos se añaden solos y su evolución posterior se completa sola
VIX_HIGH = 35
VIX_EXTREME = 40
VIX_SPIKE_REL = 2.0  # pico: al menos el doble de su mediana de los 3 meses anteriores…
VIX_SPIKE_PREV_DAYS = 2  # …y como mucho 2 días por encima de 30 el mes anterior
VIX_TIGHTENING = 0.25  # subidas de tipos descontadas: el bono a 2 años sube más de 0,25 puntos en 13 semanas
VIX_EPISODE_GAP = 45  # días sin cerrar por encima del umbral para que empiece otro episodio
VIX_FROM = "2011-01-01"  # desde que hay precio de BTC con sentido


def _vix_context(vix: pd.Series, y2: pd.Series, t: pd.Timestamp) -> dict:
    """Cómo es el pánico del día t: pico o sostenido, y con o sin subidas de tipos descontadas."""
    i = vix.index.get_loc(t)
    med = vix.iloc[max(0, i - 63):i].median()
    prev30 = int((vix.iloc[max(0, i - 21):i] > 30).sum())
    y2_t = y2[:t]
    y2_chg = float(y2_t.iloc[-1] - y2[:t - pd.Timedelta(days=91)].iloc[-1]) if len(y2_t) and len(y2[:t - pd.Timedelta(days=91)]) else None
    rel = float(vix.iloc[i] / med) if med else None
    return {"rel": None if rel is None else round(rel, 2), "up_5d": round(float(vix.iloc[i] - vix.iloc[max(0, i - 5)]), 1),
            "days_above_30_prev_month": prev30, "us2y_chg_13w": None if y2_chg is None else round(y2_chg, 2),
            "kind": "spike" if rel is not None and rel >= VIX_SPIKE_REL and prev30 <= VIX_SPIKE_PREV_DAYS else "sustained",
            "tightening": y2_chg is not None and y2_chg > VIX_TIGHTENING}


def vix_json(extra: dict, price: pd.Series) -> dict | None:
    """El VIX del último cierre, cómo es el pánico si pasa de VIX_HIGH y los episodios anteriores desde VIX_FROM, cada uno
    con lo que hizo BTC después (a 90 y 180 días y lo que llegó a caer en los 90 siguientes; null mientras no ha pasado)."""
    if not ("vix_cboe" in extra or "VIXCLS" in extra) or "DGS2" not in extra:
        return None
    # Cboe (la fuente, con el cierre del día) y, donde no llegue, FRED (que lo copia de Cboe con un día de retraso)
    vix = extra["vix_cboe"].dropna() if "vix_cboe" in extra else pd.Series(dtype=float)
    if "VIXCLS" in extra:
        vix = vix.combine_first(extra["VIXCLS"].dropna())
    y2, btc = extra["DGS2"].dropna(), price.dropna()
    day = vix.index[-1]
    r = lambda v, d=1: None if v is None or pd.isna(v) else round(float(v), d)
    above = vix[VIX_FROM:] >= VIX_HIGH
    days = above[above].index
    episodes, cur = [], None
    for t in days:
        if cur is None or (t - cur["last"]).days > VIX_EPISODE_GAP:
            cur = {"start": t, "last": t}
            episodes.append(cur)
        cur["last"] = t
    out_eps = []
    for e in episodes:
        t = e["start"]
        b0 = btc[:t].iloc[-1] if len(btc[:t]) else None
        ret = lambda n: (None if b0 is None or t + pd.Timedelta(days=n) > btc.index[-1] else
                         float(btc[:t + pd.Timedelta(days=n)].iloc[-1] / b0 - 1))
        w = btc[t:t + pd.Timedelta(days=90)]
        out_eps.append({"start": t.strftime("%Y-%m-%d"), "vix": r(vix[t]), "peak": r(vix[e["start"]:e["last"]].max()),
                        "extreme": bool(vix[e["start"]:e["last"]].max() >= VIX_EXTREME), **_vix_context(vix, y2, t),
                        "btc_90d": r(ret(90), 3), "btc_180d": r(ret(180), 3),
                        "btc_max_drop_90d": r(w.min() / b0 - 1, 3) if b0 and len(w) and t + pd.Timedelta(days=90) <= btc.index[-1] else None})
    close = float(vix.iloc[-1])
    level = "extreme" if close >= VIX_EXTREME else "high" if close >= VIX_HIGH else "none"
    return {"date": day.strftime("%Y-%m-%d"), "close": r(close), "change_5d": r(close - float(vix.iloc[-6])) if len(vix) > 5 else None,
            "level": level,
            **({"context": _vix_context(vix, y2, day)} if level != "none" else {}),
            "thresholds": {"high": VIX_HIGH, "extreme": VIX_EXTREME, "tightening": VIX_TIGHTENING},
            "episodes": out_eps}


def capitulation_hourly(extra: dict) -> pd.DataFrame | None:
    """La regla de capitulación cada hora, con las ventanas de 24 h que terminan al cierre de esa hora (solo horas
    cerradas, desde CAPITULATION_HOURLY_FROM): ratio (pérdida realizada de 24 h frente a la media de los 90 días completos
    anteriores), sopr, vol_ratio y sell (contado de Binance de las 24 h frente a la media diaria de los 30 días anteriores),
    levels_now (la condición de niveles en esa hora), run (horas seguidas con ella), levels (run de 6 h o más) e intense.
    None sin los datos horarios."""
    if not all(k in extra for k in ("sth_realized_loss_h", "sth_sopr_24h_h", "sth_realized_loss")):
        return None
    now = pd.Timestamp.now("UTC").tz_localize(None).floor("h")
    h = pd.DataFrame({"loss": extra["sth_realized_loss_h"], "sopr": extra["sth_sopr_24h_h"]})
    h = h[(h.index >= CAPITULATION_HOURLY_FROM) & (h.index < now)].dropna()
    if h.empty:
        return None
    # Media de los 90 días completos hasta el día anterior al de cada hora (el de hoy aún no está en la serie diaria)
    daily = extra["sth_realized_loss"].iloc[:-1].fillna(0)
    prev_day = h.index.floor("D") - pd.Timedelta(days=1)
    mean90 = daily.rolling(90, min_periods=1).mean()
    h["ratio"] = h["loss"] / mean90.reindex(prev_day).to_numpy()
    spot_h, spot_d = extra.get("spot_hourly"), extra.get("spot_daily")
    if spot_h is not None and spot_d is not None and len(spot_h) and len(spot_d):
        sh = spot_h[spot_h.index < now]
        v24 = sh["volume"].rolling(24).sum()
        b24 = sh["buy"].rolling(24).sum()
        sd = spot_d[spot_d.index < now.floor("D")]
        d30 = sd["volume"].rolling(30, min_periods=20).mean()
        h["vol_ratio"] = v24.reindex(h.index).to_numpy() / d30.reindex(prev_day).to_numpy()
        h["sell"] = 1 - (b24 / v24.where(v24 > 0)).reindex(h.index).to_numpy()
    else:
        h["vol_ratio"] = np.nan
        h["sell"] = np.nan
    # Sin datos del contado, solo el SOPR
    no_spot = h["vol_ratio"].isna() & h["sell"].isna()
    confirmed = (h["vol_ratio"] >= CAPITULATION_SPOT_VOLUME) | (h["sell"] >= CAPITULATION_SPOT_SELL) | no_spot
    h["levels_now"] = (h["ratio"] >= CAPITULATION_RATIO) & (h["sopr"] < 1)
    f = h["levels_now"].astype(int)
    h["run"] = f.groupby((f != f.shift()).cumsum()).cumsum() * f
    h["levels"] = h["run"] >= CAPITULATION_LEVELS_HOURS
    h["intense"] = h["levels_now"] & (h["sopr"] <= CAPITULATION_INTENSE_SOPR) & confirmed
    return h


def _capitulation_episodes_hourly(h: pd.DataFrame) -> list[dict]:
    """Episodios con la regla horaria: horas en niveles (6 h seguidas o más) o intensas, con huecos de hasta 24 h dentro
    del mismo episodio; en días, como los diarios (intense_days: los días con alguna hora intensa)."""
    flag = h["levels"] | h["intense"]
    hours = list(flag[flag].index)
    out: list[dict] = []
    start = prev = None
    for t in hours + [None]:
        if start is not None and (t is None or t - prev > pd.Timedelta(hours=24)):
            seg = h[start:prev]
            intense_days = sorted({d.strftime("%Y-%m-%d") for d in seg.index[seg["intense"]].floor("D")})
            out.append({
                "from": start.strftime("%Y-%m-%d"),
                "to": prev.strftime("%Y-%m-%d"),
                "level": "intense_capitulation" if intense_days else "capitulation_levels",
                "max_ratio": round(float(seg["ratio"].max()), 2),
                "min_sopr": round(float(seg["sopr"].min()), 4),
                "intense_days": intense_days,
            })
            start = None
        if t is not None and start is None:
            start = t
        prev = t
    return out


def capitulation_json(extra: dict, m: pd.DataFrame) -> dict | None:
    """capitulation.json: el último día completo de Bitview con el nivel (none, capitulation_levels o
    intense_capitulation) y los datos para leerlo: cuántos compradores recientes pierden, si venden con pérdidas y el
    miedo del mercado, y el último episodio de capitulación (last)."""
    if not all(k in extra for k in ("sth_realized_loss", "sth_sopr_24h", "sth_supply_in_loss", "sth_supply_in_profit")):
        return None
    # El último día de Bitview va en curso
    loss = extra["sth_realized_loss"].iloc[:-1].fillna(0)
    sopr = extra["sth_sopr_24h"].iloc[:-1].dropna()
    in_loss, in_profit = extra["sth_supply_in_loss"].iloc[:-1], extra["sth_supply_in_profit"].iloc[:-1]
    day = min(loss.index[-1], sopr.index[-1], in_loss.dropna().index[-1])
    mean90 = loss[:day].iloc[-90:].mean()
    ratio = float(loss[day] / mean90) if mean90 else None
    s = float(sopr[day])
    spot = extra.get("spot_daily")
    sp = _spot_selling(spot, pd.DatetimeIndex([day])).iloc[0]
    levels = ratio is not None and ratio >= CAPITULATION_RATIO and s < 1
    # Sin datos del contado (Binance caído), solo el SOPR
    intense = levels and s <= CAPITULATION_INTENSE_SOPR and sp["confirmed"] is not False
    # Con los datos horarios: la última hora cerrada (ventana de las 24 h anteriores) y la regla horaria
    hourly = capitulation_hourly(extra)
    at = None
    vol_ratio, sell = sp["vol_ratio"], sp["sell"]
    loss_now = loss[day]
    sth_loss = in_loss[day] / (in_loss[day] + in_profit[day]) * 100
    run = 0
    if hourly is not None:
        last_h = hourly.iloc[-1]
        at = hourly.index[-1] + pd.Timedelta(hours=1)
        day = hourly.index[-1].floor("D")
        ratio, s, loss_now = float(last_h["ratio"]), float(last_h["sopr"]), float(last_h["loss"])
        vol_ratio, sell = last_h["vol_ratio"], last_h["sell"]
        levels, intense, run = bool(last_h["levels"]), bool(last_h["intense"]), int(last_h["run"])
        il, ip = extra.get("sth_supply_in_loss_h"), extra.get("sth_supply_in_profit_h")
        if il is not None and ip is not None:
            j = pd.DataFrame({"l": il, "p": ip}).dropna()
            j = j[j.index <= hourly.index[-1]]
            if len(j):
                sth_loss = float(j["l"].iloc[-1] / (j["l"].iloc[-1] + j["p"].iloc[-1]) * 100)
    adj = m["sth_mvrv_adj"].dropna() if "sth_mvrv_adj" in m else pd.Series(dtype=float)
    roll = adj.rolling(365, min_periods=30)
    sigma = ((adj - roll.mean()) / roll.std(ddof=0)).dropna()
    fg = m["fear_greed"].dropna() if "fear_greed" in m else pd.Series(dtype=float)
    r = lambda v, d: None if v is None or pd.isna(v) else round(float(v), d)
    # Episodios: con días hasta CAPITULATION_HOURLY_FROM y, desde entonces, con la regla horaria
    episodes = _capitulation_episodes(loss, sopr, loss.index[-1], spot)
    if hourly is not None:
        episodes = [e for e in episodes if e["to"] < CAPITULATION_HOURLY_FROM] + _capitulation_episodes_hourly(hourly)
    return {
        "date": day.strftime("%Y-%m-%d"),
        # Fin de la última hora de los datos (ventana de las 24 h anteriores) y horas seguidas en la condición de niveles
        **({"at": at.strftime("%Y-%m-%dT%H:%MZ"), "levels_run_hours": run, "levels_hours": CAPITULATION_LEVELS_HOURS} if at is not None else {}),
        "level": "intense_capitulation" if intense else "capitulation_levels" if levels else "none",
        "sth_loss_pct": r(sth_loss, 1),
        "sth_mvrv_adj": r(adj.iloc[-1], 4) if len(adj) else None,
        "sth_mvrv_sigma": r(sigma.iloc[-1], 2) if len(sigma) else None,
        "sth_realized_loss_ratio": r(ratio, 2),
        "sth_realized_loss_usd_bn": r(loss_now / 1e9, 2),
        "sth_sopr_24h": r(s, 4),
        # ¿Llegan las ventas al mercado? El contado de Binance del mismo día
        "spot_volume_ratio": r(vol_ratio, 2),
        "spot_sell_pct": r(sell * 100, 1),
        "fear_greed": r(fg.iloc[-1], 0) if len(fg) else None,
        "last": episodes[-1] if episodes else None,
        "episodes": episodes,
        "vix": vix_json(extra, m["price"]),
        "thresholds": {"realized_loss_ratio": CAPITULATION_RATIO, "sopr": 1, "intense_sopr": CAPITULATION_INTENSE_SOPR,
                       "spot_volume_ratio": CAPITULATION_SPOT_VOLUME, "spot_sell_pct": CAPITULATION_SPOT_SELL * 100,
                       "sth_loss_pct": STH_LOSS_STRESS_PCT,
                       "sth_mvrv_sigma": -1, "fear_greed": FEAR_GREED_PANIC},
    }
