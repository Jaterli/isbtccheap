import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { locale, t } from "../i18n";
import { axisGutter } from "../lib/chart";
import { getJson } from "../lib/data";
import { load4h } from "../lib/history4h";
import type { BandsJson } from "../lib/valuation";
import type { History, Latest } from "../types";
import { InfoTip } from "./InfoTip";
import { BtcIcon } from "./BtcIcon";
import { ToEndButton } from "./ToEndButton";
import { bandColor } from "./Gauge";

const RANGES = [
  { id: "6m", days: 182 },
  { id: "1y", days: 365 },
  { id: "4y", days: 1461 },
  { id: "all", days: Infinity },
];

const GAP = 18; // es también la barra para cambiar el alto
const AXIS_H = 20;
const HANDLE_H = 14;
// 2 px a cada lado: las cifras de los ejes van dentro del gráfico, pegadas al borde derecho y sobre las líneas (con un
// contorno del color de la tarjeta, .axis-in), como en las gráficas de métricas
const PAD_L = 2;
const INSET = 4;
const MIN_SPAN = 14; // días
const MIN_SPAN_4H = 12; // velas de 4 h (2 días)
const LIMITS = { price: [80, 600], score: [50, 400] } as const;
const HEIGHTS_KEY = "isbtccheap:chart-heights";
// La media de 7 días del score (42 velas de 4 h), para la zona de techo (rojo intenso)
const SMOOTH_DAYS = 7;

type Floors = Map<string, { lth: number; mvrvLow: number | null }>;
/** Cuántos de los dos niveles de suelo (coste de largo plazo y MVRV −1σ) están por debajo del precio: 0, uno o los dos */
type FloorLevel = 0 | 1 | 2;

/** Precio realizado de largo plazo y banda de −1σ del MVRV por día (AAAA-MM-DD) */
async function loadFloors(): Promise<Floors> {
  const b = (await getJson("bands.json")) as BandsJson;
  const out: Floors = new Map();
  const t0 = Date.parse(`${b.start}T00:00:00Z`);
  b.lth_realized?.forEach((v, i) => {
    if (v != null) out.set(new Date(t0 + i * 86_400_000).toISOString().slice(0, 10), { lth: v, mvrvLow: b.mvrv_low?.[i] ?? null });
  });
  return out;
}

// Con la media de 7 días del score (la de los colores de zona) por encima de este valor, la línea del precio va en un
// rojo más intenso que el de la zona más alta
const HOT = 87;
// La volatilidad baja de un ciclo a otro y los techos llegan con scores más bajos: el umbral se compara con la media del
// score más VOL_K × ln(VOL_REF / volatilidad), con la volatilidad anualizada de los rendimientos diarios de los 4 años
// anteriores (como poco, 180 días). Con VOL_REF 0,8 (la de 2017-2021) el ajuste es 0 en esos ciclos, unos −4 puntos con
// la de 2013 y unos +5 con la de 2024-2025. Con HOT 87 y VOL_K 10, el rojo intenso dura menos que el rojo en 2013 (23
// días frente a 124), 2021 (69 frente a 98) y 2024-2025 (23 frente a 78); en 2017 no (188 frente a 77): el score se quedó
// por encima de 87 durante meses
const VOL_K = 10;
const HOT_RESET = 30;
const VOL_REF = 0.8;
const VOL_DAYS = 1460;
const VOL_MIN_DAYS = 180;

/** Puntos que se suman a la media del score por día (AAAA-MM-DD), según la volatilidad de los años anteriores */
function volAdjustment(dates: string[], price: number[]): Map<string, number> {
  const out = new Map<string, number>();
  const ret: number[] = [];
  let sum = 0;
  let sq = 0;
  for (let i = 1; i < price.length; i++) {
    const r = Math.log(price[i] / price[i - 1]);
    ret.push(r);
    sum += r;
    sq += r * r;
    if (ret.length > VOL_DAYS) {
      const old = ret[ret.length - 1 - VOL_DAYS];
      sum -= old;
      sq -= old * old;
    }
    const n = Math.min(ret.length, VOL_DAYS);
    if (n < VOL_MIN_DAYS) continue;
    const vol = Math.sqrt(Math.max(0, (sq - (sum * sum) / n) / (n - 1)) * 365);
    out.set(dates[i].slice(0, 10), VOL_K * Math.log(VOL_REF / vol));
  }
  return out;
}

