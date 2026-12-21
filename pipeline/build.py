"""Punto de entrada del pipeline diario.

Uso:  python pipeline/build.py
Genera web/public/data/latest.json, history.json, categories.json, sentiment.json, liquidity_scores.json, bands.json,
valuation_scores.json, cycle_scores.json,
liquidity.json y capitulation.json
(en otra carpeta con PIPELINE_OUT_DIR, para probar sin tocar los datos de la web).
"""

import json
import logging
import math
import os
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

import metrics as metrics_mod
import scoring
import sources
from config import CATEGORIES, LABELS, METRICS, SCORE_STRETCH, TIMEFRAME_WEIGHTS

OUT_DIR = Path(os.environ.get("PIPELINE_OUT_DIR") or Path(__file__).resolve().parent.parent / "web" / "public" / "data")
# Decimales del valor de cada métrica en los archivos de CATEGORY_FILES (el resto, 4)
SENTIMENT_DECIMALS = {"fear_greed": 0, "etf_flows": 0}
# Categorías con su página de métricas: fichero con el valor y la puntuación de cada una y la de la categoría
CATEGORY_FILES = {"sentimiento": "sentiment.json", "liquidez": "liquidity_scores.json", "valoracion": "valuation_scores.json", "ciclo": "cycle_scores.json"}
# Las cuatro últimas, para la liquidez global: balances del BCE y del Banco de Japón y los tipos de cambio
FRED_SERIES = ["WALCL", "WTREGEN", "RRPONTSYD", "DTWEXBGS", "ECBASSETSW", "JPNASSETS", "DEXUSEU", "DEXJPUS", "NFCI", "DGS2", "DGS10", "T10Y2Y", "VIXCLS"]
FRED_GIVE_UP = 3

ATTRIBUTION = [
    {"name": "Coin Metrics Community", "url": "https://coinmetrics.io/community-network-data/", "license": "CC BY-NC 4.0"},
    {"name": "Alternative.me Fear & Greed", "url": "https://alternative.me/crypto/fear-and-greed-index/"},
    {"name": "FRED, Federal Reserve Bank of St. Louis", "url": "https://fred.stlouisfed.org/"},
    {"name": "Bitview (Bitcoin Research Kit)", "url": "https://bitview.space"},
    {"name": "Cboe (VIX)", "url": "https://www.cboe.com/tradable_products/vix/vix_historical_data/"},
    {"name": "Binance (precio y derivados en vivo)", "url": "https://www.binance.com/"},
]

log = logging.getLogger("isbtccheap")


def etf_credit(etf) -> str:
    """Cita que exige la licencia CC BY 4.0 de los flujos de ETF."""
    return f"The Commoner Bitcoin ETF Tracker by TFTC (tftc.io/bitcoin-etf-flows), data through {etf.index[-1]:%Y-%m-%d}"


def etf_attribution(extra: dict) -> list[dict]:
    if "etf_flows" not in extra:
        return []
    return [{"name": etf_credit(extra["etf_flows"]), "url": "https://www.tftc.io/bitcoin-etf-flows", "license": "CC BY 4.0"}]


def _clean(x):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return None
    return round(float(x), 4)


