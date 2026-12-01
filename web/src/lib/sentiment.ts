import type { History, Timeframe } from "../types";
import { fetchCandles, fetchDerivativesSeries, fetchSpotFlow } from "./binance";
import { cachedJson } from "./cache";

/** Métricas diarias del índice (sentiment.json, del pipeline) */
export const DAILY_METRICS = ["fear_greed", "sth_sopr", "etf_flows"] as const;
/** Derivados del perpetuo de Binance: el histórico de Coinalyze (news/derivatives.json) y los últimos puntos de Binance */
export const DERIV_METRICS = ["open_interest", "long_pct", "taker_pct"] as const;
/**
 * Informativas: se muestran pero el índice no las usa (todavía). Los derivados de Binance (formaban el sentimiento de 1 h
 * y 4 h hasta el 11 nov 2026: sin histórico para comprobarlos) y las compras al contado (la parte del volumen al contado
 * que fueron compras a mercado, con todo su histórico desde 2017; en el backtest no anticipaban el precio) y la oferta en
 * pérdidas de los holders de corto plazo (Bitview: marca mejor que el Fear & Greed los techos y suelos, pero en el
 * backtest del índice anticipaba algo peor y es redundante con él).
 */
export const INFO_METRICS = [...DERIV_METRICS, "spot_buy_pct", "sth_loss_pct", "realized_loss_ratio", "sth_mvrv_adj"] as const;
/** Informativas que calcula el pipeline (sentiment.json, con "info"): la pérdida realizada y el MVRV de corto plazo, cada
 * una frente a su media de 90 días */
const PIPELINE_INFO = ["realized_loss_ratio", "sth_mvrv_adj"] as const;
type PipelineInfo = (typeof PIPELINE_INFO)[number];
export const SENTIMENT_METRICS = [...DAILY_METRICS, ...DERIV_METRICS, ...INFO_METRICS] as const;
export type DailyMetric = (typeof DAILY_METRICS)[number];
export type SentimentMetric = (typeof SENTIMENT_METRICS)[number];
/** Lo que se puede dibujar: la categoría (media de las métricas de la temporalidad) o una métrica */
export type SentimentKey = "sentimiento" | SentimentMetric;

export const SENTIMENT_TFS = ["1h", "4h", "1d"] as const;
export type SentimentTf = (typeof SENTIMENT_TFS)[number];

/** Las métricas que usa el índice en cada temporalidad (lib/score.ts): las diarias del pipeline en todas */
export const TF_METRICS: Record<SentimentTf, readonly SentimentMetric[]> = {
  "1h": DAILY_METRICS,
  "4h": DAILY_METRICS,
  "1d": DAILY_METRICS,
};

/** sentiment.json del pipeline: mismas fechas que history.json */
export interface SentimentJson {
  start: string;
  /** Puntuación de la categoría de sentimiento (0-100) */
  category: (number | null)[];
  /** Por métrica, su valor y su puntuación (0-100) cada día */
  metrics: Partial<Record<DailyMetric | PipelineInfo, { value: (number | null)[]; score: (number | null)[] }>>;
}

type Col = (number | null)[];

/** Precio y, en cada vela, el valor y la puntuación (0-100) de cada métrica y la de la categoría */
export interface SentimentSeries {
  time: number[];
  price: number[];
  values: Record<SentimentMetric, Col>;
  scores: Record<SentimentKey, Col>;
  /** Líneas de referencia que cambian con el tiempo, en la escala del valor (las bandas ±1σ del MVRV de corto plazo) */
  lines?: Col[];
}

