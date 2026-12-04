import { useEffect, useMemo, useState } from "react";
import { CATEGORY_KEY, CategoryScores } from "./components/CategoryScores";
import { RANGES } from "./components/RangeSelect";
import { CyclesChart, fmtMult } from "./components/CyclesChart";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { InfoTip } from "./components/InfoTip";
import { lang, locale, t } from "./i18n";
import { SEO_CYCLES } from "./i18n/seo";
import { fetchCandles } from "./lib/binance";
import { cycles as splitCycles, HALVINGS, LAST_HALVING, multAt, NEXT_HALVING } from "./lib/cycles";
import { getJson } from "./lib/data";
import { priceSeries } from "./lib/series";
import type { History } from "./types";

const HIDDEN_KEY = "isbtccheap:cycles-hidden";

const pct = (f: number) => t.percent((f * 100).toLocaleString(locale, { maximumFractionDigits: 0 }));
const usd = (p: number) => p.toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: p < 100 ? 2 : 0 });
const date = (ms: number) => new Date(ms).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

function loadHidden(): number[] {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
  } catch {
    return [];
  }
}

// Métricas de la categoría de ciclo del índice, en el orden de su tarjeta
const METRICS = ["halving_phase", "power_law", "wma200_ratio"] as const;
// Suavizables: las que siguen al precio y zigzaguean (recorrido en 30 días ~5 veces su cambio neto); la fase del halving
// es una curva del calendario y ya va lisa
const SMOOTH = [CATEGORY_KEY, "power_law", "wma200_ratio"];
const GENESIS = Date.parse("2009-01-03T00:00:00Z");
// 2 decimales en las lecturas, como en todas las gráficas; sin ellos en los ejes
const signedPct = (f: number, d = 2) =>
  t.percent(`${f > 0 ? "+" : f < 0 ? "−" : ""}${Math.abs(f * 100).toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d })}`);

/** Parte del ciclo de halving transcurrida un día (0-1): el valor real de la fase, que el pipeline guarda ya puntuada */
function halvingPhase(time: number) {
  const next = HALVINGS.findIndex((h) => h > time);
  if (next < 0) return null;
  const prev = next === 0 ? GENESIS : HALVINGS[next - 1];
  return (time - prev) / (HALVINGS[next] - prev);
}
const VALUE_AT = { halving_phase: halvingPhase };

/** Valor real de cada métrica */
function cycleValue(id: string, v: number, _time?: number, axis?: boolean) {
  const d = axis ? 0 : 2;
  if (id === "halving_phase") return t.percent((v * 100).toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d }));
  // Residuo en log10 frente a la tendencia; cociente frente a la media de 200 semanas
  return signedPct(id === "power_law" ? 10 ** v - 1 : v - 1, d);
}

export function CyclesApp() {
  const [history, setHistory] = useState<History | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [hidden, setHidden] = useState<number[]>(loadHidden);

  useEffect(() => {
    getJson("history.json").then(setHistory, () => setError(true));
    fetchCandles("1d", 1).then((c) => setLive(c.at(-1)?.close ?? null), () => {});
  }, []);

  const all = useMemo(() => (history ? splitCycles(priceSeries("1d", { history, live })) : []), [history, live]);
  const today = Math.floor((Date.now() - LAST_HALVING) / 86_400_000);
  const current = all.find((c) => c.current);
  const past = all.filter((c) => !c.current);

  const toggle = (year: number) => {
    const next = hidden.includes(year) ? hidden.filter((y) => y !== year) : [...hidden, year];
    // Siempre queda al menos un ciclo a la vista
    if (next.length >= all.length) return;
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      /* almacenamiento no disponible: no pasa nada */
    }
  };

  const tx = t.cycles;
  const seo = SEO_CYCLES[lang];

  return (
    <main className="container">
      <Header title={tx.title} rest={tx.rest} />

      {/* Primero, las métricas que puntúan para el score; después, el gráfico informativo */}
      <CategoryScores
        history={history}
        file="cycle_scores.json"
        // Sin 6 meses: el ciclo es de 4 años y en medio año apenas cambia
        ranges={RANGES}
        category="ciclo"
        metrics={METRICS}
        tx={t.cycles.scores}
        format={cycleValue}
        valueAt={VALUE_AT}
        storageKey="isbtccheap:cycle-scores-range"
        smooth={SMOOTH}
      />

      <section className="card chart vol">
        <header>
          <h2>
            {tx.card}
            <InfoTip label={tx.card} title={tx.card}>
              {tx.info.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </InfoTip>
          </h2>
          <div className="chart-controls">
            <div className="segmented small" role="group" aria-label={tx.toggleAria}>
              {all.map((c) => (
                <button key={c.year} aria-pressed={!hidden.includes(c.year)} className={hidden.includes(c.year) ? "" : "active"} onClick={() => toggle(c.year)}>
                  <span className={`legend cycle-${c.year}`}>{c.year}</span>
                </button>
              ))}
            </div>
          </div>
        </header>

        {current && past.length > 0 && (
          <p className="vol-stats">
            {tx.current(
              <strong className="num">{today}</strong>,
              <strong className="num">{pct(today / ((NEXT_HALVING - LAST_HALVING) / 86_400_000))}</strong>,
              <strong className="num">{fmtMult(current.mult.at(-1)!)}</strong>,
              new Intl.ListFormat(locale).format(
                past.flatMap((c) => {
                  const m = multAt(c, today);
                  return m === null ? [] : [`${fmtMult(m)} (${c.year})`];
                }),
              ),
            )}{" "}
            {current.peak.day < today &&
              tx.sincePeak(
                <strong className="num">{date(current.peak.time)}</strong>,
                current.peak.day,
                <strong className="num">{pct(1 - current.mult.at(-1)! / current.peak.mult)}</strong>,
              )}
          </p>
        )}
        {all.length ? (
          <CyclesChart cycles={all.filter((c) => !hidden.includes(c.year))} today={today} />
        ) : (
          <p className="muted chart-placeholder" role="status">{error ? t.charts.error : t.loading}</p>
        )}

        {all.length > 0 && (
          <div className="outlook-table-wrap">
            <table className="outlook-table cycles-table">
              <thead>
                <tr>
                  <th scope="col">{tx.cols.cycle}</th>
                  <th scope="col">{tx.cols.halvingPrice}</th>
                  <th scope="col">{tx.cols.peak}</th>
                  <th scope="col">{tx.cols.peakDay}</th>
                  <th scope="col">{tx.cols.peakMult}</th>
                  <th scope="col">{tx.cols.drawdown}</th>
                  <th scope="col">{tx.cols.atToday(today)}</th>
                </tr>
              </thead>
              <tbody>
                {all.map((c) => {
                  const m = multAt(c, today);
                  return (
                    <tr key={c.year}>
                      <th scope="row">
                        <span className={`legend cycle-${c.year}`}>{c.year}</span>
                      </th>
                      <td className="num">{usd(c.startPrice)}</td>
                      <td className="num">{date(c.peak.time)}</td>
                      <td className="num">{c.peak.day}</td>
                      <td className="num">{fmtMult(c.peak.mult)}</td>
                      <td className="num down">
                        {pct(c.drawdown)}
                        {c.current && "*"}
                      </td>
                      <td className="num">{m === null ? "—" : fmtMult(m)}</td>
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