def fetch_all() -> tuple:
    cm = sources.coinmetrics(["PriceUSD", "CapMVRVCur", "IssTotUSD"])
    extra, missing = {}, []
    tasks = {
        "fear_greed": sources.fear_greed,
        "sth_sopr": lambda: sources.bitview("sth_sopr_1w"),
        "sth_realized_price": lambda: sources.bitview("sth_realized_price"),
        "lth_realized_price": lambda: sources.bitview("lth_realized_price"),
        "realized_loss": lambda: sources.bitview("realized_loss_sum_24h"),
        # Para capitulation.json: la de los holders de corto plazo, su SOPR diario y su oferta en pérdidas y en beneficios
        "sth_realized_loss": lambda: sources.bitview("sth_realized_loss_sum_24h"),
        "sth_sopr_24h": lambda: sources.bitview("sth_sopr_24h"),
        "sth_supply_in_loss": lambda: sources.bitview("sth_supply_in_loss"),
        "sth_supply_in_profit": lambda: sources.bitview("sth_supply_in_profit"),
        # Ventas reales al contado (volumen y ventas a mercado), que confirman la capitulación intensa
        "spot_daily": sources.binance_spot_daily,
        # La capitulación con ventanas de 24 h cada hora (desde 2018): las mismas series de Bitview por hora y el contado
        # de Binance en velas de 1 h
        "sth_realized_loss_h": lambda: sources.bitview_hourly("sth_realized_loss_sum_24h"),
        "sth_sopr_24h_h": lambda: sources.bitview_hourly("sth_sopr_24h"),
        "sth_supply_in_loss_h": lambda: sources.bitview_hourly("sth_supply_in_loss"),
        "sth_supply_in_profit_h": lambda: sources.bitview_hourly("sth_supply_in_profit"),
        "spot_hourly": sources.binance_spot_hourly,
        "etf_flows": sources.etf_flows,
        # VIX de Cboe, con el cierre del día; si falla, el de FRED (VIXCLS), con un día de retraso
        "vix_cboe": sources.cboe_vix,
    }
    tasks.update({sid: (lambda sid=sid: sources.fred(sid)) for sid in FRED_SERIES})
    fred_fails = 0
    for name, fn in tasks.items():
        # Si FRED no responde (FRED_GIVE_UP series seguidas fallidas, cada una con sus reintentos), no esperamos al
        # timeout de las demás. Antes bastaba un fallo y, desde el 19 dic 2026, un fallo puntual dejaba sin liquidez
        if name in FRED_SERIES and fred_fails >= FRED_GIVE_UP:
            missing.append(name)
            continue
        try:
            extra[name] = fn()
            log.info("OK   %s (%d filas)", name, len(extra[name]))
            if name in FRED_SERIES:
                fred_fails = 0
        except Exception as e:  # una fuente caída no debe tumbar el pipeline
            log.warning("FALLO %s: %s", name, e)
            missing.append(name)
            if name in FRED_SERIES:
                fred_fails += 1
    return cm, extra, missing


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    cm, extra, missing = fetch_all()

    m = metrics_mod.compute(cm, extra)
    scores = scoring.normalize(m)
    cats = scoring.categories(scores)
    score_1d = scoring.composite(cats, "1d")

    last = m.index[-1]
    latest = {
        "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "as_of": last.strftime("%Y-%m-%d"),
        "price": _clean(m.at[last, "price"]),
        "score_1d": _clean(score_1d.iloc[-1]),
        "categories": {
            cat: {
                "name": name,
                "score": _clean(cats[cat].iloc[-1]) if cat in cats else None,
                "metrics": [
                    {
                        "id": spec["id"],
                        "name": spec["name"],
                        # último valor disponible (FRED y otros pueden ir con retraso)
                        "value": _clean(m[spec["id"]].dropna().iloc[-1]) if spec["id"] in m and m[spec["id"]].notna().any() else None,
                        "score": _clean(scores[spec["id"]].iloc[-1]) if spec["id"] in scores else None,
                    }
                    for spec in METRICS
                    if spec["category"] == cat and not spec.get("info")
                ],
            }
            for cat, name in CATEGORIES.items()
        },
        "weights": TIMEFRAME_WEIGHTS,
        "stretch": SCORE_STRETCH,
        "labels": [{"max": mx, "label": lb} for mx, lb in LABELS],
        "missing_sources": missing,
        "attribution": ATTRIBUTION + etf_attribution(extra),
    }

    hist = score_1d.dropna()
    history = {
        "dates": [d.strftime("%Y-%m-%d") for d in hist.index],
        "price": [_clean(m.at[d, "price"]) for d in hist.index],
        "score": [round(float(v), 1) for v in hist.values],
    }
    # Fear & Greed diario (desde febrero de 2018), para dibujarlo atenuado junto al score
    if "fear_greed" in m:
        history["fear_greed"] = [None if pd.isna(m.at[d, "fear_greed"]) else int(m.at[d, "fear_greed"]) for d in hist.index]

    # Mismas fechas que history.json
    categories_hist = {
        "start": history["dates"][0] if history["dates"] else None,
        "categories": {
            cat: [None if pd.isna(v) else round(float(v)) for v in cats[cat].reindex(hist.index)] for cat in cats.columns
        },
    }

    # Archivos de CATEGORY_FILES (sentiment.json, liquidity_scores.json, valuation_scores.json, cycle_scores.json): cada métrica de la categoría, con su valor y su puntuación de 0 a 100, y la de
    # la categoría, con las mismas fechas que history.json (para sus páginas). Las informativas van también, con "info"
    num = lambda v, d: None if pd.isna(v) else (int(round(float(v))) if d == 0 else round(float(v), d))
    category_files = {
        name: {
            "start": categories_hist["start"],
            "category": categories_hist["categories"].get(cat),
            "metrics": {
                spec["id"]: {
                    "value": [num(v, SENTIMENT_DECIMALS.get(spec["id"], 4)) for v in m[spec["id"]].reindex(hist.index)],
                    "score": [num(v, 0) for v in scores[spec["id"]].reindex(hist.index)],
                    **({"info": True} if spec.get("info") else {}),
                }
                for spec in METRICS
                if spec["category"] == cat and spec["id"] in m and spec["id"] in scores
            },
        }
        for cat, name in CATEGORY_FILES.items()
    }
    # El rendimiento de cada bono (en %), para leerlo junto a la curva de tipos en la página de liquidez
    if "us2y" in m and "us10y" in m:
        category_files["liquidity_scores.json"]["yields"] = {
            k: [num(v, 2) for v in m[col].reindex(hist.index)] for k, col in (("y2", "us2y"), ("y10", "us10y"))
        }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "latest.json").write_text(json.dumps(latest, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT_DIR / "history.json").write_text(json.dumps(history, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "categories.json").write_text(json.dumps(categories_hist, separators=(",", ":")), encoding="utf-8")
    for name, content in category_files.items():
        (OUT_DIR / name).write_text(json.dumps(content, separators=(",", ":")), encoding="utf-8")
    bands = metrics_mod.valuation_bands(cm, extra.get("sth_realized_price"), extra.get("lth_realized_price"))
    (OUT_DIR / "bands.json").write_text(json.dumps(bands, separators=(",", ":")), encoding="utf-8")
    # Si la fuente falló, se queda el de la última ejecución
    if all(k in extra for k in ("WALCL", "WTREGEN", "RRPONTSYD", *metrics_mod.GLOBAL_SERIES)):
        liquidity = metrics_mod.liquidity_json(extra, cm["PriceUSD"].dropna())
        (OUT_DIR / "liquidity.json").write_text(json.dumps(liquidity, separators=(",", ":")), encoding="utf-8")
    # Si Bitview falló, se queda el de la última ejecución
    cap = metrics_mod.capitulation_json(extra, m)
    if cap:
        (OUT_DIR / "capitulation.json").write_text(json.dumps(cap, separators=(",", ":")), encoding="utf-8")
    log.info("Score 1d (%s): %.1f  |  fuentes caídas: %s", latest["as_of"], score_1d.iloc[-1], missing or "ninguna")


if __name__ == "__main__":
    main()
