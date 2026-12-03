import { Fragment, useEffect, useState } from "react";
import { locale, t } from "../i18n";
import { capitulationLive, LEVELS_HOURS, type CapitulationLive } from "../lib/capitulationLive";
import { getJson } from "../lib/data";
import { useHashScroll } from "../lib/hashScroll";
import { InfoTip } from "./InfoTip";
import { Rich } from "./Rich";

/** capitulation.json del pipeline (metrics.capitulation_json): la misma regla que el análisis de IA */
interface CapitulationJson {
  date: string;
  /** Con la regla horaria: fin de la última hora de los datos (ventana de las 24 h anteriores) y horas seguidas en niveles */
  at?: string;
  levels_run_hours?: number;
  level: "none" | "capitulation_levels" | "intense_capitulation";
  sth_loss_pct: number | null;
  sth_mvrv_adj: number | null;
  sth_mvrv_sigma: number | null;
  sth_realized_loss_ratio: number | null;
  sth_realized_loss_usd_bn: number | null;
  sth_sopr_24h: number | null;
  /** ¿Llegan las ventas al mercado? El contado de Binance del mismo día: volumen frente a su media de 30 días y % de
   * ventas a mercado (sin el campo, un capitulation.json anterior) */
  spot_volume_ratio?: number | null;
  spot_sell_pct?: number | null;
  fear_greed: number | null;
  /** El último episodio (días seguidos) en niveles de capitulación, con su nivel más alto y su mayor pérdida frente a la media */
  last?: CapEpisode | null;
  /** Todos los episodios, en orden: para buscar el último de la magnitud de la capitulación intensa actual */
  episodes?: CapEpisode[];
  thresholds: {
    realized_loss_ratio: number;
    sopr: number;
    intense_sopr: number;
    spot_volume_ratio?: number;
    spot_sell_pct?: number;
    sth_loss_pct: number;
    sth_mvrv_sigma: number;
    fear_greed: number;
  };
  /** Pánico en la bolsa (metrics.vix_json): el último cierre del VIX y los episodios anteriores con lo que hizo BTC */
  vix?: VixJson | null;
}

/** Un episodio de capitulación: su nivel más alto, su mayor pérdida realizada frente a la media y su SOPR más bajo (sin
 * el campo, un capitulation.json anterior) */
interface CapEpisode {
  from: string;
  to: string;
  level: "capitulation_levels" | "intense_capitulation";
  max_ratio: number;
  min_sopr?: number;
}

interface VixContext {
  kind: "spike" | "sustained";
  tightening: boolean;
}
interface VixEpisode extends VixContext {
  start: string;
  vix: number;
  peak: number;
  extreme: boolean;
  /** Lo que hizo BTC desde el primer día (null mientras no ha pasado el plazo) */
  btc_90d: number | null;
  btc_180d: number | null;
  btc_max_drop_90d: number | null;
}
interface VixJson {
  date: string;
  close: number;
  level: "none" | "high" | "extreme";
  context?: VixContext;
  thresholds: { high: number; extreme: number };
  episodes: VixEpisode[];
}

