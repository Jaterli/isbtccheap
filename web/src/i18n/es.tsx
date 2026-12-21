import type { ReactNode } from "react";
import type { CategoryId, Timeframe } from "../types";
// Hasta cuándo llega el backtest de las cifras de la alerta de riesgo de cascada (news/backtest_cascades_daily.py)
const CASCADE_STATS_UNTIL = { es: "17/12/2026", en: "12/17/2026" };
// Cuándo se revisaron por última vez las cifras del backtest de cada alerta: al repetirlo, cambiar aquí la fecha
const ALERT_REVIEWED = {
  capitulation: "18/12/2026",
  momentum: "18/12/2026",
  continuation: "01/12/2026",
  divergence: "01/12/2026",
  floor: "10/12/2026",
};

/** "A", "A y B", "A, B y C" */
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}` : (xs[0] ?? ""));

interface Description {
  /** Qué mide */
  what: string;
  /** Cómo interpretarlo en el score */
  read: string;
}

export const es = {
  loading: "Cargando…",
  noData: "Sin datos",
  dataError: "No se pudieron cargar los datos diarios. Ejecuta el pipeline (python pipeline/build.py).",
  infoAbout: (label: string) => `Información sobre ${label}`,
  percent: (n: string) => `${n}\u00a0%`,
  language: "Idioma",
  nav: { aria: "Secciones", index: "Índice", volatility: "Volatilidad", cycles: "Ciclos", valuation: "Valoración", drawdown: "Caídas", categories: "Categorías", liquidity: "Liquidez", sentiment: "Sentimiento", technical: "Técnico", metrics: "Métricas", analysis: "Análisis", legal: "Aviso legal", privacy: "Privacidad", cookies: "Cookies", top: "Volver arriba" },
  cycles: {
    scores: {
      card: "Ciclo y precio: la puntuación del índice",
      info: [
        "Cada línea es una puntuación de 0 (barato) a 100 (caro), la misma que usa el índice, superpuesta al precio de BTC (eje derecho, escala logarítmica). «Ciclo» es la categoría: la media de la **fase del ciclo de halving**, la **desviación de la power law** y el **precio frente a la media de 200 semanas**. Al pasar por el gráfico se ve también el valor real de la métrica.",
        "**La fase del halving** no se compara con el pasado: puntúa según la parte del ciclo transcurrida (barata tras el suelo, cara hacia el techo típico, unos 12-18 meses después del halving), y su valor real es ese porcentaje del ciclo. La **power law** y la **media de 200 semanas** se comparan con sus 4 años anteriores.",
      ],
      category: "Ciclo",
      short: { halving_phase: "Fase halving", power_law: "Power law", wma200_ratio: "MA 200 sem" },
      metricAria: "Puntuación superpuesta al precio",
      cols: { metric: "Métrica", value: "Valor actual", now: "Hoy", m1: "Hace 1 mes", m3: "Hace 3 meses" },
      note: "Datos históricos calculados cada día sin mirar al futuro (cada métrica solo se compara con su pasado), no una predicción ni una recomendación de inversión.",
      chartAria: "Gráfico del precio de Bitcoin con la puntuación de ciclo superpuesta",
    },
    chartLink: "Ver la evolución del ciclo",
    title: "Ciclos de Bitcoin desde cada halving",
    rest: "El ciclo actual frente a los de 2012, 2016 y 2020: cuánto ha subido el precio desde su halving, cuándo llegó el techo y cuánto cayó después.",
    card: "Precio desde cada halving",
    info: [
      "Cada línea es un ciclo: el precio de Bitcoin dividido por su precio el día del halving, frente a los días transcurridos desde entonces. ×1 es el precio del halving; ×2, el doble. La escala es logarítmica para poder comparar ciclos con subidas muy distintas.",
      "El punto de cada línea marca el techo del ciclo, buscado en los dos primeros años tras el halving. Pulsa en los años para mostrar u ocultar cada ciclo. Se usa el histórico diario desde 2011 más el precio actual.",
    ],
    toggleAria: "Ciclos mostrados",
    current: (day: ReactNode, phase: ReactNode, mult: ReactNode, others: string) => (
      <>
        Hoy es el día {day} del ciclo actual ({phase} del camino hasta el próximo halving) y BTC cotiza a {mult} el precio del
        halving. A estas alturas, los ciclos anteriores iban {others}.
      </>
    ),
    sincePeak: (date: ReactNode, day: number, fall: ReactNode) => (
      <>
        El máximo de este ciclo llegó el {date} (día {day}) y hoy el precio está un {fall} por debajo.
      </>
    ),
    dayN: (d: number) => `Día ${d} tras el halving`,
    yearN: (y: number) => (y === 0 ? "Halving" : y === 1 ? "1 año" : `${y} años`),
    today: "Hoy",
    peakTitle: (year: number, day: number, mult: string) => `Techo del ciclo ${year}: día ${day}, ${mult}`,
    troughTitle: (year: number, day: number, mult: string) => `Suelo del ciclo ${year}: día ${day}, ${mult}`,
    troughNowTitle: (year: number, day: number, mult: string) => `Mínimo del ciclo ${year} hasta hoy: día ${day}, ${mult}`,
    cols: {
      cycle: "Ciclo",
      halvingPrice: "Precio en el halving",
      peak: "Techo",
      peakDay: "Día del techo",
      peakMult: "× en el techo",
      drawdown: "Caída tras el techo",
      atToday: (d: number) => `Día ${d}`,
    },
    note: "* Ciclo en curso: caída máxima hasta hoy. Datos históricos, no una predicción ni una recomendación de inversión.",
    chartAria: "Gráfico del precio de Bitcoin en cada ciclo, como múltiplo del precio del día del halving",
  },
  valuation: {
    scores: {
      card: "Valoración on-chain y precio: la puntuación del índice",
      info: [
        "Cada línea es una puntuación de 0 (barato) a 100 (caro), la misma que usa el índice, superpuesta al precio de BTC (eje derecho, escala logarítmica). «Valoración» es la categoría: la media del **MVRV**, el **Puell Multiple** y el **Mayer Multiple**. Al pasar por el gráfico se ve también el valor real de la métrica.",
        "Cada métrica se compara con sus 4 años anteriores (un ciclo de halving): una puntuación alta indica que está más cara que casi siempre en ese periodo. Es la categoría que más pesa en el índice desde la temporalidad diaria y la que mejor ha marcado los techos y suelos de ciclo en el backtest.",
      ],
      category: "Valoración",
      short: { mvrv: "MVRV", puell: "Puell", mayer: "Mayer" },
      metricAria: "Puntuación superpuesta al precio",
      cols: { metric: "Métrica", value: "Valor actual", now: "Hoy", m1: "Hace 1 mes", m3: "Hace 3 meses" },
      note: "Datos históricos calculados cada día sin mirar al futuro (cada métrica solo se compara con su pasado), no una predicción ni una recomendación de inversión.",
      chartAria: "Gráfico del precio de Bitcoin con la puntuación de valoración on-chain superpuesta",
    },
    chartLink: "Ver la evolución de la valoración on-chain",
    title: "Bandas de valoración de Bitcoin",
    rest: "El precio de BTC frente a sus niveles de largo plazo: precio realizado, media de 200 semanas y la tendencia de la power law.",
    card: "Precio y niveles de valoración",
    info: [
      "**Precio realizado**: el precio medio al que se movieron por última vez los bitcoins en circulación, una aproximación a lo que pagaron de media sus dueños (precio / MVRV, de Coin Metrics). **Precio realizado de corto plazo**: lo mismo solo para las monedas de menos de 150 días, el coste medio de los compradores recientes (de Bitview). Por debajo de él, los que compraron hace poco pierden dinero, y al volver a él el precio suele frenarse. **Realizado de corto plazo −2σ**: dos desviaciones típicas por debajo, con la volatilidad de los 2 años anteriores; desde 2013 el precio solo bajó de ahí cerca de los suelos (enero de 2015, marzo de 2020, junio de 2022, febrero de 2026), aunque a veces con otro 20 % de caída antes de girar. **Precio realizado de largo plazo**: el coste medio de las monedas de más de unos 155 días, el de los tenedores pacientes (de Bitview); el precio solo bajó de él en los grandes mercados bajistas (2011, 2015, 2018 y 2022; en 2020 no llegó), con otro 17-39 % de caída antes del suelo y siempre más arriba un año después. **MVRV −1σ**: el precio realizado multiplicado por la media del MVRV menos una desviación típica, con todo el histórico desde 2011 hasta el día anterior; el precio solo cerró por debajo de ella en los suelos de ciclo (2014-2015, finales de 2018, 2022 y diciembre de 2026; en marzo de 2020 la perforó con la mecha y cerró en el límite, según la fuente justo por encima o por debajo), y desde el primer cierre por debajo aún cayó otro 16-46 % hasta el mínimo; un año después estaba más arriba en 2018 y 2022, pero no en 2014. **Media de 200 semanas**: la media del precio de los últimos cuatro años, aproximadamente un ciclo.",
      "**Power law**: la recta que mejor se ajusta al precio en escala logarítmica frente a los días desde el bloque génesis. El corredor sombreado contiene el 95 % de los días desde 2013. La escala es logarítmica y el último día usa el precio actual.",
    ],
    current: (price: ReactNode, vsRealized: ReactNode, vsWma: ReactNode, vsTrend: ReactNode, zone: string) => (
      <>
        Precio actual: {price}, un {vsRealized} frente al precio realizado y un {vsWma} frente a la media de 200 semanas. Respecto a
        la tendencia de la power law está a {vsTrend}, {zone}.
      </>
    ),
    zones: {
      below: "por debajo de su corredor habitual",
      nearLow: "cerca del suelo de su corredor habitual",
      underTrend: "por debajo de la tendencia",
      overTrend: "por encima de la tendencia",
      nearHigh: "cerca del techo de su corredor habitual",
      above: "por encima de su corredor habitual",
    },
    legend: { price: "Precio", realized: "Realizado", sth: "Realizado CP", sthLow: "CP −2σ", lth: "Realizado LP", mvrvLow: "MVRV −1σ", wma: "MA 200 sem", trend: "Power law" } as Record<string, string>,
    // Desplegable para mostrar u ocultar las bandas del gráfico
    bandsMenu: "Bandas",
    bandsTitle: "Bandas del gráfico",
    bandLabels: {
      realized: "Precio realizado",
      sth: "Realizado de corto plazo",
      sthLow: "Realizado CP −2σ",
      lth: "Realizado de largo plazo",
      mvrvLow: "MVRV −1σ",
      wma: "Media de 200 semanas",
      trend: "Power law y corredor",
    } as Record<string, string>,
    levels: {
      realized: "Precio realizado",
      sth: "Precio realizado de corto plazo",
      sthLow: "Realizado de corto plazo −2σ",
      lth: "Precio realizado de largo plazo",
      mvrvLow: "MVRV −1σ (suelo de ciclo)",
      wma: "Media de 200 semanas",
      trend: "Tendencia power law",
      low: "Suelo del corredor",
      high: "Techo del corredor",
    },
    cols: { level: "Nivel", value: "Hoy", distance: "Precio frente al nivel" },
    note: "Datos históricos, no una predicción ni una recomendación de inversión. El ajuste de la power law se recalcula cada día con todo el histórico.",
    chartAria: "Gráfico del precio de Bitcoin con el precio realizado total, de corto plazo con su banda de −2σ y de largo plazo, la banda de −1σ del MVRV, la media de 200 semanas y la power law",
  },
  status: { candle: (tf: string) => `vela de ${tf}` },
  priceToggle: { show: "Ver precio", hide: "Ocultar precio" },
  priceCard: {
    title: "Precio de BTC",
    resize: "Alto del gráfico del precio",
    candles: "Ver velas en vez de la línea",
    tfs: {
      "5m": { label: "5 minutos", short: "5m" },
      "15m": { label: "15 minutos", short: "15m" },
      "1h": { label: "1 hora", short: "1h" },
      "4h": { label: "4 horas", short: "4h" },
      "1d": { label: "1 día", short: "1D" },
    },
    chartAria: "Gráfico del precio de Bitcoin en la temporalidad elegida",
    wsOpen: "Apertura de Wall Street (9:30 en Nueva York)",
    wsLabel: "Wall St.",
    wsOption: "Apertura de Wall St.",
    tlOption: "Líneas de tendencia",
    rsiOption: "RSI (14)",
    rsiAria: "RSI de 14 velas del precio de Bitcoin, con los niveles de 70 y 30",
    rsiResize: "Cambiar el alto del RSI",
    rsiDivLegend: "divergencias del RSI: verde alcista, roja bajista",
    // Medias móviles: MA (simple) o EMA (exponencial), en velas o en semanas
    maLabel: (kind: "sma" | "ema", n: number, weeks: boolean): string => `${kind === "ema" ? "EMA" : "MA"} ${n}${weeks ? " sem." : ""}`,
    maMenu: "Medias móviles",
    widen: "Ampliar a todo el ancho",
    narrow: "Reducir el ancho",
  },
  movesLink: { text: "¿Cuánto lleva BTC sin caer un 10 % o sin subir un 20 %? Compáralo con lo habitual.", cta: "Caídas y subidas" },
  drawdown: {
    title: "Caídas y subidas de Bitcoin",
    rest: "Cuánto está BTC por debajo de su máximo histórico, cómo se compara con las grandes caídas anteriores y cuánto lleva sin caer o subir un 5 %, un 10 % o más.",
    card: "Precio y caída desde el máximo histórico",
    info: [
      "La caída (drawdown) es la distancia entre el precio de cada día y el máximo histórico alcanzado hasta entonces: 0 % en máximos, -50 % si el precio vale la mitad.",
      "Se usa el precio diario desde 2010 más el precio actual. La tabla recoge las caídas de más del 50 % desde 2011 (antes el mercado era minúsculo) y la actual.",
    ],
    current: (dd: ReactNode, ath: ReactNode, athDate: ReactNode, days: ReactNode, maxDd: ReactNode, lowDate: ReactNode) => (
      <>
        BTC está un {dd} por debajo de su máximo histórico ({ath}, el {athDate}), alcanzado hace {days} días. La mayor caída
        desde entonces ha sido del {maxDd} ({lowDate}).
      </>
    ),
    atAth: (ath: ReactNode) => <>BTC está en máximos históricos: {ath}.</>,
    bears: (n: number, min: ReactNode, max: ReactNode) => (
      <>
        En los {n} grandes mercados bajistas anteriores, la caída fue de entre el {min} y el {max}.
      </>
    ),
    legend: { price: "Precio", ath: "Máximo", dd: "Caída" },
    tableTitle: "Grandes caídas desde el máximo",
    cols: { ath: "Máximo", low: "Mínimo", dd: "Caída", toLow: "Días hasta el mínimo", toRecover: "Días hasta recuperarlo" },
    ongoing: "En curso",
    note: "Datos históricos, no una predicción ni una recomendación de inversión.",
    chartAria: "Gráfico del precio de Bitcoin con su máximo histórico y de la caída desde ese máximo",
  },
  catHistory: {
    title: "Histórico del índice por categorías",
    rest: "Cómo han evolucionado desde 2011 las cinco categorías del índice y qué marcaban en cada techo y suelo de ciclo.",
    card: "Score y categorías en el tiempo",
    info: [
      "Cada fila es la puntuación diaria (cierre del día) de una categoría, de 0 (barato, verde) a 100 (caro, rojo), con los mismos tramos de color que el medidor. La primera fila es el score de 1 día, que las combina con sus pesos. Con periodos largos, cada columna es la media de varios días.",
      "Las líneas verticales marcan los techos de ciclo (rojo) y los suelos que los siguieron (verde). El sentimiento usa el SOPR de corto plazo desde 2011, y suma el Fear & Greed Index desde 2018 y los flujos de los ETF desde 2025.",
    ],
    current: (day: ReactNode, score: ReactNode, cheapest: string, cheapV: ReactNode, dearest: string, dearV: ReactNode) => (
      <>
        Al cierre del {day} el score de 1 día es {score}. La categoría más barata es {cheapest} {cheapV} y la más cara, {dearest}{" "}
        {dearV}.
      </>
    ),
    short: {
      score: "Score",
      valoracion: "Valoración",
      ciclo: "Ciclo",
      liquidez: "Liquidez",
      sentimiento: "Sentimiento",
      tecnico: "Técnico",
    },
    priceLegend: "Precio",
    // La línea discontinua del valor real, junto a su puntuación
    valueLegend: "Valor",
    bandsToggle: "Mostrar u ocultar los días de capitulación",
    bandsLegend: "Capitulaciones",
    bandToggle: (name: string): string => `Mostrar u ocultar los días de ${name.toLowerCase()}`,
    cascadeLegend: "Riesgo de cascada",
    scoreToggle: "Mostrar u ocultar la línea de la puntuación",
    tableTitle: "En los techos y suelos de ciclo",
    cols: { when: "Momento", price: "Precio" },
    kinds: { today: "Hoy", top: "Techo", bottom: "Suelo", lowSoFar: "Mínimo actual" },
    note: "Datos históricos calculados cada día sin mirar al futuro (cada métrica solo se compara con su pasado), no una predicción ni una recomendación de inversión.",
    chartAria: "Gráfico del precio de Bitcoin y mapa de calor del score y de sus cinco categorías desde 2011",
  },
  sentiment: {
    title: "Sentimiento del mercado de Bitcoin",
    rest: "La puntuación del sentimiento y de cada una de sus métricas frente al precio de BTC, en 4 h y 1 día: cómo se mueve la parte del índice que más pesa en las temporalidades cortas.",
    card: "Sentimiento y precio",
    info: [
      "Cada línea es una puntuación de 0 (miedo: barato) a 100 (euforia: caro), la misma que usa el índice, superpuesta al precio de BTC (eje derecho, escala logarítmica). «Sentimiento» es la categoría: la media de sus métricas en esa temporalidad. Al pasar por el gráfico se ve también el valor real de la métrica, y el icono junto a su nombre, encima del gráfico, explica qué mide.",
      "El índice usa en todas las temporalidades las mismas métricas diarias: el **Fear & Greed Index**, el **SOPR de corto plazo** y los **flujos de los ETF** (puntuados frente a sus últimos 4 años). En 4 h, cada vela muestra el dato de su día.",
      "Las **informativas** (derivados de Binance, compras al contado y las métricas on-chain de los holders) no cuentan en el índice: en el backtest no anticipaban el precio lo bastante o no hay histórico para comprobarlo. Los derivados se puntúan frente a sus últimos 30 días, lo que guarda Binance, y sus primeras velas no tienen puntuación hasta reunir 50 datos; las compras a mercado y al contado, que cambian mucho de una vela a otra, se muestran solo en sus últimas velas.",
    ],
    current: (tf: string, cat: ReactNode, metrics: string, help?: ReactNode) => (
      <>
        En la temporalidad de {tf}, la categoría de sentimiento{help} está ahora en {cat}. La forman {metrics}.
      </>
    ),
    // Con una métrica elegida: su último valor y su puntuación (daily: en 1 h o 4 h, el dato es del día)
    currentMetric: (tf: string, name: ReactNode, value: ReactNode, score: ReactNode, daily: boolean, info: boolean) => (
      <>
        En la temporalidad de {tf}, {name} está ahora en {value}
        {daily ? " (dato del día)" : ""}, con una puntuación de {score}.{info ? " Es informativa: el índice no la usa." : ""}
      </>
    ),
    short: {
      sentimiento: "Sentimiento",
      fear_greed: "Fear & Greed",
      sth_sopr: "SOPR CP",
      etf_flows: "ETF 20 ses.",
      open_interest: "Open interest",
      long_pct: "Cuentas en largo",
      taker_pct: "Compras a mercado",
      spot_buy_pct: "Compras al contado",
      sth_loss_pct: "Pérdidas CP",
      realized_loss_ratio: "Pérdida realizada",
      sth_mvrv_adj: "MVRV CP ajust.",
    },
    names: {
      sentimiento: "Categoría de sentimiento (4 h)",
      fear_greed: "Fear & Greed Index",
      sth_sopr: "SOPR de corto plazo (7 días)",
      etf_flows: "Flujos de los ETF (20 sesiones)",
      open_interest: "Open interest",
      long_pct: "Cuentas en largo",
      taker_pct: "Compras a mercado",
      spot_buy_pct: "Compras al contado (informativa)",
      sth_loss_pct: "Oferta en pérdidas de corto plazo (informativa)",
      realized_loss_ratio: "Pérdida realizada frente a su media de 90 días (informativa)",
      sth_mvrv_adj: "MVRV de corto plazo ajustado (informativa)",
    },
    btc: (v: string) => `${v} BTC`,
    sigmaBands: "±1σ (último año)",
    sigma: (z: number) => `${z > 0 ? "+" : z < 0 ? "−" : ""}${Math.abs(z).toLocaleString("es-ES", { maximumFractionDigits: 1 })}σ`,
    tfAria: "Temporalidad",
    metricAria: "Puntuación superpuesta al precio",
    noData: "Sin datos suficientes en esta temporalidad, o Binance no responde.",
    infoMetric: "Informativa: el índice no la usa (todavía)",
    infoGroup: "Informativas: el índice no las usa (todavía)",
    tableTitle: "Puntuación ahora y antes, en 4 h",
    scoreNote: "De 0 (miedo: barato) a 100 (euforia: caro), como en el índice de 4 h. Hace 4 horas y hace 1 día, en la vela de 4 h de entonces.",
    cols: { metric: "Métrica", now: "Ahora", h4: "Hace 4 h", d1: "Hace 1 día" },
    note: "Datos históricos sin mirar al futuro, no una predicción ni una recomendación de inversión.",
    chartAria: "Gráfico del precio de Bitcoin con la puntuación de sentimiento superpuesta",
    chartLink: "Ver la evolución del sentimiento",
  },
  technical: {
    title: "Análisis técnico de Bitcoin",
    rest: "La puntuación técnica del índice y cada una de sus métricas frente al precio de BTC, en 1 h, 4 h, 1 día y 1 semana: la parte del índice que se recalcula en vivo.",
    card: "Técnico y precio",
    info: [
      "Cada línea es una puntuación de 0 (estirado a la baja: barato) a 100 (estirado al alza: caro), la misma que usa el índice, superpuesta al precio de BTC (eje derecho, escala logarítmica). «Técnico» es la categoría: la media de sus tres métricas. Al pasar por el gráfico se ve también el valor real de la métrica.",
      "**RSI 14**: 30 o menos puntúa 0 y 70 o más, 100. **Bollinger %B (20, 2)**: 0 es la banda inferior y 100 la superior. **Precio frente a la media de 200 velas**: su percentil frente a las últimas 1000 velas (en semanal, frente a toda la historia desde 2011).",
      "Se calcula con las velas de Binance de cada temporalidad, igual que el técnico en vivo del índice; en semanal, completadas con el histórico diario. Cada vela usa solo los datos hasta ella.",
      "**Momentum**: la etiqueta, con su flecha, aparece junto al RSI 14 (en verde o en rojo, como su valor) con el RSI en 80 o más (impulso alcista fuerte) o en 20 o menos (bajista), en 1 h, 4 h y 1 día: en los backtests, esos impulsos tendían a continuar. Es informativa: no cuenta en el score.",
    ],
    current: (tf: string, cat: ReactNode, help?: ReactNode) => <>En la temporalidad de {tf}, el técnico{help} está ahora en {cat}.</>,
    currentMetric: (tf: string, name: ReactNode, value: ReactNode, score: ReactNode) => (
      <>
        En la temporalidad de {tf}, {name} está ahora en {value}, con una puntuación de {score}.
      </>
    ),
    short: { tecnico: "Técnico", rsi_14: "RSI 14", bollinger: "Bollinger %B", ma200_ratio: "Precio / MA200" },
    names: {
      tecnico: "Categoría técnica",
      rsi_14: "RSI 14",
      bollinger: "Bollinger %B (20, 2)",
      ma200_ratio: "Precio frente a MA200 (percentil)",
    },
    smoothAria: "Suavizado (media de las últimas velas)",
    smoothNone: "Sin suavizar",
    // N velas en la temporalidad: en 1D, días; en 1 h, horas; en 4 h, horas o días; en semanal, semanas. En minúscula, como
    // se escriben los periodos en trading (7d, 30d), para no confundirlos con las temporalidades (1h, 1D, 1S); la semana,
    // «sem» («s» se leería como segundos)
    smoothLabel: (n: number, tf: string) =>
      tf === "1h" ? `${n}h` : tf === "4h" ? (n * 4 < 48 ? `${n * 4}h` : `${Math.round((n * 4) / 24)}d`) : tf === "1w" ? `${n}sem` : `${n}d`,
    smoothed: (name: string, span: string) => `${name} (media ${span})`,
    tfAria: "Temporalidad",
    metricAria: "Puntuación superpuesta al precio",
    noData: "Sin datos: Binance no responde.",
    tableTitle: (tf: string) => `Puntuación ahora y antes, en ${tf}`,
    scoreNote: "De 0 (barato) a 100 (caro), como en el índice. «Valor actual» es el RSI, el %B o la distancia a la media de 200 velas en la última vela.",
    cols: { metric: "Métrica", value: "Valor actual", now: "Ahora", c1: "Vela anterior", c6: "Hace 6 velas" },
    note: "Datos históricos sin mirar al futuro, no una predicción ni una recomendación de inversión.",
    chartAria: "Gráfico del precio de Bitcoin con la puntuación técnica superpuesta",
    chartLink: "Ver la evolución del técnico",
  },
  analysis: {
    title: "Análisis de Bitcoin",
    rest: "La situación de BTC hoy según un análisis con IA: soportes y resistencias, sesgo del mercado y lo más probable hasta el próximo análisis.",
    card: "Zonas y previsión",
    info: [
      "Un modelo de IA recibe datos de mercado en bruto (velas semanales, diarias, de 4 h y de 1 h con indicadores calculados con ellas además de la estructura de mercado —máximos y mínimos, rupturas, divergencias del RSI y niveles de Fibonacci— y los huecos de liquidez sin rellenar —RSI, Bollinger, distancia a las medias y volatilidad—, open interest, posiciones largas y cortas, Fear & Greed y flujos de los ETF), junto con los titulares de impacto medio y alto de las últimas 48 h y la agenda económica de la semana, y hace su propio análisis, sin niveles ni conclusiones de esta web. Con él determina las zonas de soporte (verde) y resistencia (rojo), las dos más cercanas de cada lado, y el sesgo.",
      "La flecha continua es lo que considera más probable hasta el próximo análisis (48 o 72 h); si espera un rango (por ejemplo, en fin de semana o antes de la Fed), una banda gris entre sus bordes. La discontinua es el escenario alternativo en el mismo plazo, y la línea corta, el precio que invalidaría el principal. Las líneas discontinuas, en 4 h, marcan la liquidez pendiente (máximos y mínimos que el precio aún no ha superado, donde se acumulan stops); las calcula el script, no el modelo. Las líneas naranjas son los niveles de Fibonacci de los que el modelo saca algún objetivo o invalidación: son niveles calculados, no zonas donde el precio haya reaccionado. Las velas son de 4 h (o de 1 h con el selector, para ver el detalle de las próximas horas) y llegan hasta el momento del análisis, como las vio el modelo: no cambian hasta el siguiente. Se publica los lunes, miércoles y viernes a las {daily} (hora local) y su escenario cubre hasta el siguiente; si antes el precio toca el objetivo o la invalidación, se adelanta uno. La tendencia de fondo (semanas y meses) se analiza aparte, cada lunes a las {weekly} (hora local), con la vela semanal ya cerrada, y el análisis la usa como contexto; si un cierre diario supera uno de sus niveles de revisión, se revisa antes.",
    ],
    bias: { alcista: "Sesgo alcista", bajista: "Sesgo bajista", neutral: "Sesgo neutral" },
    confidence: ["confianza baja", "confianza media", "confianza alta"],
    updated: (when: string, price: string) => `Análisis del ${when}, con BTC a ${price}.`,
    unavailable: "El análisis aún no está disponible.",
    close: "Cierre",
    legendLiquidity: "– – liquidez pendiente",
    legendTrendline: "— líneas de tendencia de 4 h (○ ruptura, ● confirmada)",
    layersAria: "Mostrar u ocultar en el gráfico",
    layers: { trendlines: "Líneas de tendencia", liquidity: "Liquidez", fibonacci: "Fibonacci" },
    layersButton: "Indicadores",
    legendTrendlineShort: "— líneas de tendencia (○ ruptura, ● confirmada)",
    fibLabel: (ratio: string, tf: string, correction: boolean, price: string) =>
      `Fib ${(Number(ratio) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} % ${tf === "1w" ? "semanal" : "diario"}${correction ? " (corrección)" : ""} · ${price}`,
    liquidityLabel: "Liquidez",
    equalHighs: "Máx. iguales",
    equalLows: "Mín. iguales",
    legendStyle: "Flecha continua: lo más probable · discontinua: alternativa",
    afterTag: "después del análisis",
    ahead: (h: number) => `Próximas ${h} h`,
    aheadShort: (h: number) => `${h} h`,
    daysShort: "1-2 d",
    invalidation: "Invalidación",
    mostLikely: (h: number, untilNext = false) => (untilNext ? `Hasta el próximo análisis (${h} h)` : `Próximas ${h} h`),
    days: "1-2 días",
    alternative: (h: number) => `Alternativa (${h} h)`,
    move: (d: "alcista" | "bajista" | "lateral", target: string) =>
      d === "alcista" ? `Subida hacia ${target}.` : d === "bajista" ? `Bajada hacia ${target}.` : `Movimiento lateral en torno a ${target}.`,
    invalidatedAt: (price: string) => `Se invalidaría si llega a ${price}.`,
    rangeMove: (lo: string, hi: string) => `Lateral entre ${lo} y ${hi}: se invalidaría con un cierre de 1 h fuera del rango.`,
    rangeLabel: "Rango",
    trend: "Tendencia de fondo:",
    // La tendencia de fondo se revisa aparte, cada lunes a las 08:00 de Madrid (news/build_analysis.py --weekly): `at`,
    // esa hora en la del visitante
    trendReviewed: (day: string, early: string | null, at: string) =>
      early ? `Revisión anticipada del ${day}: ${early}.` : `Se revisa cada lunes a las ${at} (hora local); última revisión: ${day}.`,
    trendTitle: "Tendencia de fondo",
    // Histórico de los análisis con sus resultados (components/AnalysisHistory.tsx, news/build_history.py)
    history: {
      title: "Histórico de aciertos",
      infoLabel: "Cómo se mide",
      info1:
        "Cada análisis publicado, con el resultado de sus escenarios medido con las velas de 1 h de Binance. Acierta si el precio toca el objetivo antes que la invalidación; falla si toca antes la invalidación; dudoso si toca los dos en la misma vela de 1 h; sin resolver si no toca ninguno en su plazo (desde el 13/12/2026, hasta el próximo análisis, 48 o 72 h; antes, las próximas horas, en sus horas, y 1-2 días, en 48 h). Un lateral acierta si no toca la invalidación.",
      info2:
        "Semanal: el escenario de 2-4 semanas acierta si el precio toca el objetivo en 28 días antes de un cierre diario más allá del nivel de revisión del otro lado. Cada lunes la revisión lo mantiene (sigue con su plazo y cuenta una sola vez) o lo cambia por uno nuevo; el sustituido se sigue evaluando sus 28 días. El alternativo solo se mira por si toca su objetivo.",
      info3:
        "El azar es el acierto que tendría un precio moviéndose al azar con esas distancias: un objetivo cerca y una invalidación lejos aciertan a menudo sin saber nada. El análisis solo aporta si supera al azar. Se muestran todos, también los fallos.",
      kindAria: "Análisis de corto plazo o semanal",
      kinds: { daily: "Corto plazo", weekly: "Semanal" },
      main: "Hasta el próximo análisis",
      hours: "Próximas horas (hasta el 13/12/2026)",
      days: "1-2 días (hasta el 13/12/2026)",
      weeks: "2-4 semanas",
      cols: { date: "Publicado", price: "Precio", main: "Objetivo / invalidación", days: "1-2 días", review: "Niveles de revisión", alternative: "Alternativo" },
      window: (h: number) => `(${h} h)`,
      results: { acierta: "Acierta", falla: "Falla", dudoso: "Dudoso", "sin resolver": "Sin resolver", pendiente: "Pendiente" },
      touched: "Tocó",
      notTouched: "No tocó",
      resolvedAt: (at: string) => `Resuelto en la vela de 1 h de las ${at}`,
      rate: (hit: number, resolved: number, pct: string) => `${hit} de ${resolved} resueltos (${pct})`,
      noneResolved: "Aún sin resueltos",
      chance: (pct: string) => `azar ${pct}`,
      rest: (unresolved: number, doubtful: number, pending: number) =>
        [unresolved && `${unresolved} sin resolver`, doubtful && `${doubtful} dudosos`, pending && `${pending} pendientes`].filter(Boolean).join(" · "),
      few: "Pocos casos: el porcentaje aún dice poco",
      inval: "inval.",
      invalFull: "se invalida en",
      windowFull: (h: number) => `plazo ${h} h`,
      windowDays: (d: number) => `plazo ${d} días`,
      windowShort: (h: number) => `${h} h`,
      windowDaysShort: (d: number) => `${d} d`,
      legend: "▲ alcista · ▼ bajista · ◆ lateral · ✓ acierta (el alternativo, toca su objetivo) · ✗ falla · ≈ dudoso · – sin resolver · ⧗ pendiente · ⚡ análisis adelantado · ↻ escenario mantenido en revisiones posteriores · ⇄ sustituido antes de resolverse · 📄 ver su texto",
      earlyWeekly: {
        close_above: "Revisión anticipada: un cierre diario por encima de su nivel de revisión superior",
        close_below: "Revisión anticipada: un cierre diario por debajo de su nivel de revisión inferior",
        target_reached: "Revisión anticipada: el precio alcanzó el objetivo de su escenario",
      },
      rangeMove: (lo: string, hi: string) => `Lateral entre ${lo} y ${hi}`,
      kept: (n: number, dates: string) => `Mantenido en ${n === 1 ? "1 revisión posterior" : `${n} revisiones posteriores`} (${dates})`,
      replaced: (d: string) => `Sustituido el ${d} por otro escenario antes de resolverse; se sigue evaluando sus 28 días`,
      showText: "Ver texto",
      hideText: "Ocultar texto",
      more: (n: number) => `Ver ${n} más`,
      note: (at: string) => `Actualizado el ${at}. Los textos se guardan desde el 13/12/2026; los análisis anteriores salen sin texto.`,
    },
    trendDirection: { alcista: "Alcista", bajista: "Bajista", lateral: "Lateral" },
    trendReviewAbove: (p: string) => `Revisar si cierra por encima de ${p}`,
    trendReviewBelow: (p: string) => `Revisar si cierra por debajo de ${p}`,
    trendAhead: "2-4 sem",
    trendAheadWeek: "Hasta la revisión",
    trendMostLikely: "Próximas 2-4 semanas",
    trendEnds: (ends: string, keptSince: string | null) => (keptSince ? `se mantiene desde el ${keptSince} · vence el ${ends}` : `vence el ${ends}`),
    trendAlternative: "Alternativa (2-4 semanas)",
    trendLegend: "– – niveles de revisión (cierre diario)",
    trendChartAria: "Velas semanales de Bitcoin con los niveles que harían revisar la tendencia de fondo y el máximo histórico",
    trendEarly: (above: boolean, level: string) => `un cierre diario ${above ? "por encima" : "por debajo"} de ${level} la adelantó`,
    trendTargetReached: (level: string) => `el precio alcanzó ${level}, el objetivo de la revisión anterior, y la adelantó`,
    nextHours: "Próximas horas:",
    untilNext: "Hasta el próximo análisis:",
    nextScheduled: (when: string) => `Próximo análisis programado: ${when} (hora local).`,
    expired: (when: string) => `El plazo de este escenario terminó el ${when}: el análisis de esa hora no se pudo publicar.`,
    early: { target: "Análisis adelantado: el precio tocó el objetivo del anterior.", invalidation: "Análisis adelantado: el precio tocó la invalidación del anterior." },
    nextDays: "1-2 días:",
    points: "Claves",
    // Escenarios hasta una fecha (scenarios.json)
    yearEnd: {
      title: (d: string) => `Escenarios hasta el ${d}`,
      from: (d: string, price: string) => `Estimados el ${d}, con BTC a ${price}. De más a menos probable.`,
      range: (lo: string, hi: string) => `cierre entre ${lo} y ${hi}`,
      why: "Qué lo apoyaría:",
      note: "Probabilidades estimadas con datos históricos y el contexto del momento: una lectura del riesgo, no una predicción ni una recomendación de inversión.",
    },
    levelsTitle: "Soportes y resistencias",
    cols: { zone: "Zona", range: "Rango", distance: "Distancia" },
    note: (model: string) =>
      `Análisis, zonas y escenarios generados con IA (${model}) con datos de Binance, Alternative.me y TFTC; puede contener errores. Es una lectura del momento, no una predicción ni una recomendación de inversión.`,
    chartAria: "Velas de 4 horas de Bitcoin con las zonas de soporte y resistencia y flechas hacia lo más probable hasta el próximo análisis y el escenario alternativo",
  },
  liquidity: {
    title: "Liquidez global y Bitcoin",
    rest: "La variación de la liquidez de los grandes bancos centrales, adelantada 13 semanas, frente al precio de BTC: ¿se anticipa la liquidez al precio?",
    // BTC frente a la dominancia de USDT (components/UsdtDominanceCard.tsx, news/collect_usdt_dominance.py)
    usdt: {
      card: "BTC frente a la dominancia de USDT",
      info: [
        "**USDT.D** (dominancia de USDT) es la parte del mercado cripto que está en USDT, la mayor stablecoin: sube cuando el dinero se refugia en ella y baja cuando sale hacia BTC y el resto. **BTC / USDT.D** divide el precio de BTC entre ese porcentaje: corrige la subida del precio por el crecimiento del dinero en stablecoins, y en las caídas baja por partida doble (cae BTC y sube el USDT.D).",
        "La franja verde es la zona de los mínimos del ratio en los suelos de ciclo de 2018, 2020 y 2022: se quedaron a la misma altura aunque el precio fue de unos 3.200 a 15.800 $. Son solo tres casos: una referencia, no una señal.",
        "Hasta el 13/12/2026 el USDT.D es una reconstrucción aproximada propia (diaria, con un margen típico de pocos puntos porcentuales y algún día suelto más desviado); desde el 14/12/2026, el dato diario de CoinGecko. El precio es el cierre diario de BTC.",
      ],
      note: "USDT.D: reconstrucción aproximada hasta el 13/12/2026; desde el 14/12/2026, CoinGecko. Escala logarítmica: el ratio a la derecha y el precio a la izquierda.",
      ratio: "BTC / USDT.D",
      approx: "aproximado",
      floorZone: "Zona de suelos de ciclo",
      chartAria: "BTC dividido entre la dominancia de USDT y el precio de BTC desde 2018, con la zona de los mínimos de ciclo",
    },
    card: "Precio de BTC y liquidez global 13 semanas antes",
    info: [
      "**Liquidez global** = liquidez neta de la Fed (balance − cuenta del Tesoro − repos inversos) + balances del BCE y del Banco de Japón, en dólares. Datos semanales de FRED hasta el último de la Fed; el del Banco de Japón es mensual y se repite su último dato. La línea naranja es su variación en 13 semanas.",
      "La línea naranja está adelantada 13 semanas: en cada fecha se ve la variación de la liquidez de 13 semanas antes, junto al precio de BTC (azul) de ese día. Si la liquidez se adelanta al precio, las dos líneas suben y bajan a la vez. El tramo sombreado son las próximas 13 semanas: lo que anticipa la liquidez ya publicada.",
    ],
    money: (bn: number) => `${(bn / 1000).toLocaleString("es-ES", { maximumFractionDigits: 2 })} billones de $`,
    current: (day: ReactNode, net: ReactNode, roc: ReactNode, plotted: ReactNode) => (
      <>
        Liquidez global a {day}: {net}, {roc} en 13 semanas. Por el adelanto, en la gráfica ese dato aparece el {plotted}.
      </>
    ),
    correlation: (c: ReactNode) => (
      <>En el periodo mostrado, su correlación con la rentabilidad de BTC en las 13 semanas siguientes es {c}.</>
    ),
    scores: {
      card: "Liquidez y precio: la puntuación del índice",
      info: [
        "Cada línea es una puntuación de 0 a 100, la misma que usa el índice, superpuesta al precio de BTC (eje derecho, escala logarítmica). «Liquidez» es la categoría: la media de la **liquidez global** y el **bono a 2 años** de EE.\u00A0UU. (lo que espera el mercado de los tipos de la Fed). Son informativas y el índice no las usa: el **dólar** (la liquidez global ya está en dólares y, sola, anticipa mejor), la **curva de tipos** (cuánto cambia en 13 semanas la diferencia entre el bono a 10 años y el de 2) y el **NFCI** (las condiciones financieras de la Fed de Chicago: crédito, apalancamiento y riesgo), con su nivel y su cambio en 13 semanas. El NFCI se acerca a la parte privada de la liquidez que mide Michael Howell: como liquidez de fondo anticipa bastante mejor, pero dentro del índice no lo mejoraba. Al pasar por el gráfico se ve también el valor real de la métrica.",
        "Va al revés que la liquidez: más dinero en el sistema (bancos centrales que amplían su balance o un dólar que se debilita) es favorable para BTC y puntúa bajo (barato); menos, alto (caro). Cada métrica se compara con sus 4 años anteriores. Son datos semanales o mensuales: cambian despacio.",
      ],
      category: "Liquidez",
      short: { global_liquidity_roc: "Liquidez global", us2y_chg: "Bono 2 años", dxy_roc: "Dólar DXY", curve_chg: "Curva de tipos", nfci: "NFCI", nfci_chg: "NFCI (cambio 13 sem.)" },
      metricAria: "Puntuación superpuesta al precio",
      infoMetric: "Informativa: el índice no la usa",
      infoGroup: "Informativas: el índice no las usa",
      cols: { metric: "Métrica", value: "Valor actual", now: "Hoy", m1: "Hace 1 mes", m3: "Hace 3 meses" },
      note: "Datos históricos calculados cada día sin mirar al futuro (cada métrica solo se compara con su pasado), no una predicción ni una recomendación de inversión.",
      chartAria: "Gráfico del precio de Bitcoin con la puntuación de liquidez superpuesta",
    },
    chartLink: "Ver la evolución de la liquidez",
    // Cambio de un rendimiento, en puntos porcentuales
    pp: (v: string) => `${v}\u00A0pp`,
    // Junto a la curva de tipos: el rendimiento de cada bono
    yields: (y10: string, y2: string) => `10 años ${y10} · 2 años ${y2}`,
    legend: {
      price: "BTC",
      roc: (d: string) => `Liquidez global (13S) a ${d}`,
      pending: "aún no",
    },
    today: "Hoy",
    ahead: "Próximas 13 semanas",
    note: "Datos de FRED (Reserva Federal de St. Louis). Correlación no implica causalidad; no es una predicción ni una recomendación de inversión.",
    chartAria: "Gráfico del precio de Bitcoin y de la variación en 13 semanas de la liquidez global, adelantada 13 semanas",
  },
  charts: {
    tfAria: "Tamaño de vela",
    rangeAria: "Periodo mostrado",
    ranges: { "1m": "1M", "3m": "3M", "6m": "6M", "1y": "1A", "4y": "4A", "8y": "8A", all: "Todo" } as Record<string, string>,
    error: "No se pudieron cargar los datos de esta temporalidad.",
    note: "Datos históricos, no una predicción ni una recomendación de inversión.",
  },
  vol: {
    title: "Volatilidad de Bitcoin",
    rest: "Cuánto se mueve el precio de BTC según el tamaño de vela, con el precio superpuesto para ver cómo se relacionan.",
    card: "Volatilidad realizada y precio",
    info: [
      "La volatilidad realizada mide cuánto ha variado el precio de una vela a otra en las últimas velas, expresada en términos anuales para poder comparar temporalidades.",
      "Ventana de cálculo: 24 velas en 1 h (un día), 42 en 4 h (una semana), 30 en 1 día (un mes) y 26 en 1 semana (medio año). En 1 h y 4 h se usan las velas de Binance; en 1 día y 1 semana, el histórico desde 2011 más el precio actual.",
    ],
    current: (vol: ReactNode, pct: ReactNode, mean: ReactNode) => (
      <>
        Volatilidad actual: {vol} anualizada, percentil {pct} del periodo mostrado (media {mean}).
      </>
    ),
    volLegend: "Volatilidad",
    priceLegend: "Precio",
    chartAria: "Gráfico de la volatilidad realizada de Bitcoin y de su precio",
  },
  periods: { "2y": "2A", "4y": "4A", "8y": "8A", all: "Desde 2011" } as Record<string, string>,
  periodAria: "Periodo de la muestra",

  taglineTitle: "¿Está Bitcoin barato o caro?",
  taglineRest: "Un índice de 1 a 100 que combina valoración on‑chain, ciclos, liquidez, sentimiento y análisis técnico.",

  timeframes: {
    "1h": { label: "1 hora", short: "1h" },
    "4h": { label: "4 horas", short: "4h" },
    "1d": { label: "1 día", short: "1D" },
    "1w": { label: "1 semana", short: "1S" },
    "1M": { label: "1 mes", short: "1M" },
  } satisfies Record<Timeframe, { label: string; short: string }>,
  timeframeAria: "Temporalidad",
  timeframeInfo: {
    label: "la temporalidad",
    title: "Temporalidad",
    body: "Elige el horizonte del análisis. El técnico se calcula con velas de esa temporalidad y los pesos de cada categoría cambian: en las cortas pesa más el técnico y el sentimiento; en las largas, la valoración y el ciclo.",
    weightsIn: (tf: string) => `Pesos en ${tf}:`,
  },

  liquidations: {
    card: "Liquidaciones de futuros",
    info: [
      "Posiciones apalancadas en los futuros perpetuos de BTC que el exchange cierra a la fuerza porque el margen ya no cubre las pérdidas. **Largos** (rojo, hacia abajo): apostaban a que subía y el precio cayó. **Cortos** (verde, hacia arriba): apostaban a que bajaba y el precio subió.",
      "Un pico de liquidaciones de largos barre el apalancamiento y a veces marca un suelo local (agosto de 2024), pero no siempre: tras el récord del 10 de octubre de 2025 el precio cayó un 20 % más en 90 días. En el backtest de 2022-2026 no anticipó el precio, así que es contexto, no una señal. Informativa: el índice no la usa.",
      "Suma de Binance, Bybit, OKX, Huobi y Bitfinex en dólares (el total del mercado es mayor). Datos de Coinalyze, actualizados cada hora; la última vela va en curso.",
      "**Riesgo de cascada**: el aviso aparece en la tarjeta de alertas de la página principal cuando el 70 % o más de las cuentas de Binance está en largo (el dato más reciente, de cada 5 minutos; una vez encendido, se apaga por debajo del 68 %) y, además, el precio está cerca de su mínimo de 7 días (en el 40 % más cercano de sus últimos 30 días) o lleva 3 días seguidos con ese 70 %. **Riesgo alto** (en rojo): además, la media de 7 días de las cuentas en largo en el 70 % o más y el precio cerca de su mínimo de 7 días; avisa de menos cascadas, pero con más acierto: tras más de la mitad de sus avisos hubo una en la semana siguiente. En el backtest en velas diarias desde 2021, las cascadas (días que caen un 5 % o más con liquidaciones de largos de 3 veces su media) fueron unas 3 veces más frecuentes con el aviso: 3,4 veces con el precio bajo su media de 200 días y 2,2 sobre ella. Informativo: el índice no lo usa.",
    ],
    chartAria: "Liquidaciones de largos y cortos de los futuros de BTC frente al precio",
    tfAria: "Temporalidad",
    legend: { price: "Precio", long: "Largos", short: "Cortos" },
    // Lectura de la vela señalada (o de la última): su media de 90 días, si es alta
    ratio: (x: string) => ` · ${x} su media`,
    cascadeLegend: "Riesgo alto de cascada",
    cascadeTitle: "Franjas: velas con el aviso de riesgo alto de cascada de liquidaciones de largos encendido (el 70 % o más de las cuentas de Binance en largo, también de media en 7 días, y el precio cerca de su mínimo de 7 días), la misma regla que la gráfica de cuentas en largo.",
    times: (x: string) => `×${x}`,
    m: (v: string) => `${v} M$`,
    note: "Datos de Coinalyze. Informativa: el índice no la usa.",
  },

  alerts: {
    title: "Alertas",
    info: [
      "Avisos informativos, cada uno con su backtest; no cuentan en el score. **Riesgo de cascada de liquidaciones de largos**: el 70 % o más de las cuentas de Binance en largo (dato de cada 5 minutos; se apaga por debajo del 68 %) y, además, el precio cerca de su mínimo de 7 días o 3 días seguidos así (velas de 4 h). Se recalcula cada 5 minutos. **Capitulación**: los compradores recientes venden con pérdidas (la regla de la tarjeta de capitulación). **Momentum**: el RSI 14 de la temporalidad elegida en 80 o más o en 20 o menos (en 1 h, 4 h y 1 día). **Divergencia alcista**: el precio marca un mínimo más bajo (con mecha) y el RSI 14 (de cierres) uno más alto. Dos niveles: en diario y en semanal a la vez, con la semanal aún formándose (aviso temprano, hasta 14 días mientras no se pierda el mínimo), y semanal confirmada, al cerrar las dos semanas siguientes sin perder el mínimo (durante 4 semanas). Velas de Binance. **Continuación bajista en 4 h**: tras una caída fuerte y sostenida (la media de 14 velas del RSI 14 cae 20 puntos o más en 4 días, con el RSI en 30 o menos), su primer y su segundo giro al alza de 2 velas; activo hasta que el precio se mueve un 3 % o 2 días. Se recalcula cada 5 minutos.",
      "Cada aviso dice el dato de ahora y lo que pasó otras veces, y enlaza a su detalle. Son avisos de riesgo o de contexto, no predicciones ni recomendaciones de inversión.",
    ],
    none: "Sin alertas activas.",
    count: (n: number): string => (n === 0 ? "Ninguna activa" : n === 1 ? "1 activa" : `${n} activas`),
    fold: "Plegar las alertas",
    unfold: "Desplegar las alertas",
    note: "Informativas: no cuentan en el score.",
    // Según el tipo de mercado (precio bajo o sobre su media de 200 días): backtest diario (news/backtest_cascades_daily.py),
    // de marzo de 2021 al 17 dic 2026; al actualizarlo, cambiar también la fecha de CASCADE_STATS_UNTIL
    cascadeHistory: (bearish: boolean | null): string =>
      (bearish === null
        ? "En situaciones así, las caídas bruscas con liquidaciones masivas de largos fueron unas 2,4 veces más frecuentes de lo normal: hubo una en los 7 días siguientes en el 37 % de los casos, frente a 1 de cada 5 sin el aviso."
        : bearish
          ? "Con el mercado bajista, como ahora (precio bajo su media de 200 días), las caídas bruscas con liquidaciones masivas de largos fueron unas 2,7 veces más frecuentes de lo normal: hubo una en los 7 días siguientes en el 36 % de los casos, frente al 25 % sin el aviso."
          : "Con el mercado alcista, como ahora (precio sobre su media de 200 días), el riesgo es menor que en un bajista, pero existe: las caídas bruscas con liquidaciones masivas de largos fueron unas 1,6 veces más frecuentes de lo normal, y hubo una en los 7 días siguientes en el 37 % de los casos, frente a 1 de cada 5 sin el aviso.") +
      ` Velas diarias de marzo de 2021 al ${CASCADE_STATS_UNTIL.es}: un aviso de riesgo, no una predicción.`,
    // Riesgo alto: la media de 7 días en el 70 % o más con el precio cerca de su mínimo (mismo backtest)
    cascadeHigh: (mean7: string): string =>
      `Riesgo alto: la media de 7 días de las cuentas en largo está en el ${mean7} y el precio cerca de su mínimo de 7 días. En situaciones así, casi la mitad de las veces (47 %) hubo una caída brusca con liquidaciones masivas de largos en los 7 días siguientes, frente a 1 de cada 5 sin el aviso; en mercado bajista, unas 5 veces más a menudo de lo normal. No suele señalar el final de la caída: a 90 días, el precio siguió más abajo en 4 de cada 5 casos (mediana −27 %). Velas diarias de marzo de 2021 al ${CASCADE_STATS_UNTIL.es}: un aviso de riesgo, no una predicción.`,
    cascadeLink: "Ver liquidaciones",
    capitulationNow: (ratio: string | null, sopr: string | null): string =>
      "Los compradores recientes venden con pérdidas" +
      (ratio || sopr ? `: ${[ratio && `pérdida realizada ${ratio} su media de 90 días`, sopr && `SOPR en ${sopr}`].filter(Boolean).join(" y ")}` : "") +
      ".",
    // Según el nivel: la intensa es la que ha marcado los suelos; los niveles, por sí solos, no
    capitulationHistory: {
      capitulation_levels:
        `Por sí solos no suelen marcar el suelo: solo 1 de cada 3 de estos días estuvo cerca de él. Lo que suele marcarlo es que pasen a capitulación intensa. Cifras revisadas el ${ALERT_REVIEWED.capitulation}.`,
      intense_capitulation:
        `Es la señal que mejor ha marcado los suelos: desde 2022, 2 de cada 3 de estos días estuvieron en la zona del suelo (agosto de 2024, noviembre de 2025, febrero de 2026), aunque no siempre el mismo día y la caída puede seguir un poco. Cifras revisadas el ${ALERT_REVIEWED.capitulation}.`,
    },
    capitulationLink: "Ver capitulación",
    // Zona de suelo de ciclo (lib/mvrvBand.ts): por debajo del MVRV −1σ o del coste de largo plazo; más fuerte con los dos
    floorTitle: "Posible zona de suelo de ciclo",
    floorTitleBoth: "Zona de suelo de ciclo: MVRV −1σ y coste de largo plazo perdidos",
    floorOne: (which: "band" | "lth", price: string, level: string, since: string): string =>
      `BTC (${price}) está por debajo de ${which === "band" ? "la banda de −1σ del MVRV" : "el coste de los tenedores de largo plazo"} (${level}); en la zona desde el ${since}.`,
    floorMissing: (which: "band" | "lth", level: string, dist: string): string =>
      `Falta ${which === "band" ? "la banda de −1σ del MVRV" : "el coste de los tenedores de largo plazo"}, en ${level} (${dist}).`,
    floorBoth: (price: string, band: string, lth: string, since: string): string =>
      `BTC (${price}) está por debajo de la banda de −1σ del MVRV (${band}) y del coste de los tenedores de largo plazo (${lth}); en la zona desde el ${since}.`,
    floorBack: (since: string): string =>
      `BTC ha vuelto por encima de la banda de −1σ del MVRV y del coste de largo plazo, por debajo de alguno de los cuales estuvo desde el ${since}; en los suelos anteriores entró y salió varias veces.`,
    floorWick: (which: "band" | "lth", at: string): string =>
      `${which === "band" ? "La banda de −1σ del MVRV" : "El coste de largo plazo"} la tocó con la mecha el ${at}, sin cerrar por debajo: un dato, no la señal (con mecha, la zona suele llegar antes).`,
    floorHistory:
      `Desde 2012, cada uno de los dos niveles llegó primero en algún ciclo, y el mínimo del ciclo cayó con los dos perdidos (2015, 2018 y 2022). Un aviso de zona, no del mínimo. Cifras revisadas el ${ALERT_REVIEWED.floor}.`,
    floorHistoryBand:
      `Desde 2012, perder solo la banda de −1σ del MVRV (octubre de 2014 y junio de 2022) fue la señal más temprana: a 90 días el precio solía estar más abajo, con otro 24 % de caída mediana antes del suelo. Los mínimos de ciclo cayeron con los dos niveles perdidos. Cifras revisadas el ${ALERT_REVIEWED.floor}.`,
    floorHistoryBoth:
      `Desde 2012, con los dos perdidos (2015, 2018 y 2022), a 180 días el precio subió en el 93 % de los días (mediana +57 %) y la caída posterior fue la menor (mediana −7 %, peor −36 %); en 2022 la zona duró casi 5 meses. Un aviso de zona, no del mínimo. Cifras revisadas el ${ALERT_REVIEWED.floor}.`,
    mvrvLink: "Ver bandas de valoración",
    momentumTitle: { up: (tf: string): string => `Impulso alcista fuerte en ${tf}`, down: (tf: string): string => `Impulso bajista fuerte en ${tf}` },
    momentumText: {
      up: (rsi: string): string => `RSI 14 en ${rsi}. Con el RSI en 80 o más, la subida siguió el 62 % (1 h), el 69 % (4 h) y el 77 % (1 día) de las veces; en diario, el precio siempre marcó un máximo más alto antes de perder el mínimo de las 2 semanas anteriores (73 casos desde 2020). Cifras revisadas el ${ALERT_REVIEWED.momentum}.`,
      down: (rsi: string): string => `RSI 14 en ${rsi}. Con el RSI en 20 o menos, la caída siguió algo más de la mitad de las veces: una señal débil, con pocos casos. Cifras revisadas el ${ALERT_REVIEWED.momentum}.`,
    },
    momentumLink: "Ver técnico",
    continuationTitle: "Continuación bajista en 4 h: el rebote suele fallar",
    continuationNow: (n: 1 | 2, at: string, price: string, drop: string, rsiMin: string): string =>
      `${n === 1 ? "Primer" : "Segundo"} rebote tras una caída fuerte: la media del RSI de 4 h cayó ${drop} puntos en 4 días (RSI 14 hasta ${rsiMin}) y se ha curvado al alza 2 velas (cierre de las ${at}, a ${price}).`,
    continuationHistory:
      `Desde 2018, en el primer y el segundo rebote de caídas así, el precio cayó un 3 % antes de subir un 3 % en el 65 % de los casos (unos 13 al año), frente al 48 % de cualquier vela; desde 2023, en el 69 %. Cuando falla suele ser cerca de un suelo, y la subida puede llegar al 6-13 %. Un aviso de riesgo, no una predicción. Cifras revisadas el ${ALERT_REVIEWED.continuation}.`,
    divergenceTitle: { forming: "Divergencia alcista en diario y semanal", confirmed: "Divergencia alcista semanal confirmada" },
    divergenceNow: {
      forming: (low: string, at: string, prev: string, prevAt: string, rsi: string, weekRsi: string): string =>
        `Mínimo diario de ${low} el ${at}, por debajo del de ${prev} del ${prevAt}, con el RSI 14 diario más alto (${rsi}). En semanal pasa lo mismo, aún sin confirmar (RSI semanal ${weekRsi}).`,
      confirmed: (low: string, at: string, prev: string, prevAt: string, rsi: string): string =>
        `Mínimo semanal de ${low} (semana del ${at}), por debajo del de ${prev} (semana del ${prevAt}), con el RSI 14 semanal más alto (${rsi}); confirmado al cerrar las dos semanas siguientes sin perderlo.`,
    },
    // Backtest desde 2017 con velas de Binance (mechas en el precio, cierres en el RSI)
    divergenceHistory: {
      forming:
        `Desde 2017, en los 10 casos con divergencia en diario y semanal a la vez, el precio estaba más arriba 30 días después en 8 (mediana +10 %, frente a +2 % de cualquier día) y 90 días después en 7 (mediana +35 %, frente a +5,5 %); el mínimo aguantó en 6. Los 3 fallos fueron a finales de 2019, antes del desplome de la COVID. A 10 días no hubo ventaja, y sin la semanal la diaria tampoco la tuvo. Pocos casos: un indicio, no una predicción. Cifras revisadas el ${ALERT_REVIEWED.divergence}.`,
      confirmed:
        `Desde 2017, tras las 9 divergencias semanales confirmadas, el precio estaba más arriba 3 meses después en 8 (mediana +28 %, frente a +5 % de cualquier semana) y el mínimo aguantó en 5 de 7. Llega tarde: al confirmarse, el precio suele haber rebotado ya un 7-30 % y a 4 semanas no hubo ventaja. Pocos casos: un indicio, no una predicción. Cifras revisadas el ${ALERT_REVIEWED.divergence}.`,
    },
  },
  cascade: {
    title: "Riesgo de cascada de liquidaciones de largos",
    titleHigh: "Riesgo alto de cascada de liquidaciones de largos",
    now: (longs: string, min: string, aboveLow: string | null, days: number | null, at: string): string =>
      `El ${longs} de las cuentas de Binance está en largo (dato de las ${at}; el aviso salta con el ${min} o más y se apaga por debajo del 68 %)` +
      (aboveLow !== null ? `, con el precio a solo un ${aboveLow} de su mínimo de 7 días, donde se acumulan sus stops` : "") +
      (days !== null ? `${aboveLow !== null ? ", y" : ","} lleva así ${days} días seguidos` : "") +
      ".",
  },
  // Una hora fija pasada a la del visitante: su cambio de día, si lo hay (lib/localTime.ts)
  dayShift: (shift: number): string => (shift < 0 ? " del día anterior" : shift > 0 ? " del día siguiente" : ""),
  gauge: { cheap: "Barato", expensive: "Caro" },
  capitulation: {
    card: "Capitulación de los compradores recientes",
    info: [
      "Tres preguntas, en orden. **¿Cuántos pierden?** (estrés): la oferta en pérdidas y el MVRV ajustado de los holders de corto plazo (monedas movidas hace menos de 155 días). **¿Venden de verdad con pérdidas?** (la capitulación en sí): su pérdida realizada de las últimas 24 h frente a su media de 90 días y su SOPR de 24 h. **¿Llegan las ventas al mercado?**: el volumen al contado de Binance frente a su media de 30 días y la parte de ventas a mercado; la cadena solo ve monedas que se mueven, no ventas (también cuenta mover monedas entre carteras). **¿Hay pánico?**: el Fear & Greed Index.",
      "El nivel usa la misma regla que el análisis de IA. Se comprueba cada hora con las últimas 24 h. **Niveles de capitulación**: pérdida realizada de 5 veces su media o más con el SOPR por debajo de 1, durante 6 horas seguidas o más (los picos más breves salieron peor en el backtest). **Capitulación intensa**: además, SOPR de 0,97 o menos y ventas que se notan en el contado (volumen de 1,5 veces su media o más, o un 52 % o más de ventas a mercado), como en marzo de 2020, agosto de 2024, abril de 2025 o febrero de 2026. Las preguntas de estrés y pánico no cambian el nivel: lo explican.",
      "Las capitulaciones suelen marcar la zona del suelo a corto plazo, no el día: la caída puede seguir (en junio de 2022 cayó un 20 % más). Lo que suele anunciar el giro es la salida: el SOPR que recupera el 1 y la pérdida realizada que vuelve a su media. Datos horarios de Bitview y contado de Binance de las últimas 24 h, recalculados cada hora. Informativa: el índice no la usa.",
    ],
    levels: { none: "Sin capitulación", capitulation_levels: "Niveles de capitulación", intense_capitulation: "Capitulación intensa" },
    asOf: (d: string) => `Datos del ${d}`,
    // Con las ventanas de 24 h de cada hora (lib/capitulationLive.ts y el pipeline)
    window: (when: string) => `Últimas 24 h, hasta las ${when}`,
    forming: (hours: number, need: number) =>
      `Todavía no hay capitulación: la pérdida realizada y el SOPR llevan ${hours} ${hours === 1 ? "hora" : "horas"} en sus niveles, y cuenta como capitulación cuando llevan ${need} horas seguidas (los picos más breves salieron peor en el backtest).`,
    last: (when: string, level: ReactNode, ratio: string) => (
      <>
        Última capitulación: <strong className="num">{when}</strong>&nbsp; {level} &nbsp;<span className="muted">(pérdida realizada de hasta {ratio} su media)</span>
      </>
    ),
    // En capitulación intensa: la última anterior con una pérdida realizada igual o mayor, y su SOPR más bajo
    precedent: (when: string, ratio: string, sopr: string | null) => (
      <>
        Última de esta magnitud: <strong className="num">{when}</strong>{" "}
        <span className="muted">
          (pérdida realizada de hasta {ratio} su media{sopr !== null && <>, SOPR mínimo {sopr}</>})
        </span>
      </>
    ),
    noPrecedent: (since: string) => `Ninguna capitulación intensa anterior llegó a esta pérdida realizada (desde ${since}).`,
    reading: {
      none: () => "Los compradores recientes no están vendiendo con pérdidas en niveles de capitulación.",
      capitulation_levels: (soprStrong: boolean): string =>
        soprStrong
          ? "Los compradores recientes mueven monedas con pérdidas fuertes, en niveles de capitulación, pero esas ventas no se notan en el mercado al contado: ni el volumen ni las ventas a mercado son altos. Puede ser en parte un movimiento de monedas entre carteras y no una venta, así que no llega a capitulación intensa."
          : "Los compradores recientes venden con pérdidas en niveles de capitulación, aunque sin la intensidad de las grandes: el SOPR no baja de 0,97 (las pérdidas medias de lo que venden son moderadas).",
      intense_capitulation: () => "Los compradores recientes venden con pérdidas fuertes, como en las grandes capitulaciones.",
    },
    questions: { stress: "¿Cuántos pierden?", selling: "¿Venden con pérdidas?", panic: "¿Hay pánico?", market: "¿Llegan las ventas al mercado?", stockPanic: "¿Hay pánico en la bolsa?" },
    metrics: {
      sthLoss: "Oferta en pérdidas de corto plazo",
      mvrv: "MVRV de corto plazo ajustado",
      realizedLoss: "Pérdida realizada de corto plazo (veces su media de 90 días)",
      sopr: "SOPR de corto plazo (día)",
      spotVolume: "Volumen al contado de Binance (veces su media de 30 días)",
      spotSell: "Ventas a mercado al contado",
      fearGreed: "Fear & Greed Index",
      vix: "VIX al cierre",
    },
    // Pánico en la bolsa: el VIX al cierre por encima de 35 (40, extremo), con los precedentes parecidos
    vix: {
      threshold: (high: string, extreme: string) => `${high} o más (${extreme}, extremo)`,
      intro: (kind: "spike" | "sustained", extreme: boolean, tightening: boolean, close: string, day: string) =>
        `${kind === "spike" ? "Pico de pánico" : "Pánico sostenido"}${extreme ? " extremo" : ""} en la bolsa (VIX en ${close} al cierre del ${day}), ${tightening ? "con el mercado descontando subidas de tipos de la Fed" : "sin subidas de tipos descontadas"}.`,
      precedents: "Lo que hizo BTC en los casos parecidos desde 2011 (mismo tipo de pánico y mismo contexto de tipos), desde el primer cierre por encima del umbral:",
      noPrecedents: "No hay casos parecidos desde 2011 (mismo tipo de pánico y mismo contexto de tipos).",
      episode: (when: string, peak: string, r90: string, r180: string, drop: string | null) =>
        `${when} (VIX hasta ${peak}): ${r90} a 90 días y ${r180} a 180 días${drop ? `; antes llegó a caer un ${drop}` : ""}.`,
      caveat: "Un pánico así ha marcado a menudo zona de suelo de medio plazo, no el día: después el precio puede seguir cayendo. Son pocos casos; no cambia el nivel de capitulación.",
    },
    over: (v: string) => `más del ${v}`,
    under: (v: string) => `menos de ${v}`,
    atLeast: (v: string) => `${v} o más`,
    soprThreshold: (v: string, intense: string) => `menos de ${v} (${intense} o menos, intensa)`,
    // Volumen o ventas a mercado: basta uno de los dos para la intensa
    spotThreshold: (v: string) => `${v} o más (este o el otro, intensa)`,
    cols: { question: "Pregunta", metric: "Métrica", now: "Hoy", threshold: "Umbral" },
    met: "Cumple el umbral",
    note: "Datos históricos, no una predicción ni una recomendación de inversión.",
  },
  momentum: {
    label: "Momentum",
    up: (tf: string, rsi: string) =>
      `Impulso alcista fuerte en ${tf} (RSI 14 en ${rsi}). Con el RSI en 80 o más, la subida siguió el 62 % (1 h), el 69 % (4 h) y el 77 % (1 día) de las veces; en diario, el precio siempre marcó un máximo más alto antes de perder el mínimo de las 2 semanas anteriores (73 casos desde 2020). Es informativo: no cuenta en el score.`,
    down: (tf: string, rsi: string) =>
      `Impulso bajista fuerte en ${tf} (RSI 14 en ${rsi}). Con el RSI en 20 o menos, la caída siguió algo más de la mitad de las veces: una señal débil, con pocos casos. Es informativo: no cuenta en el score.`,
  },
  scoreInfo: {
    label: "el score",
    title: "Score",
    body: "Índice de 1 a 100 que estima si Bitcoin está barato o caro. Es la media ponderada de las cinco categorías de abajo, estirada para que los extremos sean alcanzables; cada métrica se puntúa según su percentil histórico.",
    disclaimer: "Es una referencia informativa, no una recomendación de inversión.",
  },
  /** Etiquetas de la escala, en el mismo orden que LABELS del pipeline */
  labels: ["Muy barato", "Barato", "Neutral", "Caro", "Muy caro"],

  priceInfo: {
    label: "el precio",
    title: "Precio",
    body: "Último precio de BTC/USDT en Binance, tomado del cierre de la vela más reciente. Si Binance no está disponible, se muestra el precio diario de Coin Metrics.",
    // `dayStart`: las 00:00 UTC (cuando abre la vela diaria) en la hora del visitante
    changeInfo: (dayStart: string): string =>
      `El porcentaje es la variación desde el cierre de la vela anterior de la temporalidad elegida: en 1 hora, desde el inicio de la hora; en 1 día, desde las ${dayStart} (hora local; las 00:00 UTC, cuando abre la vela diaria); en 1 mes, en lo que va de mes.`,
    change: (tf: string) => `Variación de la vela actual de ${tf}`,
  },

  refresh: {
    updating: "Actualizando…",
    next: (countdown: string) => `Se actualiza en ${countdown}`,
  },
  liveError: "Sin conexión con Binance: se usan los datos técnicos diarios.",

  categories: {
    valoracion: {
      name: "Valoración on-chain",
      what: "Compara el precio con lo que «vale» la red según datos on-chain: el precio medio pagado por los holders, los ingresos de los mineros y la media de 200 días.",
      read: "Es la base del score y pesa más en temporalidades largas. Valores altos indican que el precio está muy por encima de su valor de referencia.",
    },
    ciclo: {
      name: "Ciclo",
      what: "Sitúa el momento actual dentro del ciclo de unos 4 años que marcan los halvings y respecto a la tendencia de largo plazo de Bitcoin.",
      read: "Históricamente los techos llegan entre 12 y 18 meses después del halving y los suelos unos 2–2,5 años después.",
    },
    liquidez: {
      name: "Liquidez",
      what: "Mide si entra o sale dinero del sistema: la liquidez de los grandes bancos centrales (Fed, BCE y Banco de Japón), en dólares, así que recoge también la fuerza del dólar, y lo que espera el mercado de los tipos de la Fed (el bono a 2 años).",
      read: "Más liquidez o tipos esperados a la baja son un entorno favorable para Bitcoin y restan al score; menos liquidez o tipos esperados al alza suman.",
    },
    sentimiento: {
      name: "Sentimiento",
      what: "Mide el miedo o la euforia de los inversores con el Fear & Greed, el SOPR de los holders de corto plazo (datos on-chain diarios) y los flujos de los ETF al contado, en todas las temporalidades. Son datos diarios: en 1 hora y 4 horas no cambian dentro del día, y por eso ahí pesan como en 1 día.",
      read: "La codicia extrema suele coincidir con techos y el miedo extremo con suelos, por eso la codicia suma al score.",
    },
    tecnico: {
      name: "Técnico",
      what: "Indicadores de precio calculados en vivo con las velas de la temporalidad elegida.",
      read: "Es la parte que más cambia y la que más pesa en temporalidades cortas (1 h, 4 h). Valores altos indican sobrecompra.",
    },
  } satisfies Record<CategoryId, Description & { name: string }>,
  weight: (w: string) => `peso ${w} %`,
  // Frase sobre las gráficas de puntuaciones de liquidez, valoración y ciclo: lo elegido en el desplegable, con su último dato
  scoresNow: {
    category: (name: ReactNode, score: ReactNode) => (
      <>
        La categoría {name} está ahora en {score}.
      </>
    ),
    metric: (name: ReactNode, value: ReactNode, score: ReactNode, info: boolean) => (
      <>
        {name} está ahora en {value}, con una puntuación de {score}.{info ? " Es informativa: el índice no la usa." : ""}
      </>
    ),
  },
  scoreColumns:
    "Cada línea muestra el valor actual de la métrica y su puntuación de 0 (barato) a 100 (caro), calculada como percentil frente a los últimos 4 años (un ciclo de halving) salvo que se indique otra cosa. Un punto verde junto a la puntuación marca la zona muy barata (10 o menos) y uno rojo, la muy cara (90 o más).",
  extreme: { cheap: "Zona muy barata", expensive: "Zona muy cara" },

  metrics: {
    mvrv: {
      name: "MVRV",
      what: "Market Value to Realized Value: capitalización de mercado dividida por la capitalización realizada, que valora cada bitcoin al precio al que se movió por última vez.",
      read: "Por encima de 3,5 ha marcado techos de ciclo; por debajo de 1 el mercado cotiza por debajo de lo que pagaron los holders (zona de suelo).",
    },
    puell: {
      name: "Puell Multiple",
      what: "Cuánto están los ingresos diarios de los mineros por emisión de nuevos bitcoins por encima o por debajo de su media de 365 días.",
      read: "Alto: los mineros ganan mucho y tienden a vender. Bajo: capitulación minera, históricamente zona de compra.",
    },
    mayer: {
      name: "Mayer Multiple (frente a MA200d)",
      what: "Mayer Multiple: cuánto está el precio por encima o por debajo de su media móvil de 200 días.",
      read: "Más de un +140 % (el precio a 2,4 veces su media) ha coincidido con burbujas; por debajo de la media (valores negativos), con zonas baratas.",
    },
    halving_phase: {
      name: "Fase del ciclo de halving",
      what: "Parte del ciclo transcurrida desde el último halving (abril de 2024) hasta el siguiente, previsto para abril de 2028. En cada halving, cada ~4 años, se reduce a la mitad la emisión de nuevos bitcoins.",
      read: "Históricamente los techos llegan hacia el 33 % del ciclo y los suelos hacia el 60 %. La puntuación sube al acercarse a la zona de techos y baja al acercarse a la de suelos.",
    },
    power_law: {
      name: "Desviación de la power law",
      what: "Cuánto está el precio por encima o por debajo de la tendencia de largo plazo (ley de potencia) que ha seguido Bitcoin desde su creación. Se mide en escala logarítmica y se muestra en porcentaje.",
      read: "Positivo: por encima de la tendencia (caro). Negativo: por debajo (barato).",
    },
    wma200_ratio: {
      name: "Precio frente a MA200 semanas",
      what: "Cuánto está el precio por encima o por debajo de su media móvil de 200 semanas (unos 4 años, un ciclo completo).",
      read: "Esa media ha actuado como suelo en todos los ciclos: cerca del 0 % (el precio en la media) es zona muy barata; muy por encima, zona de euforia.",
    },
    global_liquidity_roc: {
      name: "Liquidez global (var. 13 sem.)",
      what: "Variación en 13 semanas de la liquidez de los grandes bancos centrales en dólares: liquidez neta de la Fed (balance menos cuenta del Tesoro y repos inversos) más los balances del BCE y del Banco de Japón.",
      read: "Si sube, entra liquidez en los mercados y resta al score; si baja, suma. Anticipa la rentabilidad de BTC bastante mejor que la liquidez de la Fed sola.",
    },
    us2y_chg: {
      name: "Bono 2 años EE.\u00A0UU. (13 sem.)",
      what: "Cuánto ha cambiado en 13 semanas el rendimiento del bono del Tesoro a 2 años, en puntos porcentuales: refleja lo que espera el mercado de los tipos de la Fed.",
      read: "Si sube deprisa, el mercado descuenta subidas de tipos y suma al score; si baja, descuenta recortes y resta.",
    },
    dxy_roc: {
      name: "Dólar DXY amplio (var. 13 sem.)",
      what: "Variación en 13 semanas del índice amplio del dólar frente a las principales divisas.",
      read: "Un dólar que se fortalece endurece las condiciones financieras globales y puntúa alto. Informativa: la liquidez global ya recoge su efecto (está en dólares) y, sola, anticipa mejor.",
    },
    curve_chg: {
      name: "Curva de tipos 10a−2a (13 sem.)",
      what: "Cuánto ha cambiado en 13 semanas la diferencia entre el rendimiento del bono de EE.\u00A0UU. a 10 años y el de 2 años, en puntos porcentuales.",
      read: "Si la curva se empina (sube la diferencia, lo habitual cuando el mercado espera recortes de tipos), puntúa bajo (barato); si se aplana, alto. Informativa: el índice no la usa.",
    },
    nfci: {
      name: "Condiciones financieras NFCI",
      what: "National Financial Conditions Index de la Fed de Chicago: más de 100 indicadores de crédito, apalancamiento y riesgo (incluidos el repo y la volatilidad), en desviaciones típicas. 0 es la media desde 1971; positivo, más restrictivas que la media; negativo, más laxas. Semanal.",
      read: "Va a contracorriente: unas condiciones muy restrictivas suelen coincidir con la zona de suelo y puntúan bajo (barato); muy laxas, alto. Informativa: el índice no la usa.",
    },
    nfci_chg: {
      name: "Condiciones financieras NFCI (cambio 13 sem.)",
      what: "Cuánto ha cambiado el NFCI en 13 semanas: positivo, las condiciones financieras se endurecen; negativo, se relajan.",
      read: "Que se endurezcan es desfavorable para BTC y puntúa alto (caro); que se relajen, bajo. Informativa: el índice no la usa.",
    },
    fear_greed: {
      name: "Fear & Greed Index",
      what: "Crypto Fear & Greed Index de Alternative.me: combina volatilidad, volumen, redes sociales, dominancia y búsquedas. Va de 0 (miedo extremo) a 100 (codicia extrema).",
      read: "Se usa directamente como puntuación.",
    },
    sth_sopr: {
      name: "SOPR de corto plazo (7 d)",
      what: "Spent Output Profit Ratio de los holders de corto plazo (monedas de menos de 150 días), media de 7 días: precio de venta entre precio de compra de las monedas que se movieron. +1 % es que vendieron de media con un 1 % de beneficio. Datos on-chain de Bitview.",
      read: "Percentil frente a los últimos 4 años. Alto: los compradores recientes recogen beneficios, típico de mercados eufóricos (suma). Bajo: venden con pérdidas, capitulación típica de los suelos (resta). Las franjas marcan los días de capitulación (naranja: niveles; rojo: intensa), con la regla de la tarjeta de capitulación, que usa el SOPR de 24 h; la línea discontinua es el 1.",
    },
    etf_flows: {
      name: "Flujos ETF al contado (20 ses.)",
      what: "Entradas menos salidas de los ETF de bitcoin al contado de EE.\u00A0UU. en las últimas 20 sesiones (aproximadamente un mes), en BTC. Datos de The Commoner Bitcoin ETF Tracker (TFTC), desde enero de 2024.",
      read: "Percentil frente a su historia. Entradas fuertes, típicas de los techos, suman; salidas, típicas de los mínimos, restan. Con menos de tres años de datos, es una señal todavía poco contrastada.",
    },
    open_interest: {
      name: "Open interest",
      what: "Bitcoins en contratos de futuros perpetuos abiertos en Binance: cuánto apalancamiento hay en el mercado.",
      read: "Informativa (no cuenta en el índice). Su puntuación es su percentil: en 1D, frente al último año; en 1 h y 4 h, frente a todo el histórico de Coinalyze (unos 3 y 11 meses). Alto: mucho apalancamiento acumulado, que suele acabar en movimientos bruscos y liquidaciones (suma). Bajo: el mercado se ha desapalancado (resta).",
    },
    long_short: {
      name: "Cuentas en largo",
      what: "De las cuentas de Binance con posición en futuros de BTC, qué parte apuesta al alza (en largo). El 50 % es el equilibrio entre largos y cortos.",
      read: "Informativa (no cuenta en el índice). Su puntuación es su percentil: en 1D, frente al último año; en 1 h y 4 h, frente a todo el histórico de Coinalyze (unos 3 y 11 meses). Se lee a la contra: cuando casi todos apuestan al alza, el mercado está saturado de compradores (suma); cuando dominan los cortos, al revés (resta).",
    },
    taker_ratio: {
      name: "Compras a mercado",
      what: "Del volumen negociado con órdenes a mercado en los futuros de Binance, qué parte fueron compras (media de las 3 últimas velas). Mide quién tiene prisa por entrar o salir. El 50 % es el equilibrio.",
      read: "Informativa (no cuenta en el índice). Su puntuación es su percentil: en 1D, frente al último año; en 1 h y 4 h, frente a todo el histórico de Coinalyze (unos 3 y 11 meses). Por encima del 50 % dominan las compras agresivas (suma); por debajo, las ventas (resta).",
    },
    // Informativas de la página de sentimiento (el índice no las usa)
    spot_buy_pct: {
      name: "Compras al contado",
      what: "Del volumen al contado de BTC/USDT en Binance, qué parte fueron compras a mercado (las 3 últimas velas). El 50 % es el equilibrio entre compras y ventas.",
      read: "Por encima del 50 % dominan las compras agresivas en el contado. Sirve para compararlo con los futuros: si el contado compra mientras los futuros venden, alguien absorbe las ventas apalancadas. Informativa: el índice no la usa.",
    },
    sth_loss_pct: {
      name: "Oferta en pérdidas de corto plazo",
      what: "Qué porcentaje de las monedas de los holders de corto plazo (movidas hace menos de 155 días) vale menos que cuando se compró. Datos on-chain de Bitview.",
      read: "Se puntúa al revés: muchas monedas en pérdidas es miedo y puntúa bajo (barato). Por encima del 75 %, los compradores recientes están bajo estrés. Informativa: el índice no la usa.",
    },
    realized_loss_ratio: {
      name: "Pérdida realizada",
      what: "Lo que pierden cada día los holders que venden por debajo de lo que pagaron, frente a su media de 90 días: ×3 es el triple de lo habitual. Datos on-chain de Bitview.",
      read: "Se puntúa al revés: mucha pérdida realizada es miedo y puntúa bajo (barato). Los picos de 5 veces su media o más suelen acompañar a las capitulaciones. Las franjas marcan los días de capitulación (naranja: niveles; rojo: intensa), con la regla de la tarjeta de capitulación, que usa la pérdida de los holders de corto plazo. Informativa: el índice no la usa.",
    },
    sth_mvrv_adj: {
      name: "MVRV de corto plazo ajustado",
      what: "El precio frente al coste medio de los holders de corto plazo, comparado con su media de 90 días: cuánto ganan o pierden de media los compradores recientes respecto a lo normal.",
      read: "Se puntúa por desviaciones frente a su último año: 25 y 75 son las bandas de −1σ y +1σ. Muy por debajo, los compradores recientes pierden más de lo habitual. Informativa: el índice no la usa.",
    },
    rsi_14: {
      name: "RSI 14",
      what: "Relative Strength Index de 14 velas: compara la fuerza de las subidas con la de las bajadas recientes.",
      read: "Por encima de 70, sobrecompra; por debajo de 30, sobreventa. Puntúa 0 con RSI 30 o menos y 100 con RSI 70 o más.",
    },
    bollinger: {
      name: "Bollinger %B (20, 2)",
      what: "Posición del precio dentro de las bandas de Bollinger (media de 20 velas ± 2 desviaciones típicas).",
      read: "100: en la banda superior (estirado al alza). 0: en la inferior (estirado a la baja).",
    },
    ma200_ratio: {
      name: "Precio frente a MA200 (percentil)",
      what: "Cuánto está el precio por encima o por debajo de su media de 200 velas en la temporalidad elegida, comparado con las últimas 1000 velas.",
      read: "La puntuación es el percentil: alto significa que el precio está más alejado de su media de lo habitual.",
    },
    ma48_ratio: {
      name: "Precio frente a MA48 m. (percentil)",
      what: "Cuánto está el precio por encima o por debajo de su media de 48 velas mensuales (4 años, un ciclo de halving), comparado con todo el histórico mensual desde 2011. En mensual se usa esta media en lugar de la de 200 velas, que serían 16 años.",
      read: "La puntuación es el percentil: alto significa que el precio está más alejado de su media de lo habitual.",
    },
  } as Record<string, Description & { name: string }>,

  history: {
    title: "Score diario frente al precio",
    title4h: "Score de 4h frente al precio",
    // En pantallas pequeñas, para que quepa en la fila de los botones
    titleShort: "Score 1D",
    title4hShort: "Score 4h",
    score4h: "Score 4 h",
    belowMvrvLow: "Bajo el MVRV −1σ y el coste de largo plazo",
    floorZone: "Zona de suelo",
    topZone: "Zona de techo",
    hot: "Zona de techo: score muy alto o nuevo máximo tras él",
    loading4h: "Cargando velas de 4 h…",
    info4h: "En «6 meses» se muestran velas de 4 h con el score de esa temporalidad, recalculado con lo que se sabía en cada vela.",
    infoLabel: "el histórico",
    infoTitle: "Histórico",
    info1: "Arriba, el precio de Bitcoin en escala logarítmica; abajo, el score diario. Las franjas verde y roja marcan las zonas de muy barato (≤20) y muy caro (≥80).",
    info2: "Cada día se calcula solo con los datos disponibles hasta ese día, así que el histórico refleja lo que el score habría marcado en su momento. Se señalan el máximo y el mínimo del tramo visible. El color de la línea del precio es la zona del score de cada punto, con los mismos rangos que la tarjeta del score. En azul, cuando el precio está por debajo de uno de los dos niveles que han marcado zonas de suelo: el precio realizado de largo plazo (el coste medio de los tenedores de largo plazo) o la banda de −1σ del MVRV; en azul oscuro, por debajo de los dos, como en los mínimos de ciclo de 2015, 2018 y 2022. En un rojo más intenso, con la media de 7 días del score por encima de 87, ajustada por volatilidad: como la volatilidad baja de un ciclo a otro y los techos llegan con scores más bajos, se suman 10 × ln(0,8 / volatilidad de los 4 años anteriores) puntos (unos +5 hoy, −4 en 2013). También cuando, después, el precio supera el máximo que marcó en este color, aunque el score ya no esté tan alto (en los techos el precio suele hacer otro máximo con el score igual o más bajo), hasta que el score baja de 30.",
    ranges: { "6m": "6M", "1y": "1A", "4y": "4A", all: "Todo" } as Record<string, string>,
    rangeAria: "Rango del histórico",
    zoomOut: "Alejar",
    zoomIn: "Acercar",
    toEnd: "Ir al final",
    price: "Precio",
    chartAria: "Gráfico histórico del precio de Bitcoin y del score",
    resizePrice: "Alto del gráfico de precio",
    resizeScore: "Alto del gráfico del score",
    resizeTitle: "Arrastra para cambiar el alto · doble clic para restablecer",
    months: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
    max: "Máx",
    min: "Mín",
    hint: (
      <>
        Arrastra el gráfico para desplazarte · Ctrl + rueda, pellizco o <kbd>+</kbd>/<kbd>−</kbd> para hacer zoom · arrastra las
        barras <span aria-hidden="true">═</span> para cambiar el alto de cada gráfico
      </>
    ) as ReactNode,
  },

  outlook: {
    title: "Qué hizo el precio después",
    info: [
      "La tabla toma los días del histórico con un score diario parecido al de hoy (±7,5 puntos) y mide cuánto había cambiado el precio al cabo de cada plazo.",
      "Los días cercanos se parecen mucho entre sí, así que se agrupan en episodios: días de la muestra separados por menos de un mes son el mismo episodio. El tamaño real de la muestra es el número de episodios, no el de días.",
      "El tiempo en una zona se mide con la media de 30 días del score, porque el valor diario es demasiado ruidoso: en pocas semanas puede cruzar varias zonas.",
      '"2A" (2 años) muestra solo el mercado más reciente y tiene muy pocos episodios; "4A" (un ciclo) es lo más parecido al mercado actual, pero tiene pocos episodios; "8A" (unos dos ciclos) equilibra parecido y tamaño de la muestra; "Desde 2011" tiene más episodios, pero incluye las subidas extremas de los primeros años.',
    ],
    infoNote:
      "El score histórico usa una regresión power law ajustada con todos los datos, así que los resultados pasados salen algo mejores de lo que habría marcado en su momento. Describe el pasado, no predice el futuro.",
    today: (score: ReactNode, label: string, zone: string, days: number, share: ReactNode) => (
      <>
        El score diario está en {score} ({label}, zona {zone}). En los últimos {days} días ha estado en esa zona el {share} del
        tiempo.
      </>
    ),
    smooth: (days: number, value: ReactNode, label: string, streak: ReactNode, streakDays: number, zone: string, since: string) => (
      <>
        Su media de {days} días está en {value} ({label}) y lleva {streak} {streakDays === 1 ? "día seguido" : "días seguidos"} en
        la zona {zone}, desde el {since}.
      </>
    ),
    past: (count: number, longer: number, median: string) =>
      ` De ${count} ${count === 1 ? "racha anterior" : "rachas anteriores"} en esa zona, ${
        longer === 0 ? "ninguna duró más" : `${longer} ${longer === 1 ? "duró" : "duraron"} más`
      } (mediana ${median} días).`,
    sample: (lo: string, hi: string) => `Días con un score diario entre ${lo} y ${hi}: qué hizo el precio después.`,
    horizons: { 30: "1 mes", 90: "3 meses", 180: "6 meses", 365: "1 año" } as Record<number, string>,
    cols: { horizon: "Plazo", median: "Mediana", rose: "Subió", range: "Peor / mejor", sample: "Muestra" },
    notEnough: "Sin datos suficientes",
    days: (n: number) => `${n} días`,
    episodes: (n: number) => `${n} ${n === 1 ? "episodio" : "episodios"}`,
    vol: (value: ReactNode, pct: ReactNode) => (
      <>
        Volatilidad de los últimos 30 días: {value} anualizada, percentil {pct} de los últimos 4 años.
      </>
    ),
    volLow: " Una volatilidad tan baja suele anticipar un movimiento fuerte, pero no indica en qué dirección.",
    volHigh: " Una volatilidad tan alta suele darse en caídas bruscas o subidas verticales.",
    note: "Datos históricos, no una predicción ni una recomendación de inversión.",
  },

  moves: {
    title: "Caídas y subidas desde máximo y mínimo",
    info: [
      "Cuenta los días desde la última caída y la última subida de cada tamaño, con precios de cierre diarios más el precio actual como último dato, y los compara con lo habitual en el periodo elegido: cuántos días solían llevar sin producirse en un día cualquiera (la mediana).",
      "Una caída del 10 % se cuenta cuando el cierre queda un 10 % por debajo del máximo alcanzado desde la anterior caída de ese tamaño; desde ahí se vuelve a medir. Las subidas, igual desde el mínimo. Como Bitcoin cotiza 24 h, cada vela diaria abre en el cierre de la anterior, así que equivale a medir de apertura a cierre.",
      "Por eso cada fila mide movimientos distintos, no la caída desde el máximo histórico: una caída grande ya contada no vuelve a contar hasta que haya otra del mismo tamaño desde un máximo posterior. Por ejemplo, el 3 dic 2026 el precio estaba un 57 % por debajo del máximo de octubre de 2025: el 55 % se contaba ese día por primera vez, pero el 50 % llevaba 181 días, porque ya se había contado en junio y desde entonces medía desde el máximo de 86.521 $ del 4 oct (−38 %). Con las subidas, igual desde el mínimo: una subida ya contada no vuelve a contar hasta que haya otra del mismo tamaño desde un mínimo posterior. Al pasar el ratón por cada fila se ve desde dónde mide y con qué cierre se contaría el siguiente caso.",
      "No se usa el tiempo medio entre dos casos porque estos movimientos llegan en rachas (varias caídas del 5 % en un mismo desplome) y esa media es engañosamente corta.",
      "La barra indica qué parte de los días del periodo llevaban menos tiempo sin ese movimiento que hoy; la marca central es lo habitual. En naranja, los que superan al 90 % de los días.",
      "Los tamaños van de 5 en 5 hasta la mayor caída del periodo elegido (en 4 años, por ejemplo, hasta el 50 % si la mayor fue del 53 %); las subidas usan los mismos, porque desde el mínimo de un periodo largo llegan a cientos de %. Con menos de 3 casos en el periodo no hay «habitual» (—) ni se resalta: solo se podría comparar con los días posteriores al primero.",
    ],
    infoNote:
      "Llevar más tiempo que la media sin un movimiento no significa que vaya a producirse pronto: no siguen un calendario y las fases tranquilas tienden a alargarse.",
    drops: "Caídas desde máximo",
    rallies: "Subidas desde mínimo",
    // Dónde está hoy: desde el máximo del periodo y el mínimo posterior a él (si el máximo es hoy, el del periodo)
    now: (drop: ReactNode, high: ReactNode, highDate: string, rise: ReactNode, low: ReactNode, lowDate: string, lowOfPeriod: boolean) => (
      <>
        Ahora: {drop} desde {high} ({highDate}), el máximo del periodo, y {rise} desde {low} ({lowDate}), el mínimo{" "}
        {lowOfPeriod ? "del periodo" : "desde ese máximo"}.
      </>
    ),
    // Al pasar el ratón por una fila: desde dónde mide ahora y con qué cierre se contaría el siguiente caso
    next: (down: boolean, ref: string, refDate: string, next: string, fromCase: boolean, size: string): string =>
      `${
        fromCase
          ? `Mide desde ${ref}, el cierre del ${refDate} en que se contó la última ${down ? "caída" : "subida"} del ${size} (sin cierres más ${down ? "altos" : "bajos"} desde entonces)`
          : `Mide desde ${down ? "el máximo" : "el mínimo"} de ${ref} (${refDate})`
      }: la siguiente se contaría con un cierre ${down ? "≤" : "≥"} ${next}`,
    cols: { size: "Tamaño", since: "Hace", typical: "Habitual" },
    days: (n: number) => (n === 0 ? "Hoy" : `${n.toLocaleString("es-ES")} ${n === 1 ? "día" : "días"}`),
    count: (n: number) => `${n} ${n === 1 ? "vez" : "veces"} en el periodo`,
    none: "Ninguna en el periodo",
    percentile: (p: number) => `Más tiempo sin producirse que en el ${p}\u00A0% de los días del periodo`,
    overDrops: (list: string) => `Las caídas de ${list} llevan más tiempo sin producirse que en el 90\u00A0% de los días del periodo.`,
    overRallies: (list: string) => `Las subidas de ${list} llevan más tiempo sin producirse que en el 90\u00A0% de los días del periodo.`,
    allNormal: "Ninguna caída ni subida lleva un tiempo inusualmente largo sin producirse.",
    note: "Datos históricos, no una predicción ni una recomendación de inversión.",
  },

  calendar: {
    title: "Agenda económica de la semana",
    info: [
      "Los datos económicos y decisiones de bancos centrales de esta semana que más pueden mover los mercados y el precio de BTC: los de impacto alto y medio de EE.\u00A0UU. (más el empleo ADP), el IPC preliminar de la zona euro y las decisiones de tipos del BCE, el Banco de Japón, el Banco de Inglaterra y China.",
      "Las horas están en tu zona horaria. Previsión es lo que espera el mercado; anterior, el último dato publicado. Cuando el dato se aleja de la previsión es cuando más se mueve el precio. El dato real de los eventos de EE.\u00A0UU. sale de FRED en cuanto lo publica, normalmente el mismo día. Nombres de los eventos traducidos con IA.",
    ],
    forecast: "Prev.",
    previous: "Ant.",
    actual: "Real",
    countries: { USD: "EE.\u00A0UU.", EUR: "Eurozona", JPY: "Japón", GBP: "R. Unido", CNY: "China" } as Record<string, string>,
    note: "Fuentes: Forex Factory y FRED.",
  },

  feed: { title: "Noticias y agenda", tabs: { news: "Últimas noticias", calendar: "Agenda semanal" } },
  news: {
    title: "Últimas noticias del mercado",
    info: [
      "Titulares recientes de Cointelegraph, CoinDesk, Investing.com, MarketWatch, BBC y la Reserva Federal. Cada 15 minutos en horario de mercado (cada hora el resto del tiempo), un modelo de IA los clasifica según su posible impacto en el precio de BTC a corto plazo, descarta los repetidos y traduce los titulares.",
      "Se muestran las 10 de más impacto de las últimas 48 horas, con prioridad para las más recientes. Cada titular enlaza a la noticia original; la selección y la traducción automáticas pueden contener errores. El indicador de color muestra el impacto estimado:",
    ],
    levels: { high: "Impacto alto", mid: "Impacto medio", low: "Impacto moderado" },
    categories: {
      geopolitica: "Geopolítica",
      macro: "Macro",
      crisis: "Crisis",
      mercados: "Mercados",
      flujos: "Flujos",
      cripto: "Cripto",
    } as Record<string, string>,
    // Modelos de más a menos noticias; si son los mismos para las dos tareas, una sola frase
    note: (selection: string[], translation: string[]) =>
      !selection.length
        ? "Seleccionadas y traducidas con IA."
        : selection.join() === translation.join() || !translation.length
          ? `Seleccionadas y traducidas por ${list(selection)}.`
          : `Seleccionadas por ${list(selection)}, y traducidas por ${list(translation)}.`,
  },

  donate: {
    title: "Apoya el proyecto",
    infoLabel: "las donaciones",
    infoTitle: "Donaciones",
    info1: "Is BTC Cheap? es gratuito y sin publicidad. Las donaciones son voluntarias y ayudan a cubrir el dominio y el tiempo de desarrollo; no dan acceso a nada adicional.",
    info2: "Las direcciones de wallet son públicas: cualquier pago a ellas queda registrado en la blockchain.",
    coffee: "Si te resulta útil, puedes invitarme a un café ☕",
    paypal: "Donar con PayPal",
    networkAria: "Red",
    qrAria: "Código QR de la dirección",
    copy: "Copiar",
    copied: "¡Copiada!",
    openWallet: "Abrir en wallet",
    hints: {
      btc: "Red Bitcoin (on-chain). Envía solo BTC a esta dirección.",
      ln: "Lightning Network: pagos instantáneos y casi sin comisión, ideal para cantidades pequeñas.",
    } as Record<string, string>,
  },

  footer: {
    dataAsOf: (asOf: string, updated: string) =>
      `Datos on-chain, de ciclo y de liquidez a ${asOf} (se recalculan una vez al día; última ejecución ${updated}).`,
    missing: (list: string) => ` Fuentes no disponibles hoy: ${list}.`,
    sources: "Fuentes:",
    /** Nombres de las fuentes por URL; las que no estén usan el nombre del pipeline */
    attribution: {} as Record<string, string>,
    disclaimer: "Este indicador es informativo y no constituye asesoramiento financiero.",
    credit: "Desarrollado por",
    legalAria: "Información legal",
  },
};

export type Messages = typeof es;
