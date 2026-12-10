import { useEffect, useState, type ReactNode } from "react";
import { lang, locale, PAGE_PATH, t } from "../i18n";
import { cascadeRisk, LONGS_MIN, type CascadeRisk } from "../lib/cascade";
import { capitulationLive, type CapitulationLive } from "../lib/capitulationLive";
import { getJson } from "../lib/data";
import { continuation, type Continuation } from "../lib/continuation";
import { mvrvBand, type MvrvBandAlert } from "../lib/mvrvBand";
import { divergence, type Divergence } from "../lib/divergence";
import type { Timeframe } from "../types";
import { CascadeIcon } from "./CascadeIcon";
import { InfoTip } from "./InfoTip";
import { momentumDir } from "./Momentum";
import { Rich } from "./Rich";

type CapLevel = "none" | "capitulation_levels" | "intense_capitulation";
interface Capitulation {
  level?: CapLevel;
  sth_realized_loss_ratio?: number | null;
  sth_sopr_24h?: number | null;
}

interface Props {
  /** RSI 14 en vivo de la temporalidad del score (null hasta tenerlo) */
  rsi: number | null | undefined;
  tf: Timeframe;
  live: boolean;
}

interface Alert {
  id: string;
  icon: ReactNode;
  tone: string;
  title: string;
  text: string;
  href: string;
  link: string;
}

const OPEN_KEY = "isbtccheap:alerts-open";

/** Plegada o desplegada, recordado en el navegador (si se puede); plegada por defecto: el resumen de la cabecera ya
 * dice cuántas hay y muestra sus iconos */
function useOpen() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setOpen((v) => {
      try {
        localStorage.setItem(OPEN_KEY, v ? "0" : "1");
      } catch {
        /* sin almacenamiento: no pasa nada */
      }
      return !v;
    });
  return [open, toggle] as const;
}

const num = (v: number, d: number) => v.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d });

/**
 * Los avisos informativos en una sola tarjeta, debajo del score: riesgo de cascada de liquidaciones de largos,
 * capitulación de los compradores recientes, Momentum (RSI 14 en un extremo en la temporalidad del score) y divergencia
 * alcista del RSI en diario y semanal (lib/divergence.ts) y continuación bajista en 4 h (lib/continuation.ts). Cada uno
 * con su dato de ahora, lo que pasó otras veces y un enlace a su detalle. Sin ninguno, una línea que lo dice (así se
 * sabe que la tarjeta ha cargado y que no pasa nada). No cuentan en el score.
 */