const num = (v: number, d: number) => v.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v: number, d: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${num(Math.abs(v), d)}`;

/**
 * Tarjeta de la página de sentimiento: ¿están capitulando los compradores recientes? Tres preguntas en orden (cuántos
 * pierden, si venden con pérdidas y si hay pánico) con sus datos de hoy y su umbral, y el nivel con la misma regla que el
 * análisis de IA. Informativa: el índice no la usa.
 */
export function CapitulationCard() {
  const [c, setC] = useState<CapitulationJson | null>(null);
  const [live, setLive] = useState<CapitulationLive | null>(null);
  useEffect(() => {
    getJson("capitulation.json").then(setC, () => {});
    // La lectura de las últimas 24 h (lib/capitulationLive.ts): cada 10 minutos con la página abierta (Bitview, cada hora)
    const load = () => capitulationLive().then(setLive, () => {});
    load();
    const id = window.setInterval(load, 10 * 60_000);
    return () => window.clearInterval(id);
  }, []);
  // El enlace de la tarjeta de alertas (#capitulacion): la tarjeta solo existe cuando llegan sus datos
  useHashScroll("capitulacion", !!c);
  if (!c) return null;
  const tx = t.capitulation;
  const th = c.thresholds;
  // La lectura actual: la de las últimas 24 h que calcula la web cada hora o, si no llega, la del pipeline (también con
  // la regla horaria, de su última ejecución)
  const cur = live
    ? { level: live.level, at: live.at, run: live.run, ratio: live.ratio, sopr: live.sopr, sthLoss: live.sthLossPct, spotVol: live.spotVolumeRatio, spotSell: live.spotSellPct }
    : {
        level: c.level,
        at: c.at ? Date.parse(c.at) : null,
        run: c.levels_run_hours ?? 0,
        ratio: c.sth_realized_loss_ratio,
        sopr: c.sth_sopr_24h,
        sthLoss: c.sth_loss_pct,
        spotVol: c.spot_volume_ratio ?? null,
        spotSell: c.spot_sell_pct ?? null,
      };
  const date = new Date(`${c.date}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  // Fechas del último episodio: con el año si no es el de los datos
  const short = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "short", ...(d.slice(0, 4) !== c.date.slice(0, 4) && { year: "numeric" }), timeZone: "UTC" });
  const last = cur.level === "none" && c.last ? c.last : null;
  // En capitulación intensa: la última anterior con una pérdida realizada (frente a su media) igual o mayor que la de
  // ahora. Fuera el episodio en curso, que los episodios unen las horas con huecos de hasta 24 h
  const curDay = cur.at !== null ? new Date(cur.at).toISOString().slice(0, 10) : c.date;
  const cutoff = new Date(Date.parse(`${curDay}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const precedent =
    cur.level === "intense_capitulation" && cur.ratio !== null && c.episodes
      ? { ep: c.episodes.filter((e) => e.level === "intense_capitulation" && e.to < cutoff && e.max_ratio >= cur.ratio!).at(-1) ?? null, first: c.episodes[0]?.from }
      : null;
  // En niveles de capitulación: SOPR de intensa (y no lo es porque las ventas no se notan en el contado) o moderado
  const soprStrong = cur.sopr !== null && cur.sopr <= th.intense_sopr;
  // Cada fila: la pregunta a la que responde, el dato de hoy, el umbral y si lo cumple (null: sin dato)
  const rows: { q: string; name: string; value: string; threshold: string; met: boolean | null }[] = [
    {
      q: tx.questions.stress,
      name: tx.metrics.sthLoss,
      value: cur.sthLoss === null ? "—" : t.percent(num(cur.sthLoss, 1)),
      threshold: tx.over(t.percent(String(th.sth_loss_pct))),
      met: cur.sthLoss === null ? null : cur.sthLoss > th.sth_loss_pct,
    },
    {
      q: tx.questions.stress,
      name: tx.metrics.mvrv,
      value: c.sth_mvrv_adj === null ? "—" : `${signed(c.sth_mvrv_adj, 3)}${c.sth_mvrv_sigma === null ? "" : ` (${signed(c.sth_mvrv_sigma, 1)}σ)`}`,
      threshold: tx.under(`${signed(th.sth_mvrv_sigma, 0)}σ`),
      met: c.sth_mvrv_sigma === null ? null : c.sth_mvrv_sigma < th.sth_mvrv_sigma,
    },
    {
      q: tx.questions.selling,
      name: tx.metrics.realizedLoss,
      value: cur.ratio === null ? "—" : `×${num(cur.ratio, 1)}`,
      threshold: tx.atLeast(`×${th.realized_loss_ratio}`),
      met: cur.ratio === null ? null : cur.ratio >= th.realized_loss_ratio,
    },
    {
      q: tx.questions.selling,
      name: tx.metrics.sopr,
      value: cur.sopr === null ? "—" : num(cur.sopr, 3),
      threshold: tx.soprThreshold(num(th.sopr, 0), num(th.intense_sopr, 2)),
      met: cur.sopr === null ? null : cur.sopr < th.sopr,
    },
    // Solo para la intensa: que esas ventas se noten en el contado (la cadena ve monedas que se mueven, no ventas)
    ...(th.spot_volume_ratio !== undefined && th.spot_sell_pct !== undefined
      ? [
          {
            q: tx.questions.market,
            name: tx.metrics.spotVolume,
            value: cur.spotVol === null ? "—" : `×${num(cur.spotVol, 1)}`,
            threshold: tx.spotThreshold(`×${num(th.spot_volume_ratio, 1)}`),
            met: cur.spotVol === null ? null : cur.spotVol >= th.spot_volume_ratio,
          },
          {
            q: tx.questions.market,
            name: tx.metrics.spotSell,
            value: cur.spotSell == null ? "—" : t.percent(num(cur.spotSell, 1)),
            threshold: tx.spotThreshold(t.percent(num(th.spot_sell_pct, 0))),
            met: cur.spotSell == null ? null : cur.spotSell >= th.spot_sell_pct,
          },
        ]
      : []),
    {
      q: tx.questions.panic,
      name: tx.metrics.fearGreed,
      value: c.fear_greed === null ? "—" : num(c.fear_greed, 0),
      threshold: tx.under(String(th.fear_greed)),
      met: c.fear_greed === null ? null : c.fear_greed < th.fear_greed,
    },
    ...(c.vix
      ? [
          {
            q: tx.questions.stockPanic,
            name: tx.metrics.vix,
            value: num(c.vix.close, 1),
            threshold: tx.vix.threshold(String(c.vix.thresholds.high), String(c.vix.thresholds.extreme)),
            met: c.vix.level !== "none",
          },
        ]
      : []),
  ];
  // Con el VIX por encima del umbral: cómo es el pánico y los precedentes parecidos (mismo tipo y mismo contexto de tipos),
  // ya cerrados; la lista crece sola con cada episodio nuevo
  const vix = c.vix;
  const ctx = vix?.level !== "none" ? vix?.context : undefined;
  const precedents = ctx ? (vix?.episodes ?? []).filter((e) => e.kind === ctx.kind && e.tightening === ctx.tightening && e.btc_90d !== null) : [];
  const monthYear = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale, { month: "short", year: "numeric", timeZone: "UTC" });
  const pctOf = (v: number | null) => (v === null ? "—" : `${signed(v * 100, 0)}\u00A0%`);
  return (
    <section className="card capitulation" id="capitulacion">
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
      {/* El nivel con las últimas 24 h (la hora de los datos) y, si la condición de niveles se cumple pero aún no lleva
          LEVELS_HOURS horas seguidas, cuántas lleva */}
      <p className="cap-level">
        <span className={`cap-badge ${cur.level}`}>{tx.levels[cur.level]}</span>
        <span className="muted small">
          {cur.at !== null ? tx.window(new Date(cur.at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })) : tx.asOf(date)}
        </span>
      </p>
      {/* Sin capitulación pero con la condición de niveles cumpliéndose (aún sin las horas seguidas): un solo mensaje, en
          lugar de «no venden en niveles de capitulación» y, a la vez, que sí lo están desde hace unas horas */}
      <p>
        {cur.level === "none" && cur.run > 0
          ? tx.forming(cur.run, LEVELS_HOURS)
          : cur.level === "capitulation_levels"
            ? tx.reading.capitulation_levels(soprStrong)
            : tx.reading[cur.level]()}
      </p>
      {/* Sin capitulación hoy: la última, para que no se pierda la de ayer */}
      {last && (
        <p className="cap-last small">
          {tx.last(
            last.from === last.to ? short(last.to) : `${short(last.from)} – ${short(last.to)}`,
            <span className={`cap-badge small ${last.level}`}>{tx.levels[last.level]}</span>,
            `×${num(last.max_ratio, 1)}`,
          )}
        </p>
      )}
      {precedent && (
        <p className="cap-last small">
          {precedent.ep
            ? tx.precedent(
                precedent.ep.from === precedent.ep.to ? short(precedent.ep.to) : `${short(precedent.ep.from)} – ${short(precedent.ep.to)}`,
                `×${num(precedent.ep.max_ratio, 1)}`,
                precedent.ep.min_sopr !== undefined ? num(precedent.ep.min_sopr, 3) : null,
              )
            : tx.noPrecedent(precedent.first ? precedent.first.slice(0, 4) : "")}
        </p>
      )}
      <div className="outlook-table-wrap">
        <table className="outlook-table cap-table">
          <thead>
            <tr>
              <th scope="col">{tx.cols.metric}</th>
              <th scope="col">{tx.cols.now}</th>
              <th scope="col" className="cap-th">{tx.cols.threshold}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <Fragment key={r.name}>
                {/* Cada pregunta, título de su grupo de filas */}
                {(i === 0 || rows[i - 1].q !== r.q) && (
                  <tr className="cap-group">
                    <th scope="rowgroup" colSpan={3}>
                      {r.q}
                    </th>
                  </tr>
                )}
                <tr>
                  <th scope="row">
                    {r.name}
                    {/* En pantallas estrechas, el umbral va aquí y no en su columna */}
                    <span className="cap-th-inline muted">
                      {tx.cols.threshold}: {r.threshold}
                    </span>
                  </th>
                  <td className={r.met ? "num cap-met" : "num"}>
                    {r.value}
                    {r.met && <span className="cap-check" aria-label={tx.met}> ●</span>}
                  </td>
                  <td className="num muted cap-th">{r.threshold}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {vix && ctx && (
        <div className="cap-vix">
          <p>
            <strong>{tx.vix.intro(ctx.kind, vix.level === "extreme", ctx.tightening, num(vix.close, 1), short(vix.date))}</strong>{" "}
            {precedents.length ? tx.vix.precedents : tx.vix.noPrecedents}
          </p>
          {precedents.length > 0 && (
            <ul className="cap-vix-list">
              {precedents.map((e) => (
                <li key={e.start}>
                  {tx.vix.episode(monthYear(e.start), num(e.peak, 0), pctOf(e.btc_90d), pctOf(e.btc_180d), e.btc_max_drop_90d === null ? null : pctOf(e.btc_max_drop_90d))}
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">{tx.vix.caveat}</p>
        </div>
      )}
      <p className="muted small vol-note">{tx.note}</p>
    </section>
  );
}