const HOUR = 3_600_000;
const PERIOD: Record<SentimentTf, number> = { "1h": HOUR, "4h": 4 * HOUR, "1d": 24 * HOUR };
// Velas en 1 h y 4 h. En 4 h, las 1.000 que da Binance en una petición (unos 5,5 meses): las métricas diarias del índice
// llegan a todas; los derivados, a lo que guarda Coinalyze (en 1 h, unos 3 meses: más que las 500 velas)
const INTRADAY_CANDLES: Record<"1h" | "4h", number> = { "1h": 500, "4h": 1000 };

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
// Ratios como parte del total: 50 % = equilibrio entre largos y cortos, o entre compras y ventas a mercado
const share = (r: number) => (r / (1 + r)) * 100;
const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Para cada vela, el último punto de la serie hasta su cierre, si es de esa vela o de la anterior */
function alignTo(time: number[], period: number, pts: { time: number[]; value: Col }): Col {
  const out: Col = [];
  let j = -1;
  for (const t of time) {
    while (j + 1 < pts.time.length && pts.time[j + 1] < t + period) j++;
    out.push(j >= 0 && pts.time[j] >= t - period ? pts.value[j] : null);
  }
  return out;
}


/**
 * news/derivatives.json (build_liquidations.py, cada hora): el histórico de Coinalyze de las cuentas en largo, el interés
 * abierto y las compras a mercado (en %) del perpetuo BTCUSDT de Binance. Binance solo da 30 días: en 1D no llegaba a los
 * 50 puntos que pide la puntuación y la página salía sin datos
 */
interface CoinalyzeTf {
  start: number;
  step: number;
  long_pct: (number | null)[];
  open_interest: (number | null)[];
  buy_pct: (number | null)[];
}
const DERIV_URL = `${import.meta.env.BASE_URL}news/derivatives.json`;
// Ventana de la puntuación (informativa) en 1D: el último año; en 1 h y 4 h, toda la serie (unos 3 y 11 meses)
const DERIV_DAILY_WINDOW = 365;
type Pts = { time: number[]; value: number[] };

/** El histórico de Coinalyze y, detrás, los puntos de Binance posteriores (el archivo se actualiza cada hora) */
function merge(hist: CoinalyzeTf | null, key: keyof Omit<CoinalyzeTf, "start" | "step">, live: Pts): Pts {
  if (!hist) return live;
  const out: Pts = { time: [], value: [] };
  hist[key].forEach((v, i) => {
    if (v === null) return;
    out.time.push(hist.start + i * hist.step);
    out.value.push(v);
  });
  const last = out.time.at(-1) ?? -Infinity;
  live.time.forEach((t, i) => {
    if (t > last) {
      out.time.push(t);
      out.value.push(live.value[i]);
    }
  });
  return out;
}

async function derivativeColumns(tf: SentimentTf, time: number[]) {
  const [d, hist] = await Promise.all([
    fetchDerivativesSeries(tf as Timeframe).catch(() => null),
    fetch(DERIV_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Record<string, CoinalyzeTf> | null) => j?.[tf] ?? null)
      .catch(() => null),
  ]);
  if (!d && !hist) throw new Error("sin derivados");
  const empty: Pts = { time: [], value: [] };
  // Binance da cocientes (largos / cortos, compras / ventas): como parte del total, en %
  const pct = (p: { time: number[]; value: number[] } | undefined): Pts => (p ? { time: p.time, value: p.value.map(share) } : empty);
  const longs = merge(hist, "long_pct", pct(d?.longShort));
  const oi = merge(hist, "open_interest", d?.openInterest ?? empty);
  const buyShare = merge(hist, "buy_pct", pct(d?.takerRatio));
  // Como el índice cuando las usaba: compras a mercado, media de las 3 últimas velas (desde la tercera)
  const buys: Col = buyShare.value.map((_, i, xs) => (i < 2 ? null : (xs[i] + xs[i - 1] + xs[i - 2]) / 3));
  const window = tf === "1d" ? DERIV_DAILY_WINDOW : Infinity;
  const score = (xs: Col) => rollingPercentileWindow(xs, window);
  const col = (pts: { time: number[] }, v: Col) => alignTo(time, PERIOD[tf], { time: pts.time, value: v });
  return {
    values: { open_interest: col(oi, oi.value), long_pct: col(longs, longs.value), taker_pct: col(buyShare, buys) },
    scores: { open_interest: col(oi, score(oi.value)), long_pct: col(longs, score(longs.value)), taker_pct: col(buyShare, score(buys)) },
  };
}

