import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import { axisGutter, dateTickIndexes, fmtTime, linePath, logPriceScale, priceAxisLabels, shortUsd, usd, useWidth } from "../lib/chart";
import { usePanZoom } from "../lib/panZoom";
import type { ValuationSeries } from "../lib/valuation";
import { ToEndButton } from "./ToEndButton";

// 2 px a cada lado: las cifras del eje van pegadas al borde derecho; en gráficas anchas, en su margen (axisGutter), y en
// estrechas, dentro del gráfico y sobre las líneas (con un contorno del color de la tarjeta, .axis-in), como en las
// gráficas de métricas
const PAD_L = 2;
const INSET = 4;
const PAD_T = 10;
const AXIS_H = 22;
const DAY = 86_400_000;
// Lo mínimo a la vista con el zoom: un mes
const MIN_SPAN = 30;
/** Las bandas que se pueden mostrar u ocultar (el precio, siempre); trend incluye el corredor de la power law */
export const VAL_BANDS = ["realized", "sth", "sthLow", "lth", "mvrvLow", "wma", "trend"] as const;
export type ValBand = (typeof VAL_BANDS)[number];

/**
 * Precio y niveles de valoración, desplazable y con zoom como el score frente al precio (lib/panZoom.ts): recibe toda la
 * serie y empieza mostrando los últimos `initialDays` días (el periodo elegido); vuelve a ellos al cambiar `resetKey`. Los
 * botones de zoom van en `zoomSlot` (la cabecera de la tarjeta) en pantallas grandes y sobre el gráfico en las pequeñas.
 */
