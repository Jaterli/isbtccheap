import { useMemo, useState, type PointerEvent } from "react";
import { t } from "../i18n";
import { dateTickIndexes, fmtTime, linePath, logPriceScale, shortUsd, usd, useWidth } from "../lib/chart";
import type { ValuationSeries } from "../lib/valuation";

// 2 px a cada lado: las cifras del eje van dentro del gráfico, pegadas al borde derecho y sobre las líneas (con un
// contorno del color de la tarjeta, .axis-in), como en las gráficas de métricas
const PAD_L = 2;
const INSET = 4;
const PAD_T = 10;
const AXIS_H = 22;

export function ValuationChart({ data }: { data: ValuationSeries }) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);

  const plotH = width < 600 ? 280 : 380;
  // Sin el techo del corredor ni los precios realizados (de céntimos en 2010), que estirarían la escala: se recortan
  const scale = useMemo(
    () => logPriceScale([...data.price, ...data.wma200, ...data.trend, ...data.low].filter((v): v is number => v !== null), PAD_T, plotH),
    [data, plotH],
  );
  const plotW = width - 2 * PAD_L;
  const H = PAD_T + plotH + AXIS_H;
  const N = data.time.length;
  const x = (i: number) => PAD_L + (N > 1 ? (i / (N - 1)) * plotW : 0);

  const chart = useMemo(() => {
    const { y, ticks } = scale;
    const pt = (i: number, v: number) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    const corridor = N
      ? `M${data.high.map((v, i) => pt(i, v)).join("L")}L${data.low.map((_, k) => pt(N - 1 - k, data.low[N - 1 - k])).join("L")}Z`
      : "";
    return {
      y,
      ticks,
      corridor,
      high: linePath(data.high, x, y),
      low: linePath(data.low, x, y),
      trend: linePath(data.trend, x, y),
      wma: linePath(data.wma200, x, y),
      realized: linePath(data.realized, x, y),
      sth: linePath(data.sth, x, y),
      sthLow: linePath(data.sthLow, x, y),
      price: linePath(data.price, x, y),
    };
  }, [data, scale, plotW]);

  const dateTicks = useMemo(() => dateTickIndexes(N, plotW), [N, plotW]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.min(N - 1, Math.max(0, Math.round(((e.clientX - r.left - PAD_L) / plotW) * (N - 1)))));
  };

  const h = hover ?? N - 1;
  const tx = t.valuation;
  const readout: [string, number | null][] = [
    ["price", data.price[h]],
    ["realized", data.realized[h]],
    ["sth", data.sth[h]],
    ["sthLow", data.sthLow[h]],
    ["wma", data.wma200[h]],
    ["trend", data.trend[h]],
  ];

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
      <svg width={width} height={H} role="img" aria-label={tx.chartAria} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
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
          <path d={chart.corridor} className="val-corridor" />
          <path d={chart.high} className="val-edge" />
          <path d={chart.low} className="val-edge" />
          <path d={chart.trend} className="val-line val-trend" />
          <path d={chart.wma} className="val-line val-wma" />
          <path d={chart.realized} className="val-line val-realized" />
          <path d={chart.sth} className="val-line val-sth" />
          <path d={chart.sthLow} className="val-line val-sthLow" />
          <path d={chart.price} className="line-price" />
        </g>
        <g className="axis-in">
          {chart.ticks.map((p) => (
            <text key={p} x={PAD_L + plotW - INSET} y={chart.y(p) + 4} className="axis" textAnchor="end">{shortUsd(p)}</text>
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
  );
}
