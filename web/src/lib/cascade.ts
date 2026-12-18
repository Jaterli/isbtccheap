import { fetchCandleHistory, fetchCandles, futuresData } from "./binance";

/**
 * Riesgo de cascada de liquidaciones de largos: el 70 % o más de las cuentas de Binance en largo y, además, el precio
 * cerca de su mínimo de 7 días o ese 70 % durante 3 días seguidos. Backtest en velas diarias desde febrero de 2021
 * (news/backtest_cascades_daily.py; cascada: un día que cae un 5 % o más con liquidaciones de largos de 3 veces su
 * media): con el aviso, las cascadas fueron unas 3 veces más frecuentes que cualquier día, más en mercado bajista
 * (precio bajo su media de 200 días: ×3,4) que en alcista (×2,2); tras el primer día de cada racha de avisos, hubo una
 * en los 7 días siguientes en el 39 % y el 37 % de los casos, frente a un 22 % y un 21 % desde cualquier día. Por eso
 * se dice en qué tipo de mercado estamos.
 *
 * Riesgo alto: además, la media de 7 días de las cuentas en largo en el 70 % o más y el precio cerca de su mínimo de 7
 * días. Más preciso (en el mismo backtest, los días con aviso trajeron cascadas 4,2 veces más que cualquier día, 5,1 en
 * mercado bajista; tras el 56 % de sus rachas hubo una en los 7 días siguientes), pero avisa de menos cascadas (17 de
 * 77, frente a 29 del aviso normal): por eso es un segundo nivel y no sustituye al primero. Informativo: el índice no lo
 * usa.
 *
 * Actualizado el 17 dic 2026 (de marzo de 2021 a esa fecha): el aviso, 2,4 veces la base (2,7 en bajista, 1,6 en alcista) y
 * una cascada en los 7 días siguientes en el 37 % de sus rachas (frente al 21 %); el riesgo alto, 3,6 veces (5,2 en
 * bajista), una en el 47 % de sus 38 rachas, y a 90 días el precio más abajo en el 79 % (mediana −27 %). Las cifras de
 * la alerta (i18n, cascadeHistory y cascadeHigh) son estas, con su fecha en CASCADE_STATS_UNTIL.
 */
export const LONGS_MIN = 70;
// Una vez encendido, se apaga por debajo de este (no por debajo del 70): con el dato de 5 minutos, rondando el 70 se
// encendería y apagaría a cada rato
export const LONGS_OFF = 68;
const ACTIVE_KEY = "isbtccheap:cascade-active";
const ACTIVE_MAX_AGE = 60 * 60_000; // el estado anterior solo vale si es reciente
const PERSIST_BARS = 18; // 3 días de velas de 4 h
const LOW_BARS = 42; // mínimo de 7 días
const PCT_BARS = 180; // «cerca»: frente a los 30 días anteriores
const NEAR_PCT = 0.4;

export interface CascadeRisk {
  active: boolean;
  /** Riesgo alto: activo, con la media de 7 días de las cuentas en largo en el 70 % o más y el precio cerca de su mínimo */
  high: boolean;
  /** Media de 7 días de las cuentas en largo (%), con las velas de 4 h cerradas */
  mean7: number | null;
  /** Cuentas en largo (%) ahora: el dato de 5 minutos más reciente de Binance */
  longs: number;
  /** Hora (ms) de ese dato */
  longsAt: number;
  /** Velas de 4 h seguidas con el 70 % o más, hasta la última (la racha, como en el backtest) */
  streakBars: number;
  near: boolean;
  persistent: boolean;
  /** Distancia del último cierre al mínimo de 7 días */
  aboveLow: number;
  /** Mercado bajista: el precio bajo su media de 200 días (null si no se pudo calcular) */
  bearish: boolean | null;
}

/** Si el aviso estaba encendido hace poco (en este navegador): entonces se apaga por debajo de LONGS_OFF */
function wasActive(): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? "null") as { at: number; on: boolean } | null;
    return !!v && v.on && Date.now() - v.at < ACTIVE_MAX_AGE;
  } catch {
    return false;
  }
}

function remember(on: boolean) {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ at: Date.now(), on }));
  } catch {
    /* sin almacenamiento: sin margen al apagar */
  }
}

/**
 * El nivel de cuentas en largo se mira con el dato de 5 minutos (el de 4 h llega con hasta 4 h de retraso: tras una caída
 * el aviso seguía encendido aunque ya no hubiera un 70 % en largo); la racha de 3 días, con las velas de 4 h, como en el
 * backtest.
 */
