import type { Candle } from "../types";
import { fetchCandles } from "./binance";
import { rsi } from "./divergence";

/**
 * Continuación bajista en 4 h: tras una caída fuerte y sostenida, los primeros rebotes suelen fallar. La media del RSI
 * (media simple de 14 velas del RSI 14, la «RSI-based MA» de TradingView) cae 20 puntos o más en 4 días (24 velas de
 * 4 h) hasta su mínimo de esos 4 días, con el RSI 14 en 30 o menos durante la caída, y se curva al alza 2 velas seguidas:
 * es el primer rebote. Si en los 5 días siguientes vuelve a bajar y a curvarse al alza otras 2 velas, el segundo.
 *
 * Backtest en velas de 4 h de Binance desde 2018 (primer y segundo rebote juntos, 106 casos, unos 13 al año): el precio
 * cayó un 3 % antes de subir un 3 % en el 65 % de los casos, frente al 48,5 % de cualquier vela (61 % hasta 2022, 69 %
 * desde 2023). Sin la caída fuerte de la media, el RSI en 30 o menos no dio ventaja. Cuando falla suele ser cerca de un
 * suelo, y la subida puede ser de un 6-13 %.
 *
 * El aviso sigue activo desde el cierre de la vela del rebote hasta que el precio se mueve un 3 % en cualquier sentido o
 * pasan ACTIVE_BARS velas. Informativo: el índice no lo usa.
 */
const MA_N = 14;
const LB = 24; // 4 días de velas de 4 h
const DROP = 20;
const TURN = 2;
const RSI_MAX = 30;
const SECOND_BARS = 30; // el segundo rebote, en los 5 días siguientes al primero
const GAP = 18; // un episodio nuevo, como poco 3 días después del anterior
const MOVE = 0.03;
const ACTIVE_BARS = 12; // 2 días
const H4 = 4 * 3_600_000;

export interface ContinuationSignal {
  /** Índice de la vela del rebote (la señal, a su cierre) */
  i: number;
  /** 1: primer rebote; 2: segundo */
  rebound: 1 | 2;
  /** Caída de la media del RSI en los 4 días anteriores (puntos) y RSI 14 mínimo de la caída */
  drop: number;
  rsiMin: number;
}

export interface Continuation extends ContinuationSignal {
  /** Cierre de la vela de la señal (ms) y su precio */
  at: number;
  price: number;
}

function smaRsi(r: (number | null)[]): (number | null)[] {
  return r.map((_, i) => {
    if (i < MA_N - 1) return null;
    let s = 0;
    for (let j = i - MA_N + 1; j <= i; j++) {
      if (r[j] == null) return null;
      s += r[j]!;
    }
    return s / MA_N;
  });
}

/** Todas las señales en unas velas de 4 h cerradas (como en el backtest) */
export function continuationSignals(c: Candle[]): ContinuationSignal[] {
  const n = c.length;
  const r = rsi(c.map((k) => k.close));
  const ma = smaRsi(r);
  // En m, un mínimo local de la media y después TURN velas al alza
  const turned = (m: number) => {
    if (m < 1 || m + TURN >= n || ma[m] == null || ma[m - 1] == null || !(ma[m]! <= ma[m - 1]!)) return false;
    for (let j = 1; j <= TURN; j++) if (ma[m + j] == null || !(ma[m + j]! > ma[m + j - 1]!)) return false;
    return true;
  };
  // En m, el mínimo de la media de los 4 días anteriores, tras caer DROP o más: devuelve la caída o null
  const dropAt = (m: number): number | null => {
    if (m < LB || ma[m] == null) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = m - LB; j < m; j++) {
      if (ma[j] == null) return null;
      lo = Math.min(lo, ma[j]!);
      hi = Math.max(hi, ma[j]!);
    }
    return ma[m]! <= lo && hi - ma[m]! >= DROP ? hi - ma[m]! : null;
  };
  const out: ContinuationSignal[] = [];
  let last = -Infinity;
  for (let m1 = LB + 60; m1 < n - TURN; m1++) {
    const drop = dropAt(m1);
    if (drop === null || !turned(m1)) continue;
    const i1 = m1 + TURN;
    if (i1 - last <= GAP) continue;
    last = i1;
    let rsiMin = Infinity;
    for (let j = m1 - LB; j <= i1; j++) if (r[j] != null) rsiMin = Math.min(rsiMin, r[j]!);
    if (rsiMin > RSI_MAX) continue;
    out.push({ i: i1, rebound: 1, drop, rsiMin });
    // Segundo rebote: la media vuelve a bajar al menos una vela y se curva al alza otras TURN
    let j = -1;
    for (let x = i1 + 1; x < Math.min(n, i1 + SECOND_BARS); x++)
      if (ma[x] != null && ma[x - 1] != null && ma[x]! < ma[x - 1]!) {
        j = x;
        break;
      }
    if (j < 0) continue;
    for (let x = j; x < Math.min(n - TURN, i1 + SECOND_BARS); x++)
      if (turned(x)) {
        out.push({ i: x + TURN, rebound: 2, drop, rsiMin });
        break;
      }
  }
  return out;
}

/**
 * El aviso activo, o null: la última señal, mientras el precio no se haya movido un 3 % desde su cierre y no hayan pasado
 * ACTIVE_BARS velas. Con las velas cerradas; la última, en curso, solo cuenta para ver si ya se ha movido un 3 %.
 */
export function continuationFrom(candles: Candle[], now = Date.now()): Continuation | null {
  const closed = candles.filter((k) => k.time + H4 <= now);
  const s = continuationSignals(closed).at(-1);
  if (!s) return null;
  if (closed.length - 1 - s.i > ACTIVE_BARS) return null;
  const p = closed[s.i].close;
  for (const k of candles.slice(s.i + 1)) if (k.high >= p * (1 + MOVE) || k.low <= p * (1 - MOVE)) return null;
  return { ...s, at: closed[s.i].time + H4, price: p };
}

/** Las últimas 1.000 velas de 4 h (unos 5 meses y medio: el RSI y su media ya no dependen del principio) */
export async function continuation(): Promise<Continuation | null> {
  return continuationFrom(await fetchCandles("4h", 1000));
}
