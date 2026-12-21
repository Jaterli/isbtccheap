import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { locale, t } from "../i18n";
import { fetchCandleHistory, fetchCandles } from "../lib/binance";
import { axisPad, axisTextWidth, linePath, logPriceScale, usd, useWidth } from "../lib/chart";
import { usePanZoom } from "../lib/panZoom";
import { lineAt, trendLines } from "../lib/trendlines";
import { chartDivergences, rsi } from "../lib/divergence";
import { wallStreetOpens } from "../lib/wallStreet";
import { RefreshStatus } from "./RefreshStatus";
import { ToEndButton } from "./ToEndButton";
import { BtcIcon } from "./BtcIcon";

const PAD_L = 4;
const PAD_T = 6;
const AXIS_H = 18;
// Hueco entre la última vela (o el final de la línea) y las cifras del eje
const GAP_R = 10;
// Precios del eje y de la etiqueta del precio actual, completos ($62,500) y no abreviados ($62.5k)
const fullUsd = (p: number) => "$" + Math.round(p).toLocaleString("en-US");

// Temporalidad propia de esta tarjeta, independiente de la del score, y velas que se dibujan en cada una
const PRICE_TFS = ["5m", "15m", "1h", "4h", "1d"] as const;
type PriceTf = (typeof PRICE_TFS)[number];
// (60-90: en un móvil quedan 4-5 px entre cierres, lo justo para que cada punto se distinga). Con − y + (o pellizcando,
// o Ctrl + rueda) se ven más o menos, entre MIN_VISIBLE y todas las descargadas; arrastrando (o con la rueda horizontal),
// las anteriores, como en el score frente al precio (lib/panZoom.ts)
const MIN_VISIBLE = 20;
// Alto del gráfico, ajustable arrastrando la barra de debajo (se guarda)
const HEIGHT_KEY = "isbtccheap:price-height";
const HEIGHT_LIMITS = [90, 360] as const;
const VISIBLE: Record<PriceTf, number> = { "5m": 72, "15m": 64, "1h": 72, "4h": 60, "1d": 90 };
const REFRESH_MS: Record<PriceTf, number> = { "5m": 30_000, "15m": 60_000, "1h": 120_000, "4h": 300_000, "1d": 600_000 };
// Fechas del eje según el tramo visible (cambia con el zoom): con la hora si son pocos días; sin el día, con el año, si
// pasa de medio año
const axisFmt = (spanMs: number): Intl.DateTimeFormatOptions =>
  spanMs <= 4 * 86_400_000
    ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
    : spanMs <= 180 * 86_400_000
      ? { day: "numeric", month: "short" }
      : { month: "short", year: "numeric" };
// Duración de cada vela, para situar la apertura de Wall Street dentro de ella (solo en las temporalidades intradía)
const PERIOD_MS: Partial<Record<PriceTf, number>> = { "5m": 300_000, "15m": 900_000, "1h": 3_600_000, "4h": 14_400_000 };
// Separación mínima entre líneas (px): con más velas a la vista se ocultan, y el rótulo solo si hay sitio
const WS_MIN_GAP = 6;
const WS_LABEL_GAP = 48;
// Medias móviles más usadas en cada temporalidad: en las intradía, las exponenciales de 20 o 21 y 50 velas y la simple de
// 200; en diario, las simples de 50 y 200 días, la banda alcista (simple de 20 semanas y exponencial de 21: 140 y 147
// días) y la de 200 semanas (1.400 días, suelo de ciclo). Se activan desde la lectura (se guarda la elección de cada
// temporalidad) y no cambian la escala del precio: si una queda lejos, se sale del gráfico
interface MaSpec {
  kind: "sma" | "ema";
  n: number;
  /** En semanas (solo en diario): el rótulo dice 20 sem. en lugar de 140 */
  weeks?: number;
}
const INTRADAY_MAS: MaSpec[] = [
  { kind: "ema", n: 20 },
  { kind: "ema", n: 50 },
  { kind: "sma", n: 200 },
];
const MAS: Record<PriceTf, MaSpec[]> = {
  "5m": INTRADAY_MAS,
  "15m": INTRADAY_MAS,
  "1h": INTRADAY_MAS,
  "4h": [
    { kind: "ema", n: 21 },
    { kind: "sma", n: 50 },
    { kind: "sma", n: 200 },
  ],
  "1d": [
    { kind: "sma", n: 50 },
    { kind: "sma", n: 200 },
    { kind: "sma", n: 140, weeks: 20 },
    { kind: "ema", n: 147, weeks: 21 },
    { kind: "sma", n: 1400, weeks: 200 },
  ],
};
const maId = (m: MaSpec) => `${m.kind}${m.n}`;
const MAS_KEY = "isbtccheap:price-mas";
// Apertura de Wall Street (línea vertical en las temporalidades intradía): oculta por defecto, se activa en el desplegable
// de las medias y se guarda la elección
const WS_KEY = "isbtccheap:price-ws";
// Líneas de tendencia, mostrar u ocultar (se guarda), como las medias
const TL_KEY = "isbtccheap:price-trendlines";
// RSI de 14 velas en un panel bajo el precio, mostrar u ocultar (se guarda), como las medias
const RSI_KEY = "isbtccheap:price-rsi";
// Alto del panel del RSI: de partida RSI_H; se cambia con su tirador, entre RSI_LIMITS, y se guarda
const RSI_H = 192;
const RSI_LIMITS = [60, 400] as const;
const RSI_HEIGHT_KEY = "isbtccheap:price-rsi-height";
const RSI_PAD = 4;
// Ampliado a todo el ancho del panel en escritorio (también la columna de noticias y agenda; styles.css, .wide): se guarda
const WIDE_KEY = "isbtccheap:price-wide";
function loadWide(): boolean {
  try {
    return localStorage.getItem(WIDE_KEY) === "1";
  } catch {
    return false;
  }
}
// En diario, velas de sobra para la media de 200 semanas (1.400 días) y algo más de año y medio a la vista con ella
const DAILY_CANDLES = 2600;
// Líneas de tendencia (lib/trendlines.ts): en 1 h y temporalidades mayores, con las TRENDLINE_CANDLES velas hasta la
// última visible (desplazada hacia atrás, las que había entonces), como las 120 de 4 h del gráfico del análisis
const TRENDLINE_TFS: readonly string[] = ["1h", "4h", "1d"];
const TRENDLINE_CANDLES = 120;

