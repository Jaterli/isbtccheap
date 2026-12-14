import { Fragment, useEffect, useState } from "react";
import { lang, locale, t } from "../i18n";
import { usd } from "../lib/chart";
import { keepUnits } from "../lib/text";
import { InfoTip } from "./InfoTip";

/** analysis_history.json de news/build_history.py: cada análisis diario y semanal con el resultado de sus escenarios */
type Direction = "alcista" | "bajista" | "lateral";
type Result = "acierta" | "falla" | "dudoso" | "sin resolver" | "pendiente";

interface Move {
  direction: Direction;
  target: number;
  invalidation?: number | null;
  range?: [number, number];
  result: Result;
  /** Vela de 1 h en que se resolvió (ISO, UTC) */
  at: string | null;
  /** Acierto de un precio al azar con esas distancias */
  chance: number | null;
}

interface Summary {
  hit: number;
  miss: number;
  doubtful: number;
  unresolved: number;
  pending: number;
  chance: number | null;
}

interface DailyItem {
  at: string;
  price: number;
  bias: Direction | null;
  /** Adelantado porque el precio tocó el objetivo o la invalidación del anterior (desde el 13 dic 2026) */
  trigger?: "scheduled" | "target" | "invalidation";
  hours: Move & { hours: number };
  days?: Move & { hours: number };
  alternative: { direction: Direction; target: number; result: Result | null };
  text?: Partial<Record<"es" | "en", { headline?: string; summary?: string }>>;
}

interface WeeklyItem {
  at: string;
  price: number;
  direction: Direction;
  review_above: number;
  review_below: number;
  outlook: Move & { days: number };
  alternative: { direction: Direction; target: number; result: Result | null };
  text?: Partial<Record<"es" | "en", { summary?: string }>>;
}

interface History {
  generated_at: string;
  daily: { summary: { main?: Summary; hours: Summary; days: Summary }; items: DailyItem[] };
  weekly: { summary: { outlook: Summary }; items: WeeklyItem[] };
}

const HISTORY_URL = `${import.meta.env.BASE_URL}news/analysis_history.json`;
// Por debajo de estos resueltos, el porcentaje dice poco: se avisa
const FEW = 20;
const PAGE = 15;

