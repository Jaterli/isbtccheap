import type { Candle } from "../types";
import { fetchCandles } from "./binance";

/**
 * Divergencia alcista del RSI 14 en diario y semanal (BTCUSDT al contado de Binance): el precio marca un mínimo más bajo
 * que uno anterior, con mecha, y el RSI 14, de cierres, uno más alto. Mínimos: giros con 5 velas a cada lado en diario
 * (el anterior, de 5 a 60 días antes) y con 2 en semanal (de 3 a 40 semanas antes); entre los dos, ninguno más bajo que
 * el segundo. Semanas de lunes a domingo (UTC).
 *
 * Dos niveles, como en el backtest desde 2017 (sin mirar al futuro):
 * - forming: divergencia diaria confirmada (5 días después del mínimo) y la semanal formándose (la semana de ese mínimo,
 *   o la siguiente, con el mínimo semanal más bajo y el RSI semanal más alto que un mínimo semanal anterior). En 10 casos,
 *   a 90 días el precio subió en 7 (mediana +35 %) y el mínimo aguantó en 6; sin la semanal, la diaria no dio ventaja.
 *   Se muestra mientras no se pierda el mínimo diario, hasta FORMING_DAYS días después de confirmarse.
 * - confirmed: divergencia semanal confirmada al cerrar las dos semanas siguientes al mínimo sin perderlo. En 9 casos,
 *   a 13 semanas el precio subió en 8 (mediana +28 %, frente a +5 % de cualquier semana). Se muestra mientras no se
 *   pierda el mínimo, hasta CONFIRMED_WEEKS semanas después de confirmarse.
 * Informativo: el índice no lo usa.
 */
const RSI_N = 14;
const DAY_SIDE = 5;
const DAY_GAP: [number, number] = [5, 60];
const WEEK_SIDE = 2;
const WEEK_GAP: [number, number] = [3, 40];
const FORMING_DAYS = 14;
const CONFIRMED_WEEKS = 4;
const DAY = 86_400_000;
const WEEK = 7 * DAY;

export interface Divergence {
  level: "forming" | "confirmed";
  /** El mínimo (diario en forming, semanal en confirmed) y el anterior con el que diverge: precio, fecha (ms, UTC) y RSI */
  low: number;
  lowAt: number;
  prevLow: number;
  prevAt: number;
  rsiPrev: number;
  rsi: number;
  /** forming: el RSI semanal del mínimo semanal anterior y el de ahora */
  weekRsiPrev?: number;
  weekRsi?: number;
}

/** RSI de Wilder, con la primera media simple (como en los backtests) */
export function rsi(closes: number[], n = RSI_N): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  let g = 0;
  let l = 0;
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (i <= n) {
      g += Math.max(d, 0) / n;
      l += Math.max(-d, 0) / n;
    } else {
      g = (g * (n - 1) + Math.max(d, 0)) / n;
      l = (l * (n - 1) + Math.max(-d, 0)) / n;
    }
    if (i >= n) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

/** Giros a la baja: más bajo que las `side` velas anteriores y no más alto que las `side` siguientes */
function pivotLows(low: number[], side: number, last = low.length - 1 - side): number[] {
  const out: number[] = [];
  for (let i = side; i <= last; i++) {
    let ok = true;
    for (let j = i - side; j <= i + side && ok; j++) if (j !== i && (j < i ? low[i] >= low[j] : low[i] > low[j])) ok = false;
    if (ok) out.push(i);
  }
  return out;
}

/** b diverge con a: mínimo más bajo, RSI más alto y, entre los dos, ningún mínimo por debajo del de b */
function diverges(low: number[], r: (number | null)[], a: number, b: number): boolean {
  const ra = r[a];
  const rb = r[b];
  if (ra == null || rb == null || !(low[b] < low[a] && rb > ra)) return false;
  for (let x = a + 1; x < b; x++) if (low[x] < low[b]) return false;
  return true;
}

/** El mínimo anterior más reciente con el que diverge b (o -1) */
function divergentPrev(pivots: number[], low: number[], r: (number | null)[], b: number, [g0, g1]: [number, number]): number {
  for (let k = pivots.length - 1; k >= 0; k--) {
    const a = pivots[k];
    if (a > b - g0) continue;
    if (a < b - g1) break;
    if (diverges(low, r, a, b)) return a;
  }
  return -1;
}

