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

/** Una divergencia del RSI en el gráfico: entre los giros a y b (índices de vela) */
export interface ChartDivergence {
  kind: "bullish" | "bearish";
  a: number;
  b: number;
}

/**
 * Las divergencias del RSI en unas velas, para dibujarlas en el panel del RSI del gráfico del precio. Con los giros del
 * propio RSI (con `side` velas a cada lado que no lo superan):
 *  - bajista: un máximo del RSI en sobrecompra (`zone[1]` o más) y, de `gap` velas después, otro máximo del RSI más bajo,
 *    primero con el máximo de giro del RSI inmediatamente anterior y, si con él no hay divergencia, con los de antes,
 *    sin saltar ninguno más alto que el segundo ni ninguno que ya forme una divergencia con otro anterior (habría una a
 *    más corto plazo: en 15 min, el 13 dic 2026, unía mínimos a 13 horas por encima de otra), con el precio en un
 *    máximo más alto (el mayor de las
 *    velas de alrededor de cada giro, PRICE_SIDE a cada lado)
 *  - alcista: al revés, un mínimo del RSI en sobreventa (`zone[0]` o menos) y otro más alto, con el precio más bajo
 * El primer giro de cada línea está siempre en sobrecompra o sobreventa (hasta el 22 dic 2026 bastaba con el primero de
 * la cadena, y en 15 min salía una alcista que empezaba con el RSI en 40). Las seguidas forman una cadena (el segundo
 * giro de una es el primero de la siguiente, o las dos salen del mismo) y se dibujan como una sola línea: hasta el
 * último giro, desde el de mayor sobreventa (o sobrecompra) de la cadena (en 1 h, el 13 nov 2026, la del RSI en 9 y no
 * la que seguía, en 20).
 * Un giro se confirma `side` velas después: hasta entonces no aparece.
 * Solo visual: en el backtest de la alerta (arriba), la divergencia diaria sola no dio ventaja.
 */
const PRICE_SIDE = 2;
export function chartDivergences(
  high: number[],
  low: number[],
  r: (number | null)[],
  side = DAY_SIDE,
  gap = DAY_GAP,
  zone: [number, number] = [30, 70],
): ChartDivergence[] {
  const out: ChartDivergence[] = [];
  const n = r.length;
  // La alcista, como la bajista con el RSI y los precios cambiados de signo (el límite de 30, como -30)
  for (const [kind, rs, px, limit] of [
    ["bearish", r.map((x) => (x == null ? -Infinity : x)), high, zone[1]],
    ["bullish", r.map((x) => (x == null ? -Infinity : -x)), low.map((x) => -x), -zone[0]],
  ] as const) {
    const near = (i: number) => Math.max(...px.slice(Math.max(0, i - PRICE_SIDE), i + PRICE_SIDE + 1));
    const piv: number[] = [];
    for (let i = side; i < n - side; i++) {
      let ok = rs[i] > -Infinity;
      for (let j = i - side; j <= i + side && ok; j++) if (j !== i && (j < i ? rs[j] > rs[i] : rs[j] >= rs[i])) ok = false;
      if (ok) piv.push(i);
    }
    const pairs: ChartDivergence[] = [];
    for (const b of piv) {
      for (let k = piv.indexOf(b) - 1; k >= 0; k--) {
        const c = piv[k];
        if (c < b - gap[1]) break;
        if (c <= b - gap[0] && rs[c] >= limit && rs[b] < rs[c] && near(b) > near(c)) {
          pairs.push({ kind, a: c, b });
          break;
        }
        // No se salta un giro más extremo que el segundo ni uno que ya cierra otra divergencia
        if (rs[c] > rs[b] || pairs.some((e) => e.b === c)) break;
      }
    }
    // Cadenas: una divergencia continúa la anterior si sale de su segundo giro o de su mismo primero
    const chains: number[][] = [];
    for (const d of pairs) {
      const ch = chains.find((x) => x.at(-1) === d.a || x.includes(d.a));
      if (ch) ch.push(d.b);
      else chains.push([d.a, d.b]);
    }
    for (const ch of chains) {
      const b = ch.at(-1)!;
      const a = ch.slice(0, -1).reduce((m, i) => (rs[i] > rs[m] ? i : m));
      out.push({ kind, a, b });
    }
  }
  return out.sort((x, y) => x.b - y.b);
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
