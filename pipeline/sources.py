"""Descarga de datos de fuentes gratuitas. Cada función devuelve un DataFrame/Series diario
indexado por fecha (UTC, sin hora). Si una fuente falla se lanza la excepción y build.py
la trata como métrica ausente."""

import os
import time

import pandas as pd
import requests

TIMEOUT = 60
HEADERS = {"User-Agent": "isbtccheap/0.1 (+https://isbtccheap.com)"}


def _get(url: str, params: dict | None = None) -> requests.Response:
    r = requests.get(url, params=params, headers=HEADERS, timeout=TIMEOUT)
    r.raise_for_status()
    return r


def coinmetrics(metrics: list[str]) -> pd.DataFrame:
    """Coin Metrics Community API (gratis, sin clave, licencia CC BY-NC 4.0)."""
    url = "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics"
    params = {
        "assets": "btc",
        "metrics": ",".join(metrics),
        "frequency": "1d",
        "page_size": 10000,
        "start_time": "2010-07-18",
    }
    rows: list[dict] = []
    while url:
        data = _get(url, params).json()
        rows.extend(data["data"])
        url = data.get("next_page_url")
        params = None  # next_page_url ya lleva los parámetros
    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["time"]).dt.tz_localize(None).dt.normalize()
    df = df.set_index("date").drop(columns=["asset", "time"])
    return df.apply(pd.to_numeric, errors="coerce").sort_index()


def fear_greed() -> pd.Series:
    """Alternative.me Fear & Greed Index (requiere atribución)."""
    data = _get("https://api.alternative.me/fng/", {"limit": 0, "format": "json"}).json()["data"]
    s = pd.Series(
        [float(d["value"]) for d in data],
        index=pd.to_datetime([int(d["timestamp"]) for d in data], unit="s").normalize(),
        name="fear_greed",
    )
    return s.sort_index()


# Reintentos de FRED, con la espera antes de cada uno: desde el 19 dic 2026 fallaba a ratos en la acción de GitHub (el 21,
# las dos primeras series sí y la tercera no) y, sin sus series, la categoría de liquidez salía vacía
FRED_RETRY_WAITS = (5, 20)


def fred(series_id: str) -> pd.Series:
    """FRED (St. Louis Fed). Con FRED_API_KEY usa la API oficial; sin ella, el CSV público (que responde 403 a algunas
    redes desde diciembre de 2026). Con FRED_RETRY_WAITS reintentos."""
    for wait in (*FRED_RETRY_WAITS, None):
        try:
            return _fred(series_id)
        except Exception:
            if wait is None:
                raise
            time.sleep(wait)


def _fred(series_id: str) -> pd.Series:
    api_key = os.environ.get("FRED_API_KEY")
    if api_key:
        obs = _get(
            "https://api.stlouisfed.org/fred/series/observations",
            {"series_id": series_id, "api_key": api_key, "file_type": "json"},
        ).json()["observations"]
        s = pd.Series(
            pd.to_numeric([o["value"] for o in obs], errors="coerce"),
            index=pd.to_datetime([o["date"] for o in obs]),
        )
    else:
        from io import StringIO

        csv = _get("https://fred.stlouisfed.org/graph/fredgraph.csv", {"id": series_id}).text
        df = pd.read_csv(StringIO(csv))
        s = pd.Series(pd.to_numeric(df.iloc[:, 1], errors="coerce").values, index=pd.to_datetime(df.iloc[:, 0]))
    return s.dropna().rename(series_id).sort_index()


def bitview(series: str) -> pd.Series:
    """Bitview (bitview.space), instancia pública de Bitcoin Research Kit, sin clave. Su índice diario empieza el
    2009-01-01 y el último día está aún en curso."""
    d = _get(f"https://bitview.space/api/series/{series}/day1", {"start": 0}).json()
    start = pd.Timestamp("2009-01-01") + pd.Timedelta(days=d["start"])
    s = pd.Series(d["data"], index=pd.date_range(start, periods=len(d["data"]), freq="D"), name=series, dtype=float)
    # Bitview devuelve 0 cuando no hay dato
    return s.where(s > 0).sort_index()


