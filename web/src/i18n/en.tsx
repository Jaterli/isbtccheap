import type { ReactNode } from "react";
import type { Messages } from "./es";
// Hasta cuándo llega el backtest de las cifras de la alerta de riesgo de cascada (news/backtest_cascades_daily.py)
const CASCADE_STATS_UNTIL = { es: "17/12/2026", en: "12/17/2026" };
// Cuándo se revisaron por última vez las cifras del backtest de cada alerta: al repetirlo, cambiar aquí la fecha
const ALERT_REVIEWED = {
  capitulation: "12/18/2026",
  momentum: "12/18/2026",
  continuation: "12/01/2026",
  divergence: "12/01/2026",
  floor: "12/10/2026",
};

/** "A", "A and B", "A, B and C" */
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? ""));

export const en: Messages = {
  loading: "Loading…",
  noData: "No data",
  dataError: "Could not load the daily data. Run the pipeline (python pipeline/build.py).",
  infoAbout: (label: string) => `About ${label}`,
  percent: (n: string) => `${n}%`,
  language: "Language",
  nav: { aria: "Sections", index: "Index", volatility: "Volatility", cycles: "Cycles", valuation: "Valuation", drawdown: "Drawdown", categories: "Categories", liquidity: "Liquidity", sentiment: "Sentiment", technical: "Technical", metrics: "Metrics", analysis: "Analysis", legal: "Legal notice", privacy: "Privacy", cookies: "Cookies", top: "Back to top" },
  cycles: {
    scores: {
      card: "Cycle and price: the index score",
      info: [
        "Each line is a score from 0 (cheap) to 100 (expensive), the same one the index uses, overlaid on the BTC price (right axis, log scale). “Cycle” is the category: the average of the **halving cycle phase**, the **power law deviation** and the **price vs the 200-week moving average**. Hovering the chart also shows the metric's actual value.",
        "**The halving phase** is not compared with the past: it scores according to how much of the cycle has elapsed (cheap after the bottom, expensive towards the typical top, about 12-18 months after the halving), and its actual value is that share of the cycle. The **power law** and the **200-week average** are compared with their previous 4 years.",
      ],
      category: "Cycle",
      short: { halving_phase: "Halving phase", power_law: "Power law", wma200_ratio: "200W MA" },
      metricAria: "Score overlaid on the price",
      cols: { metric: "Metric", value: "Current value", now: "Today", m1: "1 month ago", m3: "3 months ago" },
      note: "Historical data computed each day without looking ahead (each metric is only compared with its past), not a forecast or investment advice.",
      chartAria: "Chart of the Bitcoin price with the cycle score overlaid",
    },
    chartLink: "See how the cycle score has evolved",
    title: "Bitcoin cycles since each halving",
    rest: "The current cycle against those of 2012, 2016 and 2020: how much the price has risen since its halving, when the top came and how far it fell afterwards.",
    card: "Price since each halving",
    info: [
      "Each line is a cycle: Bitcoin's price divided by its price on the halving day, against the days elapsed since then. ×1 is the halving price; ×2, double. The scale is logarithmic so that cycles with very different rallies can be compared.",
      "The dot on each line marks the cycle top, searched for in the first two years after the halving. Tap the years to show or hide each cycle. It uses the daily price history since 2011 plus the current price.",
    ],
    toggleAria: "Cycles shown",
    current: (day: ReactNode, phase: ReactNode, mult: ReactNode, others: string) => (
      <>
        Today is day {day} of the current cycle ({phase} of the way to the next halving) and BTC trades at {mult} the halving
        price. At this point, previous cycles were at {others}.
      </>
    ),
    sincePeak: (date: ReactNode, day: number, fall: ReactNode) => (
      <>
        This cycle's high came on {date} (day {day}) and the price is now {fall} below it.
      </>
    ),
    dayN: (d: number) => `Day ${d} after the halving`,
    yearN: (y: number) => (y === 0 ? "Halving" : y === 1 ? "1 year" : `${y} years`),
    today: "Today",
    peakTitle: (year: number, day: number, mult: string) => `${year} cycle top: day ${day}, ${mult}`,
    troughTitle: (year: number, day: number, mult: string) => `${year} cycle bottom: day ${day}, ${mult}`,
    troughNowTitle: (year: number, day: number, mult: string) => `${year} cycle low so far: day ${day}, ${mult}`,
    cols: {
      cycle: "Cycle",
      halvingPrice: "Halving price",
      peak: "Top",
      peakDay: "Top day",
      peakMult: "× at top",
      drawdown: "Drop after top",
      atToday: (d: number) => `Day ${d}`,
    },
    note: "* Cycle in progress: largest drop so far. Historical data, not a forecast or investment advice.",
    chartAria: "Chart of Bitcoin's price in each cycle, as a multiple of the price on the halving day",
  },
  valuation: {
    scores: {
      card: "On-chain valuation and price: the index score",
      info: [
        "Each line is a score from 0 (cheap) to 100 (expensive), the same one the index uses, overlaid on the BTC price (right axis, log scale). “Valuation” is the category: the average of **MVRV**, the **Puell Multiple** and the **Mayer Multiple**. Hovering the chart also shows the metric's actual value.",
        "Each metric is compared with its previous 4 years (one halving cycle): a high score means it is more expensive than almost always in that period. It is the category that weighs most in the index from the daily timeframe up, and the one that has best marked cycle tops and bottoms in the backtest.",
      ],
      category: "Valuation",
      short: { mvrv: "MVRV", puell: "Puell", mayer: "Mayer" },
      metricAria: "Score overlaid on the price",
      cols: { metric: "Metric", value: "Current value", now: "Today", m1: "1 month ago", m3: "3 months ago" },
      note: "Historical data computed each day without looking ahead (each metric is only compared with its past), not a forecast or investment advice.",
      chartAria: "Chart of the Bitcoin price with the on-chain valuation score overlaid",
    },
    chartLink: "See how on-chain valuation has evolved",
    title: "Bitcoin valuation bands",
    rest: "BTC's price against its long-term levels: realized price, 200-week moving average and the power law trend.",
    card: "Price and valuation levels",
    info: [
      "**Realized price**: the average price at which the bitcoins in circulation last moved, an approximation of what their owners paid on average (price / MVRV, from Coin Metrics). **Short-term holder realized price**: the same for coins younger than 150 days only, the average cost of recent buyers (from Bitview). Below it, recent buyers are at a loss, and price tends to stall when it returns to it. **Short-term holder realized −2σ**: two standard deviations below, using the volatility of the previous 2 years; since 2013 price only fell below it near bottoms (January 2015, March 2020, June 2022, February 2026), though sometimes with another 20% drop before turning. **Long-term holder realized price**: the average cost of coins older than about 155 days, that of patient holders (from Bitview); price only fell below it in the big bear markets (2011, 2015, 2018 and 2022; in 2020 it did not reach it), with another 17-39% drop before the bottom and always higher a year later. **MVRV −1σ**: the realized price times the average MVRV minus one standard deviation, using all history since 2011 up to the previous day; price only closed below it at cycle bottoms (2014-2015, late 2018, 2022 and December 2026; in March 2020 the wick broke it and the close was right at the line, just above or below depending on the source), and from the first close below it still fell another 16-46% to the low; a year later it was higher in 2018 and 2022, but not in 2014. **200-week moving average**: the average price over the last four years, roughly one cycle.",
      "**Power law**: the straight line that best fits the price on a logarithmic scale against the days since the genesis block. The shaded corridor contains 95% of days since 2013. The scale is logarithmic and the last day uses the current price.",
    ],
    current: (price: ReactNode, vsRealized: ReactNode, vsWma: ReactNode, vsTrend: ReactNode, zone: string) => (
      <>
        Current price: {price}, {vsRealized} versus the realized price and {vsWma} versus the 200-week moving average. Relative to
        the power law trend it is at {vsTrend}, {zone}.
      </>
    ),
    zones: {
      below: "below its usual corridor",
      nearLow: "near the floor of its usual corridor",
      underTrend: "below the trend",
      overTrend: "above the trend",
      nearHigh: "near the ceiling of its usual corridor",
      above: "above its usual corridor",
    },
    legend: { price: "Price", realized: "Realized", sth: "STH realized", sthLow: "STH −2σ", lth: "LTH realized", mvrvLow: "MVRV −1σ", wma: "200W MA", trend: "Power law" } as Record<string, string>,
    bandsMenu: "Bands",
    bandsTitle: "Chart bands",
    bandLabels: {
      realized: "Realized price",
      sth: "Short-term holder realized",
      sthLow: "STH realized −2σ",
      lth: "Long-term holder realized",
      mvrvLow: "MVRV −1σ",
      wma: "200-week average",
      trend: "Power law and corridor",
    } as Record<string, string>,
    levels: {
      realized: "Realized price",
      sth: "Short-term holder realized price",
      sthLow: "Short-term holder realized −2σ",
      lth: "Long-term holder realized price",
      mvrvLow: "MVRV −1σ (cycle bottom)",
      wma: "200-week moving average",
      trend: "Power law trend",
      low: "Corridor floor",
      high: "Corridor ceiling",
    },
    cols: { level: "Level", value: "Today", distance: "Price vs level" },
    note: "Historical data, not a forecast or investment advice. The power law fit is recalculated daily using the full history.",
    chartAria: "Chart of Bitcoin's price with the total, short-term holder (with its −2σ band) and long-term holder realized prices, the MVRV −1σ band, the 200-week moving average and the power law",
  },
  status: { candle: (tf: string) => `${tf} candle` },
  priceToggle: { show: "Show price", hide: "Hide price" },
  priceCard: {
    title: "BTC price",
    resize: "Price chart height",
    candles: "Show candles instead of the line",
    tfs: {
      "5m": { label: "5 minutes", short: "5m" },
      "15m": { label: "15 minutes", short: "15m" },
      "1h": { label: "1 hour", short: "1h" },
      "4h": { label: "4 hours", short: "4h" },
      "1d": { label: "1 day", short: "1D" },
    },
    chartAria: "Bitcoin price chart in the selected timeframe",
    wsOpen: "Wall Street open (9:30 in New York)",
    wsLabel: "Wall St.",
    wsOption: "Wall St. open",
    tlOption: "Trendlines",
    rsiOption: "RSI (14)",
    rsiAria: "Bitcoin price 14-candle RSI, with the 70 and 30 levels",
    rsiResize: "Resize the RSI",
    rsiDivLegend: "RSI divergences: green bullish, red bearish",
    maLabel: (kind: "sma" | "ema", n: number, weeks: boolean): string => `${kind === "ema" ? "EMA" : "MA"} ${n}${weeks ? "W" : ""}`,
    maMenu: "Moving averages",
    widen: "Expand to full width",
    narrow: "Reduce the width",
  },
  movesLink: { text: "How long has BTC gone without a 10% drop or a 20% rally? Compare it with what is usual.", cta: "Drops and rallies" },
  drawdown: {
    title: "Bitcoin drops and rallies",
    rest: "How far BTC is below its all-time high, how that compares with previous major drops and how long it has gone without a 5%, 10% or larger drop or rally.",
    card: "Price and drawdown from the all-time high",
    info: [
      "The drawdown is the distance between each day's price and the all-time high reached up to then: 0% at highs, -50% if the price is worth half.",
      "It uses the daily price since 2010 plus the current price. The table lists the drops of more than 50% since 2011 (before that the market was tiny) and the current one.",
    ],
    current: (dd: ReactNode, ath: ReactNode, athDate: ReactNode, days: ReactNode, maxDd: ReactNode, lowDate: ReactNode) => (
      <>
        BTC is {dd} below its all-time high ({ath}, on {athDate}), reached {days} days ago. The largest drop since then has been{" "}
        {maxDd} ({lowDate}).
      </>
    ),
    atAth: (ath: ReactNode) => <>BTC is at an all-time high: {ath}.</>,
    bears: (n: number, min: ReactNode, max: ReactNode) => (
      <>
        In the {n} previous major bear markets, the drop ranged from {min} to {max}.
      </>
    ),
    legend: { price: "Price", ath: "High", dd: "Drawdown" },
    tableTitle: "Major drops from the high",
    cols: { ath: "High", low: "Low", dd: "Drop", toLow: "Days to low", toRecover: "Days to recover" },
    ongoing: "Ongoing",
    note: "Historical data, not a forecast or investment advice.",
    chartAria: "Chart of Bitcoin's price with its all-time high and of the drawdown from that high",
  },
  catHistory: {
    title: "Index history by category",
    rest: "How the index's five categories have evolved since 2011 and what they showed at each cycle top and bottom.",
    card: "Score and categories over time",
    info: [
      "Each row is the daily score (daily close) of a category, from 0 (cheap, green) to 100 (expensive, red), with the same color bands as the gauge. The first row is the 1-day score, which combines them with their weights. With long periods, each column is the average of several days.",
      "The vertical lines mark cycle tops (red) and the bottoms that followed them (green). Sentiment uses short-term SOPR since 2011, and adds the Fear & Greed Index from 2018 and spot ETF flows from 2025.",
    ],
    current: (day: ReactNode, score: ReactNode, cheapest: string, cheapV: ReactNode, dearest: string, dearV: ReactNode) => (
      <>
        At the {day} close the 1-day score is {score}. The cheapest category is {cheapest} {cheapV} and the most expensive,{" "}
        {dearest} {dearV}.
      </>
    ),
    short: {
      score: "Score",
      valoracion: "Valuation",
      ciclo: "Cycle",
      liquidez: "Liquidity",
      sentimiento: "Sentiment",
      tecnico: "Technical",
    },
    priceLegend: "Price",
    valueLegend: "Value",
    bandsToggle: "Show or hide capitulation days",
    bandsLegend: "Capitulations",
    bandToggle: (name: string): string => `Show or hide ${name.toLowerCase()} days`,
    cascadeLegend: "Cascade risk",
    scoreToggle: "Show or hide the score line",
    tableTitle: "At cycle tops and bottoms",
    cols: { when: "When", price: "Price" },
    kinds: { today: "Today", top: "Top", bottom: "Bottom", lowSoFar: "Current low" },
    note: "Historical data computed each day without looking ahead (each metric is only compared with its past), not a forecast or investment advice.",
    chartAria: "Chart of Bitcoin's price and heatmap of the score and its five categories since 2011",
  },
  sentiment: {
    title: "Bitcoin market sentiment",
    rest: "The score of sentiment and each of its metrics against the BTC price, in 4h and 1 day: how the part of the index that weighs most in short timeframes moves.",
    card: "Sentiment and price",
    info: [
      "Each line is a score from 0 (fear: cheap) to 100 (euphoria: expensive), the same one the index uses, overlaid on the BTC price (right axis, log scale). “Sentiment” is the category: the average of its metrics in that timeframe. Hovering the chart also shows the metric's actual value, and the icon next to its name, above the chart, explains what it measures.",
      "The index uses the same daily metrics in every timeframe: the **Fear & Greed Index**, **short-term SOPR** and **ETF flows** (scored against their last 4 years). In 4h, each candle shows its day's value.",
      "The **informational** metrics (Binance derivatives, spot buys and the on-chain holder metrics) do not count in the index: in the backtest they did not lead the price enough, or there is no history to test them. Derivatives are scored against their last 30 days, which is all Binance keeps, and their first candles have no score until 50 data points are available; market buys and spot buys, which change a lot from one candle to the next, are shown over their latest candles only.",
    ],
    current: (tf: string, cat: ReactNode, metrics: string, help?: ReactNode) => (
      <>
        In the {tf} timeframe, the sentiment category{help} currently stands at {cat}. It is made up of {metrics}.
      </>
    ),
    currentMetric: (tf: string, name: ReactNode, value: ReactNode, score: ReactNode, daily: boolean, info: boolean) => (
      <>
        In the {tf} timeframe, {name} currently stands at {value}
        {daily ? " (daily figure)" : ""}, with a score of {score}.{info ? " It is informational: the index does not use it." : ""}
      </>
    ),
    short: {
      sentimiento: "Sentiment",
      fear_greed: "Fear & Greed",
      sth_sopr: "STH SOPR",
      etf_flows: "ETF 20 ses.",
      open_interest: "Open interest",
      long_pct: "Accounts long",
      taker_pct: "Market buys",
      spot_buy_pct: "Spot buys",
      sth_loss_pct: "STH in loss",
      realized_loss_ratio: "Realized loss",
      sth_mvrv_adj: "Adj. STH MVRV",
    },
    names: {
      sentimiento: "Sentiment category (4h)",
      fear_greed: "Fear & Greed Index",
      sth_sopr: "Short-term SOPR (7 days)",
      etf_flows: "ETF flows (20 sessions)",
      open_interest: "Open interest",
      long_pct: "Accounts long",
      taker_pct: "Market buys",
      spot_buy_pct: "Spot buys (informational)",
      sth_loss_pct: "Short-term supply in loss (informational)",
      realized_loss_ratio: "Realized loss vs its 90-day average (informational)",
      sth_mvrv_adj: "Adjusted short-term MVRV (informational)",
    },
    btc: (v: string) => `${v} BTC`,
    sigmaBands: "±1σ (past year)",
    sigma: (z: number) => `${z > 0 ? "+" : z < 0 ? "−" : ""}${Math.abs(z).toLocaleString("en-US", { maximumFractionDigits: 1 })}σ`,
    tfAria: "Timeframe",
    metricAria: "Score overlaid on the price",
    noData: "Not enough data on this timeframe, or Binance is not responding.",
    infoMetric: "Informational: the index does not use it (yet)",
    infoGroup: "Informational: the index does not use them (yet)",
    tableTitle: "Score now and before, in 4h",
    scoreNote: "From 0 (fear: cheap) to 100 (euphoria: expensive), as in the 4h index. 4 hours and 1 day ago, in the 4h candle of then.",
    cols: { metric: "Metric", now: "Now", h4: "4h ago", d1: "1 day ago" },
    note: "Historical data computed without looking ahead, not a forecast or investment advice.",
    chartAria: "Chart of the Bitcoin price with the sentiment score overlaid",
    chartLink: "See how sentiment has evolved",
  },
  technical: {
    title: "Bitcoin technical analysis",
    rest: "The index's technical score and each of its metrics against the BTC price, in 1h, 4h, 1 day and 1 week: the part of the index recalculated live.",
    card: "Technical and price",
    info: [
      "Each line is a score from 0 (stretched to the downside: cheap) to 100 (stretched to the upside: expensive), the same one the index uses, overlaid on the BTC price (right axis, log scale). “Technical” is the category: the average of its three metrics. Hovering the chart also shows the metric's actual value.",
      "**RSI 14**: 30 or below scores 0 and 70 or above, 100. **Bollinger %B (20, 2)**: 0 is the lower band and 100 the upper one. **Price vs 200-candle average**: its percentile against the last 1000 candles (on the weekly, against the whole history since 2011).",
      "It is calculated with Binance candles for each timeframe, like the index's live technical score; on the weekly, completed with the daily history. Each candle only uses data up to it.",
      "**Momentum**: the label, with its arrow, appears next to RSI 14 (in green or red, like its value) with RSI at 80 or above (strong bullish momentum) or at 20 or below (bearish), on 1h, 4h and 1 day: in backtests, those moves tended to continue. It is informational: it does not count in the score.",
    ],
    current: (tf: string, cat: ReactNode, help?: ReactNode) => <>On the {tf} timeframe, the technical score{help} currently stands at {cat}.</>,
    currentMetric: (tf: string, name: ReactNode, value: ReactNode, score: ReactNode) => (
      <>
        On the {tf} timeframe, {name} currently stands at {value}, with a score of {score}.
      </>
    ),
    short: { tecnico: "Technical", rsi_14: "RSI 14", bollinger: "Bollinger %B", ma200_ratio: "Price / MA200" },
    names: {
      tecnico: "Technical category",
      rsi_14: "RSI 14",
      bollinger: "Bollinger %B (20, 2)",
      ma200_ratio: "Price vs MA200 (percentile)",
    },
    smoothAria: "Smoothing (average of the last candles)",
    smoothNone: "No smoothing",
    // N candles in the timeframe: days on 1D, hours on 1h, hours or days on 4h, weeks on the weekly
    smoothLabel: (n: number, tf: string) =>
      tf === "1h" ? `${n}h` : tf === "4h" ? (n * 4 < 48 ? `${n * 4}h` : `${Math.round((n * 4) / 24)}d`) : tf === "1w" ? `${n}w` : `${n}d`,
    smoothed: (name: string, span: string) => `${name} (${span} average)`,
    tfAria: "Timeframe",
    metricAria: "Score overlaid on the price",
    noData: "No data: Binance is not responding.",
    tableTitle: (tf: string) => `Score now and before, on ${tf}`,
    scoreNote: "From 0 (cheap) to 100 (expensive), as in the index. “Current value” is the RSI, the %B or the distance to the 200-candle average on the last candle.",
    cols: { metric: "Metric", value: "Current value", now: "Now", c1: "Previous candle", c6: "6 candles ago" },
    note: "Historical data without looking ahead, not a forecast or investment advice.",
    chartAria: "Chart of the Bitcoin price with the technical score overlaid",
    chartLink: "See how the technical score has evolved",
  },
  analysis: {
    title: "Bitcoin analysis",
    rest: "BTC's situation today according to an AI analysis: support and resistance, market bias and what is most likely until the next analysis.",
    card: "Zones and outlook",
    info: [
      "An AI model receives raw market data (weekly, daily, 4h and 1h candles with indicators computed from them plus market structure —highs and lows, breaks, RSI divergences and Fibonacci levels— and unfilled liquidity gaps —RSI, Bollinger, distance to moving averages and volatility—, open interest, long and short positioning, Fear & Greed and ETF flows), along with the medium- and high-impact headlines of the last 48 hours and this week's economic calendar, and makes its own analysis, with no levels or conclusions from this site. With it, it determines the support (green) and resistance (red) zones, the two closest on each side, and the bias.",
      "The solid arrow is what it considers most likely until the next analysis (48 or 72h); if it expects a range (for example, over a weekend or ahead of the Fed), a grey band between its edges. The dashed one is the alternative scenario over the same window, and the short line, the price that would invalidate the main one. The dashed lines, on 4h, mark resting liquidity (highs and lows the price has not yet taken out, where stops build up); the script computes them, not the model. The orange lines are the Fibonacci levels the model takes a target or invalidation from: they are computed levels, not zones where the price has reacted. Candles are 4h (or 1h with the selector, to see the detail of the coming hours) and run up to the time of the analysis, as the model saw them: they do not change until the next one. It is published on Mondays, Wednesdays and Fridays at {daily} (local time) and its scenario runs until the next one; if price touches the target or the invalidation earlier, one is brought forward. The underlying trend (weeks and months) is analysed separately, every Monday at {weekly} (local time), once the weekly candle has closed, and the analysis uses it as context; if a daily close breaks one of its review levels, it is reviewed earlier.",
    ],
    bias: { alcista: "Bullish bias", bajista: "Bearish bias", neutral: "Neutral bias" },
    confidence: ["low confidence", "medium confidence", "high confidence"],
    updated: (when: string, price: string) => `Analysis from ${when}, with BTC at ${price}.`,
    unavailable: "The analysis is not available yet.",
    close: "Close",
    legendLiquidity: "– – resting liquidity",
    legendTrendline: "— 4h trendlines (○ break, ● confirmed)",
    layersAria: "Show or hide on the chart",
    layers: { trendlines: "Trendlines", liquidity: "Liquidity", fibonacci: "Fibonacci" },
    layersButton: "Indicators",
    legendTrendlineShort: "— trendlines (○ break, ● confirmed)",
    fibLabel: (ratio: string, tf: string, correction: boolean, price: string) =>
      `Fib ${(Number(ratio) * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}% ${tf === "1w" ? "weekly" : "daily"}${correction ? " (pullback)" : ""} · ${price}`,
    liquidityLabel: "Liquidity",
    equalHighs: "Equal highs",
    equalLows: "Equal lows",
    legendStyle: "Solid arrow: most likely · dashed: alternative",
    afterTag: "after the analysis",
    ahead: (h: number) => `Next ${h}h`,
    aheadShort: (h: number) => `${h}h`,
    daysShort: "1-2d",
    invalidation: "Invalidation",
    mostLikely: (h: number, untilNext = false) => (untilNext ? `Until the next analysis (${h}h)` : `Next ${h}h`),
    days: "1-2 days",
    alternative: (h: number) => `Alternative (${h}h)`,
    move: (d: "alcista" | "bajista" | "lateral", target: string) =>
      d === "alcista" ? `A rise toward ${target}.` : d === "bajista" ? `A drop toward ${target}.` : `Sideways around ${target}.`,
    rangeMove: (lo: string, hi: string) => `Sideways between ${lo} and ${hi}: invalidated by a 1h close outside the range.`,
    rangeLabel: "Range",
    invalidatedAt: (price: string) => `Invalidated if it reaches ${price}.`,
    trend: "Underlying trend:",
    trendReviewed: (day: string, early: string | null, at: string) =>
      early ? `Early review on ${day}: ${early}.` : `Reviewed every Monday at ${at} (local time); last review: ${day}.`,
    trendTitle: "Underlying trend",
    history: {
      title: "Track record",
      infoLabel: "How it is measured",
      info1:
        "Every published analysis, with the outcome of its scenarios measured on Binance 1h candles. A hit if price touches the target before the invalidation; a miss if it touches the invalidation first; doubtful if it touches both in the same 1h candle; unresolved if it touches neither within its window (since 12/13/2026, until the next analysis, 48 or 72h; before, next hours, in its hours, and 1-2 days, in 48h). A sideways call is a hit if it does not touch the invalidation.",
      info2:
        "Weekly: the 2-4 week scenario is a hit if price touches the target within 28 days before a daily close beyond the review level on the other side. Each Monday the review keeps it (it runs on with its window and counts once) or replaces it with a new one; the replaced one is still judged over its 28 days. The alternative only counts whether it touches its target.",
      info3:
        "Chance is the hit rate a randomly moving price would get with those distances: a near target and a far invalidation hit often without knowing anything. The analysis only adds value if it beats chance. All of them are shown, misses included.",
      kindAria: "Short-term or weekly analysis",
      kinds: { daily: "Short term", weekly: "Weekly" },
      main: "Until the next analysis",
      hours: "Next hours (until 12/13/2026)",
      days: "1-2 days (until 12/13/2026)",
      weeks: "2-4 weeks",
      cols: { date: "Published", price: "Price", main: "Target / invalidation", days: "1-2 days", review: "Review levels", alternative: "Alternative" },
      window: (h: number) => `(${h}h)`,
      results: { acierta: "Hit", falla: "Miss", dudoso: "Doubtful", "sin resolver": "Unresolved", pendiente: "Pending" },
      touched: "Touched",
      notTouched: "Not touched",
      resolvedAt: (at: string) => `Resolved in the 1h candle of ${at}`,
      rate: (hit: number, resolved: number, pct: string) => `${hit} of ${resolved} resolved (${pct})`,
      noneResolved: "None resolved yet",
      chance: (pct: string) => `chance ${pct}`,
      rest: (unresolved: number, doubtful: number, pending: number) =>
        [unresolved && `${unresolved} unresolved`, doubtful && `${doubtful} doubtful`, pending && `${pending} pending`].filter(Boolean).join(" · "),
      few: "Few cases: the percentage still says little",
      inval: "inval.",
      invalFull: "invalidated at",
      windowFull: (h: number) => `${h}h window`,
      windowDays: (d: number) => `${d}-day window`,
      windowShort: (h: number) => `${h}h`,
      windowDaysShort: (d: number) => `${d}d`,
      legend: "▲ bullish · ▼ bearish · ◆ sideways · ✓ hit (the alternative: touched its target) · ✗ miss · ≈ doubtful · – unresolved · ⧗ pending · ⚡ analysis brought forward (weekly: early review) · ↻ scenario kept in later reviews · ⇄ replaced before it resolved · 📄 show its text",
      earlyWeekly: {
        close_above: "Early review: a daily close above its upper review level",
        close_below: "Early review: a daily close below its lower review level",
        target_reached: "Early review: price reached its scenario target",
      },
      rangeMove: (lo: string, hi: string) => `Sideways between ${lo} and ${hi}`,
      kept: (n: number, dates: string) => `Kept in ${n === 1 ? "1 later review" : `${n} later reviews`} (${dates})`,
      replaced: (d: string) => `Replaced on ${d} by another scenario before it resolved; still judged over its 28 days`,
      showText: "Show text",
      hideText: "Hide text",
      more: (n: number) => `Show ${n} more`,
      note: (at: string) => `Updated ${at}. Texts are stored since 12/13/2026; earlier analyses have no text.`,
    },
    trendDirection: { alcista: "Bullish", bajista: "Bearish", lateral: "Sideways" },
    trendReviewAbove: (p: string) => `Review on a close above ${p}`,
    trendReviewBelow: (p: string) => `Review on a close below ${p}`,
    trendAhead: "2-4 wk",
    trendAheadWeek: "Until review",
    trendMostLikely: "Next 2-4 weeks",
    trendEnds: (ends: string, keptSince: string | null) => (keptSince ? `kept since ${keptSince} · ends ${ends}` : `ends ${ends}`),
    trendAlternative: "Alternative (2-4 weeks)",
    trendLegend: "– – review levels (daily close)",
    trendChartAria: "Weekly Bitcoin candles with the levels that would trigger a review of the underlying trend and the all-time high",
    trendEarly: (above: boolean, level: string) => `a daily close ${above ? "above" : "below"} ${level} brought it forward`,
    trendTargetReached: (level: string) => `the price reached ${level}, the previous review's target, which brought it forward`,
    nextHours: "Next hours:",
    untilNext: "Until the next analysis:",
    nextScheduled: (when: string) => `Next scheduled analysis: ${when} (local time).`,
    expired: (when: string) => `This scenario's window ended on ${when}: the analysis due then could not be published.`,
    early: { target: "Analysis brought forward: price touched the previous one's target.", invalidation: "Analysis brought forward: price touched the previous one's invalidation." },
    nextDays: "1-2 days:",
    points: "Key points",
    yearEnd: {
      title: (d: string) => `Scenarios to ${d}`,
      from: (d: string, price: string) => `Estimated on ${d}, with BTC at ${price}. From most to least likely.`,
      range: (lo: string, hi: string) => `close between ${lo} and ${hi}`,
      why: "What would support it:",
      note: "Probabilities estimated from historical data and the current context: a reading of risk, not a prediction or investment advice.",
    },
    levelsTitle: "Support and resistance",
    cols: { zone: "Zone", range: "Range", distance: "Distance" },
    note: (model: string) =>
      `Analysis, zones and scenarios generated with AI (${model}) with data from Binance, Alternative.me and TFTC; it may contain errors. It is a reading of the moment, not a prediction or investment advice.`,
    chartAria: "Bitcoin 4-hour candles with support and resistance zones and arrows toward the most likely move until the next analysis and the alternative scenario",
  },
  liquidity: {
    title: "Global liquidity and Bitcoin",
    rest: "The change in major central bank liquidity, shifted 13 weeks forward, against the BTC price: does liquidity lead the price?",
    usdt: {
      card: "BTC against USDT dominance",
      info: [
        "**USDT.D** (USDT dominance) is the share of the crypto market held in USDT, the largest stablecoin: it rises when money takes refuge in it and falls when it moves out into BTC and the rest. **BTC / USDT.D** divides the BTC price by that percentage: it adjusts the price rise for the growth of money in stablecoins, and in sell-offs it falls twice over (BTC drops and USDT.D rises).",
        "The green band is the zone of the ratio's lows at the 2018, 2020 and 2022 cycle bottoms: they sat at the same height even though the price went from about $3,200 to $15,800. Only three cases: a reference, not a signal.",
        "Until 12/13/2026 USDT.D is our own approximate reconstruction (daily, with a typical margin of a few percent and the odd day further off); from 12/14/2026, CoinGecko's daily figure. The price is BTC's daily close.",
      ],
      note: "USDT.D: approximate reconstruction until 12/13/2026; from 12/14/2026, CoinGecko. Log scale: the ratio on the right and the price on the left.",
      ratio: "BTC / USDT.D",
      approx: "approximate",
      floorZone: "Cycle bottom zone",
      chartAria: "BTC divided by USDT dominance and the BTC price since 2018, with the zone of the cycle lows",
    },
    card: "BTC price and global liquidity 13 weeks earlier",
    info: [
      "**Global liquidity** = Fed net liquidity (balance sheet − Treasury account − reverse repos) + the ECB and Bank of Japan balance sheets, in dollars. Weekly FRED data up to the latest Fed release; the Bank of Japan's is monthly and its latest value is carried forward. The orange line is its 13-week change.",
      "The orange line is shifted 13 weeks forward: each date shows the liquidity change from 13 weeks earlier, next to that day's BTC price (blue). If liquidity leads the price, both lines rise and fall together. The shaded stretch is the next 13 weeks: what the liquidity already released anticipates.",
    ],
    money: (bn: number) => `$${(bn / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} trillion`,
    current: (day: ReactNode, net: ReactNode, roc: ReactNode, plotted: ReactNode) => (
      <>
        Global liquidity as of {day}: {net}, {roc} over 13 weeks. Because of the lead, the chart plots it on {plotted}.
      </>
    ),
    correlation: (c: ReactNode) => <>Over the period shown, its correlation with BTC's return over the following 13 weeks is {c}.</>,
    scores: {
      card: "Liquidity and price: the index score",
      info: [
        "Each line is a score from 0 to 100, the same one the index uses, overlaid on the BTC price (right axis, log scale). “Liquidity” is the category: the average of **global liquidity** and the US **2-year yield** (what the market expects from Fed rates). They are informational and the index does not use them: the **dollar** (global liquidity is already in dollars and anticipates better on its own), the **yield curve** (how much the gap between the 10-year and 2-year yields changes over 13 weeks) and the **NFCI** (the Chicago Fed's financial conditions: credit, leverage and risk), with its level and its 13-week change. The NFCI approximates the private part of the liquidity Michael Howell measures: as background liquidity it anticipates noticeably better, but it did not improve the index. Hovering the chart also shows the metric's actual value.",
        "It runs opposite to liquidity: more money in the system (central banks expanding their balance sheets or a weakening dollar) is favorable for BTC and scores low (cheap); less, high (expensive). Each metric is compared with its previous 4 years. They are weekly or monthly data: they change slowly.",
      ],
      category: "Liquidity",
      short: { global_liquidity_roc: "Global liquidity", us2y_chg: "2-year yield", dxy_roc: "DXY dollar", curve_chg: "Yield curve", nfci: "NFCI", nfci_chg: "NFCI (13-week change)" },
      metricAria: "Score overlaid on the price",
      infoMetric: "Informational: the index does not use it",
      infoGroup: "Informational: the index does not use them",
      cols: { metric: "Metric", value: "Current value", now: "Today", m1: "1 month ago", m3: "3 months ago" },
      note: "Historical data computed each day without looking ahead (each metric is only compared with its past), not a forecast or investment advice.",
      chartAria: "Chart of the Bitcoin price with the liquidity score overlaid",
    },
    chartLink: "See how liquidity has evolved",
    pp: (v: string) => `${v}\u00A0pp`,
    yields: (y10: string, y2: string) => `10-year ${y10} · 2-year ${y2}`,
    legend: {
      price: "BTC",
      roc: (d: string) => `Global liquidity (13w) as of ${d}`,
      pending: "not yet",
    },
    today: "Today",
    ahead: "Next 13 weeks",
    note: "Data from FRED (Federal Reserve Bank of St. Louis). Correlation is not causation; not a forecast or investment advice.",
    chartAria: "Chart of the Bitcoin price and the 13-week change in global liquidity, shifted 13 weeks forward",
  },
  charts: {
    tfAria: "Candle size",
    rangeAria: "Period shown",
    ranges: { "1m": "1M", "3m": "3M", "6m": "6M", "1y": "1Y", "4y": "4Y", "8y": "8Y", all: "All" },
    error: "Could not load data for this timeframe.",
    note: "Historical data, not a prediction or investment advice.",
  },
  vol: {
    title: "Bitcoin volatility",
    rest: "How much the BTC price moves by candle size, with the price overlaid to see how they relate.",
    card: "Realized volatility and price",
    info: [
      "Realized volatility measures how much the price has changed from one candle to the next over the latest candles, annualized so timeframes can be compared.",
      "Calculation window: 24 candles on 1h (one day), 42 on 4h (one week), 30 on 1 day (one month) and 26 on 1 week (half a year). 1h and 4h use Binance candles; 1 day and 1 week, the price history since 2011 plus the current price.",
    ],
    current: (vol: ReactNode, pct: ReactNode, mean: ReactNode) => (
      <>
        Current volatility: {vol} annualized, percentile {pct} of the period shown (average {mean}).
      </>
    ),
    volLegend: "Volatility",
    priceLegend: "Price",
    chartAria: "Chart of Bitcoin's realized volatility and price",
  },
  periods: { "2y": "2Y", "4y": "4Y", "8y": "8Y", all: "Since 2011" },
  periodAria: "Sample period",

  taglineTitle: "Is Bitcoin cheap or expensive?",
  taglineRest: "A 1 to 100 index that combines on‑chain valuation, cycles, liquidity, sentiment and technical analysis.",

  timeframes: {
    "1h": { label: "1 hour", short: "1h" },
    "4h": { label: "4 hours", short: "4h" },
    "1d": { label: "1 day", short: "1D" },
    "1w": { label: "1 week", short: "1W" },
    "1M": { label: "1 month", short: "1M" },
  },
  timeframeAria: "Timeframe",
  timeframeInfo: {
    label: "the timeframe",
    title: "Timeframe",
    body: "Choose the horizon of the analysis. The technical category uses candles of that timeframe and the category weights change: short timeframes weigh technicals and sentiment more; long ones, valuation and cycle.",
    weightsIn: (tf: string) => `Weights for ${tf}:`,
  },

  liquidations: {
    card: "Futures liquidations",
    info: [
      "Leveraged positions in BTC perpetual futures that the exchange closes by force because the margin no longer covers the losses. **Longs** (red, downward): they bet on a rise and the price fell. **Shorts** (green, upward): they bet on a fall and the price rose.",
      "A spike in long liquidations flushes out leverage and sometimes marks a local bottom (August 2024), but not always: after the record of October 10, 2025 the price fell another 20% within 90 days. In the 2022-2026 backtest it did not anticipate the price, so it is context, not a signal. Informational: the index does not use it.",
      "Sum of Binance, Bybit, OKX, Huobi and Bitfinex in dollars (the whole market is larger). Data from Coinalyze, updated every hour; the last candle is in progress.",
      "**Cascade risk**: the warning appears in the alerts card on the home page when 70% or more of Binance accounts are long (the latest reading, every 5 minutes; once on, it turns off below 68%) and, in addition, price is near its 7-day low (in the closest 40% of its last 30 days) or that 70% has held for 3 days in a row. **High risk** (in red): in addition, the 7-day average of long accounts at 70% or more and price near its 7-day low; it flags fewer cascades, but more accurately: after more than half of its warnings there was one in the following week. In the backtest on daily candles since 2021, cascades (days falling 5% or more with long liquidations of 3 times their average) were about 3 times more frequent with the warning: 3.4 times with price below its 200-day average and 2.2 above it. Informational: the index does not use it.",
    ],
    chartAria: "Long and short liquidations of BTC futures against the price",
    tfAria: "Timeframe",
    legend: { price: "Price", long: "Longs", short: "Shorts" },
    ratio: (x: string) => ` · ${x} their average`,
    cascadeLegend: "High cascade risk",
    cascadeTitle: "Bands: candles with the high long-liquidation cascade risk warning on (70% or more of Binance accounts long, also on a 7-day average, and price near its 7-day low), the same rule as the long accounts chart.",
    times: (x: string) => `${x}×`,
    m: (v: string) => `$${v}M`,
    note: "Data from Coinalyze. Informational: the index does not use it.",
  },

  alerts: {
    title: "Alerts",
    info: [
      "Informational warnings, each with its backtest; they do not count in the score. **Long liquidation cascade risk**: 70% or more of Binance accounts long (5-minute data; it turns off below 68%) and, in addition, price near its 7-day low or 3 days in a row like this (4h candles). It is recalculated every 5 minutes. **Capitulation**: recent buyers selling at a loss (the rule of the capitulation card). **Momentum**: RSI 14 of the selected timeframe at 80 or above or at 20 or below (on 1h, 4h and 1 day). **Bullish divergence**: price makes a lower low (with the wick) and RSI 14 (on closes) a higher one. Two levels: on the daily and weekly charts at once, with the weekly one still forming (early warning, for up to 14 days while the low holds), and weekly confirmed, once the next two weeks close without losing the low (for 4 weeks). Binance candles. **4h bearish continuation**: after a strong, sustained drop (the 14-candle average of RSI 14 falls 20 points or more in 4 days, with RSI at 30 or below), its first and second 2-candle upturns; active until price moves 3% or for 2 days. It is recalculated every 5 minutes.",
      "Each warning gives the current reading and what happened other times, and links to its detail. They are risk or context warnings, not predictions or investment advice.",
    ],
    none: "No active alerts.",
    count: (n: number): string => (n === 0 ? "None active" : n === 1 ? "1 active" : `${n} active`),
    fold: "Collapse alerts",
    unfold: "Expand alerts",
    note: "Informational: they do not count in the score.",
    cascadeHistory: (bearish: boolean | null): string =>
      (bearish === null
        ? "In situations like this, sharp drops with massive long liquidations were about 2.4 times as frequent as usual: there was one in the next 7 days in 37% of cases, against 1 in 5 without the warning."
        : bearish
          ? "With a bear market, as now (price below its 200-day average), sharp drops with massive long liquidations were about 2.7 times as frequent as usual: there was one in the next 7 days in 36% of cases, against 25% without the warning."
          : "With a bull market, as now (price above its 200-day average), the risk is lower than in a bear market, but it exists: sharp drops with massive long liquidations were about 1.6 times as frequent as usual, and there was one in the next 7 days in 37% of cases, against 1 in 5 without the warning.") +
      ` Daily candles from March 2021 to ${CASCADE_STATS_UNTIL.en}: a risk warning, not a prediction.`,
    cascadeHigh: (mean7: string): string =>
      `High risk: the 7-day average of long accounts is at ${mean7} and price is near its 7-day low. In situations like this, almost half the time (47%) there was a sharp drop with massive long liquidations in the next 7 days, against 1 in 5 without the warning; in a bear market, about 5 times as often as usual. It does not usually mark the end of the drop: 90 days later, price was still lower in 4 of 5 cases (median −27%). Daily candles from March 2021 to ${CASCADE_STATS_UNTIL.en}: a risk warning, not a prediction.`,
    cascadeLink: "See liquidations",
    capitulationNow: (ratio: string | null, sopr: string | null): string =>
      "Recent buyers are selling at a loss" +
      (ratio || sopr ? `: ${[ratio && `realized loss ${ratio} its 90-day average`, sopr && `SOPR at ${sopr}`].filter(Boolean).join(" and ")}` : "") +
      ".",
    capitulationHistory: {
      capitulation_levels:
        `On their own they rarely mark the bottom: only 1 in 3 of these days was near it. What usually marks it is a move to intense capitulation. Figures reviewed on ${ALERT_REVIEWED.capitulation}.`,
      intense_capitulation:
        `It is the signal that has best marked bottoms: since 2022, 2 out of 3 of these days were in the bottom area (August 2024, November 2025, February 2026), though not always on the day itself, and the decline can continue a little. Figures reviewed on ${ALERT_REVIEWED.capitulation}.`,
    },
    capitulationLink: "See capitulation",
    floorTitle: "Possible cycle bottom zone",
    floorTitleBoth: "Cycle bottom zone: MVRV −1σ and long-term holder cost lost",
    floorOne: (which: "band" | "lth", price: string, level: string, since: string): string =>
      `BTC (${price}) is below ${which === "band" ? "the MVRV −1σ band" : "the long-term holders' cost"} (${level}); in the zone since ${since}.`,
    floorMissing: (which: "band" | "lth", level: string, dist: string): string =>
      `Still above ${which === "band" ? "the MVRV −1σ band" : "the long-term holders' cost"}, at ${level} (${dist}).`,
    floorBoth: (price: string, band: string, lth: string, since: string): string =>
      `BTC (${price}) is below the MVRV −1σ band (${band}) and the long-term holders' cost (${lth}); in the zone since ${since}.`,
    floorBack: (since: string): string =>
      `BTC is back above the MVRV −1σ band and the long-term holders' cost, below one of which it had been since ${since}; at previous bottoms it went in and out several times.`,
    floorWick: (which: "band" | "lth", at: string): string =>
      `The wick touched ${which === "band" ? "the MVRV −1σ band" : "the long-term holders' cost"} on ${at} without closing below: context, not the signal (wicks tend to come early).`,
    floorHistory:
      `Since 2012, each of the two levels came first in some cycle, and the cycle low came with both lost (2015, 2018 and 2022). A zone warning, not a call on the low. Figures reviewed on ${ALERT_REVIEWED.floor}.`,
    floorHistoryBand:
      `Since 2012, losing only the MVRV −1σ band (October 2014 and June 2022) was the earliest signal: 90 days later price was usually lower, with another 24% median drop before the bottom. Cycle lows came with both levels lost. Figures reviewed on ${ALERT_REVIEWED.floor}.`,
    floorHistoryBoth:
      `Since 2012, with both lost (2015, 2018 and 2022), 180 days later price was up on 93% of days (median +57%) and the later drawdown was the smallest (median −7%, worst −36%); in 2022 the zone lasted almost 5 months. A zone warning, not a call on the low. Figures reviewed on ${ALERT_REVIEWED.floor}.`,
    mvrvLink: "See valuation bands",
    momentumTitle: { up: (tf: string): string => `Strong bullish momentum on ${tf}`, down: (tf: string): string => `Strong bearish momentum on ${tf}` },
    momentumText: {
      up: (rsi: string): string => `RSI 14 at ${rsi}. With RSI at 80 or above, the rise continued 62% (1h), 69% (4h) and 77% (1 day) of the time; on the daily chart, price always made a higher high before losing the previous 2 weeks' low (73 cases since 2020). Figures reviewed on ${ALERT_REVIEWED.momentum}.`,
      down: (rsi: string): string => `RSI 14 at ${rsi}. With RSI at 20 or below, the decline continued slightly more than half the time: a weak signal, with few cases. Figures reviewed on ${ALERT_REVIEWED.momentum}.`,
    },
    momentumLink: "See technical",
    continuationTitle: "4h bearish continuation: the bounce tends to fail",
    continuationNow: (n: 1 | 2, at: string, price: string, drop: string, rsiMin: string): string =>
      `${n === 1 ? "First" : "Second"} bounce after a strong drop: the 4h RSI average fell ${drop} points in 4 days (RSI 14 down to ${rsiMin}) and has turned up for 2 candles (close at ${at}, at ${price}).`,
    continuationHistory:
      `Since 2018, on the first and second bounce of drops like this, price fell 3% before rising 3% in 65% of cases (about 13 a year), versus 48% for any candle; since 2023, in 69%. When it fails it is usually near a bottom, and the rise can reach 6-13%. A risk warning, not a prediction. Figures reviewed on ${ALERT_REVIEWED.continuation}.`,
    divergenceTitle: { forming: "Bullish divergence on daily and weekly", confirmed: "Confirmed weekly bullish divergence" },
    divergenceNow: {
      forming: (low: string, at: string, prev: string, prevAt: string, rsi: string, weekRsi: string): string =>
        `Daily low of ${low} on ${at}, below the ${prev} of ${prevAt}, with a higher daily RSI 14 (${rsi}). The weekly chart shows the same, not yet confirmed (weekly RSI ${weekRsi}).`,
      confirmed: (low: string, at: string, prev: string, prevAt: string, rsi: string): string =>
        `Weekly low of ${low} (week of ${at}), below the ${prev} (week of ${prevAt}), with a higher weekly RSI 14 (${rsi}); confirmed once the next two weeks closed without losing it.`,
    },
    divergenceHistory: {
      forming:
        `Since 2017, in the 10 cases with a daily and weekly divergence at once, price was higher 30 days later in 8 (median +10%, versus +2% on any day) and 90 days later in 7 (median +35%, versus +5.5%); the low held in 6. The 3 failures came in late 2019, before the COVID crash. There was no edge at 10 days, and without the weekly one the daily divergence had none either. Few cases: a hint, not a prediction. Figures reviewed on ${ALERT_REVIEWED.divergence}.`,
      confirmed:
        `Since 2017, after the 9 confirmed weekly divergences, price was higher 3 months later in 8 (median +28%, versus +5% for any week) and the low held in 5 of 7. It comes late: by confirmation price has usually bounced 7-30% already, and at 4 weeks there was no edge. Few cases: a hint, not a prediction. Figures reviewed on ${ALERT_REVIEWED.divergence}.`,
    },
  },
  cascade: {
    title: "Long liquidation cascade risk",
    titleHigh: "High long liquidation cascade risk",
    now: (longs: string, min: string, aboveLow: string | null, days: number | null, at: string): string =>
      `${longs} of Binance accounts are long (data as of ${at}; the warning fires at ${min} or more and turns off below 68%)` +
      (aboveLow !== null ? `, with price only ${aboveLow} above its 7-day low, where their stops pile up` : "") +
      (days !== null ? `${aboveLow !== null ? ", and" : ","} it has been like this for ${days} days in a row` : "") +
      ".",
  },
  dayShift: (shift: number): string => (shift < 0 ? " the day before" : shift > 0 ? " the next day" : ""),
  gauge: { cheap: "Cheap", expensive: "Expensive" },
  capitulation: {
    card: "Recent buyers' capitulation",
    info: [
      "Three questions, in order. **How many are losing?** (stress): short-term holders' supply in loss and adjusted MVRV (coins moved less than 155 days ago). **Are they actually selling at a loss?** (the capitulation itself): their realized loss over the last 24 hours against its 90-day average and their 24-hour SOPR. **Do the sales reach the market?**: Binance spot volume against its 30-day average and the share of market sells; the chain only sees coins that move, not sales (moving coins between wallets also counts). **Is there panic?**: the Fear & Greed Index.",
      "The level uses the same rule as the AI analysis. It is checked every hour on the last 24 hours. **Capitulation levels**: realized loss of 5 times its average or more with SOPR below 1, for 6 hours in a row or more (shorter spikes did worse in the backtest). **Intense capitulation**: in addition, SOPR of 0.97 or less and sales that show up in the spot market (volume of 1.5 times its average or more, or 52% or more market sells), as in March 2020, August 2024, April 2025 or February 2026. The stress and panic questions do not change the level: they explain it.",
      "Capitulations tend to mark the short-term bottom zone, not the day: the decline can continue (in June 2022 it fell another 20%). What usually announces the turn is the exit: SOPR reclaiming 1 and realized loss returning to its average. Bitview hourly data and Binance spot over the last 24 hours, recalculated every hour. Informational: the index does not use it.",
    ],
    levels: { none: "No capitulation", capitulation_levels: "Capitulation levels", intense_capitulation: "Intense capitulation" },
    asOf: (d: string) => `Data for ${d}`,
    window: (when: string) => `Last 24 hours, to ${when}`,
    forming: (hours: number, need: number) =>
      `No capitulation yet: realized loss and SOPR have been at its levels for ${hours} ${hours === 1 ? "hour" : "hours"}, and it counts as capitulation once they have been there for ${need} hours in a row (shorter spikes did worse in the backtest).`,
    last: (when: string, level: ReactNode, ratio: string) => (
      <>
        Last capitulation: <strong className="num">{when}</strong> {level} <span className="muted">(realized loss up to {ratio} its average)</span>
      </>
    ),
    precedent: (when: string, ratio: string, sopr: string | null) => (
      <>
        Last one this large: <strong className="num">{when}</strong>{" "}
        <span className="muted">
          (realized loss up to {ratio} its average{sopr !== null && <>, minimum SOPR {sopr}</>})
        </span>
      </>
    ),
    noPrecedent: (since: string) => `No earlier intense capitulation reached this realized loss (since ${since}).`,
    reading: {
      none: () => "Recent buyers are not selling at a loss at capitulation levels.",
      capitulation_levels: (soprStrong: boolean): string =>
        soprStrong
          ? "Recent buyers are moving coins at heavy losses, at capitulation levels, but those sales do not show up in the spot market: neither volume nor market sells are high. It may partly be coins moved between wallets rather than a sale, so it does not reach intense capitulation."
          : "Recent buyers are selling at a loss at capitulation levels, though without the intensity of the big ones: SOPR is not below 0.97 (the average losses on what they sell are moderate).",
      intense_capitulation: () => "Recent buyers are selling at heavy losses, as in the big capitulations.",
    },
    questions: { stress: "How many are losing?", selling: "Selling at a loss?", panic: "Is there panic?", market: "Do the sales reach the market?", stockPanic: "Is there panic in stocks?" },
    metrics: {
      sthLoss: "Short-term supply in loss",
      mvrv: "Adjusted short-term MVRV",
      realizedLoss: "Short-term realized loss (times its 90-day average)",
      sopr: "Short-term SOPR (day)",
      spotVolume: "Binance spot volume (times its 30-day average)",
      spotSell: "Spot market sells",
      fearGreed: "Fear & Greed Index",
      vix: "VIX close",
    },
    vix: {
      threshold: (high: string, extreme: string) => `${high} or more (${extreme}, extreme)`,
      intro: (kind: "spike" | "sustained", extreme: boolean, tightening: boolean, close: string, day: string) =>
        `${kind === "spike" ? "Panic spike" : "Sustained panic"}${extreme ? " (extreme)" : ""} in stocks (VIX at ${close} at the close on ${day}), ${tightening ? "with the market pricing in Fed rate hikes" : "with no rate hikes priced in"}.`,
      precedents: "What BTC did in similar cases since 2011 (same kind of panic and same rate backdrop), from the first close above the threshold:",
      noPrecedents: "There are no similar cases since 2011 (same kind of panic and same rate backdrop).",
      episode: (when: string, peak: string, r90: string, r180: string, drop: string | null) =>
        `${when} (VIX up to ${peak}): ${r90} after 90 days and ${r180} after 180 days${drop ? `; before that it fell as much as ${drop}` : ""}.`,
      caveat: "Panic like this has often marked a medium-term bottom zone, not the day: the price can keep falling afterwards. These are few cases; it does not change the capitulation level.",
    },
    over: (v: string) => `over ${v}`,
    under: (v: string) => `under ${v}`,
    atLeast: (v: string) => `${v} or more`,
    soprThreshold: (v: string, intense: string) => `under ${v} (${intense} or less, intense)`,
    spotThreshold: (v: string) => `${v} or more (this or the other, intense)`,
    cols: { question: "Question", metric: "Metric", now: "Today", threshold: "Threshold" },
    met: "Meets the threshold",
    note: "Historical data, not a forecast or investment advice.",
  },
  momentum: {
    label: "Momentum",
    up: (tf: string, rsi: string) =>
      `Strong bullish momentum on ${tf} (RSI 14 at ${rsi}). With RSI at 80 or above, the rise continued 62% (1h), 69% (4h) and 77% (1 day) of the time; on the daily chart, price always made a higher high before losing the previous 2 weeks' low (73 cases since 2020). Informational: it does not count in the score.`,
    down: (tf: string, rsi: string) =>
      `Strong bearish momentum on ${tf} (RSI 14 at ${rsi}). With RSI at 20 or below, the decline continued slightly more than half the time: a weak signal, with few cases. Informational: it does not count in the score.`,
  },
  scoreInfo: {
    label: "the score",
    title: "Score",
    body: "A 1 to 100 index that estimates whether Bitcoin is cheap or expensive. It is the weighted average of the five categories below, stretched so the extremes are reachable; each metric is scored by its historical percentile.",
    disclaimer: "It is for information only, not investment advice.",
  },
  labels: ["Very cheap", "Cheap", "Neutral", "Expensive", "Very expensive"],

  priceInfo: {
    label: "the price",
    title: "Price",
    body: "Latest BTC/USDT price on Binance, taken from the close of the most recent candle. If Binance is unavailable, the daily Coin Metrics price is shown.",
    changeInfo: (dayStart: string): string =>
      `The percentage is the change since the previous candle's close in the selected timeframe: on 1 hour, since the start of the hour; on 1 day, since ${dayStart} (local time; 00:00 UTC, when the daily candle opens); on 1 month, month to date.`,
    change: (tf: string) => `Change in the current ${tf} candle`,
  },

  refresh: {
    updating: "Updating…",
    next: (countdown: string) => `Updates in ${countdown}`,
  },
  liveError: "No connection to Binance: using the daily technical data.",

  categories: {
    valoracion: {
      name: "On-chain valuation",
      what: "Compares the price with what the network is “worth” according to on-chain data: the average price paid by holders, miner revenue and the 200-day average.",
      read: "It is the backbone of the score and weighs more on long timeframes. High values mean the price is well above its reference value.",
    },
    ciclo: {
      name: "Cycle",
      what: "Places the current moment within the roughly 4-year cycle set by the halvings and relative to Bitcoin's long-term trend.",
      read: "Historically, tops have come 12 to 18 months after the halving and bottoms about 2–2.5 years after.",
    },
    liquidez: {
      name: "Liquidity",
      what: "Measures whether money is flowing into or out of the system: liquidity from the major central banks (Fed, ECB and Bank of Japan), in dollars, so it also captures dollar strength, and what the market expects from Fed rates (the 2-year yield).",
      read: "More liquidity or lower expected rates are a tailwind for Bitcoin and lower the score; less liquidity or higher expected rates raise it.",
    },
    sentimiento: {
      name: "Sentiment",
      what: "Measures investor fear or euphoria with the Fear & Greed Index, short-term holders' SOPR (daily on-chain data) and spot ETF flows, in every timeframe. They are daily data: on 1h and 4h they do not change within the day, so there they weigh as on 1 day.",
      read: "Extreme greed tends to coincide with tops and extreme fear with bottoms, so greed raises the score.",
    },
    tecnico: {
      name: "Technical",
      what: "Price indicators calculated live from the candles of the selected timeframe.",
      read: "It is the part that changes the most and weighs the most on short timeframes (1h, 4h). High values mean overbought.",
    },
  },
  weight: (w: string) => `weight ${w}%`,
  scoresNow: {
    category: (name: ReactNode, score: ReactNode) => (
      <>
        The {name} category currently stands at {score}.
      </>
    ),
    metric: (name: ReactNode, value: ReactNode, score: ReactNode, info: boolean) => (
      <>
        {name} currently stands at {value}, with a score of {score}.{info ? " It is informational: the index does not use it." : ""}
      </>
    ),
  },
  scoreColumns:
    "Each line shows the metric's current value and its score from 0 (cheap) to 100 (expensive), calculated as a percentile against the last 4 years (one halving cycle) unless stated otherwise. A green dot next to the score marks the very cheap zone (10 or below) and a red one, the very expensive zone (90 or above).",
  extreme: { cheap: "Very cheap zone", expensive: "Very expensive zone" },

  metrics: {
    mvrv: {
      name: "MVRV",
      what: "Market Value to Realized Value: market cap divided by realized cap, which values each bitcoin at the price it last moved.",
      read: "Above 3.5 it has marked cycle tops; below 1 the market trades below what holders paid (bottom zone).",
    },
    puell: {
      name: "Puell Multiple",
      what: "How far miners' daily revenue from newly issued bitcoins is above or below its 365-day average.",
      read: "High: miners earn a lot and tend to sell. Low: miner capitulation, historically a buying zone.",
    },
    mayer: {
      name: "Mayer Multiple (vs. 200D MA)",
      what: "Mayer Multiple: how far the price is above or below its 200-day moving average.",
      read: "More than +140% (price at 2.4 times its average) has coincided with bubbles; below the average (negative values), with cheap zones.",
    },
    halving_phase: {
      name: "Halving cycle phase",
      what: "Share of the cycle elapsed since the last halving (April 2024) until the next one, expected in April 2028. At each halving, every ~4 years, the issuance of new bitcoins is cut in half.",
      read: "Historically, tops have come around 33% into the cycle and bottoms around 60%. The score rises approaching the top zone and falls approaching the bottom zone.",
    },
    power_law: {
      name: "Power law deviation",
      what: "How far the price is above or below the long-term trend (power law) Bitcoin has followed since its creation. Measured on a log scale and shown as a percentage.",
      read: "Positive: above the trend (expensive). Negative: below it (cheap).",
    },
    wma200_ratio: {
      name: "Price vs. 200-week MA",
      what: "How far the price is above or below its 200-week moving average (about 4 years, a full cycle).",
      read: "That average has acted as a floor in every cycle: near 0% (price at the average) is a very cheap zone; far above it, euphoria.",
    },
    global_liquidity_roc: {
      name: "Global liquidity (13-week change)",
      what: "13-week change in major central bank liquidity in dollars: Fed net liquidity (balance sheet minus Treasury account and reverse repos) plus the ECB and Bank of Japan balance sheets.",
      read: "If it rises, liquidity flows into markets and lowers the score; if it falls, it raises it. It anticipates BTC returns considerably better than Fed liquidity alone.",
    },
    us2y_chg: {
      name: "US 2-year yield (13 wk)",
      what: "How much the 2-year Treasury yield has changed over 13 weeks, in percentage points: it reflects what the market expects from Fed rates.",
      read: "If it rises fast, the market is pricing in hikes and it raises the score; if it falls, it is pricing in cuts and lowers it.",
    },
    dxy_roc: {
      name: "Broad dollar index (13-week change)",
      what: "13-week change in the broad dollar index against major currencies.",
      read: "A strengthening dollar tightens global financial conditions and scores high. Informational: global liquidity already captures its effect (it is in dollars) and anticipates better on its own.",
    },
    curve_chg: {
      name: "10y−2y yield curve (13 wk)",
      what: "How much the gap between the US 10-year and 2-year Treasury yields has changed over 13 weeks, in percentage points.",
      read: "If the curve steepens (the gap widens, as usually happens when the market expects rate cuts), it scores low (cheap); if it flattens, high. Informational: the index does not use it.",
    },
    nfci: {
      name: "NFCI financial conditions",
      what: "Chicago Fed National Financial Conditions Index: over 100 credit, leverage and risk indicators (including repo and volatility), in standard deviations. 0 is the average since 1971; positive, tighter than average; negative, looser. Weekly.",
      read: "It reads contrarian: very tight conditions tend to coincide with bottoms and score low (cheap); very loose, high. Informative: the index does not use it.",
    },
    nfci_chg: {
      name: "NFCI financial conditions (13-week change)",
      what: "How much the NFCI has changed over 13 weeks: positive, financial conditions are tightening; negative, easing.",
      read: "Tightening is unfavourable for BTC and scores high (expensive); easing, low. Informative: the index does not use it.",
    },
    fear_greed: {
      name: "Fear & Greed Index",
      what: "Alternative.me's Crypto Fear & Greed Index: combines volatility, volume, social media, dominance and search trends. Ranges from 0 (extreme fear) to 100 (extreme greed).",
      read: "It is used directly as the score.",
    },
    sth_sopr: {
      name: "Short-term SOPR (7d)",
      what: "Spent Output Profit Ratio of short-term holders (coins younger than 150 days), 7-day average: selling price divided by purchase price of the coins that moved. +1% means they sold at a 1% profit on average. On-chain data from Bitview.",
      read: "Percentile versus the last 4 years. High: recent buyers are taking profits, typical of euphoric markets (adds). Low: they sell at a loss, the capitulation typical of bottoms (subtracts). The bands mark capitulation days (orange: levels; red: intense), with the capitulation card rule, which uses the 24-hour SOPR; the dashed line is 1.",
    },
    etf_flows: {
      name: "Spot ETF flows (20 sessions)",
      what: "Inflows minus outflows of US spot bitcoin ETFs over the last 20 sessions (about a month), in BTC. Data from The Commoner Bitcoin ETF Tracker (TFTC), since January 2024.",
      read: "Percentile versus its history. Strong inflows, typical of tops, add; outflows, typical of lows, subtract. With less than three years of data, it is still a lightly tested signal.",
    },
    open_interest: {
      name: "Open interest",
      what: "Bitcoins in open perpetual futures contracts on Binance: how much leverage there is in the market.",
      read: "Informational (does not count in the index). Its score is its percentile: on 1D, against the last year; on 1h and 4h, against the whole Coinalyze history (about 3 and 11 months). High: a lot of leverage has built up, which tends to end in sharp moves and liquidations (raises the score). Low: the market has deleveraged (lowers it).",
    },
    long_short: {
      name: "Accounts in long",
      what: "Of the Binance accounts with a BTC futures position, the share betting on a rise (long). 50% is the balance between longs and shorts.",
      read: "Informational (does not count in the index). Its score is its percentile: on 1D, against the last year; on 1h and 4h, against the whole Coinalyze history (about 3 and 11 months). Read as a contrarian signal: when almost everyone is betting on a rise, the market is crowded with buyers (raises the score); when shorts dominate, the opposite (lowers it).",
    },
    taker_ratio: {
      name: "Market buys",
      what: "Of the volume traded with market orders on Binance futures, the share that were buys (average of the last 3 candles). Shows who is in a hurry to get in or out. 50% is the balance.",
      read: "Informational (does not count in the index). Its score is its percentile: on 1D, against the last year; on 1h and 4h, against the whole Coinalyze history (about 3 and 11 months). Above 50%, aggressive buying dominates (raises the score); below 50%, selling does (lowers it).",
    },
    spot_buy_pct: {
      name: "Spot buys",
      what: "Of the BTC/USDT spot volume on Binance, the share that were market buys (last 3 candles). 50% is the balance between buys and sells.",
      read: "Above 50%, aggressive buying dominates the spot market. Useful to compare with futures: if spot buys while futures sell, someone is absorbing the leveraged selling. Informational: the index does not use it.",
    },
    sth_loss_pct: {
      name: "Short-term supply in loss",
      what: "The share of short-term holders' coins (moved less than 155 days ago) worth less than when they were bought. On-chain data from Bitview.",
      read: "Scored in reverse: many coins in loss is fear and scores low (cheap). Above 75%, recent buyers are under stress. Informational: the index does not use it.",
    },
    realized_loss_ratio: {
      name: "Realized loss",
      what: "What holders who sell below their purchase price lose each day, against its 90-day average: ×3 is three times the usual. On-chain data from Bitview.",
      read: "Scored in reverse: a large realized loss is fear and scores low (cheap). Spikes of 5 times the average or more tend to come with capitulations. The bands mark capitulation days (orange: levels; red: intense), with the capitulation card rule, which uses short-term holders' loss. Informational: the index does not use it.",
    },
    sth_mvrv_adj: {
      name: "Adjusted short-term MVRV",
      what: "The price against short-term holders' average cost, compared with its 90-day average: how much recent buyers gain or lose on average relative to normal.",
      read: "Scored by deviations over its last year: 25 and 75 are the −1σ and +1σ bands. Far below, recent buyers are losing more than usual. Informational: the index does not use it.",
    },
    rsi_14: {
      name: "RSI 14",
      what: "14-candle Relative Strength Index: compares the strength of recent gains with that of recent losses.",
      read: "Above 70, overbought; below 30, oversold. Scores 0 at RSI 30 or below and 100 at RSI 70 or above.",
    },
    bollinger: {
      name: "Bollinger %B (20, 2)",
      what: "Position of the price within the Bollinger Bands (20-candle average ± 2 standard deviations).",
      read: "100: at the upper band (stretched up). 0: at the lower band (stretched down).",
    },
    ma200_ratio: {
      name: "Price vs. 200 MA (percentile)",
      what: "How far the price is above or below its 200-candle average in the selected timeframe, compared with the last 1,000 candles.",
      read: "The score is the percentile: high means the price is further from its average than usual.",
    },
    ma48_ratio: {
      name: "Price vs. 48-month MA (percentile)",
      what: "How far the price is above or below its 48 monthly candle average (4 years, one halving cycle), compared with the whole monthly history since 2011. On the monthly timeframe this average replaces the 200-candle one, which would be 16 years.",
      read: "The score is the percentile: high means the price is further from its average than usual.",
    },
  },

  history: {
    title: "Daily score history vs. price",
    title4h: "4h score history vs. price",
    titleShort: "1D score",
    title4hShort: "4h score",
    score4h: "4h score",
    belowMvrvLow: "Below MVRV −1σ and long-term holder cost",
    floorZone: "Bottom zone",
    topZone: "Top zone",
    hot: "Top zone: very high score or a new high after it",
    loading4h: "Loading 4h candles…",
    info4h: "In “6 months”, 4-hour candles are shown with that timeframe's score, recomputed with what was known at each candle.",
    infoLabel: "the history",
    infoTitle: "History",
    info1: "Top: Bitcoin's price on a log scale; bottom: the daily score. The green and red bands mark the very cheap (≤20) and very expensive (≥80) zones.",
    info2: "Each day is calculated only with the data available up to that day, so the history shows what the score would have read at the time. The high and low of the visible range are marked. The price line's color is the zone of the score at each point, with the same ranges as the score card. It turns blue when price is below one of the two levels that have marked bottom zones: the long-term holder realized price (their average cost) or the MVRV −1σ band; dark blue when below both, as at the 2015, 2018 and 2022 cycle lows. A deeper red with the 7-day score average over 87, adjusted for volatility: as volatility falls from one cycle to the next and tops come with lower scores, 10 × ln(0.8 / volatility of the previous 4 years) points are added (about +5 today, −4 in 2013). Also when price later tops the high it set in this color, even if the score is no longer as high (at tops price usually makes another high with the same or a lower score), until the score drops below 30.",
    ranges: { "6m": "6M", "1y": "1Y", "4y": "4Y", all: "All" },
    rangeAria: "History range",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    toEnd: "Go to the end",
    price: "Price",
    chartAria: "Historical chart of Bitcoin's price and the score",
    resizePrice: "Price chart height",
    resizeScore: "Score chart height",
    resizeTitle: "Drag to change the height · double-click to reset",
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    max: "High",
    min: "Low",
    hint: (
      <>
        Drag the chart to pan · Ctrl + wheel, pinch or <kbd>+</kbd>/<kbd>−</kbd> to zoom · drag the bars{" "}
        <span aria-hidden="true">═</span> to change the height of each chart
      </>
    ) as ReactNode,
  },

  outlook: {
    title: "What the price did next",
    info: [
      "The table takes the days in the history with a daily score similar to today's (±7.5 points) and measures how much the price had changed after each period.",
      "Nearby days are very similar to each other, so they are grouped into episodes: sample days less than a month apart belong to the same episode. The real sample size is the number of episodes, not of days.",
      "Time in a zone is measured with the score's 30-day average, because the daily value is too noisy: in a few weeks it can cross several zones.",
      '"2Y" (2 years) shows only the most recent market and has very few episodes; "4Y" (one cycle) is closest to today\'s market but has few episodes; "8Y" (about two cycles) balances similarity and sample size; "Since 2011" has the most episodes but includes the extreme rallies of the early years.',
    ],
    infoNote:
      "The historical score uses a power law regression fitted on all the data, so past results look somewhat better than what the score would have shown at the time. It describes the past; it does not predict the future.",
    today: (score: ReactNode, label: string, zone: string, days: number, share: ReactNode) => (
      <>
        The daily score is at {score} ({label}, zone {zone}). Over the last {days} days it has been in that zone {share} of the
        time.
      </>
    ),
    smooth: (days: number, value: ReactNode, label: string, streak: ReactNode, streakDays: number, zone: string, since: string) => (
      <>
        Its {days}-day average is at {value} ({label}) and has been in the {zone} zone for {streak}{" "}
        {streakDays === 1 ? "day" : "consecutive days"}, since {since}.
      </>
    ),
    past: (count: number, longer: number, median: string) =>
      ` Of ${count} previous ${count === 1 ? "streak" : "streaks"} in that zone, ${
        longer === 0 ? "none lasted longer" : `${longer} lasted longer`
      } (median ${median} days).`,
    sample: (lo: string, hi: string) => `Days with a daily score between ${lo} and ${hi}: what the price did next.`,
    horizons: { 30: "1 month", 90: "3 months", 180: "6 months", 365: "1 year" },
    cols: { horizon: "Period", median: "Median", rose: "Rose", range: "Worst / best", sample: "Sample" },
    notEnough: "Not enough data",
    days: (n: number) => `${n} days`,
    episodes: (n: number) => `${n} ${n === 1 ? "episode" : "episodes"}`,
    vol: (value: ReactNode, pct: ReactNode) => (
      <>
        30-day volatility: {value} annualized, percentile {pct} of the last 4 years.
      </>
    ),
    volLow: " Volatility this low tends to precede a strong move, but says nothing about its direction.",
    volHigh: " Volatility this high tends to come with sharp drops or vertical rallies.",
    note: "Historical data, not a prediction or investment advice.",
  },

  moves: {
    title: "Drops from highs and rallies from lows",
    info: [
      "Counts the days since the last drop and the last rally of each size, using daily closes plus the current price as the latest point, and compares them with what is typical in the selected period: how many days it had usually been on any given day (the median).",
      "A 10% drop is counted when the close falls 10% below the high reached since the previous drop of that size; from there, it is measured again. Rallies work the same way from the low. Since Bitcoin trades 24h, each daily candle opens at the previous close, so this is equivalent to measuring from open to close.",
      "So each row measures separate moves, not the drop from the all-time high: a large drop already counted does not count again until there is another of the same size from a later high. For example, on 3 Dec 2026 price was 57% below the October 2025 high: the 55% drop counted that day for the first time, but the 50% one showed 181 days, because it had already been counted in June and since then was measured from the $86,521 high of 4 Oct (−38%). Rallies work the same way from the low: a rally already counted does not count again until there is another of the same size from a later low. Hovering each row shows where it measures from and which close would count the next one.",
      "The average time between two moves is not used because these moves come in bursts (several 5% drops in the same sell-off), which makes that average misleadingly short.",
      "The bar shows the share of days in the period that had gone less time without that move than today; the middle mark is the typical value. In orange, those beyond 90% of days.",
      "Sizes go in steps of 5 up to the largest drop of the selected period (over 4 years, for example, up to 50% if the largest was 53%); rallies use the same ones, because from the low of a long period they reach hundreds of %. With fewer than 3 cases in the period there is no typical value (—) and no highlight: they could only be compared with the days after the first one.",
    ],
    infoNote:
      "Going longer than average without a move does not mean it is about to happen: these moves do not follow a schedule, and quiet phases tend to last.",
    drops: "Drops from highs",
    rallies: "Rallies from lows",
    now: (drop: ReactNode, high: ReactNode, highDate: string, rise: ReactNode, low: ReactNode, lowDate: string, lowOfPeriod: boolean) => (
      <>
        Now: {drop} from {high} ({highDate}), the high of the period, and {rise} from {low} ({lowDate}), the low{" "}
        {lowOfPeriod ? "of the period" : "since that high"}.
      </>
    ),
    next: (down: boolean, ref: string, refDate: string, next: string, fromCase: boolean, size: string): string =>
      `${
        fromCase
          ? `Measures from ${ref}, the close of ${refDate} when the last ${size} ${down ? "drop" : "rally"} was counted (no ${down ? "higher" : "lower"} close since)`
          : `Measures from the ${down ? "high" : "low"} of ${ref} (${refDate})`
      }: the next one would count with a close ${down ? "≤" : "≥"} ${next}`,
    cols: { size: "Size", since: "Days since", typical: "Typical" },
    days: (n: number) => (n === 0 ? "Today" : `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`),
    count: (n: number) => `${n} ${n === 1 ? "time" : "times"} in the period`,
    none: "None in the period",
    percentile: (p: number) => `Longer without happening than on ${p}% of days in the period`,
    overDrops: (list: string) => `Drops of ${list} have gone longer without happening than on 90% of days in the period.`,
    overRallies: (list: string) => `Rallies of ${list} have gone longer without happening than on 90% of days in the period.`,
    allNormal: "No drop or rally has gone an unusually long time without happening.",
    note: "Historical data, not a prediction or investment advice.",
  },

  calendar: {
    title: "This week's economic calendar",
    info: [
      "This week's economic data and central bank decisions most likely to move markets and the BTC price: high- and medium-impact US releases (plus ADP employment), the euro area flash CPI and the rate decisions of the ECB, the Bank of Japan, the Bank of England and China.",
      "Times are in your time zone. Forecast is what the market expects; previous, the last published figure. The price moves most when the data misses the forecast. The actual figure for US events comes from FRED as soon as it publishes it, usually the same day.",
    ],
    forecast: "Fcst.",
    previous: "Prev.",
    actual: "Actual",
    countries: { USD: "US", EUR: "Eurozone", JPY: "Japan", GBP: "UK", CNY: "China" },
    note: "Sources: Forex Factory and FRED.",
  },

  feed: { title: "News and calendar", tabs: { news: "Latest news", calendar: "This week's calendar" } },
  news: {
    title: "Latest market news",
    info: [
      "Recent headlines from Cointelegraph, CoinDesk, Investing.com, MarketWatch, BBC and the Federal Reserve. Every 15 minutes during market hours (hourly otherwise), an AI model rates them by their likely short-term impact on the BTC price and drops duplicates.",
      "It shows the 10 with the most impact over the last 48 hours, giving priority to the most recent. Each headline links to the original story; the automatic selection may contain errors. The colour dot shows the estimated impact:",
    ],
    levels: { high: "High impact", mid: "Medium impact", low: "Moderate impact" },
    categories: {
      geopolitica: "Geopolitics",
      macro: "Macro",
      crisis: "Crisis",
      mercados: "Markets",
      flujos: "Flows",
      cripto: "Crypto",
    },
    // Los titulares se muestran en inglés: solo cuenta la selección
    note: (selection: string[], _translation: string[]) => (selection.length ? `Selected by ${list(selection)}.` : "Selected by AI."),
  },

  donate: {
    title: "Support the project",
    infoLabel: "donations",
    infoTitle: "Donations",
    info1: "Is BTC Cheap? is free and ad-free. Donations are voluntary and help cover the domain and development time; they do not unlock anything extra.",
    info2: "Wallet addresses are public: any payment to them is recorded on the blockchain.",
    coffee: "If you find it useful, you can buy me a coffee ☕",
    paypal: "Donate with PayPal",
    networkAria: "Network",
    qrAria: "QR code of the address",
    copy: "Copy",
    copied: "Copied!",
    openWallet: "Open in wallet",
    hints: {
      btc: "Bitcoin network (on-chain). Only send BTC to this address.",
      ln: "Lightning Network: instant, almost fee-free payments, ideal for small amounts.",
    },
  },

  footer: {
    dataAsOf: (asOf: string, updated: string) =>
      `On-chain, cycle and liquidity data as of ${asOf} (recalculated once a day; last run ${updated}).`,
    missing: (list: string) => ` Sources unavailable today: ${list}.`,
    sources: "Sources:",
    attribution: { "https://www.binance.com/": "Binance (live price and derivatives)" },
    disclaimer: "This indicator is for information only and is not financial advice.",
    credit: "Built by",
    legalAria: "Legal information",
  },
};
