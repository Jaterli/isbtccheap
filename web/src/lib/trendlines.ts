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
  /** El segundo punto es un giro provisional: aún sin `side` velas detrás, pero con dos a contratendencia */
  provisional: boolean;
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
 *    que la línea va del 9 dic al 20 dic y no desde el 2 dic). Sin cambio de estructura, valen todas las velas anteriores.
 *    Antes que eso, el tramo desde el extremo contrario de las velas (para la bajista, el mínimo más bajo), si hay en él
 *    algún máximo más alto que el último giro: el rebote desde ese mínimo (en diario, el 21 dic 2026, la línea va del
 *    máximo del 9 dic, tras el mínimo del 5 dic, y no desde el del 2 dic)
 * Un máximo reciente sin las `side` velas detrás cuenta como giro provisional si las dos siguientes no lo superan y son
 * rojas, a contratendencia (en un mínimo, verdes), aunque la última esté en curso: la línea llega hasta él (en diario,
 * el 21 dic 2026, el máximo del 19 dic, con dos velas rojas detrás) y se recalcula si el precio lo supera.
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
    // Giro provisional: entre las últimas velas, con las `side` de la izquierda que no lo superan, ninguna de la derecha
    // por encima y las dos siguientes a contratendencia
    const against = (i: number) => (kind === "down" ? candles[i].close < candles[i].open : candles[i].close > candles[i].open);
    let provisional = false;
    for (let i = n - 3; i >= Math.max(side, n - side); i--) {
      let ok = against(i + 1) && against(i + 2);
      for (let d = 1; d <= side && ok; d++) if (w(i - d) > w(i)) ok = false;
      for (let j = i + 1; j < n && ok; j++) if (w(j) >= w(i)) ok = false;
      if (ok) {
        swings.push(i);
        provisional = true;
        break;
      }
    }
    const s = swings.at(-1);
    if (s === undefined) continue;
    // El tramo actual: desde el último giro que superó al anterior en al menos un ATR (un cambio de estructura)
    let from = 0;
    for (let k = 1; k < swings.length; k++) if (w(swings[k]) - w(swings[k - 1]) >= atr[swings[k]]) from = swings[k];
    // El punto anterior: el de mayor pendiente hacia atrás desde el último giro (solo los más altos que él); primero en el
    // tramo desde el extremo contrario (el mínimo más bajo, para la bajista) y, si ahí no hay, desde el cambio de estructura
    const tangent = (start: number) => {
      let v = -1;
      let best = 0;
      for (let i = start; i < s; i++) {
        const sl = (w(i) - w(s)) / (s - i);
        if (sl > 0 && sl >= best) [v, best] = [i, sl];
      }
      return v;
    };
    const opp = (i: number) => (kind === "down" ? -candles[i].low : candles[i].high);
    let ext = 0;
    for (let i = 1; i < s; i++) if (opp(i) >= opp(ext)) ext = i;
    let v = tangent(ext);
    if (v < 0) v = tangent(from);
    if (v < 0) continue;
    const wick = (i: number) => (kind === "down" ? candles[i].high : candles[i].low);
    const line: TrendLine = { kind, i1: v, v1: wick(v), i2: s, v2: wick(s), broken: null, confirmed: false, provisional };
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
