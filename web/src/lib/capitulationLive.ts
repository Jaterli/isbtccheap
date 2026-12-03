import { fetchSpotFlow } from "./binance";
import { cachedJson } from "./cache";

/**
 * Capitulación de los compradores recientes con las ventanas de 24 h de cada hora: la misma regla que el pipeline
 * (pipeline/metrics.py, capitulation_hourly) y el análisis de IA, aquí con los datos de la última hora cerrada.
 *
 * - Pérdida realizada de 24 h de los holders de corto plazo frente a la media de los 90 últimos días completos, y su SOPR
 *   de 24 h (Bitview, por hora).
 * - Niveles: esa pérdida en 5 veces su media o más con el SOPR por debajo de 1, durante LEVELS_HOURS horas seguidas o más.
 * - Intensa: en la última hora, además, SOPR de 0,97 o menos y ventas que llegan al contado de Binance en esas 24 h
 *   (volumen de 1,5 veces la media diaria de los 30 días anteriores, o un 52 % o más de ventas a mercado); sin datos del
 *   contado, solo el SOPR.
 *
 * Backtest de diciembre de 2026 con los datos horarios desde 2018: la intensa así da las 11 capitulaciones de la regla
 * con días naturales una mediana de 10 h antes, y 6 más (+27 % a 90 días, 5 de 6 positivos); los niveles, con 6 h
 * seguidas, la misma calidad que con días naturales (sin esa duración, picos breves que salieron peor). Informativa.
 */
const BITVIEW = "https://bitview.space/api/series/{s}/{i}?start={n}";
const BITVIEW_START = Date.UTC(2009, 0, 1);
const HOUR = 3_600_000;
const RATIO = 5;
const SOPR = 1;
const INTENSE_SOPR = 0.97;
const SPOT_VOLUME = 1.5;
const SPOT_SELL = 0.52;
export const LEVELS_HOURS = 6;

export type CapLevel = "none" | "capitulation_levels" | "intense_capitulation";

export interface CapitulationLive {
  /** Fin de la última hora cerrada de los datos de Bitview (ms): la ventana de las 24 h anteriores */
  at: number;
  level: CapLevel;
  /** Horas seguidas, hasta la última, con la condición de niveles (cuentan como niveles desde LEVELS_HOURS) */
  run: number;
  /** Pérdida realizada de 24 h frente a la media de 90 días y en miles de millones de dólares */
  ratio: number;
  lossUsdBn: number;
  sopr: number;
  /** % de la oferta de corto plazo en pérdidas */
  sthLossPct: number | null;
  /** Contado de Binance, últimas 24 h: volumen frente a la media diaria de 30 días y % de ventas a mercado (null sin datos) */
  spotVolumeRatio: number | null;
  spotSellPct: number | null;
}

interface Series {
  start: number;
  data: (number | null)[];
}

const series = (s: string, index: "hour1" | "day1", n: number) =>
  cachedJson<Series>(BITVIEW.replace("{s}", s).replace("{i}", index).replace("{n}", String(-n)), 15_000, `Bitview ${s}`);

/** Las horas cerradas de una serie horaria (la última va en curso): [fin de la hora (ms), valor] */
function closedHours(d: Series): [number, number | null][] {
  return d.data.slice(0, -1).map((v, k) => [BITVIEW_START + (d.start + k + 1) * HOUR, v ?? null]);
}

async function spot(): Promise<{ volumeRatio: number; sellPct: number } | null> {
  const [h, d] = await Promise.all([fetchSpotFlow("1h", 25), fetchSpotFlow("1d", 32)]);
  // Las 24 velas de 1 h cerradas y, en diario, los 30 días completos anteriores (sin el de hoy, en curso)
  const now = Date.now();
  const hours = h.time.map((_, i) => i).filter((i) => h.time[i] + HOUR <= now).slice(-24);
  const days = d.time.map((_, i) => i).filter((i) => d.time[i] + 24 * HOUR <= now).slice(-30);
  if (hours.length < 24 || days.length < 20) return null;
  const vol = hours.reduce((a, i) => a + h.volume[i], 0);
  const buy = hours.reduce((a, i) => a + h.takerBuy[i], 0);
  const mean = days.reduce((a, i) => a + d.volume[i], 0) / days.length;
  return mean && vol ? { volumeRatio: vol / mean, sellPct: (1 - buy / vol) * 100 } : null;
}

export async function capitulationLive(): Promise<CapitulationLive | null> {
  const [lossH, lossD, soprH, inLoss, inProfit, sp] = await Promise.all([
    series("sth_realized_loss_sum_24h", "hour1", 32),
    series("sth_realized_loss_sum_24h", "day1", 92),
    series("sth_sopr_24h", "hour1", 32),
    series("sth_supply_in_loss", "hour1", 3),
    series("sth_supply_in_profit", "hour1", 3),
    spot().catch(() => null),
  ]);
  const loss = closedHours(lossH);
  const sopr = new Map(closedHours(soprH));
  // Los 90 últimos días completos (el último de Bitview va en curso)
  const daily = lossD.data.slice(0, -1).slice(-90).map((v) => v ?? 0);
  const mean90 = daily.reduce((a, b) => a + b, 0) / Math.max(1, daily.length);
  if (!mean90 || !loss.length) return null;
  // Horas seguidas, hasta la última, con la condición de niveles
  let run = 0;
  for (let k = loss.length - 1; k >= 0; k--) {
    const [t, l] = loss[k];
    const s = sopr.get(t);
    if (l === null || s == null || !(l / mean90 >= RATIO && s < SOPR)) break;
    run++;
  }
  const [at, lastLoss] = loss[loss.length - 1];
  const lastSopr = sopr.get(at);
  if (lastLoss === null || lastSopr == null) return null;
  const ratio = lastLoss / mean90;
  const levelsNow = ratio >= RATIO && lastSopr < SOPR;
  // Sin datos del contado, solo el SOPR (como el pipeline)
  const confirmed = sp === null ? true : sp.volumeRatio >= SPOT_VOLUME || sp.sellPct >= SPOT_SELL * 100;
  const intense = levelsNow && lastSopr <= INTENSE_SOPR && confirmed;
  const il = closedHours(inLoss).at(-1)?.[1];
  const ip = closedHours(inProfit).at(-1)?.[1];
  return {
    at,
    level: intense ? "intense_capitulation" : run >= LEVELS_HOURS ? "capitulation_levels" : "none",
    run,
    ratio,
    lossUsdBn: lastLoss / 1e9,
    sopr: lastSopr,
    sthLossPct: il != null && ip != null ? (il / (il + ip)) * 100 : null,
    spotVolumeRatio: sp?.volumeRatio ?? null,
    spotSellPct: sp?.sellPct ?? null,
  };
}
