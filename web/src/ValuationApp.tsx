import { useEffect, useMemo, useState } from "react";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { CATEGORY_KEY, CategoryScores } from "./components/CategoryScores";
import { InfoTip } from "./components/InfoTip";
import { Rich } from "./components/Rich";
import { useRange, VALUATION_RANGES } from "./components/RangeSelect";
import { BandsMenu } from "./components/BandsMenu";
import { VAL_BANDS, type ValBand } from "./components/ValuationChart";
import { ValuationChart } from "./components/ValuationChart";
import { lang, locale, t } from "./i18n";
import { SEO_VALUATION } from "./i18n/seo";
import { fetchCandles } from "./lib/binance";
import { usd } from "./lib/chart";
import { getJson } from "./lib/data";
import type { History } from "./types";
import { useHashScroll } from "./lib/hashScroll";
import { valuationSeries, type BandsJson } from "./lib/valuation";

// Métricas de la categoría de valoración on-chain del índice, en el orden de su tarjeta
const METRICS = ["mvrv", "puell", "mayer"] as const;
// Suavizables: todas zigzaguean de un día a otro (recorrido en 30 días de 5 a 18 veces su cambio neto; el Puell, el que más)
const SMOOTH = [CATEGORY_KEY, ...METRICS];

// Margen (en múltiplo) para decir que el precio está "cerca" del suelo o del techo del corredor
const NEAR = 1.25;

const pct = (f: number) => `${f > 0 ? "+" : ""}${t.percent(Math.round(f * 100).toLocaleString(locale))}`;
const mult = (m: number) => `×${m.toLocaleString(locale, { maximumFractionDigits: 2 })}`;

function corridorZone(m: number, low: number, high: number) {
  const z = t.valuation.zones;
  return m < low ? z.below : m < low * NEAR ? z.nearLow : m > high ? z.above : m > high / NEAR ? z.nearHigh : m < 1 ? z.underTrend : z.overTrend;
}

const BANDS_KEY = "isbtccheap:valuation-bands";
// De partida, solo el precio realizado, la power law (con su corredor) y la banda de −1σ del MVRV
const DEFAULT_BANDS: ValBand[] = ["realized", "trend", "mvrvLow"];