/**
 * Serie de la temporalidad, con lo que usa el índice en ella: en 1D, el histórico diario desde 2011 con las métricas del
 * pipeline; en 1 h y 4 h, las velas de Binance que cubren los derivados. Si Binance no responde, los derivados quedan
 * sin datos (null).
 */
export async function loadSentiment(tf: SentimentTf, h: History, s: SentimentJson): Promise<SentimentSeries> {
  let time: number[];
  let price: number[];
  if (tf === "1d") {
    const n = h.dates[0] === s.start ? Math.min(h.dates.length, s.category.length) : h.dates.length;
    time = h.dates.slice(0, n).map((d) => Date.parse(`${d}T00:00:00Z`));
    price = h.price.slice(0, n);
  } else {
    const candles = await fetchCandles(tf, INTRADAY_CANDLES[tf]);
    time = candles.map((c) => c.time);
    price = candles.map((c) => c.close);
  }
  const none = (): Col => time.map(() => null);

  // Diarias: el dato del día de cada vela
  const idx = new Map(h.dates[0] === s.start ? h.dates.map((d, i) => [d, i] as const) : []);
  const at = time.map((t) => idx.get(dayKey(t)));
  const daily = (m: DailyMetric | PipelineInfo, k: "value" | "score") => at.map((i) => (i === undefined ? null : (s.metrics[m]?.[k][i] ?? null)));

  const [derivs, spot, sthLoss] = await Promise.all([
    derivativeColumns(tf, time).catch(() => null),
    spotColumns(tf, time).catch(() => null),
    sthLossColumns(time).catch(() => null),
  ]);

  const values = {
    ...(Object.fromEntries(DAILY_METRICS.map((m) => [m, daily(m, "value")])) as Record<DailyMetric, Col>),
    open_interest: derivs?.values.open_interest ?? none(),
    long_pct: derivs?.values.long_pct ?? none(),
    taker_pct: derivs?.values.taker_pct ?? none(),
    spot_buy_pct: spot?.value ?? none(),
    sth_loss_pct: sthLoss?.value ?? none(),
    realized_loss_ratio: daily("realized_loss_ratio", "value"),
    sth_mvrv_adj: daily("sth_mvrv_adj", "value"),
  };
  const metricScores = {
    ...(Object.fromEntries(DAILY_METRICS.map((m) => [m, daily(m, "score")])) as Record<DailyMetric, Col>),
    open_interest: derivs?.scores.open_interest ?? none(),
    long_pct: derivs?.scores.long_pct ?? none(),
    taker_pct: derivs?.scores.taker_pct ?? none(),
    spot_buy_pct: spot?.score ?? none(),
    sth_loss_pct: sthLoss?.score ?? none(),
    realized_loss_ratio: daily("realized_loss_ratio", "score"),
    sth_mvrv_adj: daily("sth_mvrv_adj", "score"),
  };
  // La categoría: la media de las métricas de la temporalidad que tengan dato, como en el índice
  const used = TF_METRICS[tf];
  const sentimiento = time.map((_, i) => mean(used.map((m) => metricScores[m][i])));
  return { time, price, values, scores: { sentimiento, ...metricScores } };
}

function sliceFrom(s: SentimentSeries, i: number): SentimentSeries {
  const cut = <K extends string>(r: Record<K, Col>) => Object.fromEntries(Object.entries<Col>(r).map(([k, v]) => [k, v.slice(i)])) as Record<K, Col>;
  return { time: s.time.slice(i), price: s.price.slice(i), values: cut(s.values), scores: cut(s.scores), lines: s.lines?.map((l) => l.slice(i)) };
}

// Compras al contado: media de 3 velas, como las compras a mercado de los futuros; en 1D, percentil frente a los 4 años
// anteriores (como las diarias del pipeline) y en 1 h y 4 h frente a lo descargado (como los derivados)
const SPOT_SMOOTH = 3;
const SPOT_DAILY_WINDOW = 1461;
const SPOT_DAILY_CANDLES = 4000; // todo el histórico (agosto de 2017)

