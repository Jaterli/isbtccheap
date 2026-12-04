import { fetchCandles } from "./binance";
import { getJson } from "./data";
import type { BandsJson } from "./valuation";

/**
 * Aviso de zona de suelo de ciclo: el precio por debajo de la banda de −1σ del MVRV (precio realizado × (media − σ del
 * MVRV de todos los días anteriores desde 2011), pipeline/metrics.py valuation_bands). En el backtest de diciembre de
 * 2026, en los 4 ciclos anteriores solo ocurrió en zona de suelo (2014-2015, 2018, 2020 y 2022) y un año después el precio
 * siempre estaba más arriba, pero salvo en 2020 cayó otro 26-33 % antes del suelo y a 90 días solía estar por debajo.
 *
 * Con un segundo nivel de profundidad: el precio realizado de largo plazo (el coste de las monedas de más de ~155 días).
 * Se perforó en los mismos ciclos que la banda salvo 2020 (2011, 2015, 2018 y 2022): no aporta un aviso aparte, sino cuánto
 * de hondo es el bajista. Mientras el precio esté por encima, el aviso lo da como el siguiente nivel; por debajo, lo dice.
 *
 * El precio entra y sale de la banda varias veces en cada suelo (de 6 a 8 tramos): el aviso sigue activo mientras esté
 * por debajo o lo haya estado en los últimos HOLD_DAYS días, y cuenta desde el primer día del tramo (los días por debajo
 * separados por menos de HOLD_DAYS, juntos).
 */
const HOLD_DAYS = 30;
const DAY = 86_400_000;

export interface MvrvBandAlert {
  /** La banda (el último valor del pipeline) y el precio de ahora */
  band: number;
  price: number;
  below: boolean;
  /** Primer día por debajo del tramo actual (ms, UTC) */
  since: number;
  /** Precio realizado de largo plazo (el último del pipeline; null sin el dato) y si el precio está por debajo */
  lth: number | null;
  belowLth: boolean;
}

export async function mvrvBand(): Promise<MvrvBandAlert | null> {
  const [b, candles] = await Promise.all([getJson("bands.json") as Promise<BandsJson>, fetchCandles("1d", 1).catch(() => [])]);
  const low = b.mvrv_low;
  if (!low?.length) return null;
  const start = Date.parse(`${b.start}T00:00:00Z`);
  // Días cerrados por debajo (el pipeline: cierre diario frente a la banda de ese día)
  const days: number[] = [];
  b.price.forEach((p, i) => {
    const l = low[i];
    if (p !== null && l != null && p < l) days.push(start + i * DAY);
  });
  let band = NaN;
  for (let i = low.length - 1; i >= 0; i--)
    if (low[i] != null) {
      band = low[i]!;
      break;
    }
  if (!Number.isFinite(band)) return null;
  const live = candles.at(-1)?.close;
  const lastDay = start + (b.price.length - 1) * DAY;
  const price = live ?? b.price.at(-1) ?? NaN;
  const below = price < band;
  // Hoy, con el precio en vivo, si aún no es un día cerrado del pipeline
  if (below && (!days.length || days.at(-1)! < lastDay + DAY)) days.push(Math.max(lastDay + DAY, Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)));
  if (!days.length) return null;
  const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  if (!below && today - days.at(-1)! > HOLD_DAYS * DAY) return null;
  // El tramo: hacia atrás mientras los días por debajo estén a menos de HOLD_DAYS entre sí
  let k = days.length - 1;
  while (k > 0 && days[k] - days[k - 1] <= HOLD_DAYS * DAY) k--;
  let lth: number | null = null;
  for (let i = (b.lth_realized?.length ?? 0) - 1; i >= 0; i--)
    if (b.lth_realized![i] != null) {
      lth = b.lth_realized![i]!;
      break;
    }
  return { band, price, below, since: days[k], lth, belowLth: lth !== null && price < lth };
}
