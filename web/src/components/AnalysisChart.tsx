import { useMemo, useState, type PointerEvent } from "react";
import { t } from "../i18n";
import type { Analysis, ChartTf, Direction } from "../lib/analysis";
import { axisPad, fmtTime, niceTicks, shortUsd, usd, useWidth } from "../lib/chart";
import type { Candle } from "../types";
import { lineAt, trendLines } from "../lib/trendlines";
import type { Layer } from "./LayersMenu";
import { BtcIcon } from "./BtcIcon";

const PAD_L = 4;
const PAD_T = 10;
const AXIS_H = 20;
// Parte derecha del gráfico, sin velas, para las flechas, en los análisis anteriores al 13 dic 2026 (el primer tramo, las
// próximas horas, y el resto, 1-2 días). En los demás mide las velas de 4 h hasta el próximo análisis
const AHEAD = 0.3;
const HOURS_PART = 0.45;

/**
 * Velas de 4 h con las zonas del análisis (soportes en verde, resistencias en rojo, más intensas las fuertes) y, desde
 * el último precio, una flecha continua hacia el objetivo más probable de las próximas horas que sigue hasta el de 1-2
 * días, y otra discontinua hacia el alternativo. La línea corta discontinua marca el precio que invalidaría el escenario
 * de las próximas horas. Las velas posteriores al análisis (`after`), muy transparentes, muestran lo que ha hecho el
 * precio desde entonces, en la zona de los escenarios. En 1 h o en 4 h (`tf`).
 */