export async function cascadeRisk(): Promise<CascadeRisk | null> {
  const [ls4h, ls5m, candles, daily] = await Promise.all([
    futuresData("globalLongShortAccountRatio", "longAccount", "4h"),
    futuresData("globalLongShortAccountRatio", "longAccount", "5m"),
    fetchCandleHistory("4h", LOW_BARS + PCT_BARS + 2),
    // La media de 200 días, con las velas diarias cerradas (la última va en curso)
    fetchCandles("1d", 202).catch(() => null),
  ]);
  const longs4h = ls4h.value.map((v) => v * 100);
  // La última vela de 4 h va en curso: solo las cerradas
  const bars = candles.slice(0, -1);
  if (!longs4h.length || !ls5m.value.length || bars.length < LOW_BARS + PCT_BARS) return null;
  const now = ls5m.value[ls5m.value.length - 1] * 100;
  const longsAt = ls5m.time[ls5m.time.length - 1];
  let streakBars = 0;
  for (let i = longs4h.length - 1; i >= 0 && longs4h[i] >= LONGS_MIN; i--) streakBars++;
  // Distancia de cada cierre al mínimo de sus 7 días anteriores (incluida su vela), y su percentil en 30 días
  const dist = (i: number) => bars[i].close / Math.min(...bars.slice(i - LOW_BARS + 1, i + 1).map((b) => b.low)) - 1;
  const n = bars.length - 1;
  const aboveLow = dist(n);
  const past = Array.from({ length: PCT_BARS }, (_, k) => dist(n - 1 - k));
  const near = past.filter((x) => x < aboveLow).length / past.length <= NEAR_PCT;
  const persistent = streakBars >= PERSIST_BARS;
  const active = now >= (wasActive() ? LONGS_OFF : LONGS_MIN) && (near || persistent);
  remember(active);
  const closed = daily ? daily.slice(0, -1) : [];
  const sma = closed.length >= 200 ? closed.slice(-200).reduce((a, c) => a + c.close, 0) / 200 : null;
  const bearish = sma === null ? null : bars[n].close < sma;
  // Las 42 últimas velas de 4 h: 7 días
  const last7 = longs4h.slice(-LOW_BARS);
  const mean7 = last7.length === LOW_BARS ? last7.reduce((a, v) => a + v, 0) / LOW_BARS : null;
  const high = active && near && mean7 !== null && mean7 >= LONGS_MIN;
  return { active, high, mean7, longs: now, longsAt, streakBars, near, persistent, aboveLow, bearish };
}

/**
 * Los tramos en que el aviso habría estado encendido, vela a vela, para marcarlos en la gráfica de cuentas en largo:
 * la misma regla, con lo que hay en la gráfica (el cierre de cada vela, no su mínimo, para «cerca del mínimo de 7
 * días») y el mismo margen al apagarse (por debajo de LONGS_OFF). "cascade-high", el riesgo alto: además, la media de
 * 7 días de las cuentas en largo en el 70 % o más y el precio cerca de su mínimo. `period`: la duración de la vela, en ms.
 */
export function cascadeBands(time: number[], close: number[], longs: (number | null)[], period: number): (string | null)[] {
  const DAY = 86_400_000;
  const per = (days: number) => Math.max(1, Math.round((days * DAY) / period));
  const low7 = per(7);
  const past30 = per(30);
  const persist = per(3);
  const dist = (i: number) => {
    let lo = Infinity;
    for (let j = Math.max(0, i - low7 + 1); j <= i; j++) lo = Math.min(lo, close[j]);
    return close[i] / lo - 1;
  };
  const out: (string | null)[] = [];
  let on = false;
  for (let i = 0; i < time.length; i++) {
    const l = longs[i];
    if (l === null || i < low7 + past30) {
      out.push(null);
      on = false;
      continue;
    }
    const now = dist(i);
    let below = 0;
    for (let j = i - past30; j < i; j++) if (dist(j) < now) below++;
    const near = below / past30 <= NEAR_PCT;
    let persistent = true;
    for (let j = i - persist + 1; j <= i; j++) if (longs[j] === null || longs[j]! < LONGS_MIN) persistent = false;
    on = l >= (on ? LONGS_OFF : LONGS_MIN) && (near || persistent);
    let sum = 0;
    let count = 0;
    for (let j = i - low7 + 1; j <= i; j++) if (longs[j] !== null) (sum += longs[j]!, count++);
    const high = on && near && count === low7 && sum / count >= LONGS_MIN;
    out.push(high ? "cascade-high" : on ? "cascade" : null);
  }
  return out;
}
