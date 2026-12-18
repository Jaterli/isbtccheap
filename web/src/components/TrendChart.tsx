import { useMemo, useState, type PointerEvent } from "react";
import { t } from "../i18n";
import type { Direction, Trend, TrendTf } from "../lib/analysis";
import { axisPad, fmtTime, niceTicks, shortUsd, usd, useWidth } from "../lib/chart";
import type { Candle } from "../types";
import { BtcIcon } from "./BtcIcon";

const PAD_L = 4;
const PAD_T = 10;
const AXIS_H = 20;
// Parte derecha, sin velas, para las flechas y las velas posteriores a la revisión: en diario, 4 semanas (el plazo de los
// escenarios); en 4 h, la semana hasta la siguiente revisión
const AHEAD_CANDLES: Record<TrendTf, number> = { "1d": 28, "4h": 42 };

/**
 * Velas diarias (unos 6 meses; 3 en móvil) o de 4 h (20 días; 10 en móvil) hasta la revisión de la tendencia de fondo,
 * con sus dos niveles de revisión (los cierres diarios que la harían revisar) y, desde el último precio, una flecha
 * continua hacia lo más probable en 2-4 semanas y otra discontinua hacia la alternativa. Las velas posteriores a la revisión (`after`), muy
 * transparentes, muestran lo que ha hecho el precio desde entonces, como en el gráfico del análisis.
 */