export function AnalysisChart({ analysis: a, candles, after, tf, hidden = [] }: { analysis: Analysis; candles: Candle[]; after?: Candle[]; tf: ChartTf; hidden?: Layer[] }) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const on = (l: Layer) => !hidden.includes(l);
  const tx = t.analysis;

  // Horas de cada vela; en 1 h, 5 días (2,5 en móvil) y en 4 h, 16 (9 en móvil)
  const tfHours = tf === "1h" ? 1 : 4;
  const n = Math.min(candles.length, tf === "1h" ? (width < 520 ? 60 : 120) : width < 520 ? 54 : 96);
  const shown = candles.slice(-n);
  const H = width < 520 ? 300 : 400;
  const plotH = H - PAD_T - AXIS_H;
  const days = a.outlook_days;
  const last = shown.at(-1)!;
  // Velas del escenario, hasta el próximo análisis: la zona de la derecha mide exactamente eso (0 en los análisis con
  // valoración a 1-2 días, que usan AHEAD)
  const hk = !days ? Math.max(1, Math.ceil(a.outlook.horizon_hours / tfHours)) : 0;
  // La de la vela del análisis, completa, va en su hueco, debajo de la congelada; las siguientes, a continuación, las que
  // caben en la zona de los escenarios, con el mismo paso que las demás
  const same = after?.find((c) => c.time === last.time);
  const post = (after ?? []).filter((c) => c.time > last.time).slice(0, hk || Math.max(0, Math.floor((n * AHEAD) / (1 - AHEAD)) - 1));
  const m = post.length;
  const all = m ? [...shown, ...post] : shown;

  const chart = useMemo(() => {
    // Escala: las velas, las dos zonas más cercanas de cada lado y los precios de los escenarios
    const near = a.levels.filter((l) => /[12]$/.test(l.id));
    const vals = [
      ...all.flatMap((c) => [c.high, c.low]),
      ...(same ? [same.high, same.low] : []),
      ...near.flatMap((l) => [l.low, l.high]),
      a.outlook.target,
      a.alternative.target,
      ...(days ? [days.target] : []),
      ...(a.outlook.invalidation ? [a.outlook.invalidation] : []),
      ...(a.outlook.range ?? []),
    ];
    const pad = (Math.max(...vals) - Math.min(...vals)) * 0.06;
    const lo = Math.min(...vals) - pad;
    const hi = Math.max(...vals) + pad;
    const y = (v: number) => PAD_T + plotH - ((v - lo) / (hi - lo)) * plotH;
    return { y, lo, hi, ticks: niceTicks(lo, hi, 5) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, shown[0]?.time, last.close, plotH, m, all.at(-1)?.close, same?.high, same?.low]);

  const { y } = chart;
  const plotW = width - PAD_L - axisPad(chart.ticks.map(shortUsd));
  // El hueco de las velas del escenario (hk), con el mismo paso
  const candlesW = plotW * (hk ? n / (n + hk) : 1 - AHEAD);
  const step = candlesW / n;
  const x = (i: number) => PAD_L + (i + 0.5) * step;
  const xNow = x(n - 1);
  const xEnd = PAD_L + plotW - 8;
  // Con valoración a 1-2 días (análisis anteriores al 13 dic 2026), el primer tramo es una parte fija. Sin ella, la
  // flecha, el rango y la invalidación acaban en la última vela del escenario, al final de la zona de la derecha
  const xMid = days ? xNow + (xEnd - xNow) * HOURS_PART : hk ? x(n - 1 + hk) : xEnd;
  const bodyW = Math.max(1, step * 0.62);
  // Liquidez pendiente de la temporalidad del gráfico, solo la que cae dentro de la escala (los imbalances no se dibujan)
  const allPools = (a.liquidity?.pools[tf] ?? []).filter((p) => p.price >= chart.lo && p.price <= chart.hi);
  // Niveles de Fibonacci de los que sale algún objetivo o invalidación: líneas, no zonas
  const allFibs = (a.fibonacci ?? []).filter((f) => f.price >= chart.lo && f.price <= chart.hi);
  // x de la vela de un día (AAAA-MM-DD); si es anterior a las mostradas, el borde izquierdo
  const xAt = (d: string) => {
    const k = shown.findIndex((c) => c.time >= Date.parse(`${d}T00:00:00Z`));
    return k <= 0 ? PAD_L : x(k);
  };
  const h = hover ?? n - 1;
  const hc = all[h];
  // Líneas de tendencia de 4 h (prueba): con las velas congeladas del análisis, sin lo que vino después; se prolongan
  // sobre las velas posteriores para ver si las respetó
  // Como en la gráfica del precio (en 1 h y 4 h): rectas en escala logarítmica, para que toquen los mismos puntos; en esta
  // escala lineal se dibujan vela a vela
  const allLines = useMemo(() => trendLines(candles, 3, false, true), [candles]);
  const lines = on("trendlines") ? allLines : [];
  const pools = on("liquidity") ? allPools : [];
  const fibs = on("fibonacci") ? allFibs : [];
  const off = candles.length - n;
  const cls = (d: Direction) => (d === "alcista" ? "up" : d === "bajista" ? "down" : "flat");

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - PAD_L) / step);
    setHover(i >= 0 && i < n + m ? i : null);
  };

  // Curva suave de un precio a otro
  const arrow = (x0: number, from: number, x1: number, to: number, d: Direction, primary: boolean) => {
    const y0 = y(from);
    const y1 = y(to);
    const path = `M${x0},${y0} C${x0 + (x1 - x0) * 0.45},${y0} ${x1 - (x1 - x0) * 0.4},${y1} ${x1},${y1}`;
    return <path d={path} className={`an-arrow ${cls(d)}${primary ? " primary" : ""}`} markerEnd={`url(#an-head-${cls(d)})`} />;
  };

  return (
    <div className="an-chart" ref={ref}>
      <p className="chart-readout">
        <span className="muted num">{fmtTime(hc.time, tf, true)}</span>
        <span className="legend legend-price num">
          <BtcIcon size={14} label={tx.close} /> <strong>{usd(hc.close)}</strong>
        </span>
        {h >= n && <span className="muted small">{tx.afterTag}</span>}
        <span className="muted small">{tx.legendStyle}</span>
        {pools.length > 0 && <span className="muted small">{tx.legendLiquidity}</span>}
        {lines.length > 0 && <span className="muted small">{tx.legendTrendlineShort}</span>}
      </p>
      <svg width={width} height={H} role="img" aria-label={tx.chartAria} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          {(["up", "down", "flat"] as const).map((c) => (
            <marker key={c} id={`an-head-${c}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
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

        {a.levels
          .filter((l) => l.high >= chart.lo && l.low <= chart.hi)
          .map((l) => {
            const top = y(Math.min(l.high, chart.hi));
            const bottom = y(Math.max(l.low, chart.lo));
            return (
              <g key={l.id} className={`an-zone ${l.kind}`}>
                <rect x={PAD_L} width={plotW} y={top} height={Math.max(2, bottom - top)} />
                <text x={PAD_L + 6} y={top + 12}>{l.id}</text>
              </g>
            );
          })}

        {/* Liquidez pendiente (líneas discontinuas) de esta temporalidad, desde su vela */}
        {pools.map((p) => {
          const x0 = xAt(p.dates[0]);
          const right = PAD_L + candlesW - 4;
          return (
            <g key={`${p.side}-${p.price}`} className="an-liq">
              <line x1={x0} x2={right} y1={y(p.price)} y2={y(p.price)} />
              <text x={right} y={y(p.price) + (p.side === "above" ? -4 : 11)} textAnchor="end">
                {p.equal_levels ? (p.side === "above" ? tx.equalHighs : tx.equalLows) : tx.liquidityLabel}
              </text>
            </g>
          );
        })}

        {fibs.map((f) => (
          <g key={`${f.timeframe}-${f.leg}-${f.ratio}`} className="an-fib">
            {/* Desde el día en que empieza el tramo (o el borde izquierdo, si es anterior a las velas mostradas) */}
            <line x1={f.from ? xAt(f.from) : PAD_L} x2={PAD_L + plotW} y1={y(f.price)} y2={y(f.price)} />
            {/* Centrada en la zona de velas: a la derecha la tapaban los rótulos de los plazos ("Próximas … h", "1-2 días") */}
            <text x={PAD_L + candlesW / 2} y={y(f.price) - 4} textAnchor="middle">
              {tx.fibLabel(f.ratio, f.timeframe, f.leg === "correction", usd(f.price))}
            </text>
          </g>
        ))}

        <>
            <rect x={PAD_L + candlesW} width={plotW - candlesW} y={PAD_T} height={plotH} className="an-ahead" />
            {/* En pantallas estrechas los tramos no dan para la etiqueta larga */}
            <text x={(xNow + xMid) / 2} y={PAD_T + 14} className="axis" textAnchor="middle">
              {xMid - xNow < 90 ? tx.aheadShort(a.outlook.horizon_hours) : tx.ahead(a.outlook.horizon_hours)}
            </text>
            {days && (
              <>
                <line x1={xMid} x2={xMid} y1={PAD_T} y2={PAD_T + plotH} className="grid grid-ref" />
                <text x={(xMid + xEnd) / 2} y={PAD_T + 14} className="axis" textAnchor="middle">
                  {xEnd - xMid < 70 ? tx.daysShort : tx.days}
                </text>
              </>
            )}
        </>

        <clipPath id="an-plot">
          <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} />
        </clipPath>
        {lines.map((l) => {
          const i0 = Math.max(l.i1, off);
          const i1 = off + n - 1 + m;
          const b = l.broken !== null && l.broken >= off ? l.broken : null;
          return (
            <g key={l.kind} className={`an-tline ${l.kind}${l.provisional ? " provisional" : ""}`} clipPath="url(#an-plot)">
              <path d={Array.from({ length: i1 - i0 + 1 }, (_, k) => `${k ? "L" : "M"}${x(i0 + k - off).toFixed(1)},${y(lineAt(l, i0 + k)).toFixed(1)}`).join("")} />
              {[l.i1, l.i2].filter((i) => i >= off).map((i) => (
                <circle key={i} cx={x(i - off)} cy={y(lineAt(l, i))} r="2.5" />
              ))}
              {b !== null && <circle cx={x(b - off)} cy={y(lineAt(l, b))} r="4" className={l.confirmed ? "break confirmed" : "break"} />}
            </g>
          );
        })}

        {/* La de la vela del análisis, completa, primero: queda debajo de la congelada */}
        {[...(same ? [{ c: same, i: n - 1, faded: true }] : []), ...all.map((c, i) => ({ c, i, faded: i >= n }))].map(({ c, i, faded }) => {
          const up = c.close >= c.open;
          return (
            <g key={`${c.time}-${faded}`} className={`an-candle ${up ? "up" : "down"}${faded ? " after" : ""}`}>
              <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} />
              <rect x={x(i) - bodyW / 2} width={bodyW} y={y(Math.max(c.open, c.close))} height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} />
            </g>
          );
        })}

        {a.outlook.invalidation !== null && (
          <g className="an-invalid">
            <line x1={xNow + 6} x2={xMid} y1={y(a.outlook.invalidation)} y2={y(a.outlook.invalidation)} />
            <text x={xMid} y={y(a.outlook.invalidation) + (a.outlook.invalidation > last.close ? -5 : 13)} textAnchor="end">
              {tx.invalidation}
            </text>
          </g>
        )}
        <>
            {arrow(xNow, last.close, xMid, a.alternative.target, a.alternative.direction, false)}
            {days && arrow(xMid, a.outlook.target, xEnd, days.target, days.direction, true)}
            {/* Un lateral con rango: una banda entre sus bordes en lugar de la flecha */}
            {a.outlook.range ? (
              <g className="an-range">
                <rect x={xNow + 6} width={xMid - xNow - 6} y={y(a.outlook.range[1])} height={Math.max(1, y(a.outlook.range[0]) - y(a.outlook.range[1]))} />
                <text x={xMid - 4} y={y(a.outlook.range[1]) - 5} textAnchor="end">
                  {tx.rangeLabel}
                </text>
              </g>
            ) : (
              arrow(xNow, last.close, xMid, a.outlook.target, a.outlook.direction, true)
            )}
            {days && <circle cx={xMid} cy={y(a.outlook.target)} r="3" className={`an-node ${cls(a.outlook.direction)}`} />}
        </>
        {/* El precio al publicarse, de donde salen las flechas: solo sin velas posteriores (con ellas ya se ve el recorrido) */}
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