function movingAverage(xs: number[], m: MaSpec): (number | null)[] {
  const out: (number | null)[] = new Array(xs.length).fill(null);
  if (m.kind === "sma") {
    let s = 0;
    xs.forEach((v, i) => {
      s += v;
      if (i >= m.n) s -= xs[i - m.n];
      if (i >= m.n - 1) out[i] = s / m.n;
    });
  } else {
    // Exponencial, con la media simple de las primeras n velas como punto de partida
    const k = 2 / (m.n + 1);
    let e = 0;
    xs.forEach((v, i) => {
      if (i < m.n) {
        e += v / m.n;
        if (i === m.n - 1) out[i] = e;
      } else {
        e = v * k + e * (1 - k);
        out[i] = e;
      }
    });
  }
  return out;
}

/** Si se cumple una media query (y su cambio al girar o redimensionar), como useMedia de App.tsx */
function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

function loadMas(): Partial<Record<PriceTf, string[]>> {
  try {
    const v = JSON.parse(localStorage.getItem(MAS_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

const TF_KEY = "isbtccheap:price-tf";
// Velas o línea (se guarda): en un gráfico muy bajo la línea se lee mejor
const CANDLES_KEY = "isbtccheap:price-candles";
function loadCandles(): boolean {
  try {
    return localStorage.getItem(CANDLES_KEY) === "1";
  } catch {
    return false;
  }
}

function loadHeight(): number | null {
  try {
    const h = Number(localStorage.getItem(HEIGHT_KEY));
    return h >= HEIGHT_LIMITS[0] && h <= HEIGHT_LIMITS[1] ? h : null;
  } catch {
    return null;
  }
}

function loadTf(): PriceTf {
  try {
    const saved = localStorage.getItem(TF_KEY);
    return PRICE_TFS.includes(saved as PriceTf) ? (saved as PriceTf) : "1d";
  } catch {
    return "1d";
  }
}

interface Closes {
  time: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
}

/** Velas de `tf`, recargadas a su ritmo (con su propio reloj, independiente del del score), mientras `active`. */
function useCloses(tf: PriceTf, active: boolean) {
  const [data, setData] = useState<{ tf: PriceTf; closes: Closes } | null>(null);
  const [nextAt, setNextAt] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      setLoading(true);
      try {
        const candles = tf === "1d" ? await fetchCandleHistory("1d", DAILY_CANDLES) : await fetchCandles(tf);
        if (!cancelled)
          setData({
            tf,
            closes: {
              time: candles.map((c) => c.time),
              open: candles.map((c) => c.open),
              high: candles.map((c) => c.high),
              low: candles.map((c) => c.low),
              close: candles.map((c) => c.close),
            },
          });
      } catch {
        /* sin respuesta se mantiene lo último y se reintenta en el siguiente ciclo */
      }
      if (cancelled) return;
      setLoading(false);
      setNextAt(Date.now() + REFRESH_MS[tf]);
      timer = setTimeout(load, REFRESH_MS[tf]);
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tf, active]);
  // Recién cambiada la temporalidad se siguen devolviendo las velas de la anterior (pending): el gráfico no desaparece
  // mientras llegan las nuevas, solo se atenúa con "Cargando…" encima
  return { closes: data?.closes ?? null, shownTf: data?.tf ?? tf, pending: data?.tf !== tf, nextAt, loading };
}

/**
 * Precio de cierre de las últimas velas, con su propia temporalidad. En móvil se ve siempre; en pantallas mayores, solo
 * si se abre con el botón flotante (App.tsx). Solo pide velas mientras `active` (visible).
 */
export function PriceCard({ active }: { active: boolean }) {
  const { ref, width } = useWidth(200);
  const [hover, setHover] = useState<number | null>(null);
  const [cursorY, setCursorY] = useState<number | null>(null);
  const [tf, setTf] = useState<PriceTf>(loadTf);
  const { closes: data, shownTf, pending, nextAt, loading } = useCloses(tf, active);
  const tx = t.priceCard;

  const [candles, setCandles] = useState(loadCandles);
  const toggleCandles = () => {
    setCandles((c) => {
      try {
        localStorage.setItem(CANDLES_KEY, c ? "0" : "1");
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return !c;
    });
  };
  const [height, setHeight] = useState<number | null>(loadHeight);
  const [mas, setMas] = useState(loadMas);
  const [maOpen, setMaOpen] = useState(false);
  const [wsOn, setWsOn] = useState(() => {
    try {
      return localStorage.getItem(WS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleWs = () =>
    setWsOn((v) => {
      try {
        localStorage.setItem(WS_KEY, v ? "0" : "1");
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return !v;
    });
  const [tlOn, setTlOn] = useState(() => {
    try {
      return localStorage.getItem(TL_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleTl = () =>
    setTlOn((v) => {
      try {
        localStorage.setItem(TL_KEY, v ? "0" : "1");
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return !v;
    });
  const [rsiOn, setRsiOn] = useState(() => {
    try {
      return localStorage.getItem(RSI_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleRsi = () =>
    setRsiOn((v) => {
      try {
        localStorage.setItem(RSI_KEY, v ? "0" : "1");
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return !v;
    });
  const bigScreen = useMediaQuery("(min-width: 640px)");
  const [wide, setWide] = useState(loadWide);
  const toggleWide = () =>
    setWide((w) => {
      try {
        localStorage.setItem(WIDE_KEY, w ? "0" : "1");
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return !w;
    });
  const maMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!maOpen) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!maMenuRef.current?.contains(e.target as Node)) setMaOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setMaOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [maOpen]);
  const toggleMa = (id: string) =>
    setMas((prev) => {
      const on = new Set(prev[shownTf] ?? []);
      if (on.has(id)) on.delete(id);
      else on.add(id);
      const next = { ...prev, [shownTf]: [...on] };
      try {
        localStorage.setItem(MAS_KEY, JSON.stringify(next));
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return next;
    });

  const select = (v: PriceTf) => {
    setTf(v);
    setHover(null);
    try {
      localStorage.setItem(TF_KEY, v);
    } catch {
      /* almacenamiento no disponible: no pasa nada */
    }
  };

  // Desplazar y hacer zoom (lib/panZoom.ts): de partida, las últimas VISIBLE velas, y de nuevo al cambiar de
  // temporalidad. El ancho del gráfico depende de lo visible (las cifras del eje): el de la última vez basta para pasar de
  // píxeles a velas
  const total = data?.close.length ?? 0;
  const plotWRef = useRef(300);
  const pz = usePanZoom(total, PAD_L, plotWRef.current, MIN_VISIBLE - 1, shownTf, VISIBLE[shownTf] - 1);
  const from = Math.max(0, Math.round(pz.view.start));
  const to = Math.min(total - 1, Math.round(pz.view.end));
  // Con la última vela a la vista (sin desplazar hacia atrás): la línea del precio actual
  const atEnd = to === total - 1;

  const view = useMemo(() => {
    if (!data || total < 2 || to - from < 1) return null;
    return {
      time: data.time.slice(from, to + 1),
      open: data.open.slice(from, to + 1),
      high: data.high.slice(from, to + 1),
      low: data.low.slice(from, to + 1),
      close: data.close.slice(from, to + 1),
    };
  }, [data, total, from, to]);

  const H = height ?? (width < 520 ? 130 : 150);
  const saveHeight = (h: number | null) => {
    const v = h === null ? null : Math.round(Math.min(HEIGHT_LIMITS[1], Math.max(HEIGHT_LIMITS[0], h)));
    setHeight(v);
    try {
      if (v === null) localStorage.removeItem(HEIGHT_KEY);
      else localStorage.setItem(HEIGHT_KEY, String(v));
    } catch {
      /* almacenamiento no disponible */
    }
  };
  // Tiradores de alto (el del precio y el del RSI): arrastrando o con las flechas, de 10 en 10
  const resizer = (current: number, save: (h: number) => void) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const y0 = e.clientY;
      const move = (ev: globalThis.PointerEvent) => save(current + ev.clientY - y0);
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      const step = e.key === "ArrowUp" ? -10 : e.key === "ArrowDown" ? 10 : 0;
      if (!step) return;
      e.preventDefault();
      save(current + step);
    },
  });
  const [rsiHeight, setRsiHeight] = useState<number | null>(() => {
    try {
      const h = Number(localStorage.getItem(RSI_HEIGHT_KEY));
      return h >= RSI_LIMITS[0] && h <= RSI_LIMITS[1] ? h : null;
    } catch {
      return null;
    }
  });
  const RH = rsiHeight ?? RSI_H;
  const saveRsiHeight = (h: number | null) => {
    const v = h === null ? null : Math.round(Math.min(RSI_LIMITS[1], Math.max(RSI_LIMITS[0], h)));
    setRsiHeight(v);
    try {
      if (v === null) localStorage.removeItem(RSI_HEIGHT_KEY);
      else localStorage.setItem(RSI_HEIGHT_KEY, String(v));
    } catch {
      /* almacenamiento no disponible */
    }
  };

  const plotH = H - PAD_T - AXIS_H;
  const scale = useMemo(() => {
    if (!view) return null;
    // Con velas, la escala abarca también las mechas
    const { y, ticks, price } = logPriceScale(candles ? [...view.high, ...view.low] : view.close, PAD_T, plotH);
    return { y, price, ticks: ticks.length > 4 ? ticks.filter((_, k) => k % 2 === 0) : ticks };
  }, [view, plotH, candles]);
  // La etiqueta del precio actual (en negrita, con 4 px de relleno a cada lado) también tiene que caber a la derecha
  // Completo ($62,500), como las marcas del eje
  const lastLabel = view ? fullUsd(view.close[view.close.length - 1]) : "";
  const lastLabelW = lastLabel ? axisTextWidth(lastLabel, true) + 8 : 0;
  const plotW = width - PAD_L - Math.max(axisPad(scale?.ticks.map(fullUsd) ?? []), lastLabelW + 4);
  const N = view?.close.length ?? 0;
  // Línea: de borde a borde. Velas: cada una en el centro de su hueco, para que la primera y la última no queden cortadas
  // Los datos dejan GAP_R libres a la derecha, antes del eje; la línea del precio actual sí llega hasta él
  const dataW = Math.max(1, plotW - GAP_R);
  plotWRef.current = dataW;
  const step = dataW / Math.max(1, N);
  const x = (i: number) => (candles ? PAD_L + (i + 0.5) * step : PAD_L + (i / Math.max(1, N - 1)) * dataW);
  const bodyW = Math.max(1, step * 0.62);

  const chart = useMemo(() => {
    if (!view || !scale) return null;
    const { y, ticks } = scale;
    const line = linePath(view.close, x, y);
    const area = `${line}L${x(N - 1).toFixed(1)},${PAD_T + plotH}L${x(0).toFixed(1)},${PAD_T + plotH}Z`;
    return { y, ticks, line, area };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, scale, plotW, candles]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    // Arrastrando se desplaza la gráfica; si no, la lectura sigue al puntero
    if (pz.handlers.onPointerMove(e)) {
      setHover(null);
      setCursorY(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - PAD_L;
    // La altura del puntero para la línea horizontal de la cruceta (fuera del área del gráfico, sin ella)
    const py = e.clientY - r.top;
    setCursorY(py >= PAD_T && py <= PAD_T + plotH ? py : null);
    setHover(Math.min(N - 1, Math.max(0, candles ? Math.floor(px / step) : Math.round((px / dataW) * (N - 1)))));
  };

  const h = hover ?? N - 1;
  // Aperturas de Wall Street en el tramo visible: su posición dentro de las velas (velas: del inicio de la primera al
  // final de la última; línea: de cierre a cierre, como los puntos)
  // Solo si se ha activado en el desplegable (y, como él, en pantallas de 640 px o más)
  const wsAvailable = !!PERIOD_MS[shownTf];
  const showWs = bigScreen && wsOn && wsAvailable;
  // Líneas de tendencia: como las medias, se eligen en el desplegable (pantallas de 640 px o más)
  const tlAvailable = TRENDLINE_TFS.includes(shownTf);
  const showTl = bigScreen && tlOn && tlAvailable;
  const wsLines = useMemo(() => {
    const period = PERIOD_MS[shownTf];
    if (!view || !period || !showWs) return null;
    const t0 = view.time[0];
    const xt = (t: number) => {
      const f = (t - t0) / period;
      return candles ? PAD_L + f * step : PAD_L + (f / Math.max(1, N - 1)) * dataW;
    };
    const xs = wallStreetOpens(t0, view.time[N - 1] + period).map(xt).filter((v) => v >= PAD_L && v <= PAD_L + dataW);
    const gap = xs.length > 1 ? xs[1] - xs[0] : Infinity;
    return gap < WS_MIN_GAP ? null : { xs, label: gap >= WS_LABEL_GAP };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, shownTf, candles, step, dataW, showWs]);

  // Medias: con todas las velas descargadas (las primeras de lo visible ya tienen su valor) y, de ellas, lo visible
  const maSeries = useMemo(() => (data ? MAS[shownTf].map((m) => ({ m, id: maId(m), values: movingAverage(data.close, m) })) : []), [data, shownTf]);
  // Las medias, solo en pantallas de 640 px o más: en las pequeñas no hay desplegable, y las elegidas en una grande no se
  // dibujan
  const maOn = new Set(bigScreen ? (mas[shownTf] ?? []) : []);
  // RSI: con todas las velas descargadas (las primeras de lo visible ya tienen su valor); como las medias, se elige en el
  // desplegable (pantallas de 640 px o más)
  const showRsi = bigScreen && rsiOn;
  const rsiValues = useMemo(() => (data && showRsi ? rsi(data.close) : []), [data, showRsi]);
  // Divergencias del RSI (con el RSI a la vista, solo en su panel): las que caen enteras en lo visible, en índices visibles
  const divs = useMemo(
    () =>
      data && showRsi
        ? chartDivergences(data.high, data.low, rsiValues)
            .filter((d) => d.a >= from && d.b <= to)
            .map((d) => ({ ...d, a: d.a - from, b: d.b - from }))
        : [],
    [data, showRsi, rsiValues, from, to],
  );
  const menuOn = maOn.size + (showWs ? 1 : 0) + (showTl ? 1 : 0) + (showRsi ? 1 : 0);
  const maLabel = (m: MaSpec) => tx.maLabel(m.kind, m.weeks ?? m.n, !!m.weeks);
  // Las líneas en coordenadas de lo visible: sus valores vela a vela (null antes del primer giro), para dibujarlas como
  // curva en la escala logarítmica; los giros y la ruptura, por índice visible
  const tLines = useMemo(() => {
    if (!data || !view || !showTl) return [];
    const ws = Math.max(0, to + 1 - TRENDLINE_CANDLES);
    const win = data.close.slice(ws, to + 1).map((close, k) => ({
      time: data.time[ws + k],
      open: data.open[ws + k],
      high: data.high[ws + k],
      low: data.low[ws + k],
      close,
    }));
    const vis = (i: number) => ws + i - from;
    return trendLines(win).map((l) => ({
      kind: l.kind,
      confirmed: l.confirmed,
      provisional: l.provisional,
      values: view.close.map((_, i) => (from + i >= ws + l.i1 ? lineAt(l, from + i - ws) : null)),
      pivots: [l.i1, l.i2].map(vis).filter((i) => i >= 0),
      broken: l.broken === null || vis(l.broken) < 0 ? null : vis(l.broken),
    }));
  }, [data, view, showTl, from, to]);
  const clipId = `price-clip-${useId().replace(/:/g, "")}`;

  const dir = (i: number) => (!view ? undefined : view.close[i] > view.open[i] ? "up" : view.close[i] < view.open[i] ? "down" : undefined);

  return (
    <article className={wide ? "card price-card wide" : "card price-card"} id="precio">
      {/* Título y, en la misma fila, temporalidad y zoom (como en el histórico) */}
      <header>
        {/* «Precio de BTC» en pantallas grandes; en las pequeñas, solo el logotipo, del alto de los botones */}
        <h3 className="price-title">
          <span className="price-title-text">{tx.title}</span>
          <BtcIcon size={30} label={tx.title} />
        </h3>
        <div className="price-controls">
          <div className="segmented small timeframes price-tfs" role="radiogroup" aria-label={t.timeframeAria}>
            {PRICE_TFS.map((v) => (
              <button key={v} role="radio" aria-checked={tf === v} aria-label={tx.tfs[v].label} title={tx.tfs[v].label} className={tf === v ? "active" : ""} onClick={() => select(v)}>
                {tx.tfs[v].short}
              </button>
            ))}
          </div>
          {/* Velas o línea: un botón con el icono de una vela, activo cuando se ven velas */}
          <div className="segmented small">
            <button
              className={candles ? "active price-candles-btn" : "price-candles-btn"}
              aria-pressed={candles}
              aria-label={tx.candles}
              title={tx.candles}
              onClick={toggleCandles}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <line x1="8" y1="1.5" x2="8" y2="14.5" />
                <rect x="5" y="4.5" width="6" height="7" rx="0.8" />
              </svg>
            </button>
          </div>
          {/* Medias móviles: un desplegable con las de la temporalidad (casillas con su color); solo en pantallas de 640 px o más */}
          {bigScreen && (
          <div className="ma-menu-wrap" ref={maMenuRef}>
            <div className="segmented small">
              <button
                type="button"
                className={menuOn ? "active ma-menu-btn" : "ma-menu-btn"}
                aria-haspopup="true"
                aria-expanded={maOpen}
                aria-controls="precio-medias"
                title={tx.maMenu}
                onClick={() => setMaOpen((o) => !o)}
              >
                MA{menuOn ? <span className="ma-count num">{menuOn}</span> : null}
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 6l4 4 4-4" />
                </svg>
              </button>
            </div>
            {maOpen && (
              <div className="ma-menu" id="precio-medias" role="group" aria-label={tx.maMenu}>
                {maSeries.map(({ m, id }, k) => (
                  <label key={id} className={`ma-option ma-${k}`}>
                    <input type="checkbox" checked={maOn.has(id)} onChange={() => toggleMa(id)} />
                    <span className="ma-swatch" aria-hidden="true" />
                    {maLabel(m)}
                  </label>
                ))}
                {/* Apertura de Wall Street: solo en las temporalidades intradía */}
                {wsAvailable && (
                  <label className="ma-option ws-option" title={tx.wsOpen}>
                    <input type="checkbox" checked={wsOn} onChange={toggleWs} />
                    <span className="ma-swatch" aria-hidden="true" />
                    {tx.wsOption}
                  </label>
                )}
                <label className="ma-option rsi-option" title={tx.rsiOption}>
                  <input type="checkbox" checked={rsiOn} onChange={toggleRsi} />
                  <span className="ma-swatch" aria-hidden="true" />
                  {tx.rsiOption}
                </label>
                {/* Líneas de tendencia: en 1 h y temporalidades mayores */}
                {tlAvailable && (
                  <label className="ma-option tl-option" title={tx.tlOption}>
                    <input type="checkbox" checked={tlOn} onChange={toggleTl} />
                    <span className="ma-swatch" aria-hidden="true" />
                    {tx.tlOption}
                  </label>
                )}
              </div>
            )}
          </div>
          )}
          {/* Ampliar a todo el ancho del panel: solo en escritorio, con noticias y agenda al lado (styles.css) */}
          <div className="segmented small price-wide">
            <button type="button" className={wide ? "active price-wide-btn" : "price-wide-btn"} aria-pressed={wide} aria-label={wide ? tx.narrow : tx.widen} title={wide ? tx.narrow : tx.widen} onClick={toggleWide}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                {wide ? <path d="M6 8H1.5M6 8 3.5 5.5M6 8l-2.5 2.5M10 8h4.5M10 8l2.5-2.5M10 8l2.5 2.5" /> : <path d="M1.5 8h13M1.5 8 4 5.5M1.5 8 4 10.5M14.5 8 12 5.5M14.5 8 12 10.5" />}
              </svg>
            </button>
          </div>
          {/* Zoom: aquí en pantallas grandes; en las pequeñas, sobre el gráfico (price-zoom), para que el título, la
              temporalidad y las velas quepan en una fila */}
          <div className="segmented small price-zoom-header" role="group" aria-label="Zoom">
            <button onClick={pz.zoomOut} aria-label={t.history.zoomOut} title={t.history.zoomOut} disabled={!total || !pz.zoomed}>−</button>
            <button onClick={pz.zoomIn} aria-label={t.history.zoomIn} title={t.history.zoomIn} disabled={!total || pz.span <= MIN_VISIBLE - 0.5}>+</button>
            <ToEndButton onClick={pz.toEnd} disabled={!total || atEnd} />
          </div>
        </div>
      </header>
      <div ref={ref}>
        {view && chart ? (
          <>
            <div className={pending ? "price-chart pending" : "price-chart"} aria-busy={pending}>
              {pending && <p className="price-loading">{t.loading}</p>}
              <p className="chart-readout">
                {/* Como en el histórico del score: 16/11/2026 y, en las velas de menos de un día, con la hora */}
                <span className="muted num">
                  {new Date(view.time[h]).toLocaleString(locale, {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    ...(shownTf !== "1d" && { hour: "2-digit", minute: "2-digit" }),
                  })}
                </span>
                <span className="legend legend-price num">
                  <BtcIcon size={14} label={tx.title} /> <strong>{usd(view.close[h])}</strong>
                </span>
                {/* Medias móviles activas (se eligen en el desplegable MA de la cabecera): su valor en la vela señalada */}
                {maSeries.map(({ m, id, values }, k) => {
                  if (!maOn.has(id)) return null;
                  const v = values[from + h];
                  return (
                    <span key={id} className={`legend ma-chip ma-${k} num`}>
                      {maLabel(m)} <strong>{v == null ? "—" : usd(v)}</strong>
                    </span>
                  );
                })}
                {divs.length > 0 && <span className="muted small">{tx.rsiDivLegend}</span>}
                {showRsi && (
                  <span className="legend ma-chip rsi-chip num">
                    RSI 14 <strong>{rsiValues[from + h] == null ? "—" : Math.round(rsiValues[from + h]!)}</strong>
                  </span>
                )}
                {tLines.length > 0 && <span className="muted small">{t.analysis.legendTrendlineShort}</span>}
                <RefreshStatus nextAt={nextAt} loading={loading} />
              </p>
              <div className="price-plot">
              <div className="segmented small price-zoom" role="group" aria-label="Zoom">
                <button onClick={pz.zoomOut} aria-label={t.history.zoomOut} title={t.history.zoomOut} disabled={!total || !pz.zoomed}>−</button>
                <button onClick={pz.zoomIn} aria-label={t.history.zoomIn} title={t.history.zoomIn} disabled={!total || pz.span <= MIN_VISIBLE - 0.5}>+</button>
                <ToEndButton onClick={pz.toEnd} disabled={!total || atEnd} />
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
                onPointerLeave={() => {
                  setHover(null);
                  setCursorY(null);
                }}
              >
                {chart.ticks.map((p) => (
                  <g key={p}>
                    <line x1={PAD_L} x2={PAD_L + plotW} y1={chart.y(p)} y2={chart.y(p)} className="grid" />
                    <text x={PAD_L + plotW + 6} y={chart.y(p) + 4} className="axis">{fullUsd(p)}</text>
                  </g>
                ))}
                <defs>
                  <clipPath id={clipId}>
                    <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} />
                  </clipPath>
                  <linearGradient id="price-card-fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" className="price-fill-top" />
                    <stop offset="1" className="price-fill-bottom" />
                  </linearGradient>
                </defs>
                {candles ? (
                  view.close.map((c, i) => {
                    const o = view.open[i];
                    return (
                      <g key={view.time[i]} className={c >= o ? "an-candle up" : "an-candle down"}>
                        <line x1={x(i)} x2={x(i)} y1={chart.y(view.high[i])} y2={chart.y(view.low[i])} />
                        <rect x={x(i) - bodyW / 2} width={bodyW} y={chart.y(Math.max(o, c))} height={Math.max(1, Math.abs(chart.y(o) - chart.y(c)))} />
                      </g>
                    );
                  })
                ) : (
                  <>
                    <path d={chart.area} fill="url(#price-card-fill)" />
                    <path d={chart.line} className="line-price price-card-line" />
                  </>
                )}
                {/* Líneas de tendencia (1 h y mayores), recortadas al gráfico: los dos giros que la forman y la ruptura
                    (hueca; rellena si la confirma la vela siguiente) */}
                <g clipPath={`url(#${clipId})`}>
                  {tLines.map((l) => (
                    <g key={l.kind} className={`an-tline ${l.kind}${l.provisional ? " provisional" : ""}`}>
                      <path d={linePath(l.values, x, chart.y)} fill="none" />
                      {l.pivots.map((i) => (
                        <circle key={i} cx={x(i)} cy={chart.y(l.values[i] ?? 0)} r="2.5" />
                      ))}
                      {l.broken !== null && l.values[l.broken] !== null && (
                        <circle cx={x(l.broken)} cy={chart.y(l.values[l.broken]!)} r="4" className={l.confirmed ? "break confirmed" : "break"} />
                      )}
                    </g>
                  ))}
                </g>
                {/* Medias móviles activas, recortadas al gráfico (no cambian su escala) */}
                <g clipPath={`url(#${clipId})`}>
                  {maSeries.map(({ id, values }, k) =>
                    maOn.has(id) ? <path key={id} d={linePath(values.slice(from, to + 1), x, chart.y)} className={`ma-line ma-${k}`} /> : null,
                  )}
                </g>
                {[0, N - 1].map((i, k) => (
                  <text key={i} x={x(i)} y={H - 4} className="axis" textAnchor={k === 0 ? "start" : "end"}>
                    {new Date(view.time[i]).toLocaleString(locale, axisFmt(view.time[N - 1] - view.time[0]))}
                  </text>
                ))}
                {/* Apertura de Wall Street (9:30 en Nueva York): una línea vertical discontinua y, si hay sitio, su rótulo */}
                {wsLines?.xs.map((xv) => (
                  <g key={`ws-${xv.toFixed(1)}`} className="ws-open">
                    <line x1={xv} x2={xv} y1={PAD_T} y2={PAD_T + plotH}>
                      <title>{tx.wsOpen}</title>
                    </line>
                    {wsLines.label && (
                      <text x={xv + 3} y={PAD_T + 9}>
                        {tx.wsLabel}
                      </text>
                    )}
                  </g>
                ))}
                {/* Máximo y mínimo del tramo visible (con velas, sus mechas): un punto pequeño y su precio al lado, hacia
                    dentro del gráfico para que no se corte en los bordes */}
                {(() => {
                  const hi = candles ? view.high : view.close;
                  const lo = candles ? view.low : view.close;
                  const iMax = hi.indexOf(Math.max(...hi));
                  const iMin = lo.indexOf(Math.min(...lo));
                  return [
                    { i: iMax, v: hi[iMax], k: "max" },
                    { i: iMin, v: lo[iMin], k: "min" },
                  ].map(({ i, v, k }) => {
                    const left = x(i) > PAD_L + dataW / 2;
                    return (
                      <g key={k} className="price-extreme">
                        <circle cx={x(i)} cy={chart.y(v)} r="2" />
                        <text x={x(i) + (left ? -5 : 5)} y={chart.y(v) + 3.5} textAnchor={left ? "end" : "start"}>
                          {fullUsd(v)}
                        </text>
                      </g>
                    );
                  });
                })()}
                {/* Precio actual: una línea discontinua de lado a lado y su cifra sobre el eje, del color de la última vela
                    (solo con la última vela a la vista: desplazada hacia atrás, el precio de ahora puede quedar fuera) */}
                {atEnd && (() => {
                  const yl = chart.y(view.close[N - 1]);
                  return (
                    <g className={`price-last ${dir(N - 1) ?? ""}`}>
                      <line x1={PAD_L} x2={PAD_L + plotW} y1={yl} y2={yl} />
                      <rect x={PAD_L + plotW + 2} y={yl - 8} width={lastLabelW} height={16} rx={3} />
                      <text x={PAD_L + plotW + 6} y={yl + 4}>{lastLabel}</text>
                    </g>
                  );
                })()}
                {hover !== null && (
                  <>
                    <line x1={x(h)} x2={x(h)} y1={PAD_T} y2={PAD_T + plotH} className="crosshair" />
                    {/* Cruceta: la línea horizontal a la altura del puntero y su precio sobre el eje, encima de la etiqueta
                        del precio actual si coinciden (se dibuja después) */}
                    {cursorY !== null && scale && (() => {
                      const label = fullUsd(scale.price(cursorY));
                      return (
                        <g className="price-cursor">
                          <line x1={PAD_L} x2={PAD_L + plotW} y1={cursorY} y2={cursorY} className="crosshair" />
                          <rect x={PAD_L + plotW + 2} y={cursorY - 8} width={axisTextWidth(label, true) + 8} height={16} rx={3} />
                          <text x={PAD_L + plotW + 6} y={cursorY + 4}>{label}</text>
                        </g>
                      );
                    })()}
                    {!candles && <circle cx={x(h)} cy={chart.y(view.close[h])} r="3" className={`dot-price price-card-now ${dir(h) ?? ""}`} />}
                  </>
                )}
              </svg>
              </div>
            </div>
            <div
              className="resize-handle price-card-resize"
              role="separator"
              aria-orientation="horizontal"
              aria-label={tx.resize}
              aria-valuenow={H}
              aria-valuemin={HEIGHT_LIMITS[0]}
              aria-valuemax={HEIGHT_LIMITS[1]}
              tabIndex={0}
              title={t.history.resizeTitle}
              {...resizer(H, saveHeight)}
              onDoubleClick={() => saveHeight(null)}
            >
              <span />
            </div>
              {/* RSI de 14 velas bajo el precio, con las mismas velas a la vista: 70 y 30 (sobrecompra y sobreventa) */}
            {showRsi && (() => {
                const vals = rsiValues.slice(from, to + 1);
                // Escala ajustada a lo visible (con 30 y 70 siempre dentro y 3 puntos de margen), no de 0 a 100: el RSI
                // casi nunca pasa de 20-80 y quedaban bandas vacías arriba y abajo
                const seen = vals.filter((v): v is number => v != null);
                const lo = Math.max(0, Math.min(30, ...seen) - 3);
                const hi = Math.min(100, Math.max(70, ...seen) + 3);
                const ry = (v: number) => RSI_PAD + ((hi - v) / (hi - lo)) * (RH - 2 * RSI_PAD);
                return (
                  <>
                  <svg
                    width={width}
                    height={RH}
                    role="img"
                    aria-label={tx.rsiAria}
                    className="price-rsi"
                    onPointerMove={(e) => {
                      const px = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD_L;
                      setCursorY(null);
                      setHover(Math.min(N - 1, Math.max(0, candles ? Math.floor(px / step) : Math.round((px / dataW) * (N - 1)))));
                    }}
                    onPointerLeave={() => setHover(null)}
                  >
                    <rect x={PAD_L} width={plotW} y={ry(70)} height={ry(30) - ry(70)} className="rsi-band" />
                    {[70, 50, 30].map((v) => (
                      <g key={v}>
                        <line x1={PAD_L} x2={PAD_L + plotW} y1={ry(v)} y2={ry(v)} className={v === 50 ? "grid" : "rsi-level"} />
                        {v !== 50 && <text x={PAD_L + plotW + 6} y={ry(v) + 4} className="axis">{v}</text>}
                      </g>
                    ))}
                    <path d={linePath(vals, x, ry)} className="rsi-line" />
                    {/* Divergencias: la línea entre los RSI de los dos giros y, en el segundo, un punto */}
                    {divs.map((d) => (
                      <g key={`${d.kind}-${d.b}`} className={`rsi-div ${d.kind}`}>
                        <line x1={x(d.a)} x2={x(d.b)} y1={ry(vals[d.a] ?? 50)} y2={ry(vals[d.b] ?? 50)} />
                        <circle cx={x(d.b)} cy={ry(vals[d.b] ?? 50)} r="3" />
                      </g>
                    ))}
                    {hover !== null && <line x1={x(h)} x2={x(h)} y1={0} y2={RH} className="crosshair" />}
                  </svg>
                  <div
                    className="resize-handle price-card-resize"
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label={tx.rsiResize}
                    aria-valuenow={RH}
                    aria-valuemin={RSI_LIMITS[0]}
                    aria-valuemax={RSI_LIMITS[1]}
                    tabIndex={0}
                    title={t.history.resizeTitle}
                    {...resizer(RH, saveRsiHeight)}
                    onDoubleClick={() => saveRsiHeight(null)}
                  >
                    <span />
                  </div>
                  </>
                );
              })()}
          </>
        ) : (
          // Primera carga: un hueco del alto del gráfico, para que la tarjeta no cambie de tamaño al llegar las velas
          <div className="price-chart pending" style={{ height: H + 30 }} aria-busy="true">
            <p className="price-loading">{t.loading}</p>
          </div>
        )}
      </div>
    </article>
  );
}
