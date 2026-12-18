import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { locale, t } from "../i18n";
import { axisGutter, dateTickIndexes, fmtTime, logPriceScale, niceTicks, priceAxisLabels, shortUsd, usd, useWidth } from "../lib/chart";
import { useHashScroll } from "../lib/hashScroll";
import { usePanZoom } from "../lib/panZoom";
import { cascadeBands } from "../lib/cascade";
import { ToEndButton } from "./ToEndButton";
import { InfoTip } from "./InfoTip";
import { Rich } from "./Rich";
import { useRange } from "./RangeSelect";
import { BtcIcon } from "./BtcIcon";

/** liquidations.json de news/build_liquidations.py (Coinalyze, cada hora): millones de dólares por vela, sin huecos */
interface LiqSeries {
  start: number;
  step: number;
  long: number[];
  short: number[];
  close: (number | null)[];
}
type Tf = "4h" | "1d";
interface LiqJson {
  updated_at: string;
  "1d": LiqSeries;
  "4h": LiqSeries;
}

const URL = `${import.meta.env.BASE_URL}news/liquidations.json`;
// Las cuentas en largo de Binance (build_liquidations.py), para marcar el aviso de riesgo alto de cascada
const DERIV_URL = `${import.meta.env.BASE_URL}news/derivatives.json`;
interface DerivJson {
  "1d"?: { start: number; step: number; long_pct: (number | null)[] };
  "4h"?: { start: number; step: number; long_pct: (number | null)[] };
}
const TFS: Tf[] = ["4h", "1d"];
const TF_KEY = "isbtccheap:liq-tf";
// En 4 h solo hay unos 8 meses. 1M, para ver de cerca las cascadas recientes
const RANGES: Record<Tf, { id: string; days: number }[]> = {
  "4h": [{ id: "1m", days: 30 }, { id: "6m", days: 182 }, { id: "all", days: Infinity }],
  "1d": [{ id: "1m", days: 30 }, { id: "6m", days: 182 }, { id: "1y", days: 365 }, { id: "all", days: Infinity }],
};
// La lectura marca lo que pasa de este múltiplo de su media de 90 días
const RATIO_SHOWN = 2;
const PAD_T = 10;
const EDGE = 2; // margen a cada lado, sin contar el de las cifras de los ejes (axisGutter)
const INSET = 4; // de las cifras de los ejes al borde
const AXIS_H = 22;
const DAY = 86_400_000;
const MIN_SPAN = 20; // velas visibles como mínimo con el zoom

const m = (v: number, d = 1) => t.liquidations.m(v.toLocaleString(locale, { maximumFractionDigits: d }));

/**
 * Tarjeta de la página de sentimiento: liquidaciones de largos (hacia abajo) y de cortos (hacia arriba) de los futuros
 * perpetuos de BTC, frente al precio. Informativa: el índice no la usa. Sin el fichero (aún no generado), no se muestra.
 */