export function TrendChart({ trend, candles, after, tf }: { trend: Trend; candles: Candle[]; after?: Candle[]; tf: TrendTf }) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const tx = t.analysis;

  const n = Math.min(candles.length, tf === "1d" ? (width < 520 ? 90 : 180) : width < 520 ? 60 : 120);
  const shown = candles.slice(-n);
  const H = width < 520 ? 260 : 340;
  const plotH = H - PAD_T - AXIS_H;
  const last = shown.at(-1)!;
  const hk = AHEAD_CANDLES[tf];
  // La de la vela de la revisión, completa, va en su hueco, debajo de la congelada; las siguientes, a continuación, las
  // que caben en la zona de la derecha
  const same = after?.find((c) => c.time === last.time);
  const post = (after ?? []).filter((c) => c.time > last.time).slice(0, hk);
  const m = post.length;
  const all = m ? [...shown, ...post] : shown;

  // Las líneas: los dos niveles de revisión (sin las referencias de máximo histórico y de 12 meses, que suelen quedar lejos)
  const lines = useMemo(
    () => [
      { key: "above", price: trend.review_above.price, label: tx.trendReviewAbove(usd(trend.review_above.price)), cls: "an-review above" },
      { key: "below", price: trend.review_below.price, label: tx.trendReviewBelow(usd(trend.review_below.price)), cls: "an-review below" },
    ],
    [trend, tx],
  );

  const chart = useMemo(() => {
    const vals = [
      ...all.flatMap((c) => [c.high, c.low]),
      ...(same ? [same.high, same.low] : []),
      ...lines.map((l) => l.price),
      ...[trend.outlook, trend.alternative].flatMap((s) => (s ? [s.target] : [])),
    ];
    const pad = (Math.max(...vals) - Math.min(...vals)) * 0.06;
    const lo = Math.min(...vals) - pad;
    const hi = Math.max(...vals) + pad;
    const y = (v: number) => PAD_T + plotH - ((v - lo) / (hi - lo)) * plotH;
    return { y, ticks: niceTicks(lo, hi, 5) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown[0]?.time, last.close, lines, plotH, trend, m, all.at(-1)?.close, same?.high, same?.low]);

  const { y } = chart;
  const plotW = width - PAD_L - axisPad(chart.ticks.map(shortUsd));
  const ahead = trend.outlook && trend.alternative;
  const candlesW = plotW * (n / (n + hk));
  const step = candlesW / n;
  const x = (i: number) => PAD_L + (i + 0.5) * step;
  const bodyW = Math.max(1, step * 0.62);
  const h = hover ?? n - 1;
  const hc = all[h];
  const xNow = x(n - 1);
  const xEnd = x(n - 1 + hk);
  const cls = (d: Direction) => (d === "alcista" ? "up" : d === "bajista" ? "down" : "flat");
  // Curva suave de un precio a otro, como en el gráfico del análisis
  const arrow = (to: number, d: Direction, primary: boolean) => {
    const y0 = y(last.close);
    const y1 = y(to);
    const path = `M${xNow},${y0} C${xNow + (xEnd - xNow) * 0.45},${y0} ${xEnd - (xEnd - xNow) * 0.4},${y1} ${xEnd},${y1}`;
    return <path d={path} className={`an-arrow ${cls(d)}${primary ? " primary" : ""}`} markerEnd={`url(#tr-head-${cls(d)})`} />;
  };

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - PAD_L) / step);
    setHover(i >= 0 && i < n + m ? i : null);
  };

  return (
    <div className="an-chart an-trend-chart" ref={ref}>
      <p className="chart-readout">
        <span className="muted num">{fmtTime(hc.time, tf, true)}</span>
        <span className="legend legend-price num">
          <BtcIcon size={14} label={tx.close} /> <strong>{usd(hc.close)}</strong>
        </span>
        {h >= n && <span className="muted small">{tx.afterTag}</span>}
        <span className="muted small">{tx.trendLegend}</span>
        {ahead && <span className="muted small">{tx.legendStyle}</span>}
      </p>
      <svg width={width} height={H} role="img" aria-label={tx.trendChartAria} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {/* Puntas propias: los id del gráfico del análisis están en la misma página */}
        <defs>
          {(["up", "down", "flat"] as const).map((c) => (
            <marker key={c} id={`tr-head-${c}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 Z" className={`an-head ${c}`} />
            </marker>
          ))}
        </defs>
        {chart.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD_L} x2={PAD_L + plotW} y1={y(v)} y2={y(v)} className="grid" />
            <text x={PAD_L + plotW + 6} y={y(v) + 4} className="axis">{shortUsd(v)}</text>
          </g>
        ))}

        {lines.map((l) => (
          <g key={l.key} className={l.cls}>
            <line x1={PAD_L} x2={PAD_L + plotW} y1={y(l.price)} y2={y(l.price)} />
            {/* Encima de la línea, salvo el nivel de abajo, que va debajo para no chocar con las velas */}
            <text x={PAD_L + 6} y={y(l.price) + (l.key === "below" ? 12 : -4)}>{l.label}</text>
          </g>
        ))}

        <rect x={PAD_L + candlesW} width={plotW - candlesW} y={PAD_T} height={plotH} className="an-ahead" />
        {ahead && (
          <text x={(xNow + xEnd) / 2} y={PAD_T + 14} className="axis" textAnchor="middle">
            {tf === "1d" ? tx.trendAhead : tx.trendAheadWeek}
          </text>
        )}

        {/* La de la vela de la revisión, completa, primero: queda debajo de la congelada */}
        {[...(same ? [{ c: same, i: n - 1, faded: true }] : []), ...all.map((c, i) => ({ c, i, faded: i >= n }))].map(({ c, i, faded }) => {
          const up = c.close >= c.open;
          return (
            <g key={`${c.time}-${faded}`} className={`an-candle ${up ? "up" : "down"}${faded ? " after" : ""}`}>
              <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} />
              <rect x={x(i) - bodyW / 2} width={bodyW} y={y(Math.max(c.open, c.close))} height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} />
            </g>
          );
        })}
        {trend.outlook && trend.alternative && (
          <>
            {arrow(trend.alternative.target, trend.alternative.direction, false)}
            {arrow(trend.outlook.target, trend.outlook.direction, true)}
          </>
        )}
        {/* El precio de la revisión, de donde salen las flechas: solo sin velas posteriores (con ellas ya se ve el recorrido) */}
        {m === 0 && !same && <circle cx={xNow} cy={y(last.close)} r="4" className="dot-price" />}

        {[0, Math.floor(n / 2), n - 1].map((i, k) => (
          <text key={i} x={x(i)} y={H - 4} className="axis" textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}>
            {fmtTime(shown[i].time, tf, false)}
          </text>
        ))}

        {hover !== null && <line x1={x(h)} x2={x(h)} y1={PAD_T} y2={PAD_T + plotH} className="crosshair" />}
      </svg>
    </div>
  );
}