export function AlertsCard({ rsi, tf, live }: Props) {
  const [cascade, setCascade] = useState<CascadeRisk | null>(null);
  const [cap, setCap] = useState<Capitulation | null>(null);
  const [div, setDiv] = useState<Divergence | null>(null);
  const [capLive, setCapLive] = useState<CapitulationLive | null>(null);
  const [cont, setCont] = useState<Continuation | null>(null);
  const [mvrv, setMvrv] = useState<MvrvBandAlert | null>(null);
  const [open, toggle] = useOpen();
  useEffect(() => {
    // El riesgo de cascada se recalcula cada 5 minutos con la página abierta (sus datos de Binance, también cada 5)
    // La continuación bajista, con las velas de 4 h, también: se apaga en cuanto el precio se mueve un 3 %
    const load = () => {
      cascadeRisk().then(setCascade, () => {});
      continuation().then(setCont, () => {});
      // La capitulación de las últimas 24 h (Bitview, cada hora): más al día que capitulation.json
      capitulationLive().then(setCapLive, () => {});
      // La banda de −1σ del MVRV (bands.json, diaria) frente al precio en vivo
      mvrvBand().then(setMvrv, () => {});
    };
    load();
    getJson("capitulation.json").then(setCap, () => {});
    // Con velas diarias cerradas: basta al cargar
    divergence().then(setDiv, () => {});
    const id = window.setInterval(load, 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  const tx = t.alerts;
  const pct = (v: number) => t.percent(num(v, 0));
  const alerts: Alert[] = [];
  if (cascade?.active) {
    alerts.push({
      id: "cascade",
      icon: <CascadeIcon />,
      // Dos niveles: el riesgo alto, en rojo y con su propia cifra
      tone: cascade.high ? "cascade-high" : "cascade",
      title: cascade.high ? t.cascade.titleHigh : t.cascade.title,
      text: `${t.cascade.now(t.percent(num(cascade.longs, 1)), pct(LONGS_MIN), cascade.near ? t.percent(num(cascade.aboveLow * 100, 1)) : null,
        cascade.persistent ? Math.floor(cascade.streakBars / 6) : null,
        new Date(cascade.longsAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }))} ${
        cascade.high && cascade.mean7 !== null ? tx.cascadeHigh(t.percent(num(cascade.mean7, 1))) : tx.cascadeHistory(cascade.bearish)}`,
      href: `${PAGE_PATH.sentiment[lang]}#liquidaciones`,
      link: tx.cascadeLink,
    });
  }
  // Capitulación: la de las últimas 24 h que calcula la web cada hora o, si no llega, la del pipeline (la misma regla)
  const capNow = capLive;
  const capLevel = capNow ? capNow.level : cap?.level;
  if (capLevel && capLevel !== "none") {
    const ratio = capNow ? capNow.ratio : cap?.sth_realized_loss_ratio;
    const sopr = capNow ? capNow.sopr : cap?.sth_sopr_24h;
    alerts.push({
      id: "capitulation",
      icon: <span className="alert-dot" />,
      tone: capLevel,
      title: t.capitulation.levels[capLevel],
      text: `${tx.capitulationNow(ratio == null ? null : `×${num(ratio, 1)}`, sopr == null ? null : num(sopr, 3))} ${tx.capitulationHistory[capLevel]}`,
      href: `${PAGE_PATH.sentiment[lang]}#capitulacion`,
      link: tx.capitulationLink,
    });
  }
  // Zona de suelo de ciclo: por debajo del MVRV −1σ o del coste de largo plazo, o hace menos de 30 días; más fuerte con
  // los dos (lib/mvrvBand.ts)
  if (mvrv) {
    const money = (v: number) => (lang === "es" ? `${num(v, 0)} $` : `$${num(v, 0)}`);
    const since = new Date(mvrv.since).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
    const dist = (level: number) => t.percent(num((level / mvrv.price - 1) * 100, 0).replace("-", "−"));
    const both = mvrv.belowBand && mvrv.belowLth;
    let text: string;
    if (both) text = tx.floorBoth(money(mvrv.price), money(mvrv.band!), money(mvrv.lth!), since);
    else if (mvrv.belowBand || mvrv.belowLth) {
      const missing = mvrv.belowBand ? mvrv.lth : mvrv.band;
      text = `${tx.floorOne(mvrv.belowBand ? "band" : "lth", money(mvrv.price), money(mvrv.belowBand ? mvrv.band! : mvrv.lth!), since)}${
        missing === null ? "" : ` ${tx.floorMissing(mvrv.belowBand ? "lth" : "band", money(missing), dist(missing))}`
      }`;
    } else text = tx.floorBack(since);
    // Toques con mecha de un nivel que no está perdido: solo como dato
    const day = (ms: number) => new Date(ms).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
    if (mvrv.wickBand !== null) text += ` ${tx.floorWick("band", day(mvrv.wickBand))}`;
    if (mvrv.wickLth !== null) text += ` ${tx.floorWick("lth", day(mvrv.wickLth))}`;
    alerts.push({
      id: "mvrv-band",
      icon: <span className="alert-dot" />,
      // Más intenso con los dos niveles perdidos
      tone: both ? "mvrv-band deep" : "mvrv-band",
      title: both ? tx.floorTitleBoth : tx.floorTitle,
      text: `${text} ${both ? tx.floorHistoryBoth : mvrv.belowBand && !mvrv.belowLth ? tx.floorHistoryBand : tx.floorHistory}`,
      href: `${PAGE_PATH.valuation[lang]}#bandas`,
      link: tx.mvrvLink,
    });
  }
  if (div) {
    const money = (v: number) => (lang === "es" ? `${num(v, 0)} $` : `$${num(v, 0)}`);
    // Fechas de velas diarias y semanales: en UTC
    const day = (ms: number) => new Date(ms).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
    const pair = (a: number, b: number) => `${num(a, 0)} → ${num(b, 0)}`;
    alerts.push({
      id: "divergence",
      icon: (
        <svg className="alert-arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 3l12 4M2 13l12-4" />
        </svg>
      ),
      tone: `divergence ${div.level}`,
      title: tx.divergenceTitle[div.level],
      text: `${
        div.level === "forming"
          ? tx.divergenceNow.forming(money(div.low), day(div.lowAt), money(div.prevLow), day(div.prevAt), pair(div.rsiPrev, div.rsi), pair(div.weekRsiPrev!, div.weekRsi!))
          : tx.divergenceNow.confirmed(money(div.low), day(div.lowAt), money(div.prevLow), day(div.prevAt), pair(div.rsiPrev, div.rsi))
      } ${tx.divergenceHistory[div.level]}`,
      href: PAGE_PATH.technical[lang],
      link: tx.momentumLink,
    });
  }
  if (cont) {
    alerts.push({
      id: "continuation",
      icon: (
        <svg className="alert-arrow" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 4l4 5 3-2.5 5 6.5M14 9v4h-4" />
        </svg>
      ),
      tone: "continuation",
      title: tx.continuationTitle,
      text: `${tx.continuationNow(
        cont.rebound,
        // Hora local del navegador
        new Date(cont.at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
        lang === "es" ? `${num(cont.price, 0)} $` : `$${num(cont.price, 0)}`,
        num(cont.drop, 0),
        num(cont.rsiMin, 0),
      )} ${tx.continuationHistory}`,
      href: PAGE_PATH.technical[lang],
      link: tx.momentumLink,
    });
  }
  const dir = live ? momentumDir(rsi, tf) : null;
  if (dir && rsi != null) {
    alerts.push({
      id: "momentum",
      icon: (
        <svg className="alert-arrow" viewBox="0 0 16 16" aria-hidden="true">
          {dir === "up" ? <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" /> : <path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" />}
        </svg>
      ),
      // alert-momentum: la clase .momentum es la de la etiqueta del score (inline-flex, sin saltos de línea)
      tone: `alert-momentum ${dir}`,
      title: tx.momentumTitle[dir](t.timeframes[tf].label),
      text: tx.momentumText[dir](num(rsi, 0)),
      href: PAGE_PATH.technical[lang],
      link: tx.momentumLink,
    });
  }

  return (
    <article className={open ? "card alerts" : "card alerts folded"}>
      <header>
        {/* h3, como el de las tarjetas del score que tiene al lado */}
        <h3>
          {tx.title}
          <InfoTip label={tx.title} title={tx.title}>
            {tx.info.map((p) => (
              <p key={p}>
                <Rich text={p} />
              </p>
            ))}
          </InfoTip>
        </h3>
        {/* Plegada: cuántas hay y sus iconos, para que no pasen desapercibidas */}
        {!open && (
          <span className="alerts-summary">
            {alerts.map((a) => (
              <span key={a.id} className={`alert-icon ${a.tone}`} title={a.title} aria-hidden="true">
                {a.icon}
              </span>
            ))}
            <span className={alerts.length ? undefined : "muted"}>{tx.count(alerts.length)}</span>
          </span>
        )}
        <button type="button" className="alerts-toggle" aria-expanded={open} aria-controls="alertas-lista" onClick={toggle}
                title={open ? tx.fold : tx.unfold}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6l4 4 4-4" />
          </svg>
          <span className="visually-hidden">{open ? tx.fold : tx.unfold}</span>
        </button>
      </header>
      {open && (
      <div id="alertas-lista">
      {alerts.length ? (
        <ul className="alerts-list">
          {alerts.map((a) => (
            <li key={a.id} className={`alert ${a.tone}`}>
              <span className="alert-icon" aria-hidden="true">
                {a.icon}
              </span>
              <div>
                <strong>{a.title}</strong>
                <p>
                  {a.text} <a href={a.href}>{a.link}</a>
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted alerts-none">{tx.none}</p>
      )}
      <p className="muted small">{tx.note}</p>
      </div>
      )}
    </article>
  );
}