export function LiquidationsCard() {
  const [data, setData] = useState<LiqJson | null>(null);
  const [deriv, setDeriv] = useState<DerivJson | null>(null);
  const [tf, setTfState] = useState<Tf>(() => {
    try {
      return localStorage.getItem(TF_KEY) === "4h" ? "4h" : "1d";
    } catch {
      return "1d";
    }
  });
  const setTf = (x: Tf) => {
    setTfState(x);
    try {
      localStorage.setItem(TF_KEY, x);
    } catch {
      /* sin almacenamiento */
    }
  };
  const range1d = useRange("isbtccheap:liq-range-1d", "1y", RANGES["1d"]);
  const range4h = useRange("isbtccheap:liq-range-4h", "6m", RANGES["4h"]);
  const range = tf === "1d" ? range1d : range4h;

  useEffect(() => {
    fetch(URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData, () => {});
    fetch(DERIV_URL, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setDeriv, () => {});
  }, []);

  // La serie elegida entera (se desplaza y se hace zoom por ella), con la media de 90 días de los largos; el periodo elegido
  // es solo la vista de partida
  const view = useMemo(() => {
    if (!data?.[tf]) return null;
    const s = data[tf];
    const per90 = Math.round((90 * DAY) / s.step);
    const avg: (number | null)[] = [];
    let sum = 0;
    s.long.forEach((v, i) => {
      avg.push(i >= 30 * (DAY / s.step) ? sum / Math.min(i, per90) : null);
      sum += v;
      if (i >= per90) sum -= s.long[i - per90];
    });
    const n = s.long.length;
    const time = Array.from({ length: n }, (_, i) => s.start + i * s.step);
    // Riesgo alto de cascada de liquidaciones de largos, vela a vela: la misma regla que la gráfica de cuentas en largo de
    // la página (lib/cascade.ts), con las cuentas en largo de cada vela y el cierre (los huecos, con el anterior)
    let high: boolean[] = [];
    const d = deriv?.[tf];
    if (d) {
      const longPct = new Map(d.long_pct.map((v, i) => [d.start + i * d.step, v] as const));
      let last = 0;
      const close = s.close.map((c) => (c === null ? last : (last = c)));
      high = cascadeBands(time, close, time.map((t0) => longPct.get(t0) ?? null), s.step).map((b) => b === "cascade-high");
    }
    return { time, long: s.long, short: s.short, close: s.close, avg, step: s.step, high };
  }, [data, deriv, tf]);

  // El enlace de la tarjeta de alertas (#liquidaciones): la tarjeta solo existe cuando llegan sus datos
  useHashScroll("liquidaciones", !!data);
  if (!data) return null;
  const tx = t.liquidations;

  return (
    <section className="card chart vol lqd-card" id="liquidaciones">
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
        <div className="segmented small" role="radiogroup" aria-label={tx.tfAria}>
          {TFS.map((x) => (
            <button key={x} role="radio" aria-checked={tf === x} className={[x === "1d" && "daily", tf === x && "active"].filter(Boolean).join(" ")} onClick={() => setTf(x)}>
              {t.timeframes[x].short}
            </button>
          ))}
        </div>
        {range.control}
        {/* Los botones de zoom, aquí en pantallas grandes (como en las demás gráficas); en las pequeñas, sobre la gráfica */}
        <span id="lqd-zoom" className="sc-zoom-slot" />
      </div>
      {view && view.time.length > 1 ? (
        <LiqChart v={view} tf={tf} initialBars={range.days === Infinity ? Infinity : Math.round((range.days * DAY) / view.step)} resetKey={`${tf}|${range.days}`} />
      ) : (
        <p className="muted chart-placeholder">{t.noData}</p>
      )}
      <p className="muted small vol-note">{tx.note}</p>
    </section>
  );
}

interface View {
  time: number[];
  long: number[];
  short: number[];
  close: (number | null)[];
  avg: (number | null)[];
  step: number;
  /** Velas con el aviso de riesgo alto de cascada de liquidaciones de largos encendido */
  high: boolean[];
}

/** Desplazable y con zoom como el resto de gráficas (lib/panZoom.ts): empieza mostrando las últimas `initialBars` velas
 * y vuelve a ellas al cambiar `resetKey` (temporalidad o periodo) */
