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
  /** weekly: la revisión de los lunes; close_above, close_below, target_reached: adelantada; missing: no había */
  review?: string | null;
  /** Desde el 18 dic 2026: las revisiones posteriores que mantuvieron el escenario y cuándo lo sustituyó otro antes de
   * resolverse (se sigue evaluando sus 28 días) */
  kept?: string[];
  replaced?: string;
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
  new Date(iso).toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

// Iconos, para que cada fila ocupe una línea: el nombre va en el título (al pasar el cursor) y en la leyenda
const RESULT_ICON: Record<Result, string> = { acierta: "✓", falla: "✗", dudoso: "≈", "sin resolver": "–", pendiente: "⧗" };
const DIR_ICON: Record<Direction, string> = { alcista: "▲", bajista: "▼", lateral: "◆" };
const DIR_CLASS: Record<Direction, string> = { alcista: "up", bajista: "down", lateral: "side" };

function ResultTag({ m }: { m: { result: Result | null; at?: string | null } }) {
  const tx = t.analysis.history;
  if (!m.result) return <span className="muted">—</span>;
  const name = tx.results[m.result] + (m.at ? ` · ${tx.resolvedAt(when(m.at))}` : "");
  return (
    <span className={`an-res ${RESULT_CLASS[m.result]}`} title={name} aria-label={name}>
      {RESULT_ICON[m.result]}
    </span>
  );
}

/** El alternativo solo se mira por si toca su objetivo en el plazo */
function AltTag({ result }: { result: Result | null }) {
  const tx = t.analysis.history;
  const [cls, icon, name] =
    result === "acierta" ? ["touched", "✓", tx.touched] : result === "pendiente" ? ["pending", "⧗", tx.results.pendiente] : ["unresolved", "–", tx.notTouched];
  return (
    <span className={`an-res ${cls}`} title={name} aria-label={name}>
      {icon}
    </span>
  );
}

function Dir({ d }: { d: Direction }) {
  const name = t.analysis.trendDirection[d];
  return (
    <span className={`an-dir ${DIR_CLASS[d]}`} title={name} aria-label={name}>
      {DIR_ICON[d]}
    </span>
  );
}

/** El rayo de un análisis adelantado, al principio de la fila, con el motivo en el título; sin él, un hueco del mismo
 * ancho para que los iconos y las fechas queden alineados */
function Early({ why }: { why?: string }) {
  if (!why) return <span className="an-hist-early empty" aria-hidden="true" />;
  return (
    <span className="an-hist-early" title={why} aria-label={why}>
      ⚡
    </span>
  );
}