export function ValuationApp() {
  const [bands, setBands] = useState<BandsJson | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const [error, setError] = useState(false);
  // Precio para la tarjeta de las métricas de valoración
  const [history, setHistory] = useState<History | null>(null);
  const range = useRange("isbtccheap:valuation-range", "all", VALUATION_RANGES);
  // Bandas a la vista (se guarda la elección; de partida, DEFAULT_BANDS)
  const [bandsOn, setBandsOn] = useState<Set<ValBand>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(BANDS_KEY) ?? "null");
      if (Array.isArray(v)) return new Set(v.filter((k): k is ValBand => (VAL_BANDS as readonly string[]).includes(k)));
    } catch {
      /* sin almacenamiento o valor roto: todas */
    }
    return new Set(DEFAULT_BANDS);
  });
  const toggleBand = (id: string) =>
    setBandsOn((prev) => {
      const next = new Set(prev);
      if (next.has(id as ValBand)) next.delete(id as ValBand);
      else next.add(id as ValBand);
      try {
        localStorage.setItem(BANDS_KEY, JSON.stringify([...next]));
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return next;
    });

  useEffect(() => {
    getJson("bands.json").then(setBands, () => setError(true));
    getJson("history.json").then(setHistory, () => {});
    fetchCandles("1d", 1).then((c) => setLive(c.at(-1)?.close ?? null), () => {});
  }, []);

  const full = useMemo(() => (bands ? valuationSeries(bands, live) : null), [bands, live]);
  // El enlace de la tarjeta de alertas (#bandas): lo de encima (las métricas) carga después y la mueve
  useHashScroll("bandas", !!full);

  const tx = t.valuation;
  const seo = SEO_VALUATION[lang];
  const now = full && {
    price: full.price.at(-1)!,
    realized: full.realized.at(-1)!,
    sth: full.sth.at(-1) ?? null,
    lth: full.lth.at(-1) ?? null,
    sthLow: full.sthLow.at(-1) ?? null,
    mvrvLow: full.mvrvLow.at(-1) ?? null,
    wma: full.wma200.at(-1)!,
    trend: full.trend.at(-1)!,
    low: full.low.at(-1)!,
    high: full.high.at(-1)!,
  };
  const levels =
    now &&
    (
      [
        ["realized", now.realized],
        ["sth", now.sth],
        ["sthLow", now.sthLow],
        ["lth", now.lth],
        ["mvrvLow", now.mvrvLow],
        ["wma", now.wma],
        ["trend", now.trend],
        ["low", now.low],
        ["high", now.high],
      ] as const
    ).filter((l): l is [typeof l[0], number] => l[1] !== null);

  return (
    <main className="container">
      <Header title={tx.title} rest={tx.rest} />

      {/* Primero, las métricas que puntúan para el score; después, el gráfico informativo */}
      <CategoryScores
        history={history}
        file="valuation_scores.json"
        category="valoracion"
        metrics={METRICS}
        tx={tx.scores}
        format={(_, v) => v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        storageKey="isbtccheap:valuation-scores-range"
        smooth={SMOOTH}
      />

      {/* id: el enlace del aviso de zona de suelo (MVRV −1σ) de la tarjeta de alertas lleva aquí (#bandas) */}
      <section className="card chart vol" id="bandas">
        <header>
          <h2>
            {tx.card}
            <InfoTip label={tx.card} title={tx.card}>
              {tx.info.map((p) => (
                <p key={p}>
                  <Rich text={p} />
                </p>
              ))}
            </InfoTip>
          </h2>
        </header>
        <div className="sent-controls">
          {range.control}
          {/* Qué bandas se ven: un desplegable con casillas, a la derecha */}
          <BandsMenu
            label={tx.bandsMenu}
            title={tx.bandsTitle}
            options={VAL_BANDS.map((k) => ({ id: k, label: tx.bandLabels[k], className: `val-${k}` }))}
            on={bandsOn}
            toggle={toggleBand}
          />
          {/* Los botones de zoom del gráfico (ValuationChart), en pantallas grandes */}
          <span id="val-zoom" className="sc-zoom-slot" />
        </div>

        {now && bands && (
          <p className="vol-stats">
            {tx.current(
              <strong className="num">{usd(now.price)}</strong>,
              <strong className="num">{pct(now.price / now.realized - 1)}</strong>,
              <strong className="num">{pct(now.price / now.wma - 1)}</strong>,
              <strong className="num">{mult(now.price / now.trend)}</strong>,
              corridorZone(now.price / now.trend, bands.power_law.low, bands.power_law.high),
            )}
          </p>
        )}
        {/* Toda la serie, desplazable; el periodo elegido es lo que se ve al empezar (y al volver a pulsarlo) */}
        {full && full.time.length > 1 ? <ValuationChart data={full} initialDays={range.days} resetKey={`${range.days}-${range.nonce}`} zoomSlot="val-zoom" shown={bandsOn} /> : <p className="muted chart-placeholder" role="status">{error ? t.charts.error : t.loading}</p>}

        {now && levels && (
          <div className="outlook-table-wrap">
            <table className="outlook-table val-table">
              <thead>
                <tr>
                  <th scope="col">{tx.cols.level}</th>
                  <th scope="col">{tx.cols.value}</th>
                  <th scope="col">{tx.cols.distance}</th>
                </tr>
              </thead>
              <tbody>
                {levels.map(([k, v]) => {
                  const d = now.price / v - 1;
                  return (
                    <tr key={k}>
                      <th scope="row">
                        <span className={`legend val-${k}`}>{tx.levels[k]}</span>
                      </th>
                      <td className="num">{usd(v)}</td>
                      <td className="num">{pct(d)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small vol-note">{tx.note}</p>
      </section>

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