export function ValuationChart({
  data,
  initialDays = Infinity,
  resetKey = "",
  zoomSlot,
  shown = new Set(VAL_BANDS),
}: {
  data: ValuationSeries;
  initialDays?: number;
  resetKey?: string;
  zoomSlot?: string;
  shown?: Set<ValBand>;
}) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);

  const N = data.time.length;
  const plotH = width < 600 ? 280 : 380;
  // El margen del eje, a la medida de las cifras de toda la serie: no cambia al desplazarla ni con el zoom
  const axisLabels = useMemo(() => priceAxisLabels([...data.price, ...data.wma200, ...data.trend]), [data]);
  const plotW = width - 2 * PAD_L - axisGutter(width, axisLabels);
  const H = PAD_T + plotH + AXIS_H;
  // El periodo elegido, en puntos (días) desde el final
  const initialSpan = useMemo(() => {
    if (!Number.isFinite(initialDays) || !N) return Infinity;
    const from = data.time[N - 1] - initialDays * DAY;
    const i = data.time.findIndex((x) => x >= from);
    return i < 0 ? Infinity : N - 1 - i;
  }, [data.time, N, initialDays]);
  const pz = usePanZoom(N, PAD_L, plotW, MIN_SPAN, `${data.time[0]}|${resetKey}`, initialSpan);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(zoomSlot ? document.getElementById(zoomSlot) : null), [zoomSlot]);
  const { view, span } = pz;
  // Lo visible, con un punto más a cada lado para que las líneas lleguen al borde (se recortan con clipPath)
  const v0 = Math.ceil(view.start);
  const v1 = Math.floor(view.end);
  const from = Math.max(0, v0 - 1);
  const to = Math.min(N - 1, v1 + 1);
  const x = (i: number) => PAD_L + (span > 0 ? ((i - view.start) / span) * plotW : 0);

  // La escala, con lo visible. Sin el techo del corredor ni los precios realizados (de céntimos en 2010), que estirarían
  // la escala: se recortan
  const scale = useMemo(() => {
    const vis = <T,>(a: T[]) => a.slice(v0, v1 + 1);
    // Solo con las bandas a la vista (la power law y la media de 200 semanas, si están): sin ellas, la escala se ajusta al precio
    const vals = [...vis(data.price), ...(shown.has("wma") ? vis(data.wma200) : []), ...(shown.has("trend") ? [...vis(data.trend), ...vis(data.low)] : [])];
    return logPriceScale(vals.filter((v): v is number => v !== null), PAD_T, plotH);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, v0, v1, plotH, shown.has("wma"), shown.has("trend")]);

  const chart = useMemo(() => {
    const { y, ticks } = scale;
    const xs = (k: number) => x(from + k);
    const line = (a: (number | null)[]) => linePath(a.slice(from, to + 1), xs, y);
    const pt = (i: number, v: number) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    const idx = Array.from({ length: to - from + 1 }, (_, k) => from + k);
    const corridor = idx.length
      ? `M${idx.map((i) => pt(i, data.high[i])).join("L")}L${[...idx].reverse().map((i) => pt(i, data.low[i])).join("L")}Z`
      : "";
    return {
      y,
      ticks,
      corridor,
      high: line(data.high),
      low: line(data.low),
      trend: line(data.trend),
      wma: line(data.wma200),
      realized: line(data.realized),
      sth: line(data.sth),
      lth: line(data.lth),
      sthLow: line(data.sthLow),
      mvrvLow: line(data.mvrvLow),
      price: line(data.price),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, scale, plotW, from, to, view.start, span]);

  const dateTicks = useMemo(() => dateTickIndexes(v1 - v0 + 1, plotW).map((k) => v0 + k), [v0, v1, plotW]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    // Al arrastrar se mueve la gráfica; si no, la lectura sigue al puntero
    if (pz.handlers.onPointerMove(e)) return;
    setHover(Math.min(v1, Math.max(v0, pz.indexAt(e.clientX))));
  };

  const h = hover !== null ? Math.min(Math.max(hover, v0), v1) : v1;
  const tx = t.valuation;
  const readout: [string, number | null][] = (
    [
      ["price", data.price[h]],
      ["realized", data.realized[h]],
      ["sth", data.sth[h]],
      ["sthLow", data.sthLow[h]],
      ["lth", data.lth[h]],
      ["mvrvLow", data.mvrvLow[h]],
      ["wma", data.wma200[h]],
      ["trend", data.trend[h]],
    ] as [string, number | null][]
  ).filter(([k]) => k === "price" || shown.has(k as ValBand));
  // −, + e ir al final, como en las demás gráficas desplazables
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

  return (
    <div className="vol-chart" ref={ref}>
      <p className="chart-readout">
        <span className="muted num">{fmtTime(data.time[h], "1d", true)}</span>
        {readout.map(
          ([k, v]) =>
            v !== null && (
              <span key={k} className={`legend val-${k} num`}>
                {tx.legend[k]} <strong>{usd(v)}</strong>
              </span>
            ),
        )}
      </p>
      {slot && createPortal(zoomButtons("sc-zoom-header"), slot)}
      <div style={{ position: "relative" }}>
        {zoomButtons(slot ? "sc-zoom-overlay" : "sc-zoom-overlay always", { left: PAD_L + INSET })}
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
            <clipPath id="val-plot">
              <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} />
            </clipPath>
          </defs>
          {chart.ticks.map((p) => (
            <g key={p}>
              <line x1={PAD_L} x2={PAD_L + plotW} y1={chart.y(p)} y2={chart.y(p)} className="grid" />
            </g>
          ))}
          <g clipPath="url(#val-plot)">
            {shown.has("trend") && (
              <>
                <path d={chart.corridor} className="val-corridor" />
                <path d={chart.high} className="val-edge" />
                <path d={chart.low} className="val-edge" />
                <path d={chart.trend} className="val-line val-trend" />
              </>
            )}
            {shown.has("wma") && <path d={chart.wma} className="val-line val-wma" />}
            {shown.has("realized") && <path d={chart.realized} className="val-line val-realized" />}
            {shown.has("sth") && <path d={chart.sth} className="val-line val-sth" />}
            {shown.has("sthLow") && <path d={chart.sthLow} className="val-line val-sthLow" />}
            {shown.has("lth") && <path d={chart.lth} className="val-line val-lth" />}
            {shown.has("mvrvLow") && <path d={chart.mvrvLow} className="val-line val-mvrvLow" />}
            <path d={chart.price} className="line-price" />
          </g>
          <g className="axis-in">
            {chart.ticks.map((p) => (
              <text key={p} x={width - PAD_L - INSET} y={chart.y(p) + 4} className="axis" textAnchor="end">{shortUsd(p)}</text>
            ))}
          </g>

          {dateTicks.map((i, k) => (
            <text key={i} x={x(i)} y={H - 6} className="axis" textAnchor={k === 0 ? "start" : k === dateTicks.length - 1 ? "end" : "middle"}>
              {fmtTime(data.time[i], "1d", false)}
            </text>
          ))}
          {hover !== null && (
            <>
              <line x1={x(h)} x2={x(h)} y1={PAD_T} y2={PAD_T + plotH} className="crosshair" />
              <circle cx={x(h)} cy={chart.y(data.price[h])} r="3.5" className="dot-price" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