/** Un escenario en una línea: dirección, objetivo / invalidación, resultado y plazo; lo demás, en el título */
function MoveCell({ m, window, short }: { m: Move; window?: string; short?: string }) {
  const tx = t.analysis.history;
  const title = [
    m.range ? tx.rangeMove(usd(m.range[0]), usd(m.range[1])) : `${t.analysis.trendDirection[m.direction]} → ${usd(m.target)}`,
    m.invalidation ? `${tx.invalFull} ${usd(m.invalidation)}` : "",
    window ?? "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className="an-hist-move" title={title}>
      <Dir d={m.direction} />{" "}
      {m.range ? `${usd(m.range[0])}–${usd(m.range[1])}` : usd(m.target)}
      {m.invalidation ? ` / ${usd(m.invalidation)}` : null} <ResultTag m={m} />
      {short && <span className="muted an-hist-window"> {short}</span>}
    </span>
  );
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
  // El botón para desplegar el texto, al principio de la fila, salvo en el primero (es el análisis publicado, con su texto
  // arriba en la página); sin texto, un hueco del mismo ancho para que las fechas queden alineadas
  const textButton = (at: string, i: number, has: boolean) =>
    has && i > 0 ? (
      <button
        type="button"
        className="an-hist-text-btn"
        aria-expanded={open.has(at)}
        title={open.has(at) ? tx.hideText : tx.showText}
        aria-label={open.has(at) ? tx.hideText : tx.showText}
        onClick={() => toggle(at)}
      >
        {open.has(at) ? "▾" : "📄"}
      </button>
    ) : (
      <span className="an-hist-text-btn empty" aria-hidden="true" />
    );
  const tx = t.analysis.history;

  useEffect(() => {
    fetch(HISTORY_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setData, () => {});
  }, []);

  if (!data) return null;
  const items = kind === "daily" ? data.daily.items : data.weekly.items;
  // La columna de 1-2 días, solo si alguna fila visible la tiene (desde el 13 dic 2026 no hay ese escenario)
  const hasDays = kind === "daily" && data.daily.items.slice(0, shown).some((it) => it.days);
  const cols = kind === "daily" ? (hasDays ? 5 : 4) : 5;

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

      <p className="muted an-hist-legend">{tx.legend}</p>

      <div className="outlook-table-wrap">
        <table className="outlook-table an-table an-hist-table">
          <thead>
            <tr>
              <th scope="col">{tx.cols.date}</th>
              <th scope="col">{tx.cols.price}</th>
              {kind === "daily" ? (
                <>
                  <th scope="col" className="an-hist-col">{tx.cols.main}</th>
                  {hasDays && <th scope="col" className="an-hist-col">{tx.cols.days}</th>}
                </>
              ) : (
                <>
                  <th scope="col" className="an-hist-col">{tx.weeks}</th>
                  <th scope="col">{tx.cols.review}</th>
                </>
              )}
              <th scope="col" className="an-hist-col">{tx.cols.alternative}</th>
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
                        {/* Adelantado porque el precio tocó el objetivo o la invalidación del anterior */}
                        {it.trigger && it.trigger !== "scheduled" ? <Early why={t.analysis.early[it.trigger]} /> : <Early />}
                        {textButton(it.at, i, !!text?.headline)}
                        {when(it.at)}
                      </td>
                      <td className="num">{usd(it.price)}</td>
                      <td className="num an-hist-col">
                        <MoveCell m={it.hours} window={tx.windowFull(it.hours.hours)} short={tx.windowShort(it.hours.hours)} />
                      </td>
                      {hasDays && <td className="num an-hist-col">{it.days ? <MoveCell m={it.days} window={tx.windowFull(it.days.hours)} short={tx.windowShort(it.days.hours)} /> : "—"}</td>}
                      <td className="num an-hist-col">
                        <span className="an-hist-move">
                          <Dir d={it.alternative.direction} /> {usd(it.alternative.target)} <AltTag result={it.alternative.result} />
                        </span>
                      </td>
                    </tr>
                    {open.has(it.at) && text?.headline && (
                      <tr className="an-hist-text-row">
                        <td colSpan={cols}>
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
                        {/* Revisión anticipada: un cierre diario superó un nivel de revisión o el precio alcanzó el objetivo */}
                        {it.review && it.review in tx.earlyWeekly ? <Early why={tx.earlyWeekly[it.review as keyof typeof tx.earlyWeekly]} /> : <Early />}
                        {textButton(it.at, i, !!text?.summary)}
                        {when(it.at)}
                      </td>
                      <td className="num">{usd(it.price)}</td>
                      <td className="num an-hist-col">
                        <MoveCell m={it.outlook} window={tx.windowDays(it.outlook.days)} short={tx.windowDaysShort(it.outlook.days)} />
                        {it.kept && it.kept.length > 0 && (
                          <span className="an-hist-flag" title={tx.kept(it.kept.length, it.kept.map((d) => when(d)).join(", "))}>
                            {" "}↻{it.kept.length > 1 ? it.kept.length : ""}
                          </span>
                        )}
                        {it.replaced && (
                          <span className="an-hist-flag" title={tx.replaced(when(it.replaced))}>
                            {" "}⇄
                          </span>
                        )}
                      </td>
                      <td className="num">{`${usd(it.review_below)} – ${usd(it.review_above)}`}</td>
                      <td className="num an-hist-col">
                        <span className="an-hist-move">
                          <Dir d={it.alternative.direction} /> {usd(it.alternative.target)} <AltTag result={it.alternative.result} />
                        </span>
                      </td>
                    </tr>
                    {open.has(it.at) && text?.summary && (
                      <tr className="an-hist-text-row">
                        <td colSpan={cols}>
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
