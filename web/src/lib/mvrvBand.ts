import { fetchCandles } from "./binance";
import { getJson } from "./data";
import type { BandsJson } from "./valuation";

/**
 * Aviso de zona de suelo de ciclo, con dos niveles: el precio por debajo de uno de los dos niveles de suelo (la banda de
 * −1σ del MVRV, precio realizado × (media − σ del MVRV de todos los días anteriores desde 2011), y el precio realizado de
 * largo plazo, el coste de las monedas de más de ~155 días; pipeline/metrics.py valuation_bands) o de los dos.
 *
 * Backtest de diciembre de 2026 con cierres diarios desde 2012 (bands.json): en cada ciclo llegó primero uno distinto (el
 * MVRV −1σ en 2014 y 2022, el coste de largo plazo en 2012 y 2018), y el mínimo del ciclo cayó con los dos perforados
 * (2015, 2018 y 2022; en 2020 no se perdió ninguno). Con los dos perforados (270 días), a 180 días el precio subió en el 93 %
 * (mediana +57 %) y la caída posterior fue la menor (mediana −7 %, peor −36 %). Con solo el MVRV −1σ (24 días, octubre de
 * 2014 y junio de 2022) fue la peor: a 90 días −6 % y otro −24 % de caída mediana antes del suelo. Con solo el coste de
 * largo plazo (355 días, sobre todo el lateral de 2015 tras el suelo), a 180 días +71 % (87 %), peor caída −41 %.
 *
 * El precio entra y sale de la zona varias veces en cada suelo: el aviso sigue activo mientras esté por debajo de alguno o
 * lo haya estado en los últimos HOLD_DAYS días, y cuenta desde el primer día del tramo (los días por debajo separados por
 * menos de HOLD_DAYS, juntos).
 *
 * La señal es el cierre diario: con velas diarias de Bitstamp desde 2011, los días que solo tocaron un nivel con la mecha
 * (52 en el MVRV −1σ, 42 en el coste de largo plazo) cayeron todos en zonas de suelo, pero a 90 días fueron peores que
 * los de cierre (mediana −3 % frente a +10 %, y −2 % frente a +16 %): la mecha suele llegar antes. Por eso solo se
 * menciona, como dato: el último toque con mecha de un nivel que no está perdido al cierre, en los últimos HOLD_DAYS días
 * (velas diarias de Binance; la del día, con el precio de ahora).
 */
const HOLD_DAYS = 30;
const DAY = 86_400_000;

export interface MvrvBandAlert {
  /** La banda de −1σ del MVRV y el coste de largo plazo (los últimos del pipeline; null sin el dato) y el precio de ahora */
  band: number | null;
  lth: number | null;
  price: number;
  belowBand: boolean;
  belowLth: boolean;
  /** Primer día por debajo de alguno en el tramo actual (ms, UTC) */
  since: number;
  /** Último día (ms, UTC) en que la mecha bajó del nivel sin que el precio esté ahora por debajo, o null */
  wickBand: number | null;
  wickLth: number | null;
}

const lastValue = (v: (number | null)[] | undefined): number | null => {
  for (let i = (v?.length ?? 0) - 1; i >= 0; i--) if (v![i] != null) return v![i]!;
  return null;
};

export async function mvrvBand(): Promise<MvrvBandAlert | null> {
  const [b, candles] = await Promise.all([getJson("bands.json") as Promise<BandsJson>, fetchCandles("1d", HOLD_DAYS + 1).catch(() => [])]);
  const low = b.mvrv_low;
  const lthSeries = b.lth_realized;
  if (!low?.length && !lthSeries?.length) return null;
  const start = Date.parse(`${b.start}T00:00:00Z`);
  // Días cerrados por debajo de alguno de los dos (el pipeline: cierre diario frente a los niveles de ese día)
  const days: number[] = [];
  b.price.forEach((p, i) => {
    const l = low?.[i];
    const t = lthSeries?.[i];
    if (p !== null && ((l != null && p < l) || (t != null && p < t))) days.push(start + i * DAY);
  });
  const band = lastValue(low);
  const lth = lastValue(lthSeries);
  if (band === null && lth === null) return null;
  const live = candles.at(-1)?.close;
  const lastDay = start + (b.price.length - 1) * DAY;
  const price = live ?? b.price.at(-1) ?? NaN;
  const belowBand = band !== null && price < band;
  const belowLth = lth !== null && price < lth;
  // Hoy, con el precio en vivo, si aún no es un día cerrado del pipeline
  if ((belowBand || belowLth) && (!days.length || days.at(-1)! < lastDay + DAY))
    days.push(Math.max(lastDay + DAY, Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)));
  if (!days.length) return null;
  const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  if (!belowBand && !belowLth && today - days.at(-1)! > HOLD_DAYS * DAY) return null;
  // El tramo: hacia atrás mientras los días por debajo estén a menos de HOLD_DAYS entre sí
  let k = days.length - 1;
  while (k > 0 && days[k] - days[k - 1] <= HOLD_DAYS * DAY) k--;
  // Toques con mecha de un nivel no perdido: el mínimo de la vela por debajo del nivel de ese día (el último, pasado el
  // pipeline) y el cierre por encima
  const levelAt = (v: (number | null)[] | undefined, t: number, last: number | null) => {
    const i = Math.round((t - start) / DAY);
    return v && i < v.length ? (v[i] ?? null) : last;
  };
  const wickAt = (v: (number | null)[] | undefined, last: number | null, below: boolean): number | null => {
    if (below || last === null) return null;
    let at: number | null = null;
    for (const c of candles) {
      const level = levelAt(v, c.time, last);
      if (level !== null && c.low < level && c.close >= level && today - c.time <= HOLD_DAYS * DAY) at = c.time;
    }
    return at;
  };
  return {
    band,
    lth,
    price,
    belowBand,
    belowLth,
    since: days[k],
    wickBand: wickAt(low, band, belowBand),
    wickLth: wickAt(lthSeries, lth, belowLth),
  };
}