// Bandas verticales de las zonas de suelo (bajo el MVRV −1σ y el coste de largo plazo) y de techo: las apagadas,
// recordadas en el navegador; las dos encendidas por defecto
const ZONES_OFF_KEY = "isbtccheap:history-zones-off";
type Zone = "floor" | "top";
const ZONES: Zone[] = ["floor", "top"];

function useZonesOff() {
  const [off, setOff] = useState<Set<Zone>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(ZONES_OFF_KEY) ?? "[]");
      return new Set(Array.isArray(v) ? v.filter((k): k is Zone => ZONES.includes(k)) : []);
    } catch {
      return new Set();
    }
  });
  const toggle = (z: Zone) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (next.has(z)) next.delete(z);
      else next.add(z);
      try {
        localStorage.setItem(ZONES_OFF_KEY, JSON.stringify([...next]));
      } catch {
        /* sin almacenamiento: solo en esta visita */
      }
      return next;
    });
  return [off, toggle] as const;
}

/** Media móvil simple de los últimos n puntos (con menos al principio de la serie) */
function trailingMean(v: number[], n: number) {
  let sum = 0;
  return v.map((x, i) => {
    sum += x;
    if (i >= n) sum -= v[i - n];
    return sum / Math.min(i + 1, n);
  });
}

/** Ventana visible: índices fraccionarios del primer y último día. */
interface View {
  start: number;
  end: number;
}
type Panel = "price" | "score";
type Heights = Record<Panel, number>;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function clampView(start: number, span: number, n: number, minSpan = MIN_SPAN): View {
  const maxSpan = Math.max(1, n - 1);
  const s = clamp(span, Math.min(minSpan, maxSpan), maxSpan);
  const st = clamp(start, 0, n - 1 - s);
  return { start: st, end: st + s };
}

const viewForRange = (days: number, n: number) => clampView(n - 1 - days, Math.min(days, n - 1), n);

/** Zoom manteniendo fijo el día que hay en la posición relativa fx (0 = izquierda, 1 = derecha). */
function zoomAt(v: View, factor: number, fx: number, n: number, minSpan: number): View {
  const span = v.end - v.start;
  const newSpan = clamp(span * factor, Math.min(minSpan, n - 1), n - 1);
  return clampView(v.start + fx * span - fx * newSpan, newSpan, n, minSpan);
}

function loadHeights(): Heights | null {
  try {
    const h = JSON.parse(localStorage.getItem(HEIGHTS_KEY) ?? "null");
    return h && typeof h.price === "number" && typeof h.score === "number" ? h : null;
  } catch {
    return null;
  }
}

const shortUsd = (p: number) => (p >= 1000 ? `$${(p / 1000).toFixed(p < 10_000 ? 1 : 0)}k` : `$${p.toFixed(p < 10 ? 2 : 0)}`);

/** Fecha y hora locales de una vela, en el mismo formato que las fechas diarias ("2026-10-29T08:00"). */
/** Fecha de la lectura del gráfico en el formato del idioma (16/11/2026; con la hora en las velas de 4 h). Las fechas
 * son AAAA-MM-DD (diarias) o AAAA-MM-DDTHH:MM (4 h, hora local): se leen sin pasar por UTC para no cambiar de día. */
function readoutDate(stamp: string | undefined) {
  if (!stamp) return "";
  const [d, time] = stamp.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = (time ?? "").split(":").map(Number);
  const date = new Date(y, m - 1, day, hh || 0, mm || 0);
  return date.toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", ...(time && { hour: "2-digit", minute: "2-digit" }) });
}