def bitview_hourly(series: str, since: str = "2017-12-01") -> pd.Series:
    """Serie horaria de Bitview desde `since`, por tramos (limita el peso de cada petición: unos 20.000 datos de 8 bytes).
    La última hora va en curso."""
    first = int((pd.Timestamp(since) - pd.Timestamp("2009-01-01")) / pd.Timedelta(hours=1))
    parts, a, chunk = [], first, 15000
    while True:
        d = _get(f"https://bitview.space/api/series/{series}/hour1", {"start": a, "end": a + chunk}).json()
        if not d["data"]:
            break
        start = pd.Timestamp("2009-01-01") + pd.Timedelta(hours=d["start"])
        parts.append(pd.Series(d["data"], index=pd.date_range(start, periods=len(d["data"]), freq="h"), dtype=float))
        if len(d["data"]) < chunk:
            break
        a += chunk
    s = pd.concat(parts)
    return s[~s.index.duplicated()].sort_index()


def binance_spot_hourly() -> pd.DataFrame:
    """Velas de 1 h al contado de BTCUSDT en Binance desde agosto de 2017: volumen (BTC) y compras a mercado, para las
    ventanas de 24 h de la capitulación. La última hora va en curso."""
    rows, start = [], 0
    while True:
        page = _get("https://data-api.binance.vision/api/v3/klines",
                    {"symbol": "BTCUSDT", "interval": "1h", "limit": 1000, "startTime": start}).json()
        rows += page
        if len(page) < 1000:
            break
        start = page[-1][0] + 1
    idx = pd.to_datetime([r[0] for r in rows], unit="ms")
    return pd.DataFrame({"volume": [float(r[5]) for r in rows], "buy": [float(r[9]) for r in rows]}, index=idx)


def binance_spot_daily() -> pd.DataFrame:
    """Velas diarias al contado de BTCUSDT en Binance desde agosto de 2017 (dominio público de solo datos de mercado):
    volumen (BTC) y la parte de ventas a mercado (0-1), para confirmar que una capitulación on-chain llegó al mercado.
    El último día va en curso."""
    rows, start = [], 0
    while True:
        page = _get("https://data-api.binance.vision/api/v3/klines",
                    {"symbol": "BTCUSDT", "interval": "1d", "limit": 1000, "startTime": start}).json()
        rows += page
        if len(page) < 1000:
            break
        start = page[-1][0] + 1
    idx = pd.to_datetime([r[0] for r in rows], unit="ms")
    vol = pd.Series([float(r[5]) for r in rows], index=idx)
    buy = pd.Series([float(r[9]) for r in rows], index=idx)
    return pd.DataFrame({"volume": vol, "sell_share": 1 - buy / vol.where(vol > 0)})


def cboe_vix() -> pd.Series:
    """VIX al cierre de Cboe, que lo calcula: su histórico diario público, con el cierre del mismo día (FRED lo copia con
    un día de retraso)."""
    import io
    df = pd.read_csv(io.StringIO(_get("https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv").text))
    s = pd.Series(pd.to_numeric(df["CLOSE"], errors="coerce").values, index=pd.to_datetime(df["DATE"], format="%m/%d/%Y"), name="VIX")
    return s.dropna().sort_index()

def etf_flows() -> pd.DataFrame:
    """ETF de bitcoin al contado de EE. UU., una fila por sesión desde 2024-01-11. The Commoner Bitcoin ETF Tracker
    (TFTC), CC BY 4.0: hay que citar la fuente y la fecha de los datos (etf_credit en build.py)."""
    days = _get("https://www.tftc.io/bitcoin-etf-flows/data.json").json()["days"]
    df = pd.DataFrame(
        {
            "flow_usd": [d["netFlowUsd"] for d in days],
            "price": [d["btcCloseUsd"] for d in days],
            "aum": [d.get("totalNetAssetsUsd") for d in days],
            "per_fund": [d.get("perEtfUsd") or {} for d in days],
        },
        index=pd.to_datetime([d["date"] for d in days]),
    )
    return df.dropna(subset=["flow_usd", "price"]).sort_index()
