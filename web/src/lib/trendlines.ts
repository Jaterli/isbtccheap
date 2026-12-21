import type { Candle } from "../types";

/** Una línea de tendencia: une dos máximos de giro decrecientes ("down") o dos mínimos crecientes ("up"), por índice de
 * vela. `broken`: la primera vela que cierra al otro lado después del segundo giro; `confirmed`, si la siguiente también */
export interface TrendLine {
  kind: "down" | "up";
  i1: number;
  v1: number;
  i2: number;
  v2: number;
  broken: number | null;
  confirmed: boolean;
}

/** Valor de la línea en la vela i */
export const lineAt = (l: TrendLine, i: number) => l.v1 + ((l.v2 - l.v1) / (l.i2 - l.i1)) * (i - l.i1);

/**
 * Las líneas de tendencia más recientes de las velas, como en el backtest (scratchpad trendline.py): giros de un zigzag
 * con umbral de `k` ATR (el de cada vela), la bajista con los dos últimos máximos si el segundo es más bajo y la alcista
 * con los dos últimos mínimos si el segundo es más alto, sin cierres al otro lado entre los dos giros. Solo con las
 * velas recibidas: con las del momento del análisis, sin mirar lo que vino después.
 */
export function trendLines(candles: Candle[], k = 2): TrendLine[] {
  const n = candles.length;
  if (n < 20) return [];
  const atr: number[] = [];
  let a = candles[0].high - candles[0].low;
  candles.forEach((c, i) => {
    const prev = candles[i - 1]?.close;
    const tr = prev === undefined ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
    a += (tr - a) / 14;
    atr.push(a);
  });

  // Zigzag: un extremo se confirma cuando el precio se aleja de él k ATR
  const pivots: { i: number; kind: "H" | "L"; v: number }[] = [];
  let trend: "up" | "down" | null = null;
  let ext = 0;
  let hiI = 0;
  let loI = 0;
  for (let i = 1; i < n; i++) {
    const thr = k * atr[i];
    const c = candles[i];
    if (trend === null) {
      if (c.high > candles[hiI].high) hiI = i;
      if (c.low < candles[loI].low) loI = i;
      if (candles[hiI].high - candles[loI].low >= thr) [trend, ext] = hiI > loI ? ["up", hiI] : ["down", loI];
    } else if (trend === "up") {
      if (c.high >= candles[ext].high) ext = i;
      else if (candles[ext].high - c.low >= thr) {
        pivots.push({ i: ext, kind: "H", v: candles[ext].high });
        [trend, ext] = ["down", i];
      }
    } else if (c.low <= candles[ext].low) ext = i;
    else if (c.high - candles[ext].low >= thr) {
      pivots.push({ i: ext, kind: "L", v: candles[ext].low });
      [trend, ext] = ["up", i];
    }
  }

  const out: TrendLine[] = [];
  for (const [kind, pk] of [["down", "H"], ["up", "L"]] as const) {
    const [p1, p2] = pivots.filter((p) => p.kind === pk).slice(-2);
    if (!p1 || !p2 || (kind === "down" ? p2.v >= p1.v : p2.v <= p1.v)) continue;
    const line: TrendLine = { kind, i1: p1.i, v1: p1.v, i2: p2.i, v2: p2.v, broken: null, confirmed: false };
    const beyond = (i: number) => (kind === "down" ? candles[i].close > lineAt(line, i) : candles[i].close < lineAt(line, i));
    let valid = true;
    for (let i = p1.i + 1; i < p2.i; i++) if (beyond(i)) valid = false;
    if (!valid) continue;
    for (let i = p2.i + 1; i < n; i++) {
      if (beyond(i)) {
        line.broken = i;
        line.confirmed = i + 1 < n && beyond(i + 1);
        break;
      }
    }
    out.push(line);
  }
  return out;
}
