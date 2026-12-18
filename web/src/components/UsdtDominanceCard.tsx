import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { locale, t } from "../i18n";
import { axisGutter, dateTickIndexes, fmtTime, linePath, logPriceScale, priceAxisLabels, shortUsd, usd, useWidth } from "../lib/chart";
import { getJson } from "../lib/data";
import { usePanZoom } from "../lib/panZoom";
import type { BandsJson } from "../lib/valuation";
import { InfoTip } from "./InfoTip";
import { Rich } from "./Rich";
import { ToEndButton } from "./ToEndButton";

/** usdt_dominance.json de news/collect_usdt_dominance.py: [fecha, USDT.D en %, fuente] (w y d: aproximado; cg: CoinGecko) */
interface UsdtJson {
  points: [string, number, "w" | "d" | "cg"][];
}
const URL = `${import.meta.env.BASE_URL}news/usdt_dominance.json`;
const DAY = 86_400_000;
// Desde 2018: antes USDT era casi nulo (un 0,1 % del mercado) y el ratio, enorme, aplastaría la escala
const FROM = Date.UTC(2018, 0, 1);
// Los mínimos de ciclo con el ratio: el más bajo a ±15 días de cada uno marca la zona de suelos
const CYCLE_LOWS = ["2018-12-15", "2020-03-12", "2022-11-09"];

const PAD_L = 2;
const INSET = 4;
const PAD_T = 10;
const AXIS_H = 22;
const MIN_SPAN = 60;

interface Series {
  time: number[];
  usdtd: number[];
  price: number[];
  ratio: number[];
  /** Si el USDT.D de ese día es aproximado (el histórico reconstruido) o de CoinGecko */
  approx: boolean[];
}

/** Serie diaria: el precio de cierre (bands.json) y el USDT.D interpolado (en escala logarítmica) entre sus puntos */
function build(u: UsdtJson, b: BandsJson): Series {
  const start = Date.parse(`${b.start}T00:00:00Z`);
  const pts = u.points.map(([d, v, src]) => ({ t: Date.parse(`${d}T00:00:00Z`), v, src })).filter((p) => p.v > 0);
  const out: Series = { time: [], usdtd: [], price: [], ratio: [], approx: [] };
  let k = 0;
  b.price.forEach((p, i) => {
    const time = start + i * DAY;
    if (p === null || time < FROM || time > pts[pts.length - 1].t) return;
    while (k < pts.length - 2 && pts[k + 1].t <= time) k++;
    const a = pts[k];
    const c = pts[k + 1] ?? a;
    const f = c.t > a.t ? Math.min(1, Math.max(0, (time - a.t) / (c.t - a.t))) : 0;
    const v = Math.exp(Math.log(a.v) + f * (Math.log(c.v) - Math.log(a.v)));
    out.time.push(time);
    out.usdtd.push(v);
    out.price.push(p);
    out.ratio.push(p / v);
    out.approx.push((time === c.t ? c : a).src !== "cg");
  });
  return out;
}

/** BTC frente a la dominancia de USDT (BTCUSD / USDT.D) y el precio de BTC, cada uno con su escala logarítmica */
export function UsdtDominanceCard() {
  const [data, setData] = useState<Series | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    Promise.all([fetch(URL, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))), getJson("bands.json")])
      .then(([u, b]) => setData(build(u as UsdtJson, b as BandsJson)), () => setError(true));
  }, []);
  const tx = t.liquidity.usdt;

  return (
    <section className="card chart vol">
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
      {data && data.time.length > 1 ? <Chart data={data} /> : <p className="muted chart-placeholder" role="status">{error ? t.charts.error : t.loading}</p>}
      <p className="muted small vol-note">{tx.note}</p>
    </section>
  );
}