interface Weeks {
  start: number[];
  low: number[];
  close: number[];
  /** La semana de cada vela diaria */
  of: number[];
}

function weekly(c: Candle[]): Weeks {
  const w: Weeks = { start: [], low: [], close: [], of: [] };
  for (const k of c) {
    const d = new Date(k.time);
    const start = k.time - ((d.getUTCDay() + 6) % 7) * DAY;
    if (w.start.at(-1) !== start) {
      w.start.push(start);
      w.low.push(k.low);
      w.close.push(k.close);
    } else {
      w.low[w.low.length - 1] = Math.min(w.low.at(-1)!, k.low);
      w.close[w.close.length - 1] = k.close;
    }
    w.of.push(w.start.length - 1);
  }
  return w;
}

/** Con las velas diarias cerradas (la última va en curso y no se usa), la divergencia activa o null */
export function divergenceFrom(candles: Candle[], now = Date.now()): Divergence | null {
  const c = candles.filter((k) => k.time + DAY <= now);
  if (c.length < 200) return null;
  const n = c.length;
  const low = c.map((k) => k.low);
  const r = rsi(c.map((k) => k.close));
  const w = weekly(c);
  const nw = w.start.length;
  const wr = rsi(w.close);
  // La última semana está completa si ya cerró su domingo
  const lastComplete = c[n - 1].time + DAY >= w.start[nw - 1] + WEEK ? nw - 1 : nw - 2;
  const wPivots = pivotLows(w.low, WEEK_SIDE, Math.min(nw - 1 - WEEK_SIDE, lastComplete - WEEK_SIDE));
  const minSince = (i: number) => Math.min(...low.slice(i + 1), Infinity);

  // Semanal confirmada: el último mínimo semanal confirmado que diverge, sin perderlo y con su confirmación reciente
  for (let k = wPivots.length - 1; k >= 0; k--) {
    const b = wPivots[k];
    if (lastComplete - (b + WEEK_SIDE) > CONFIRMED_WEEKS) break;
    const a = divergentPrev(wPivots, w.low, wr, b, WEEK_GAP);
    const firstDay = w.of.indexOf(b + 1);
    if (a >= 0 && (firstDay < 0 || minSince(firstDay - 1) >= w.low[b])) {
      return { level: "confirmed", low: w.low[b], lowAt: w.start[b], prevLow: w.low[a], prevAt: w.start[a], rsiPrev: wr[a]!, rsi: wr[b]! };
    }
  }

  // Diaria confirmada y semanal formándose
  const dPivots = pivotLows(low, DAY_SIDE);
  for (let k = dPivots.length - 1; k >= 0; k--) {
    const b = dPivots[k];
    if (n - 1 - (b + DAY_SIDE) > FORMING_DAYS) break;
    if (minSince(b) < low[b]) continue;
    const a = divergentPrev(dPivots, low, r, b, DAY_GAP);
    if (a < 0) continue;
    // La semana del mínimo diario o la siguiente, la de mínimo más bajo, frente a los mínimos semanales anteriores
    const cand = [w.of[b], w.of[b] + 1].filter((x) => x < nw);
    const wl = cand.reduce((p, x) => (w.low[x] < w.low[p] ? x : p));
    const wa = divergentPrev(wPivots.filter((x) => x < wl), w.low, wr, wl, WEEK_GAP);
    if (wa < 0) continue;
    return {
      level: "forming",
      low: low[b],
      lowAt: c[b].time,
      prevLow: low[a],
      prevAt: c[a].time,
      rsiPrev: r[a]!,
      rsi: r[b]!,
      weekRsiPrev: wr[wa]!,
      weekRsi: wr[wl]!,
    };
  }
  return null;
}

/** Las últimas 1.000 velas diarias (unos 2 años y 9 meses: el RSI semanal se estabiliza y llega a 40 semanas atrás) */
export async function divergence(): Promise<Divergence | null> {
  return divergenceFrom(await fetchCandles("1d", 1000));
}
