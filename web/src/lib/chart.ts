import { useEffect, useRef, useState } from "react";
import { locale } from "../i18n";
import { isIntraday, type CandleTf } from "./series";


export const shortUsd = (p: number) =>
  p >= 1000 ? `$${(p / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : `$${p.toFixed(p < 10 ? 2 : 0)}`;

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Ancho en px de un texto de los ejes (.axis: 11 px con la fuente de la página), normal o en negrita */
export function axisTextWidth(s: string, bold = false) {
  if (measureCtx === undefined) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return s.length * (bold ? 7 : 6.5);
  measureCtx.font = `${bold ? "700 " : ""}11px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(s).width;
}

/**
 * Margen lateral para las etiquetas de un eje, a la medida de la más ancha: los 6 px que las separan del gráfico más
 * un pequeño respiro hasta el borde. Así el hueco sobrante no depende de lo largas que sean las cifras.
 */
export const axisPad = (labels: string[], bold: string[] = []) =>
  Math.ceil(6 + Math.max(0, ...labels.map((s) => axisTextWidth(s)), ...bold.map((s) => axisTextWidth(s, true))) + 4);

/** Ancho de gráfica desde el que las cifras de los ejes van fuera del gráfico, cada eje en su margen */
export const AXIS_OUT_MIN = 600;

/**
 * Margen de un eje lateral: en gráficas anchas, a la medida de su cifra más ancha (las cifras, pegadas al borde de la
 * tarjeta, quedan fuera del gráfico y no se solapan con las líneas); en estrechas, 0 (van dentro, sobre las líneas).
 */
export const axisGutter = (width: number, labels: string[]) => (width >= AXIS_OUT_MIN && labels.length ? axisPad(labels) : 0);

/**
 * Las cifras más anchas que puede llegar a mostrar el eje del precio (shortUsd) con estos precios, para un margen que no
 * cambie al desplazar o ampliar la gráfica: las marcas de toda la serie y el máximo con medio millar ($108.5k, como las
 * marcas de un tramo estrecho).
 */
export function priceAxisLabels(prices: (number | null)[]) {
  const xs = prices.filter((p): p is number => p !== null && p > 0);
  if (!xs.length) return [];
  const hi = Math.max(...xs);
  return [...logPriceScale(xs, 0, 300).ticks.map(shortUsd), shortUsd(hi), shortUsd(hi >= 1000 ? Math.floor(hi / 1000) * 1000 + 500 : hi)];
}

/** Cifras grandes abreviadas para las marcas de los ejes: 50.000 → 50k, 1.200.000 → 1,2M (con su signo si `signed`) */
export function compactNum(v: number, signed = false) {
  const a = Math.abs(v);
  const [n, suffix] = a >= 1e6 ? [a / 1e6, "M"] : a >= 1e3 ? [a / 1e3, "k"] : [a, ""];
  const sign = v > 0 ? (signed ? "+" : "") : v < 0 ? "−" : "";
  return `${sign}${n.toLocaleString(locale, { maximumFractionDigits: 1 })}${suffix}`;
}

export const usd = (p: number) => p.toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: p < 100 ? 2 : 0 });

export function niceTicks(lo: number, hi: number, count: number) {
  const step0 = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

/** Fecha del eje (corta) o de la lectura (larga). En el eje, año completo: "jul 10" se leería como un día. */
export function fmtTime(ms: number, tf: CandleTf, long: boolean) {
  const intraday = isIntraday(tf);
  const opts: Intl.DateTimeFormatOptions = long
    ? { day: "2-digit", month: "2-digit", year: "numeric", ...(intraday && { hour: "2-digit", minute: "2-digit" }) }
    : intraday
      ? { day: "numeric", month: "short" }
      : { month: "short", year: "numeric" };
  return new Date(ms).toLocaleString(locale, opts);
}

/**
 * Escala logarítmica con un margen del 6 %. Marcas en 1, 2 y 5 de cada potencia de 10 (solo potencias si hay muchas);
 * en rangos estrechos (1 h, 4 h) no cae ninguna y se usan lineales.
 */
export function logPriceScale(values: number[], top: number, height: number) {
  const logs = values.filter((v) => v > 0).map(Math.log10);
  const lo = Math.min(...logs);
  const hi = Math.max(...logs);
  const pad = (hi - lo || 0.1) * 0.06;
  const y = (p: number) => top + height - ((Math.log10(p) - (lo - pad)) / (hi - lo + 2 * pad)) * height;
  // La inversa: el precio a una altura (la cruceta del gráfico del precio)
  const price = (yy: number) => 10 ** (lo - pad + ((top + height - yy) / height) * (hi - lo + 2 * pad));
  let ticks: number[] = [];
  if (hi - lo > Math.log10(2)) {
    for (let e = Math.floor(lo - pad); e <= Math.ceil(hi + pad); e++)
      for (const m of [1, 2, 5]) {
        const v = m * 10 ** e;
        if (Math.log10(v) >= lo - pad && Math.log10(v) <= hi + pad) ticks.push(v);
      }
    if (ticks.length > 7) ticks = ticks.filter((v) => Math.round(v / 10 ** Math.floor(Math.log10(v) + 1e-9)) !== 2);
    if (ticks.length > 7) ticks = ticks.filter((v) => Math.round(v / 10 ** Math.floor(Math.log10(v) + 1e-9)) === 1);
  } else ticks = niceTicks(10 ** lo, 10 ** hi, 4);
  return { y, ticks, price };
}

/** Línea SVG que salta los huecos (valores null). */
export function linePath(values: (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) return void (pen = false);
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

export function useWidth(min = 280) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(min, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return { ref, width };
}

export const dateTickIndexes = (n: number, plotW: number) => {
  const count = Math.max(2, Math.floor(plotW / 110));
  return Array.from({ length: count }, (_, k) => Math.round((k / (count - 1)) * (n - 1)));
};
