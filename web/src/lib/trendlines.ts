import type { Candle } from "../types";

/** Una línea de tendencia: pasa por dos máximos decrecientes ("down") o dos mínimos crecientes ("up"), por índice de
 * vela. `broken`: la primera vela que cierra al otro lado después del segundo punto; `confirmed`, si la siguiente también */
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
 * Las líneas de tendencia más recientes de las velas, como se trazan en trading, ajustadas a los últimos giros:
 *  - el último giro: el último máximo (o mínimo) con `side` velas a cada lado que no lo superan (las de la izquierda
 *    pueden igualarlo; las de la derecha, no)
 *  - el punto anterior: de los máximos anteriores del tramo actual, el que deja la línea por encima de todas las velas
 *    entre los dos (la tangente: ninguna mecha la corta). El tramo empieza en el último cambio de estructura claro: el
 *    último giro que superó al giro anterior en al menos un ATR (para la bajista, un máximo más alto). Los de antes
 *    pertenecen a líneas que ese cambio ya rompió (en 4 h, el 21 dic 2026: el máximo del 9 dic superó al del 7 dic, así
 *    que la línea va del 9 dic al 20 dic y no desde el 2 dic). Sin cambio de estructura, valen todas las velas anteriores
 * La bajista solo si el último máximo es más bajo que alguno anterior; la alcista, igual con los mínimos. Solo con las
 * velas recibidas: sin mirar lo que vino después.
 */
export function trendLines(candles: Candle[], side = 3): TrendLine[] {
  const n = candles.length;
  const out: TrendLine[] = [];
  // ATR de 14 velas (media de Wilder), el de cada vela
  const atr: number[] = [];
  let a = n ? candles[0].high - candles[0].low : 0;
  candles.forEach((c, i) => {
    const prev = candles[i - 1]?.close;
    const tr = prev === undefined ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
    a += (tr - a) / 14;
    atr.push(a);
  });
  for (const kind of ["down", "up"] as const) {
    // Precio de la mecha, con el signo cambiado en la alcista: así las dos se buscan como máximos
    const w = (i: number) => (kind === "down" ? candles[i].high : -candles[i].low);
    const swings: number[] = [];
    for (let i = side; i < n - side; i++) {
      let swing = true;
      for (let d = 1; d <= side && swing; d++) if (w(i - d) > w(i) || w(i + d) >= w(i)) swing = false;
      if (swing) swings.push(i);
    }
    const s = swings.at(-1);
    if (s === undefined) continue;
    // El tramo actual: desde el último giro que superó al anterior en al menos un ATR (un cambio de estructura)
    let from = 0;
    for (let k = 1; k < swings.length; k++) if (w(swings[k]) - w(swings[k - 1]) >= atr[swings[k]]) from = swings[k];
    // El punto anterior: el de mayor pendiente hacia atrás desde el último giro (solo los más altos que él)
    let v = -1;
    let best = 0;
    for (let i = from; i < s; i++) {
      const sl = (w(i) - w(s)) / (s - i);
      if (sl > 0 && sl >= best) [v, best] = [i, sl];
    }
    if (v < 0) continue;
    const wick = (i: number) => (kind === "down" ? candles[i].high : candles[i].low);
    const line: TrendLine = { kind, i1: v, v1: wick(v), i2: s, v2: wick(s), broken: null, confirmed: false };
    const beyond = (i: number) => (kind === "down" ? candles[i].close > lineAt(line, i) : candles[i].close < lineAt(line, i));
    for (let i = s + 1; i < n; i++) {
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
