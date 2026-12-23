import { useEffect, useState } from "react";
import { AnalysisChart } from "./components/AnalysisChart";
import { LAYERS, LayersMenu, useHiddenLayers } from "./components/LayersMenu";
import { TrendChart } from "./components/TrendChart";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { InfoTip } from "./components/InfoTip";
import { ScenariosCard } from "./components/ScenariosCard";
import { AnalysisHistory } from "./components/AnalysisHistory";
import { lang, locale, t } from "./i18n";
import { SEO_ANALYSIS } from "./i18n/seo";
import { ANALYSIS_URL, type Analysis, type ChartTf, TREND_URL, type Trend, type TrendTf } from "./lib/analysis";
import { madridToLocal, nextMadridSlot, type LocalTime } from "./lib/localTime";
import { fetchCandles } from "./lib/binance";
import { usd } from "./lib/chart";
import type { Candle } from "./types";
import { modelName } from "./lib/models";
import { keepUnits } from "./lib/text";

const H4 = 4 * 3_600_000;
const DAY = 86_400_000;

type FrozenTf = ChartTf | TrendTf;
const TF_MS: Record<FrozenTf, number> = { "1h": 3_600_000, "4h": H4, "1d": DAY };

/**
 * Velas tal como estaban al hacerse el análisis (o la revisión de la tendencia): hasta esa hora, y la última (a medias
 * entonces) rehecha desde su apertura con las de 1 minuto (la diaria, con las de 1 h), sin lo que pasó después. Así el
 * gráfico no cambia hasta el siguiente.
 */
async function candlesAt(tf: FrozenTf, at: number, limit = 120): Promise<Candle[]> {
  const candles = await fetchCandles(tf, limit, at);
  const last = candles.at(-1);
  if (!last || at >= last.time + TF_MS[tf]) return candles;
  const minutes = tf === "1d" ? await fetchCandles("1h", 24, at) : await fetchCandles("1m", tf === "1h" ? 60 : 240, at);
  const inside = minutes.filter((m) => m.time >= last.time);
  if (!inside.length) return candles;
  const partial = {
    time: last.time,
    open: last.open,
    high: Math.max(...inside.map((m) => m.high)),
    low: Math.min(...inside.map((m) => m.low)),
    close: inside.at(-1)!.close,
  };
  return [...candles.slice(0, -1), partial];
}

/** Las velas desde el análisis (o la revisión), hasta ahora: la de su momento, ya completa (o en curso), y las
 * siguientes, hasta `limit`. Lo que ha hecho el precio desde entonces */
async function candlesSince(frozen: Candle[], tf: FrozenTf, limit: number): Promise<Candle[]> {
  const last = frozen.at(-1)?.time ?? Infinity;
  return (await fetchCandles(tf, limit)).filter((c) => c.time >= last);
}

/** Del análisis: hasta 100 velas de 1 h y 30 de 4 h (unos 4-5 días, más que el escenario más largo) */
async function candlesAfter(frozen: Record<ChartTf, Candle[]>): Promise<Record<ChartTf, Candle[]>> {
  const [h1, h4] = await Promise.all([candlesSince(frozen["1h"], "1h", 100), candlesSince(frozen["4h"], "4h", 30)]);
  return { "1h": h1, "4h": h4 };
}

/** De la tendencia de fondo: unos 6 meses en diario y 20 días en 4 h hasta la revisión, y lo que vino después (hasta
 * 4 semanas en diario y la semana hasta la siguiente revisión en 4 h, con margen) */
async function trendCandles(at: number) {
  const [d1, h4] = await Promise.all([candlesAt("1d", at, 180), candlesAt("4h", at, 120)]);
  return { frozen: { "1d": d1, "4h": h4 }, after: () => Promise.all([candlesSince(d1, "1d", 40), candlesSince(h4, "4h", 60)]) };
}