function LiqChart({ v, tf, initialBars, resetKey }: { v: View; tf: Tf; initialBars: number; resetKey: string }) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const tx = t.liquidations;
  const plotH = width < 600 ? 240 : 320;
  const H = PAD_T + plotH + AXIS_H;
  const N = v.time.length;
  // Las cifras de los ejes van pegadas a cada borde: en gráficas anchas, en su margen, fuera del gráfico (a la medida
  // de las de toda la serie, para que no cambie al desplazarla); en estrechas, dentro y sobre las líneas (.axis-in)
  const gutterLabels = useMemo(() => {
    const hiS = Math.max(1, ...v.short);
    const hiL = Math.max(1, ...v.long);
    return { left: niceTicks(-hiL, hiS, 5).map((x) => m(Math.abs(x), 0)), right: priceAxisLabels(v.close) };
  }, [v]);
  const padL = axisGutter(width, gutterLabels.left);
  const padR = axisGutter(width, gutterLabels.right);
  const PAD_L = EDGE + padL;
  const plotW = width - 2 * EDGE - padL - padR;
  const pz = usePanZoom(N, PAD_L, plotW, MIN_SPAN, resetKey, Math.min(N - 1, initialBars));
  const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setZoomSlot(document.getElementById("lqd-zoom")), []);
  const { view, span } = pz;
  // Lo visible, con una vela más a cada lado (se recorta con clipPath)
  const v0 = Math.max(0, Math.ceil(view.start));
  const v1 = Math.min(N - 1, Math.floor(view.end));
  const from = Math.max(0, v0 - 1);
  const to = Math.min(N - 1, v1 + 1);

  // Cortos hacia arriba y largos hacia abajo desde el cero, cada lado con el alto que le toca por su máximo (de lo visible)
  const scale = useMemo(() => {
    const hiS = Math.max(1, ...v.short.slice(v0, v1 + 1));
    const hiL = Math.max(1, ...v.long.slice(v0, v1 + 1));
    const k = plotH / (hiS + hiL);
    const y0 = PAD_T + hiS * k;
    const ticks = niceTicks(-hiL, hiS, 5).filter((x) => x !== 0);
    const prices = v.close.slice(v0, v1 + 1).filter((p): p is number => p !== null);
    const { y: yPrice, ticks: priceTicks } = logPriceScale(prices.length ? prices : [1, 2], PAD_T, plotH);
    return { y: (x: number) => y0 - x * k, y0, ticks, yPrice, priceTicks };
  }, [v, plotH, v0, v1]);
  const slot = plotW / (span + 1);
  const x = (i: number) => PAD_L + (i - view.start + 0.5) * slot;

  const chart = useMemo(() => {
    const w = Math.max(0.6, slot * 0.75);
    const bars = (xs: number[], sign: 1 | -1) => {
      let out = "";
      for (let i = from; i <= to; i++) {
        const val = xs[i];
        if (val > 0) out += `M${(x(i) - w / 2).toFixed(1)},${scale.y0.toFixed(1)}h${w.toFixed(2)}V${scale.y(sign * val).toFixed(1)}h${(-w).toFixed(2)}Z`;
      }
      return out;
    };
    let d = "";
    let pen = false;
    for (let i = from; i <= to; i++) {
      const p = v.close[i];
      if (p === null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${scale.yPrice(p).toFixed(1)}`;
      pen = true;
    }
    // Tramos seguidos con el aviso de riesgo alto: franjas de todo el alto, por detrás
    const high: { x: number; w: number }[] = [];
    for (let i = from; i <= to; i++) {
      if (!v.high[i]) continue;
      let j = i;
      while (j + 1 <= to && v.high[j + 1]) j++;
      high.push({ x: x(i) - slot / 2, w: (j - i + 1) * slot });
      i = j;
    }
    return { shorts: bars(v.short, 1), longs: bars(v.long, -1), price: d, high };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, scale, slot, PAD_L, from, to, view.start]);
  const dateTicks = useMemo(() => dateTickIndexes(v1 - v0 + 1, plotW).map((k) => v0 + k), [v0, v1, plotW]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    // Al arrastrar se mueve la gráfica; si no, la lectura sigue al puntero
    if (pz.handlers.onPointerMove(e)) return;
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.min(v1, Math.max(v0, Math.floor(view.start + (e.clientX - r.left - PAD_L) / slot))));
  };
  const h = hover !== null ? Math.min(Math.max(hover, v0), v1) : v1;
  // −, + e ir al final: en la fila de controles en pantallas grandes y sobre la gráfica en las pequeñas
  const zoomButtons = (cls: string, style?: { left: number }) => (
    <div className={`segmented small chart-zoom ${cls}`} role="group" aria-label="Zoom" style={style}>
      <button type="button" onClick={pz.zoomOut} aria-label={t.history.zoomOut} title={t.history.zoomOut} disabled={!pz.zoomed}>
        −
      </button>
      <button type="button" onClick={pz.zoomIn} aria-label={t.history.zoomIn} title={t.history.zoomIn} disabled={span <= MIN_SPAN + 0.5}>
        +
      </button>
      <ToEndButton onClick={pz.toEnd} disabled={view.end >= N - 1.5} />
    </div>
  );
  const price = v.close[h];
  const avg = v.avg[h];
  const ratio = avg ? v.long[h] / avg : null;

  return (
    <div className="vol-chart" ref={ref}>
      <p className="chart-readout">
        <span className="muted num">{fmtTime(v.time[h], tf, true)}</span>
        <span className="legend legend-price num">
          <BtcIcon size={14} label={tx.legend.price} /> <strong>{price === null ? "—" : usd(price)}</strong>
        </span>
        <span className="legend lqd-long num">
          {tx.legend.long} <strong>{m(v.long[h])}</strong>
          {ratio !== null && ratio >= RATIO_SHOWN && tx.ratio(tx.times(ratio.toLocaleString(locale, { maximumFractionDigits: 1 })))}
        </span>
        <span className="legend lqd-short num">
          {tx.legend.short} <strong>{m(v.short[h])}</strong>
        </span>
        {v.high.length > 0 && (
          <span className={v.high[h] ? "legend lqd-cascade-legend on" : "legend lqd-cascade-legend"} title={tx.cascadeTitle}>
            {tx.cascadeLegend}
          </span>
        )}
      </p>
      <div style={{ position: "relative" }}>
      {zoomSlot && createPortal(zoomButtons("sc-zoom-header"), zoomSlot)}
      {zoomButtons(zoomSlot ? "sc-zoom-overlay" : "sc-zoom-overlay always", { left: PAD_L + (padL ? INSET : 40) })}
      <svg
        ref={pz.svgRef}
        width={width}
        height={H}
        role="img"
        aria-label={tx.chartAria}
        className="sc-pannable"
        onPointerDown={pz.handlers.onPointerDown}
        onPointerMove={onMove}
        onPointerUp={pz.handlers.onPointerEnd}
        onPointerCancel={pz.handlers.onPointerEnd}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id="lqd-plot">
            <rect x={PAD_L} y={0} width={plotW} height={PAD_T + plotH} />
          </clipPath>
        </defs>
        {scale.ticks.map((tv) => (
          <g key={tv}>
            <line x1={PAD_L} x2={PAD_L + plotW} y1={scale.y(tv)} y2={scale.y(tv)} className="grid" />
          </g>
        ))}
        <line x1={PAD_L} x2={PAD_L + plotW} y1={scale.y0} y2={scale.y0} className="lqd-zero" />
        <g clipPath="url(#lqd-plot)">
          {chart.high.map((b) => (
            <rect key={b.x} x={b.x} width={Math.max(1, b.w)} y={PAD_T} height={plotH} className="lqd-cascade-high" />
          ))}
          <path d={chart.shorts} className="lqd-short" />
          <path d={chart.longs} className="lqd-long" />
          <path d={chart.price} className="line-price" />
        </g>
        <g className="axis-in">
          {scale.ticks.map((tv) => (
            <text key={tv} x={EDGE + INSET} y={scale.y(tv) + 4} className="axis">
              {m(Math.abs(tv), 0)}
            </text>
          ))}
          {scale.priceTicks.map((p) => (
            <text key={p} x={width - EDGE - INSET} y={scale.yPrice(p) + 4} className="axis" textAnchor="end">
              {shortUsd(p)}
            </text>
          ))}
        </g>
        {dateTicks.map((i, k) => (
          <text key={i} x={x(i)} y={H - 6} className="axis" textAnchor={k === 0 ? "start" : k === dateTicks.length - 1 ? "end" : "middle"}>
            {fmtTime(v.time[i], tf, false)}
          </text>
        ))}
        {hover !== null && (
          <>
            <line x1={x(h)} x2={x(h)} y1={PAD_T} y2={PAD_T + plotH} className="crosshair" />
            {price !== null && <circle cx={x(h)} cy={scale.yPrice(price)} r="3.5" className="dot-price" />}
          </>
        )}
      </svg>
      </div>
    </div>
  );
}