/** Percentil de cada punto frente a los `window` anteriores (él incluido), con un mínimo de 50, como percentileOfLast */
function rollingPercentileWindow(xs: Col, window: number): Col {
  return xs.map((x, i) => {
    if (x === null) return null;
    const w = xs.slice(Math.max(0, i - window + 1), i + 1).filter((v): v is number => v !== null);
    return w.length < 50 ? null : (w.filter((v) => v <= x).length / w.length) * 100;
  });
}

// Oferta en pérdidas de los holders de corto plazo (Bitview, sin clave y con CORS): % de su oferta en pérdidas,
// puntuado como lo haría el pipeline (percentil frente a los 4 años anteriores, invertido: muchas pérdidas = miedo =
// barato)
const BITVIEW = "https://bitview.space/api/series/{s}/day1?start=0";
const BITVIEW_START = Date.UTC(2009, 0, 1);

async function bitview(series: string): Promise<Map<string, number>> {
  const d = await cachedJson<{ start: number; data: (number | null)[] }>(BITVIEW.replace("{s}", series), 15_000, `Bitview ${series}`);
  const out = new Map<string, number>();
  // El último día de Bitview está aún en curso: no se usa
  d.data.slice(0, -1).forEach((v, i) => {
    if (v && v > 0) out.set(dayKey(BITVIEW_START + (d.start + i) * 86_400_000), v);
  });
  return out;
}

async function sthLossColumns(time: number[]) {
  const [loss, profit] = await Promise.all([bitview("sth_supply_in_loss"), bitview("sth_supply_in_profit")]);
  const days = [...loss.keys()].filter((d) => profit.has(d)).sort();
  const share: Col = days.map((d) => (loss.get(d)! / (loss.get(d)! + profit.get(d)!)) * 100);
  const pct = rollingPercentileWindow(share, SPOT_DAILY_WINDOW);
  const at = new Map(days.map((d, i) => [d, i]));
  const pick = (c: Col) => time.map((t) => c[at.get(dayKey(t)) ?? -1] ?? null);
  return { value: pick(share), score: pick(pct.map((p) => (p === null ? null : 100 - p))) };
}

async function spotColumns(tf: SentimentTf, time: number[]) {
  const f = await fetchSpotFlow(tf as Timeframe, tf === "1d" ? SPOT_DAILY_CANDLES : INTRADAY_CANDLES[tf]);
  const share: Col = f.time.map((_, i) => {
    if (i < SPOT_SMOOTH - 1) return null;
    let buy = 0;
    let vol = 0;
    for (let j = i - SPOT_SMOOTH + 1; j <= i; j++) {
      buy += f.takerBuy[j];
      vol += f.volume[j];
    }
    return vol ? (buy / vol) * 100 : null;
  });
  const score = tf === "1d" ? rollingPercentileWindow(share, SPOT_DAILY_WINDOW) : rollingPercentileWindow(share, share.length);
  const at = new Map(f.time.map((t, i) => [t, i]));
  return { value: time.map((t) => share[at.get(t) ?? -1] ?? null), score: time.map((t) => score[at.get(t) ?? -1] ?? null) };
}

/** Desde la primera puntuación de lo elegido: el Fear & Greed empieza en 2018, los ETF en 2024… */
export function fromFirstScore(s: SentimentSeries, k: SentimentKey): SentimentSeries {
  return sliceFrom(s, Math.max(0, s.scores[k].findIndex((v) => v !== null)));
}

/** Las últimas velas que caben en `days` días */
export function lastDaysOf(s: SentimentSeries, days: number): SentimentSeries {
  if (!Number.isFinite(days) || !s.time.length) return s;
  const from = s.time.at(-1)! - days * 86_400_000;
  return sliceFrom(s, Math.max(0, s.time.findIndex((x) => x >= from)));
}

/** Las últimas `n` velas */
export function lastCandles(s: SentimentSeries, n: number): SentimentSeries {
  return s.time.length > n ? sliceFrom(s, s.time.length - n) : s;
}

/** Índice de la última vela con hora igual o anterior a `ms` antes de la última (-1 si no la hay) */
export function indexAgo(s: SentimentSeries, ms: number): number {
  const target = s.time.at(-1)! - ms;
  for (let i = s.time.length - 1; i >= 0; i--) if (s.time[i] <= target) return i;
  return -1;
}