const signedPct = (v: number) =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${t.percent(Math.abs(v).toLocaleString(locale, { maximumFractionDigits: 1 }))}`;

// Horarios de los análisis (news/build_analysis.py, cron del droplet), en hora de Madrid: en la del visitante
const localAt = (madridHour: number) => (({ time, shift }: LocalTime) => time + t.dayShift(shift))(madridToLocal(madridHour));
const schedule = (p: string) => p.replace("{daily}", localAt(12)).replace("{sunday}", localAt(18)).replace("{weekly}", localAt(8));

export function AnalysisApp() {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  // La tendencia de fondo, aparte: se revisa cada lunes (sin ella, la del análisis, en los anteriores)
  const [trend, setTrend] = useState<Trend | null>(null);
  // Sus velas, las de la revisión, y las de después (transparentes), en diario o en 4 h
  const [trendFrozen, setTrendFrozen] = useState<Record<TrendTf, Candle[]> | null>(null);
  const [trendAfter, setTrendAfter] = useState<Record<TrendTf, Candle[]> | null>(null);
  const [trendTf, setTrendTf] = useState<TrendTf>("1d");
  const [missing, setMissing] = useState(false);
  const [candles, setCandles] = useState<Record<ChartTf, Candle[]> | null>(null);
  // Las de después del análisis, aparte: se dibujan transparentes (sin ellas, si no llegan, el gráfico queda como antes)
  const [after, setAfter] = useState<Record<ChartTf, Candle[]> | null>(null);
  // 4 h: las próximas horas y días, con los escenarios · 1D: unos 6 meses, para ver qué niveles se han superado o perdido
  const [chartTf, setChartTf] = useState<ChartTf>("4h");
  // Capas del gráfico que se pueden ocultar (líneas de tendencia, liquidez y Fibonacci), en el desplegable junto a la
  // temporalidad; solo las que hay en el gráfico (las líneas de tendencia, en las dos temporalidades)
  const layers = useHiddenLayers();
  const [candleError, setCandleError] = useState(false);

  // El análisis se lee al cargar (cambia una vez al día) y las velas, las de su momento: no se refrescan. Las posteriores,
  // al cargar la página
  useEffect(() => {
    fetch(ANALYSIS_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((a: Analysis) => {
        setAnalysis(a);
        const at = Date.parse(a.generated_at);
        Promise.all([candlesAt("1h", at), candlesAt("4h", at)])
          .then(([h1, h4]) => ({ "1h": h1, "4h": h4 }))
          .then((frozen) => {
            setCandles(frozen);
            candlesAfter(frozen).then(setAfter, () => {});
          }, () => setCandleError(true));
      }, () => setMissing(true));
    fetch(TREND_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((tr: Trend) => {
        setTrend(tr);
        trendCandles(Date.parse(tr.generated_at)).then(({ frozen, after }) => {
          setTrendFrozen(frozen);
          after().then(([d1, h4]) => setTrendAfter({ "1d": d1, "4h": h4 }), () => {});
        }, () => {});
      }, () => {});
  }, []);

  const tx = t.analysis;
  const seo = SEO_ANALYSIS[lang];
  const text = analysis?.[lang];
  // Distancias a las zonas desde el precio del análisis, el mismo que cierra el gráfico
  const price = analysis?.price ?? null;

  return (
    <main className="container">
      <Header title={tx.title} rest={tx.rest} />

      <section className="card chart">
        <header>
          <h2>
            {tx.card}
            <InfoTip label={tx.card} title={tx.card}>
              {tx.info.map((p) => (
                <p key={p}>{schedule(p)}</p>
              ))}
            </InfoTip>
          </h2>
          {analysis && (
            <span className={`an-bias ${analysis.bias}`}>
              {tx.bias[analysis.bias]} · {tx.confidence[analysis.confidence - 1]}
            </span>
          )}
        </header>

        {analysis && (
          <p className="muted small an-updated">
            {tx.updated(new Date(analysis.generated_at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }), usd(analysis.price))}
            {analysis.trigger && analysis.trigger !== "scheduled" && ` ${tx.early[analysis.trigger]}`}{" "}
            {/* El calendario de news/build_analysis.py: lunes, miércoles y viernes a las 12:00 de Madrid */}
            {(() => {
              // Con el calendario nuevo (sin outlook_days), el escenario vence en su plazo: si ya pasó, no salió el siguiente
              const end = Date.parse(analysis.generated_at) + analysis.outlook.horizon_hours * 3_600_000;
              return !analysis.outlook_days && Date.now() > end + 3_600_000
                ? `${tx.expired(new Date(end).toLocaleString(locale, { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))} `
                : "";
            })()}
            {tx.nextScheduled(
              new Date(nextMadridSlot([1, 3, 5], 12)).toLocaleString(locale, { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
            )}
          </p>
        )}

        {analysis && candles ? (
          <>
            <div className="an-controls">
              <div className="segmented small" role="radiogroup" aria-label={t.timeframeAria}>
                {(["1h", "4h"] as const).map((v) => (
                  <button key={v} role="radio" aria-checked={chartTf === v} className={chartTf === v ? "active" : ""} onClick={() => setChartTf(v)}>
                    {t.timeframes[v].short}
                  </button>
                ))}
              </div>
              <LayersMenu
                available={LAYERS.filter((l) =>
                  l === "trendlines" ? true : l === "liquidity" ? !!analysis.liquidity?.pools[chartTf]?.length : !!analysis.fibonacci?.length,
                )}
                hidden={layers.hidden}
                toggle={layers.toggle}
              />
            </div>
            <AnalysisChart analysis={analysis} candles={candles[chartTf]} after={after?.[chartTf]} tf={chartTf} hidden={layers.hidden} />
          </>
        ) : (
          <p className="muted chart-placeholder" role="status">{missing ? tx.unavailable : candleError ? t.charts.error : t.loading}</p>
        )}

        {analysis && (
          <ul className="an-scenarios">
            {/* Primero el de 1-2 días: es el que acierta por encima del azar (71 % frente a 48 %; el de horas, 55 % frente
                a 53 %: eval_analysis, 74 análisis hasta el 27 nov 2026) */}
            {analysis.outlook_days && (
              <li className={`an-scenario primary ${analysis.outlook_days.direction}`}>
                <strong>{tx.days}</strong>
                <span>
                  {tx.move(analysis.outlook_days.direction, usd(analysis.outlook_days.target))}
                  {analysis.outlook_days.invalidation !== null && ` ${tx.invalidatedAt(usd(analysis.outlook_days.invalidation))}`}
                </span>
              </li>
            )}
            <li className={`an-scenario ${analysis.outlook_days ? "" : "primary "}${analysis.outlook.direction}`}>
              <strong>{tx.mostLikely(analysis.outlook.horizon_hours, !analysis.outlook_days)}</strong>
              <span>
                {analysis.outlook.range
                  ? tx.rangeMove(usd(analysis.outlook.range[0]), usd(analysis.outlook.range[1]))
                  : tx.move(analysis.outlook.direction, usd(analysis.outlook.target))}
                {analysis.outlook.invalidation !== null && ` ${tx.invalidatedAt(usd(analysis.outlook.invalidation))}`}
              </span>
            </li>
            <li className={`an-scenario ${analysis.alternative.direction}`}>
              <strong>{tx.alternative(analysis.outlook.horizon_hours)}</strong>
              <span>{tx.move(analysis.alternative.direction, usd(analysis.alternative.target))}</span>
            </li>
          </ul>
        )}
      </section>

      {analysis && text && (
        <section className="card an-text">
          <h2>{keepUnits(text.headline)}</h2>
          <p>{keepUnits(text.summary)}</p>
          {/* La tendencia de fondo va en su tarjeta; en los análisis anteriores a ella, aquí */}
          {!trend && text.trend && (
            <p className="an-outlook">
              <strong>{tx.trend}</strong> {keepUnits(text.trend)}
            </p>
          )}
          {text.outlook_days && (
            <p className="an-outlook">
              <strong>{tx.nextDays}</strong> {keepUnits(text.outlook_days)}
            </p>
          )}
          <p className="an-outlook">
            <strong>{analysis.outlook_days ? tx.nextHours : tx.untilNext}</strong> {keepUnits(text.outlook)}
          </p>
          {!!text.points?.length && (
            <>
              <h3>{tx.points}</h3>
              <ul className="an-points">
                {text.points.map((s) => (
                  <li key={s}>{keepUnits(s)}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {analysis && (
        <section className="card">
          <h2>{tx.levelsTitle}</h2>
          <div className="outlook-table-wrap">
            <table className="outlook-table an-table">
              <thead>
                <tr>
                  <th scope="col">{tx.cols.zone}</th>
                  <th scope="col">{tx.cols.range}</th>
                  <th scope="col">{tx.cols.distance}</th>
                </tr>
              </thead>
              <tbody>
                {[...analysis.levels]
                  .sort((p, q) => q.mid - p.mid)
                  .map((l) => (
                    <tr key={l.id}>
                      <th scope="row">
                        <span className={`an-id ${l.kind}`}>{l.id}</span>
                      </th>
                      <td className="num">
                        {usd(l.low)} – {usd(l.high)}
                      </td>
                      <td className="num">{price ? signedPct((l.mid / price - 1) * 100) : "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="muted small vol-note">{tx.note(modelName(analysis.model))}</p>
        </section>
      )}

      {trend && (
        <section className="card an-trend">
          <header>
            <h2>{tx.trendTitle}</h2>
            <span className={`an-bias ${trend.direction === "lateral" ? "neutral" : trend.direction}`}>
              {tx.trendDirection[trend.direction]} · {tx.confidence[trend.confidence - 1]}
            </span>
          </header>
          <p className="muted small an-updated">
            {tx.trendReviewed(
              // En la hora del visitante, como el resto de horas de la web
              new Date(trend.generated_at).toLocaleString(locale, {
                weekday: "long",
                day: "numeric",
                month: "long",
                hour: "2-digit",
                minute: "2-digit",
              }),
              trend.review.reason === "close_above" || trend.review.reason === "close_below"
                ? tx.trendEarly(trend.review.reason === "close_above", usd(trend.review.level ?? 0))
                : trend.review.reason === "target_reached"
                ? tx.trendTargetReached(usd(trend.review.level ?? 0))
                : null,
              localAt(8),
            )}
          </p>
          {trendFrozen && trendFrozen[trendTf].length > 1 && (
            <>
              <div className="segmented small an-tf" role="radiogroup" aria-label={t.timeframeAria}>
                {(["4h", "1d"] as const).map((v) => (
                  <button key={v} role="radio" aria-checked={trendTf === v} className={trendTf === v ? "active" : ""} onClick={() => setTrendTf(v)}>
                    {t.timeframes[v].short}
                  </button>
                ))}
              </div>
              <TrendChart trend={trend} candles={trendFrozen[trendTf]} after={trendAfter?.[trendTf]} tf={trendTf} />
            </>
          )}
          {trend.outlook && trend.alternative && (
            <ul className="an-scenarios">
              <li className={`an-scenario primary ${trend.outlook.direction}`}>
                <strong>{tx.trendMostLikely}</strong>
                <span>{tx.move(trend.outlook.direction, usd(trend.outlook.target))}</span>
                {/* Hasta cuándo vale y, si la revisión lo mantuvo, desde cuándo */}
                {trend.outlook.ends && (
                  <span className="muted small">
                    {tx.trendEnds(
                      new Date(trend.outlook.ends).toLocaleDateString(locale, { day: "2-digit", month: "2-digit" }),
                      trend.outlook_kept && trend.outlook.since
                        ? new Date(trend.outlook.since).toLocaleDateString(locale, { day: "2-digit", month: "2-digit" })
                        : null,
                    )}
                  </span>
                )}
              </li>
              <li className={`an-scenario ${trend.alternative.direction}`}>
                <strong>{tx.trendAlternative}</strong>
                <span>{tx.move(trend.alternative.direction, usd(trend.alternative.target))}</span>
              </li>
            </ul>
          )}
          {/* Como en el análisis diario: el gráfico y los escenarios y, después, los textos: la situación y su porqué (en las
              revisiones anteriores, su único texto), lo más probable y las claves */}
          <p className="an-trend-summary">{keepUnits(trend[lang].summary ?? trend[lang].trend ?? "")}</p>
          {trend[lang].outlook && (
            <p className="an-outlook">
              <strong>{tx.trendMostLikely}:</strong> {keepUnits(trend[lang].outlook!)}
            </p>
          )}
          {!!trend[lang].points?.length && (
            <>
              <h3>{tx.points}</h3>
              <ul className="an-points">
                {trend[lang].points!.map((s) => (
                  <li key={s}>{keepUnits(s)}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {/* Cada análisis publicado, de corto plazo y semanal, con el resultado de sus escenarios (analysis_history.json) */}
      <AnalysisHistory />

      {/* Escenarios hasta fin de año (scenarios.json): a más largo plazo, como la tendencia de fondo */}
      <ScenariosCard />

      <section className="card faq">
        <h2>{seo.sections[0].h}</h2>
        {seo.sections.map((s, i) => (
          <div key={s.h}>
            {i > 0 && <h3>{s.h}</h3>}
            <p className="muted">{s.p}</p>
          </div>
        ))}
      </section>

      <Footer />
    </main>
  );
}