function localStamp(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Marcas en límites naturales (años, meses o días) según el zoom. Con velas de 4 h, en el cambio de día. */
function dateTicks(dates: string[], v0: number, v1: number, maxTicks: number, intraday: boolean) {
  const span = v1 - v0;
  const unit = intraday ? "d" : span > 1100 ? "y" : span > 75 ? "m" : "d";
  const cands: number[] = [];
  for (let i = v0; i <= v1; i++) {
    const prev = dates[i - 1];
    const cut = unit === "y" ? 4 : unit === "m" ? 7 : 10;
    if ((unit === "d" && !intraday) || !prev || dates[i].slice(0, cut) !== prev.slice(0, cut)) cands.push(i);
  }
  const step = Math.max(1, Math.ceil(cands.length / maxTicks));
  return cands
    .filter((_, k) => k % step === 0)
    .map((i) => {
      const [y, m, d] = dates[i].slice(0, 10).split("-");
      const month = t.history.months[+m - 1];
      const label = unit === "y" ? y : unit === "m" ? `${month} ${y.slice(2)}` : `${+d} ${month}`;
      return { i, label };
    });
}

export function HistoryChart({ history: daily, latest }: { history: History; latest: Latest | null }) {
  // En "6 meses" se cambia a velas de 4 h con el score de esa temporalidad
  const [want4h, setWant4h] = useState(false);
  const [h4, setH4] = useState<History | null>(null);
  const [h4Failed, setH4Failed] = useState(false);
  const want4hRef = useRef(want4h);
  want4hRef.current = want4h;
  const is4h = want4h && h4 !== null;
  const history = is4h ? h4 : daily;
  const minSpan = is4h ? MIN_SPAN_4H : MIN_SPAN;
  const N = history.dates.length;
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(720);
  const [range, setRange] = useState<string | null>("4y");
  const [view, setView] = useState<View>(() => viewForRange(1461, N));
  const fullView = (n: number) => clampView(0, n - 1, n, MIN_SPAN_4H);
  const [custom, setCustom] = useState<Heights | null>(loadHeights);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  const auto: Heights = { price: width < 520 ? 140 : width < 900 ? 170 : 220, score: width < 520 ? 80 : 100 };
  const heights = custom ?? auto;
  // En gráficas anchas, las cifras del eje van en su margen, fuera del gráfico; en estrechas, dentro (axisGutter). A la
  // medida de las más anchas de toda la serie (el máximo, el mínimo y las de un decimal entre 1.000 y 10.000 $), para
  // que no cambie al desplazarla ni con el zoom
  const axisLabels = useMemo(() => {
    const ps = history.price.filter((p) => p > 0);
    if (!ps.length) return [];
    const lo = Math.min(...ps);
    const hi = Math.max(...ps);
    return [shortUsd(hi), shortUsd(lo), ...(lo < 10_000 && hi >= 1000 ? [shortUsd(9500)] : []), "80"];
  }, [history.price]);
  const plotW = Math.max(50, width - 2 * PAD_L - axisGutter(width, axisLabels));
  const scoreTop = heights.price + GAP;
  const scoreBottom = scoreTop + heights.score;
  const H = scoreBottom + AXIS_H + HANDLE_H;

  const span = view.end - view.start;
  const x = (i: number) => PAD_L + ((i - view.start) / span) * plotW;
  const yScore = (s: number) => scoreBottom - (s / 100) * heights.score;
  const v0 = Math.ceil(view.start);
  const v1 = Math.floor(view.end);

  // El precio por debajo de uno de los dos niveles de suelo (el coste de los tenedores de largo plazo o el MVRV −1σ) se
  // pinta en azul, y en azul oscuro por debajo de los dos (como la alerta, lib/mvrvBand.ts). En velas de 4 h se usa el
  // dato del día de la vela
  const [floors, setFloors] = useState<Floors | null>(null);
  useEffect(() => {
    loadFloors().then(setFloors, () => {});
  }, []);
  const floorLevel = useMemo(
    () =>
      history.dates.map((d, i): FloorLevel => {
        const f = floors?.get(d.slice(0, 10));
        const p = history.price[i];
        if (!f) return 0;
        return (Number(p < f.lth) + Number(f.mvrvLow !== null && p < f.mvrvLow)) as FloorLevel;
      }),
    [history, floors],
  );

  const smooth = useMemo(() => trailingMean(history.score, is4h ? SMOOTH_DAYS * 6 : SMOOTH_DAYS), [history, is4h]);

  const volAdj = useMemo(() => volAdjustment(daily.dates, daily.price), [daily]);
  // Además, una vez en este color, el precio por encima del máximo que marcó en él: en los techos el precio suele hacer
  // otro máximo con el score igual o más bajo. Se reinicia cuando el score baja de HOT_RESET
  const hotFlags = useMemo(() => {
    let ref: number | null = null;
    return history.dates.map((d, i) => {
      const p = history.price[i];
      if (Math.round(history.score[i]) < HOT_RESET) ref = null;
      const on = Math.round(smooth[i] + (volAdj.get(d.slice(0, 10)) ?? 0)) > HOT || (ref !== null && p > ref);
      if (on) ref = Math.max(ref ?? 0, p);
      return on;
    });
  }, [history, smooth, volAdj]);
  const hot = (i: number) => hotFlags[i];
  const [zonesOff, toggleZone] = useZonesOff();

  // Color de la línea del precio: azul (u oscuro) bajo el coste de largo plazo; rojo intenso en la zona de techo; si no,
  // la zona del score de ese punto (los mismos rangos que la tarjeta del score)
  const priceColor = (i: number) =>
    floorLevel[i] === 2
      ? "var(--price-deep)"
      : floorLevel[i] === 1
        ? "var(--price)"
        : hot(i)
          ? "var(--price-hot)"
          : bandColor(history.score[i]);

  const chart = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let iMax = v0;
    let iMin = v0;
    for (let i = v0; i <= v1; i++) {
      const l = Math.log10(history.price[i]);
      lo = Math.min(lo, l);
      hi = Math.max(hi, l);
      // Se compara el score redondeado, como se muestra; en empate, el máximo con el precio más alto y el mínimo con el más bajo
      const s = Math.round(history.score[i]);
      const sMax = Math.round(history.score[iMax]);
      const sMin = Math.round(history.score[iMin]);
      if (s > sMax || (s === sMax && history.price[i] > history.price[iMax])) iMax = i;
      if (s < sMin || (s === sMin && history.price[i] < history.price[iMin])) iMin = i;
    }
    const yPrice = (p: number) => heights.price - 6 - ((Math.log10(p) - lo) / (hi - lo || 1)) * (heights.price - 12);
    // Un punto más a cada lado para que la línea llegue al borde (se recorta con clipPath)
    const from = Math.max(0, v0 - 1);
    const to = Math.min(N - 1, v1 + 1);
    // El precio en tramos del color de la zona del score; cada tramo acaba en el primer punto del siguiente para que no
    // queden huecos
    const priceSegs: { color: string; d: string }[] = [];
    let scorePath = "";
    for (let i = from; i <= to; i++) {
      const xi = x(i).toFixed(1);
      scorePath += `${i === from ? "M" : "L"}${xi},${yScore(history.score[i]).toFixed(1)}`;
      const pt = `${xi},${yPrice(history.price[i]).toFixed(1)}`;
      const color = priceColor(i);
      const seg = priceSegs.at(-1);
      if (seg) seg.d += `L${pt}`;
      if (seg?.color !== color) priceSegs.push({ color, d: `M${pt}` });
    }
    // Bandas de las zonas: de medio punto antes del primero a medio punto después del último
    const zoneBands: { zone: Zone; x: number; w: number }[] = [];
    const inZone = { floor: (i: number) => floorLevel[i] === 2, top: (i: number) => hotFlags[i] };
    for (const zone of ZONES) {
      let start = -1;
      for (let i = from; i <= to + 1; i++) {
        const on = i <= to && inZone[zone](i);
        if (on && start < 0) start = i;
        if (!on && start >= 0) {
          const x0 = x(start - 0.5);
          zoneBands.push({ zone, x: x0, w: x(i - 0.5) - x0 });
          start = -1;
        }
      }
    }
    const priceTicks = [0, 0.5, 1].map((t) => 10 ** (lo + (hi - lo) * t));
    return { iMax, iMin, yPrice, priceSegs, scorePath, zoneBands, priceTicks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, smooth, floorLevel, hotFlags, view, plotW, heights.price, heights.score]);

  const ticks = useMemo(() => dateTicks(history.dates, v0, v1, Math.max(2, Math.floor(plotW / 90)), is4h), [history, v0, v1, plotW, is4h]);

  // Zoom con Ctrl + rueda o pellizco del trackpad; desplazamiento con scroll horizontal
  const plotWRef = useRef(plotW);
  plotWRef.current = plotW;
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const zooming = e.ctrlKey || e.metaKey;
      const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (!zooming && !horizontal && !e.shiftKey) return; // la rueda normal sigue haciendo scroll de la página
      e.preventDefault();
      const fx = clamp((e.clientX - el.getBoundingClientRect().left - PAD_L) / plotWRef.current, 0, 1);
      setRange(null);
      setView((v) => {
        if (zooming) return zoomAt(v, Math.exp(e.deltaY * 0.003), fx, N, minSpan);
        const delta = ((horizontal ? e.deltaX : e.deltaY) / plotWRef.current) * (v.end - v.start);
        return clampView(v.start + delta, v.end - v.start, N, minSpan);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [N, minSpan]);

  // Arrastrar para desplazar (1 dedo o ratón) y pellizcar para zoom (2 dedos)
  const pointers = useRef(new Map<number, number>());
  const gesture = useRef<{ view: View; anchor: number; dist: number; x0: number; moved: boolean } | null>(null);
  const relX = (clientX: number) => (clientX - svgRef.current!.getBoundingClientRect().left - PAD_L) / plotW;

  const baseline = () => {
    const xs = [...pointers.current.values()];
    if (!xs.length) return void (gesture.current = null);
    const mid = xs.reduce((a, b) => a + b, 0) / xs.length;
    gesture.current = {
      view,
      anchor: view.start + relX(mid) * span,
      dist: xs.length > 1 ? Math.abs(xs[0] - xs[1]) : 0,
      x0: mid,
      moved: gesture.current?.moved ?? false,
    };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, e.clientX);
    baseline();
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (pointers.current.size < 2) {
      setHover(clamp(Math.round(view.start + relX(e.clientX) * span), v0, v1));
    }
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, e.clientX);
    const xs = [...pointers.current.values()];
    const mid = xs.reduce((a, b) => a + b, 0) / xs.length;
    if (!g.moved && xs.length === 1 && Math.abs(mid - g.x0) < 4) return; // un clic no mueve el gráfico
    g.moved = true;
    const span0 = g.view.end - g.view.start;
    const newSpan = xs.length > 1 && g.dist > 0 ? span0 * (g.dist / Math.max(1, Math.abs(xs[0] - xs[1]))) : span0;
    const s = clamp(newSpan, Math.min(minSpan, N - 1), N - 1);
    setRange(null);
    setView(clampView(g.anchor - relX(mid) * s, s, N, minSpan));
  };

  const onPointerEnd = (e: PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (gesture.current) gesture.current.moved = false;
    baseline();
  };

  const saveHeights = (h: Heights | null) => {
    setCustom(h);
    try {
      if (h) localStorage.setItem(HEIGHTS_KEY, JSON.stringify(h));
      else localStorage.removeItem(HEIGHTS_KEY);
    } catch {
      /* almacenamiento no disponible */
    }
  };

  const resizeTo = (panel: Panel, value: number, base: Heights) =>
    saveHeights({ ...base, [panel]: Math.round(clamp(value, LIMITS[panel][0], LIMITS[panel][1])) });

  const startResize = (panel: Panel) => (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const y0 = e.clientY;
    const base = { ...heights };
    const move = (ev: globalThis.PointerEvent) => resizeTo(panel, base[panel] + ev.clientY - y0, base);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const keyResize = (panel: Panel) => (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowUp" ? -10 : e.key === "ArrowDown" ? 10 : 0;
    if (!step) return;
    e.preventDefault();
    resizeTo(panel, heights[panel] + step, heights);
  };

  const handle = (panel: Panel, top: number, h: number) => (
    <div
      className="resize-handle"
      style={{ top, height: h }}
      role="separator"
      aria-orientation="horizontal"
      aria-label={panel === "price" ? t.history.resizePrice : t.history.resizeScore}
      aria-valuenow={heights[panel]}
      aria-valuemin={LIMITS[panel][0]}
      aria-valuemax={LIMITS[panel][1]}
      tabIndex={0}
      title={t.history.resizeTitle}
      onPointerDown={startResize(panel)}
      onDoubleClick={() => saveHeights(null)}
      onKeyDown={keyResize(panel)}
    >
      <span />
    </div>
  );

  const selectRange = (r: (typeof RANGES)[number]) => {
    setRange(r.id);
    const want = r.id === "6m" && latest !== null && !h4Failed;
    setWant4h(want);
    if (want && h4) return setView(fullView(h4.dates.length));
    // Mientras llegan las velas de 4 h se ven los últimos 6 meses en diario
    setView(viewForRange(r.days, daily.dates.length));
    if (!want) return;
    load4h(latest).then(
      (d) => {
        const series = {
          dates: d.time.map(localStamp),
          price: d.price,
          score: d.score,
        };
        if (series.dates.length < 2) return setH4Failed(true);
        setH4(series);
        if (want4hRef.current) setView(fullView(series.dates.length));
      },
      () => {
        setH4Failed(true);
        setWant4h(false);
      },
    );
  };
  const zoomButton = (factor: number) => {
    setRange(null);
    // Si se está viendo el final de la serie, el zoom mantiene el último día a la derecha
    setView((v) => zoomAt(v, factor, v.end >= N - 1.5 ? 1 : 0.5, N, minSpan));
  };

  // Al final de la serie, con el mismo zoom
  const toEnd = () => setView((v) => clampView(N - 1 - (v.end - v.start), v.end - v.start, N, minSpan));
  const atEnd = view.end >= N - 1.5;

  const h = hover ?? v1;

  const extreme = (i: number, kind: "max" | "min") => {
    const cx = x(i);
    const cy = yScore(history.score[i]);
    // La etiqueta va hacia el lado con más espacio
    const toRight = cx < PAD_L + plotW * 0.6;
    const stamp = history.dates[i];
    const date = is4h
      ? new Date(stamp).toLocaleString(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : new Date(`${stamp}T00:00:00`).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "2-digit" });
    const py = chart.yPrice(history.price[i]);
    const tx = cx + (toRight ? 8 : -8);
    const anchor = toRight ? "start" : "end";
    return (
      <g key={kind} className={`extreme extreme-${kind}`}>
        <line x1={cx} x2={cx} y1={4} y2={scoreBottom} className="extreme-guide" />
        <circle cx={cx} cy={py} r="4" />
        <text x={tx} y={clamp(py + 4, 14, heights.price - 4)} textAnchor={anchor}>
          {`$${Math.round(history.price[i]).toLocaleString(locale)}`}
        </text>
        <circle cx={cx} cy={cy} r="4.5" />
        <text x={tx} y={cy + 4} textAnchor={anchor}>
          {kind === "max" ? t.history.max : t.history.min} {history.score[i].toFixed(0)} · {date}
        </text>
      </g>
    );
  };

  return (
    <section className="card chart history-card">
      <header>
        <h3>
          {/* El título completo en pantallas grandes; en las pequeñas, el corto, para que quepa junto a los botones */}
          <span className="title-long">{is4h ? t.history.title4h : t.history.title}</span>
          <span className="title-short">{is4h ? t.history.title4hShort : t.history.titleShort}</span>
          <InfoTip label={t.history.infoLabel} title={t.history.infoTitle}>
            <p>{t.history.info1}</p>
            <p>{t.history.info2}</p>
            <p>{t.history.info4h}</p>
          </InfoTip>
        </h3>
        <div className="chart-controls">
          <div className="segmented small" role="group" aria-label={t.history.rangeAria}>
            {RANGES.map((r) => (
              <button key={r.id} className={range === r.id ? "active" : ""} onClick={() => selectRange(r)}>
                {t.history.ranges[r.id]}
              </button>
            ))}
          </div>
          {/* Zoom: aquí en pantallas grandes; en las pequeñas, sobre el gráfico (chart-zoom-overlay), como en el precio */}
          <div className="segmented small chart-zoom chart-zoom-header" role="group" aria-label="Zoom">
            <button onClick={() => zoomButton(1.5)} aria-label={t.history.zoomOut} title={t.history.zoomOut} disabled={span >= N - 1.5}>−</button>
            <button onClick={() => zoomButton(1 / 1.5)} aria-label={t.history.zoomIn} title={t.history.zoomIn} disabled={span <= minSpan + 0.5}>+</button>
            <ToEndButton onClick={toEnd} disabled={atEnd} />
          </div>
        </div>
      </header>

      <p className="chart-readout">
        <span className="muted num">{readoutDate(history.dates[h])}</span>
        <span className="legend legend-price num" style={{ "--legend-color": priceColor(h) } as CSSProperties}>
          <BtcIcon size={14} label={t.history.price} /> <strong>{history.price[h]?.toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</strong>
        </span>
        <span className="legend legend-score num">
          {is4h ? t.history.score4h : "Score"} <strong>{history.score[h]?.toFixed(0)}</strong>
        </span>
        {ZONES.map((z) => (
          <button
            key={z}
            type="button"
            className={`legend legend-bands legend-toggle zone-${z}`}
            aria-pressed={!zonesOff.has(z)}
            title={t.catHistory.bandToggle(z === "floor" ? t.history.belowMvrvLow : t.history.hot)}
            onClick={() => toggleZone(z)}
          >
            {z === "floor" ? t.history.floorZone : t.history.topZone}
          </button>
        ))}
        {want4h && !h4 && <span className="muted">{t.history.loading4h}</span>}
      </p>

      <div ref={wrapRef} className="chart-area">
        <div className="segmented small chart-zoom chart-zoom-overlay" role="group" aria-label="Zoom">
          <button onClick={() => zoomButton(1.5)} aria-label={t.history.zoomOut} title={t.history.zoomOut} disabled={span >= N - 1.5}>−</button>
          <button onClick={() => zoomButton(1 / 1.5)} aria-label={t.history.zoomIn} title={t.history.zoomIn} disabled={span <= minSpan + 0.5}>+</button>
          <ToEndButton onClick={toEnd} disabled={atEnd} />
        </div>
        <svg
          ref={svgRef}
          width={width}
          height={H}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={t.history.chartAria}
        >
          <defs>
            <clipPath id={`${uid}p`}>
              <rect x={PAD_L} y={0} width={plotW} height={heights.price} />
            </clipPath>
            <clipPath id={`${uid}s`}>
              <rect x={PAD_L} y={scoreTop - 6} width={plotW} height={heights.score + 12} />
            </clipPath>
          </defs>

          {/* Bandas de las zonas de suelo y de techo, por detrás de todo, en el precio y el score */}
          {chart.zoneBands
            .filter((b) => !zonesOff.has(b.zone))
            .map((b, k) => (
              <g key={`z${k}`} className={`zone-band ${b.zone}`}>
                <rect x={b.x} width={b.w} y={0} height={heights.price} clipPath={`url(#${uid}p)`} />
                <rect x={b.x} width={b.w} y={scoreTop - 6} height={heights.score + 12} clipPath={`url(#${uid}s)`} />
              </g>
            ))}

          {chart.priceTicks.map((p, k) => (
            <g key={k}>
              <line x1={PAD_L} x2={PAD_L + plotW} y1={chart.yPrice(p)} y2={chart.yPrice(p)} className="grid" />
            </g>
          ))}
          <g clipPath={`url(#${uid}p)`}>
            {chart.priceSegs.map((g, k) => (
              <path
                key={k}
                d={g.d}
                className={g.color === "var(--price-hot)" ? "line-price hot" : "line-price"}
                style={{ stroke: g.color }}
              />
            ))}
          </g>

          {[20, 40, 60, 80].map((t) => (
            <g key={t}>
              <line x1={PAD_L} x2={PAD_L + plotW} y1={yScore(t)} y2={yScore(t)} className="grid" />
            </g>
          ))}
          <rect x={PAD_L} width={plotW} y={yScore(100)} height={yScore(80) - yScore(100)} className="zone-hot" />
          <rect x={PAD_L} width={plotW} y={yScore(20)} height={yScore(0) - yScore(20)} className="zone-cold" />
          {/* Debajo del score y atenuada: el protagonista es el score */}
          <path d={chart.scorePath} className="line-score" clipPath={`url(#${uid}s)`} />
          <g className="axis-in">
            {chart.priceTicks.map((p, k) => (
              <text key={k} x={width - PAD_L - INSET} y={chart.yPrice(p) + 4} className="axis" textAnchor="end">{shortUsd(p)}</text>
            ))}
            {[20, 40, 60, 80].map((t) => (
              <text key={t} x={width - PAD_L - INSET} y={yScore(t) + 4} className="axis" textAnchor="end">{t}</text>
            ))}
          </g>

          {/* Sin la marca que quedaría cortada por el borde izquierdo */}
          {ticks.filter((t) => x(t.i) >= PAD_L + 16).map((t) => (
            <text key={t.i} x={x(t.i)} y={scoreBottom + 15} className="axis" textAnchor="middle">{t.label}</text>
          ))}

          {v1 > v0 && [extreme(chart.iMax, "max"), extreme(chart.iMin, "min")]}

          {hover !== null && (
            <>
              <line x1={x(h)} x2={x(h)} y1={0} y2={scoreBottom} className="crosshair" />
              <circle cx={x(h)} cy={chart.yPrice(history.price[h])} r="3.5" className="dot-price" style={{ fill: priceColor(h) }} />
              <circle cx={x(h)} cy={yScore(history.score[h])} r="3.5" className="dot-score" />
            </>
          )}
        </svg>
        {handle("price", heights.price, GAP)}
        {handle("score", scoreBottom + AXIS_H, HANDLE_H)}
      </div>

      <p className="chart-hint muted">
        {t.history.hint}
      </p>
    </section>
  );
}