function Chart({ data }: { data: Series }) {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const N = data.time.length;
  const plotH = width < 600 ? 260 : 340;
  // En gráficas anchas, las cifras de cada eje van en su margen, fuera del gráfico; en estrechas, dentro (axisGutter). A la
  // medida de las de toda la serie, para que no cambie al desplazarla ni con el zoom
  const axisLabels = useMemo(() => {
    const int = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 0 });
    const ratios = data.ratio.filter((v) => v > 0);
    const ratio = ratios.length ? [...logPriceScale(ratios, 0, 300).ticks, Math.max(...ratios)].map(int) : [];
    return { left: priceAxisLabels(data.price), right: ratio };
  }, [data]);
  const padL = axisGutter(width, axisLabels.left);
  const padR = axisGutter(width, axisLabels.right);
  const plotW = width - 2 * PAD_L - padL - padR;
  const X0 = PAD_L + padL;
  const H = PAD_T + plotH + AXIS_H;
  const pz = usePanZoom(N, X0, plotW, MIN_SPAN, String(data.time[0]));
  const { view, span } = pz;
  const v0 = Math.ceil(view.start);
  const v1 = Math.floor(view.end);
  const from = Math.max(0, v0 - 1);
  const to = Math.min(N - 1, v1 + 1);
  const x = (i: number) => X0 + (span > 0 ? ((i - view.start) / span) * plotW : 0);
  const tx = t.liquidity.usdt;

  // Zona de suelos de ciclo: del más bajo al más alto de los mínimos del ratio junto a los suelos de 2018, 2020 y 2022
  const floor = useMemo(() => {
    const lows = CYCLE_LOWS.map((d) => {
      const c = Date.parse(`${d}T00:00:00Z`);
      let m = Infinity;
      data.time.forEach((time, i) => {
        if (Math.abs(time - c) <= 15 * DAY) m = Math.min(m, data.ratio[i]);
      });
      return m;
    }).filter(Number.isFinite);
    return lows.length ? { lo: Math.min(...lows), hi: Math.max(...lows) } : null;
  }, [data]);

  const chart = useMemo(() => {
    const vis = (a: number[]) => a.slice(v0, v1 + 1);
    const r = logPriceScale([...vis(data.ratio), ...(floor ? [floor.lo] : [])], PAD_T, plotH);
    const p = logPriceScale(vis(data.price), PAD_T, plotH);
    const xs = (k: number) => x(from + k);
    return {
      r,
      p,
      ratio: linePath(data.ratio.slice(from, to + 1), xs, r.y),
      price: linePath(data.price.slice(from, to + 1), xs, p.y),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, floor, v0, v1, from, to, plotH, plotW, view.start, span]);

  const dateTicks = useMemo(() => dateTickIndexes(v1 - v0 + 1, plotW).map((k) => v0 + k), [v0, v1, plotW]);
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (pz.handlers.onPointerMove(e)) return;
    setHover(Math.min(v1, Math.max(v0, pz.indexAt(e.clientX))));
  };
  const h = hover !== null ? Math.min(Math.max(hover, v0), v1) : v1;
  const num = (v: number, d = 0) => v.toLocaleString(locale, { maximumFractionDigits: d, minimumFractionDigits: d });

  return (
    <div className="vol-chart" ref={ref}>
      <p className="chart-readout">
        <span className="muted num">{fmtTime(data.time[h], "1d", true)}</span>
        <span className="legend usdt-ratio num">
          {tx.ratio} <strong>{num(data.ratio[h])}</strong>
        </span>
        <span className="legend legend-price num">
          BTC <strong>{usd(data.price[h])}</strong>
        </span>
        <span className="muted num">
          USDT.D {num(data.usdtd[h], 2)} %{data.approx[h] ? ` · ${tx.approx}` : ""}
        </span>
        {floor && <span className="legend usdt-floor">{tx.floorZone}</span>}
      </p>
      <div style={{ position: "relative" }}>
        <div className="segmented small chart-zoom sc-zoom-overlay always" role="group" aria-label="Zoom" style={{ left: X0 + INSET }}>
          <button type="button" onClick={pz.zoomOut} aria-label={t.history.zoomOut} title={t.history.zoomOut} disabled={!pz.zoomed}>
            −
          </button>
          <button type="button" onClick={pz.zoomIn} aria-label={t.history.zoomIn} title={t.history.zoomIn} disabled={span <= MIN_SPAN + 0.5}>
            +
          </button>
          <ToEndButton onClick={pz.toEnd} disabled={view.end >= N - 1.5} />
        </div>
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
            <clipPath id="usdt-plot">
              <rect x={X0} y={PAD_T} width={plotW} height={plotH} />
            </clipPath>
          </defs>
          {chart.r.ticks.map((v) => (
            <line key={v} x1={X0} x2={X0 + plotW} y1={chart.r.y(v)} y2={chart.r.y(v)} className="grid" />
          ))}
          <g clipPath="url(#usdt-plot)">
            {floor && (
              <rect x={X0} width={plotW} y={chart.r.y(floor.hi)} height={Math.max(1, chart.r.y(floor.lo) - chart.r.y(floor.hi))} className="usdt-floor-band" />
            )}
            <path d={chart.price} className="line-price usdt-price" />
            <path d={chart.ratio} className="usdt-ratio-line" />
          </g>
          {/* El ratio a la derecha y el precio a la izquierda, cada uno con su escala */}
          <g className="axis-in">
            {chart.r.ticks.map((v) => (
              <text key={v} x={width - PAD_L - INSET} y={chart.r.y(v) + 4} className="axis usdt-ratio-axis" textAnchor="end">
                {num(v)}
              </text>
            ))}
            {chart.p.ticks.map((v) => (
              <text key={v} x={PAD_L + INSET} y={chart.p.y(v) + 4} className="axis usdt-price-axis" textAnchor="start">
                {shortUsd(v)}
              </text>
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
              <circle cx={x(h)} cy={chart.p.y(data.price[h])} r="3.5" className="dot-price" />
              <circle cx={x(h)} cy={chart.r.y(data.ratio[h])} r="3.5" className="usdt-ratio-dot" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