const RESULT_CLASS: Record<Result, string> = {
  acierta: "hit",
  falla: "miss",
  dudoso: "doubtful",
  "sin resolver": "unresolved",
  pendiente: "pending",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function ResultTag({ m }: { m: { result: Result | null; at?: string | null } }) {
  const tx = t.analysis.history;
  if (!m.result) return <span className="muted">—</span>;
  return (
    <span className={`an-res ${RESULT_CLASS[m.result]}`} title={m.at ? tx.resolvedAt(when(m.at)) : undefined}>
      {tx.results[m.result]}
    </span>
  );
}

/** El alternativo solo se mira por si toca su objetivo en el plazo */
function AltTag({ result }: { result: Result | null }) {
  const tx = t.analysis.history;
  if (result === "acierta") return <span className="an-res touched">{tx.touched}</span>;
  if (result === "pendiente") return <span className="an-res pending">{tx.results.pendiente}</span>;
  return <span className="muted">{tx.notTouched}</span>;
}

function SummaryLine({ name, s }: { name: string; s: Summary }) {
  const tx = t.analysis.history;
  const resolved = s.hit + s.miss;
  return (
    <div className="an-hist-sum">
      <span className="an-hist-sum-name">{name}</span>
      <strong className="num">
        {resolved ? tx.rate(s.hit, resolved, t.percent(String(Math.round((s.hit / resolved) * 100)))) : tx.noneResolved}
      </strong>
      {s.chance !== null && resolved > 0 && <span className="muted num">{tx.chance(t.percent(String(Math.round(s.chance * 100))))}</span>}
      <span className="muted num">{tx.rest(s.unresolved, s.doubtful, s.pending)}</span>
      {resolved > 0 && resolved < FEW && <span className="an-hist-few">{tx.few}</span>}
    </div>
  );
}

const total = (s: Summary) => s.hit + s.miss + s.doubtful + s.unresolved + s.pending;

function moveText(m: Move) {
  const tx = t.analysis.history;
  if (m.range) return tx.rangeMove(usd(m.range[0]), usd(m.range[1]));
  return `${t.analysis.trendDirection[m.direction]} → ${usd(m.target)}${m.invalidation ? ` · ${tx.inval} ${usd(m.invalidation)}` : ""}`;
}

/** Histórico de los análisis con sus aciertos: diario y semanal, cada uno con su resumen y la lista */
export function AnalysisHistory() {
  const [data, setData] = useState<History | null>(null);
  const [kind, setKind] = useState<"daily" | "weekly">("daily");
  const [shown, setShown] = useState(PAGE);
  // Los textos desplegados (por fecha del análisis): ocupan una fila entera bajo el suyo
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (at: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(at)) next.delete(at);
      else next.add(at);
      return next;
    });
  // El botón para desplegar el texto, salvo en el primero: es el análisis publicado, con su texto arriba en la página
  const textButton = (at: string, i: number, has: boolean) =>
    has && i > 0 ? (
      <button type="button" className="an-hist-text-btn" aria-expanded={open.has(at)} onClick={() => toggle(at)}>
        {open.has(at) ? tx.hideText : tx.showText}
      </button>
    ) : null;
  const tx = t.analysis.history;

  useEffect(() => {
    fetch(HISTORY_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setData, () => {});
  }, []);

  if (!data) return null;
  const items = kind === "daily" ? data.daily.items : data.weekly.items;

  return (
    <section className="card an-history" id="historico">
      <header className="an-hist-head">
        <h2>
          {tx.title}
          <InfoTip label={tx.infoLabel} title={tx.title}>
            <p>{tx.info1}</p>
            <p>{tx.info2}</p>
            <p>{tx.info3}</p>
          </InfoTip>
        </h2>
        <div className="segmented small" role="radiogroup" aria-label={tx.kindAria}>
          {(["daily", "weekly"] as const).map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={kind === k}
              className={kind === k ? "active" : ""}
              onClick={() => {
                setKind(k);
                setShown(PAGE);
              }}
            >
              {tx.kinds[k]}
            </button>
          ))}
        </div>
      </header>

      {kind === "daily" ? (
        <>
          {/* Desde el 13 dic 2026, un escenario hasta el próximo análisis; los de antes, aparte */}
          {data.daily.summary.main && <SummaryLine name={tx.main} s={data.daily.summary.main} />}
          {total(data.daily.summary.hours) > 0 && <SummaryLine name={tx.hours} s={data.daily.summary.hours} />}
          {total(data.daily.summary.days) > 0 && <SummaryLine name={tx.days} s={data.daily.summary.days} />}
        </>
      ) : (
        <SummaryLine name={tx.weeks} s={data.weekly.summary.outlook} />
      )}

      <div className="outlook-table-wrap">
        <table className="outlook-table an-table an-hist-table">
          <thead>
            <tr>
              <th scope="col">{tx.cols.date}</th>
              <th scope="col">{tx.cols.price}</th>
              {kind === "daily" ? (
                <>
                  <th scope="col">{tx.cols.main}</th>
                  <th scope="col">{tx.cols.days}</th>
                </>
              ) : (
                <>
                  <th scope="col">{tx.weeks}</th>
                  <th scope="col">{tx.cols.review}</th>
                </>
              )}
              <th scope="col">{tx.cols.alternative}</th>
            </tr>
          </thead>
          <tbody>
            {kind === "daily"
              ? data.daily.items.slice(0, shown).map((it, i) => {
                  const text = it.text?.[lang];
                  return (
                    <Fragment key={it.at}>
                    <tr>
                      <td className="num">
                        {when(it.at)}
                        {it.trigger && it.trigger !== "scheduled" && (
                          <span className="an-hist-early" title={t.analysis.early[it.trigger]}>
                            {" "}
                            {tx.early}
                          </span>
                        )}
                        {textButton(it.at, i, !!text?.headline)}
                      </td>
                      <td className="num">{usd(it.price)}</td>
                      <td className="num">
                        <span className="an-hist-move">{moveText(it.hours)}</span> <ResultTag m={it.hours} />
                        <span className="muted an-hist-window"> {tx.window(it.hours.hours)}</span>
                      </td>
                      <td className="num">
                        {it.days ? (
                          <>
                            <span className="an-hist-move">{moveText(it.days)}</span> <ResultTag m={it.days} />
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="num">
                        <span className="an-hist-move">{`${t.analysis.trendDirection[it.alternative.direction]} → ${usd(it.alternative.target)}`}</span>{" "}
                        <AltTag result={it.alternative.result} />
                      </td>
                    </tr>
                    {open.has(it.at) && text?.headline && (
                      <tr className="an-hist-text-row">
                        <td colSpan={5}>
                          <p>
                            <strong>{keepUnits(text.headline)}</strong>
                          </p>
                          {text.summary && <p>{keepUnits(text.summary)}</p>}
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })
              : data.weekly.items.slice(0, shown).map((it, i) => {
                  const text = it.text?.[lang];
                  return (
                    <Fragment key={it.at}>
                    <tr>
                      <td className="num">
                        {when(it.at)}
                        {textButton(it.at, i, !!text?.summary)}
                      </td>
                      <td className="num">{usd(it.price)}</td>
                      <td className="num">
                        <span className="an-hist-move">{moveText(it.outlook)}</span> <ResultTag m={it.outlook} />
                      </td>
                      <td className="num">{`${usd(it.review_below)} – ${usd(it.review_above)}`}</td>
                      <td className="num">
                        <span className="an-hist-move">{`${t.analysis.trendDirection[it.alternative.direction]} → ${usd(it.alternative.target)}`}</span>{" "}
                        <AltTag result={it.alternative.result} />
                      </td>
                    </tr>
                    {open.has(it.at) && text?.summary && (
                      <tr className="an-hist-text-row">
                        <td colSpan={5}>
                          <p>{keepUnits(text.summary)}</p>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
          </tbody>
        </table>
      </div>
      {items.length > shown && (
        <button className="btn an-hist-more" onClick={() => setShown((n) => n + PAGE)}>
          {tx.more(Math.min(PAGE, items.length - shown))}
        </button>
      )}
      <p className="muted an-hist-note">{tx.note(when(data.generated_at))}</p>
    </section>
  );
}
