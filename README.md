# Is BTC Cheap?

https://isbtccheap.com

Índice de 1 a 100 que estima si Bitcoin está **barato (1)** o **caro (100)** combinando cinco categorías:
valoración on-chain, ciclo, liquidez, sentimiento y análisis técnico. Se puede consultar en cinco temporalidades:
1 h, 4 h, 1 día, 1 semana y 1 mes.

Coste de funcionamiento: solo el dominio (~10 $/año); el hosting y el certificado HTTPS son gratis.

## Cómo funciona

```
┌──────────────── Diario (GitHub Actions, gratis) ────────────────┐
│ pipeline/build.py                                                │
│  Coin Metrics · Alternative.me · FRED · Bitview ·                │
│  TFTC (flujos de ETF)                                            │
│  → métricas → percentiles → web/public/data/latest.json          │
│                             web/public/data/history.json         │
└──────────────────────────────────────────────────────────────────┘
                 │ commit → despliegue automático
┌──────────────── En el navegador (en vivo) ──────────────────────┐
│ Velas de Binance de la temporalidad elegida → categoría técnica  │
│ Pesos por temporalidad → score final 1-100                       │
└──────────────────────────────────────────────────────────────────┘
```

- Las métricas lentas (on-chain, ciclo y liquidez) solo cambian una vez al día. Las calcula el pipeline y la web
  las lee de un JSON estático, así que las visitas nunca consumen las cuotas de las APIs.
- Las métricas rápidas (RSI, Bollinger %B y precio / MA200) las calcula el navegador con la API pública de Binance,
  que no necesita clave. El sentimiento es el diario en todas las temporalidades: los derivados de Binance (open
  interest y ratios long/short y compra/venta), que lo formaban en 1 h y 4 h hasta el 11 nov 2026, solo se muestran
  como informativos en la página de sentimiento mientras `news/collect_derivatives.py` reúne histórico para un backtest.
- En temporalidades cortas pesa más el técnico y el sentimiento; en las largas, la valoración y el ciclo.
  Los pesos están en `pipeline/config.py` → `TIMEFRAME_WEIGHTS`.

### Normalización

Cada métrica se convierte a 0-100 con su **percentil histórico en una ventana móvil de 4 años** (un ciclo de
halving): cada día se compara solo con su pasado, para que el backtest no mire al futuro. Con una ventana
expansiva los techos de 2021 y 2025 no pasaban de ~70 porque se comparaban con las burbujas de 2013 y 2017.
Las métricas en las que un valor alto es favorable, como la liquidez creciente, se invierten (`invert: True`).
Si falta una métrica o una categoría, sus pesos se reparten entre las demás.

La media ponderada de señales poco correlacionadas tiende a 50, así que el resultado se estira con
`50 + 50·tanh(k·(x−50)/50)/tanh(k)` (`SCORE_STRETCH` en `pipeline/config.py`). Con la configuración actual los
suelos de 2015, 2018, 2020 y 2022 quedan en ~8 y los techos de 2013-2025 entre ~78 y ~97.

## Puesta en marcha local

### En WSL con el proyecto en un disco de Windows (configuración actual)

Leer muchos ficheros a través de `/mnt/...` es muy lento. Por eso `web/node_modules` y `.venv` son enlaces
simbólicos a `~/isbtccheap_deps`, en el disco de Linux. El script los crea y los rellena:

```bash
bash scripts/setup-wsl.sh          # solo la primera vez o si se borran las dependencias
.venv/bin/python pipeline/build.py # datos
cd web && npm run dev              # http://localhost:5173
```

Para **instalar o quitar paquetes** usa `bash scripts/npm.sh install <paquete>` (o `uninstall`) en lugar de
`npm install`: npm no admite que `node_modules` sea un enlace y lo reinstalaría en `/mnt`, que es lento.
`npm run …` funciona con normalidad.

Abre el proyecto en VS Code **desde WSL** (`code .` en la terminal de Linux). VS Code en modo Windows no
puede seguir los enlaces simbólicos y marcaría errores falsos de dependencias.

### En Windows (PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r pipeline\requirements.txt
.\.venv\Scripts\python pipeline\build.py
cd web; npm install; npm run dev
```

## Despliegue gratuito

1. Sube el proyecto a un repositorio de GitHub. Si es público, los minutos de Actions son ilimitados.
2. **Settings → Actions → General → Workflow permissions**: activa "Read and write" para que el workflow pueda
   hacer commit de los datos.
3. (Opcional) Crea una clave gratuita en https://fred.stlouisfed.org/docs/api/api_key.html y guárdala como
   secret `FRED_API_KEY`. Sin ella se usa el CSV público, que a veces es menos fiable.
4. Conecta el repositorio a **Cloudflare Pages** (o Vercel o Netlify):
   - Directorio raíz: `web`
   - Comando de build: `npm run build`
   - Directorio de salida: `dist`
   Cada commit diario del workflow redespliega la web automáticamente.
5. En Cloudflare Pages → **Custom domains**, añade `isbtccheap.com` y `www.isbtccheap.com` (redirige `www` al
   dominio raíz). Si el dominio está en Cloudflare Registrar, el DNS y el certificado HTTPS se configuran solos.

## Noticias y agenda económica (droplet)

Las tarjetas de noticias y agenda leen `/news/news.json` y `/news/calendar.json`, y la página de análisis,
`/news/analysis.json`. Los generan tres scripts de `news/`
(solo librería estándar de Python 3.10+). nginx los sirve desde `news/out`, montado como volumen en `docker-compose.yml`.
Sin esos ficheros las tarjetas no se muestran.

Los tres llaman a los modelos a través de `news/llm.py`, con una lista por orden de preferencia: si uno falla, se satura,
agota el tiempo o su respuesta no supera la comprobación del script, se prueba el siguiente (los que no tienen clave se
saltan). Si agota los tokens razonando sin terminar, antes se reintenta una vez con el mismo modelo: ese bucle es
aleatorio y el segundo intento suele terminar. El principal es GLM-5.3 Flash, de la inferencia serverless de DigitalOcean (los de Anthropic y OpenAI exigen su
nivel 3):

| Script | Orden (variable para cambiarlo) |
|---|---|
| Noticias y agenda | GLM-5.3 Flash → gpt-oss-120b → qwen3.8-27b → gpt-oss-20b (los tres en Groq) → Gemini 3.5 Flash → Gemini Flash Latest (`NEWS_MODELS`) |
| Duplicados de noticias | Gemini 3.5 Flash → GLM-5.3 Flash → gpt-oss-120b (Groq) → Gemini Flash Latest (`DEDUPE_MODELS`); GLM se pasaba razonando hasta el límite de tokens |
| Análisis | GLM-5.3 Flash → GLM-5.3 Flash con esfuerzo `high` (razona unas 6 veces menos: 30 s en vez de 3-4 min, con textos algo menos precisos) → Gemini 3.5 Flash → Gemini Flash Latest (`ANALYSIS_MODELS`); si fallan todos, se mantiene el anterior |
| Textos del análisis | GLM-5.3 Flash con esfuerzo `high` → GLM-5.3 Flash con esfuerzo `medium` → Gemini 3.5 Flash → Gemini Flash Latest (`ANALYSIS_TEXT_MODELS`): redactar el análisis ya decidido apenas necesita razonar, y con su esfuerzo por defecto GLM agotaba los tokens |

Los modelos de Groq no están en el análisis: sus datos superan los 8.000 tokens por minuto de su nivel gratuito. Qwen 3.5
salió de la cadena al dejar de estar disponible en DigitalOcean, y gpt-oss-120b, por leer mal la estructura del mercado.

- `build_news.py`: titulares de 7 feeds RSS (cripto, macro, bolsa, geopolítica y la Fed) → clasificación e impacto, duplicados (solo cuando entra un titular que puede publicarse) y traducción de los 10 publicados.
- `build_calendar.py`: calendario semanal de Forex Factory → eventos de impacto alto y medio de EE. UU., el ADP, el IPC
  preliminar de la zona euro y decisiones de tipos.
- `build_analysis.py`: análisis de BTC hecho por IA (de 1 a 3 soportes y resistencias, sesgo, lo más probable hasta el
  próximo análisis y un escenario alternativo en el mismo plazo), sin niveles ni conclusiones nuestras. Se publica los
  lunes, miércoles y viernes; el plazo del escenario (48 o 72 h) lo pone el calendario, no el modelo. El modelo recibe datos
  de mercado en bruto (velas semanales, diarias, de 4 h y de 1 h, derivados, Fear & Greed y flujos de los ETF; reducir
  las velas y resumir los derivados no bajó el razonamiento y cambió el escenario de las próximas horas),
  indicadores calculados con las velas de cada temporalidad (RSI, Bollinger, distancia a las medias de 50 y 200, máximos
  y mínimos y ATR: le cuesta hacer esa aritmética de cabeza y ajusta los objetivos a la volatilidad), el máximo y el
  mínimo de los últimos 12 meses, la estructura de mercado en semanal y diario (pivotes con su RSI, máximos y mínimos
  crecientes o decrecientes, última ruptura, divergencias del RSI y, solo en diario, Fibonacci en escala logarítmica,
  retrocesos y extensiones, de dos tramos: el principal, desde el último mínimo que ningún cierre ha perdido hasta el máximo posterior
  o al revés en bajada, el mayor de los dos, y su corrección, provisional mientras no se confirme su extremo y, entonces, sin extensiones) y los
  imbalances (fair value gaps) sin rellenar en semanal, diario y 4 h, la liquidez pendiente en diario y 4 h (máximos y
  mínimos que el precio no ha vuelto a superar, agrupando los iguales; se guarda también en `analysis.json` para dibujarla
  en su gráfico, con un selector 4h / 1D), las zonas candidatas (`zone_candidates`): las zonas de reacción en diario y 4 h
  (todos los pivotes cercanos agrupados, con cuántas veces ha girado ahí el precio y cuántas la han atravesado los
  cierres sin girar, en total y desde la última reacción, que le restan fuerza), con cada diaria entera o, si caen dentro
  zonas de 4 h sólidas (3 reacciones o más, o como mucho un cruce desde la última), esas en su lugar, como mucho 4 de
  cada lado, partidas en el precio si lo contienen y con los niveles que caen
  dentro (`confluences`: Fibonacci, pivotes, liquidez e imbalances). El script hace lo mecánico y el modelo solo elige
  por su id hasta 3 de cada lado y les da su fuerza: no puede construir zonas propias ni cambiar sus bordes. La
  validación descarta las desconocidas, las del lado equivocado y las que se solapan con otra elegida, recorta lo que
  quede al otro lado del precio si se ha movido desde los datos y guarda en `fibonacci` los niveles de
  los que sale algún objetivo o invalidación, que el gráfico dibuja como líneas naranjas), la pérdida no realizada y la realizada de los holders de corto plazo frente a su media de 90 días, con su
  percentil de 4 años, y su SOPR diario (bitview.space: el estrés y si se convierte en ventas con pérdidas, una capitulación) y el contexto de ciclo (máximo histórico, techos y
  suelos de los ciclos anteriores con el mismo criterio que la web, y el mínimo del ciclo actual). Todo calculado, como
  referencias, no como conclusiones; el modelo resume la tendencia de fondo en el campo `trend`. Además, la hora y si
  la bolsa de EE. UU. está
  abierta y, como contexto, los titulares de impacto medio y alto (5 o más) de las últimas 48 h del `news.json` y la agenda
  económica de la semana del `calendar.json`, y las probabilidades de cada
  resultado de las dos próximas reuniones de la Fed según Kalshi (API pública sin clave), ahora, hace 24 h y hace 7 días.
  Kalshi está bloqueado desde España: en local, el análisis sale sin ese dato. Una respuesta que no se sostiene (precio que no cuadra, zonas al lado
  equivocado, escenarios incoherentes) cuenta como fallo y pasa al siguiente modelo. El análisis se hace en dos
  llamadas: la primera, con todos los datos, decide zonas, sesgo y escenarios y resume sus claves (`notes`, que solo se
  guardan en el registro); tras validarla, la segunda redacta los textos en español e inglés con ese análisis y los
  datos citables (sin las velas), así que los textos nunca contradicen lo que se publica y cada llamada razona solo su
  parte (`text_model` dice qué modelo los redactó). Los textos dicen qué nivel es cada precio que citan y por qué importa, y cada objetivo e invalidación lleva su base (`target_basis`: zona de reacción,
  liquidez, imbalance, pivote, Fibonacci o ATR, y temporalidad); el script comprueba que haya un nivel así a menos de
  0,3 ATR diarios y, si no, lo avisa en el log con el nivel más cercano (solo lo registra, no descarta). Cada análisis se guarda también en
  `news/state/analysis_log.jsonl`, para medir después cuánto acierta. Tras publicar, el mismo análisis se repite en
  sombra con los mismos datos, sin textos ni publicación: solo se guarda en `news/state/analysis_shadow_log.jsonl`
  para comparar su acierto. Desde el 18 dic 2026 lo publicado es la v5 (antes, en sombra): puede elegir un lateral con su
  rango (acierta si ningún cierre de 1 h sale de él), recibe su análisis anterior (y si cambia de dirección con el
  precio casi igual dice qué ha cambiado), los niveles de valoración de ciclo y el contexto del plazo (`window_context`:
  fin de semana y festivos, Fed e IPC, vencimiento mensual de la bolsa), con criterios concretos para el lateral. La
  sombra es el control: lo publicado hasta entonces, con el mismo modelo (`ANALYSIS_SHADOW_MODELS`, por defecto
  `glm-5.3-flash`). Si falla, no afecta a lo publicado; vacío, no se hace.
- `eval_analysis.py`: mide el acierto de los análisis del registro con las velas de 1 h de Binance (objetivo antes que
  invalidación en su plazo), frente al que tendría un precio que se moviera al azar con esos objetivos e invalidaciones,
  por modelo, por semana y por la base del objetivo, si los objetivos guardan proporción con lo que se mueve el precio
  y cuántas veces cambia de dirección sin motivo. También cómo se comportan los soportes y resistencias (si se alcanzan,
  aguantan o se rompen) por su fuerza, su posición (S1/R1…), su ancho y su tipo, frente al azar (la misma zona en otros
  momentos de los 30 días antes y después). Con `--shadow`, por variante de la sombra: el acierto, las direcciones, los
  laterales frente a su azar, los cambios de dirección de cada uno y sus motivos. No llama a ningún modelo: `news/run.sh eval_analysis.py` en el droplet,
  o en local tras copiar el registro (`--since AAAA-MM-DD` para evaluar desde un cambio). Con `--shadow`, compara el
  publicado con la sombra de la misma ejecución: el acierto de cada uno y en cuántas coinciden las direcciones.
- `check_analysis.py`: cada 15 minutos comprueba con las velas de 1 h si el precio ha tocado el objetivo o la
  invalidación del análisis publicado y, si es así, lo adelanta (`build_analysis.py --trigger`): como mucho uno entre dos
  programados, no antes de 6 h desde el publicado ni con menos de 12 h hasta el siguiente. También revisa antes la
  tendencia de fondo semanal si un cierre diario supera uno de sus niveles de revisión o alcanza su objetivo
  (`build_analysis.py --review-trend`, un intento por cierre). No llama a ningún modelo; solo lo hace el análisis, si toca.
- `collect_usdt_dominance.py`: guarda cada día la dominancia de USDT (USDT.D) y de BTC de CoinGecko (`/global`,
  gratis; coincide con `CRYPTOCAP:USDT.D` de TradingView) en `news/state/usdt_dominance.csv`: su histórico es de pago,
  así que se va formando desde el 14 dic 2026. El anterior, diario y aproximado (leído de capturas de TradingView, desde 2017),
  en `news/data/usdt_dominance_approx.csv`. Publica los dos juntos en `/news/usdt_dominance.json` (la gráfica de BTC
  frente a la dominancia de USDT de la página de liquidez). No llama a ningún modelo; a las 00:05 UTC.
- `collect_hyperliquid.py`: cada hora guarda las posiciones en BTC de las wallets más rentables de Hyperliquid (exchange
  descentralizado de perpetuos: sus posiciones son públicas por dirección; API gratuita y sin clave), para un backtest
  futuro de si se adelantan a los grandes movimientos. Una vez al día, la lista de wallets (las 100 con más beneficio en
  el mes y desde siempre, con 100.000 $ o más de cuenta) de su clasificación pública, guardada día a día para elegirlas
  sin mirar al futuro. En `news/state/hyperliquid/`: la lista de cada día, las posiciones por hora (comprimidas por día)
  y un resumen por hora (largos, cortos y neto). Unos 10-15 MB al año; leer la clasificación usa unos 300 MB de memoria
  una vez al día. No llama a ningún modelo.
- `backfill_hyperliquid.py`: reconstruye el historial de posiciones en BTC de las wallets de `collect_hyperliquid.py`
  con sus operaciones pasadas (la API da unas 10.000 recientes por wallet: días para las muy activas, meses o años para
  las demás; la cobertura de cada una, en `coverage.json`). Cada operación trae la posición de antes, así que se conoce la
  de después. Para lanzar una vez (en local o en el droplet), en `news/state/hyperliquid/backfill/`; se puede relanzar.
- `build_history.py`: el histórico de los análisis para la web (`/news/analysis_history.json`): cada análisis diario y
  semanal de los registros (`analysis_log.jsonl` y `trend_log.jsonl`) con el resultado de sus escenarios, juzgados como
  en `eval_analysis.py` (el semanal: su objetivo en 28 días antes de un cierre diario más allá del nivel de revisión del
  otro lado), su azar y un resumen de aciertos. No cuenta los sustituidos por otro en menos de una hora (pruebas y
  repeticiones a mano). Los análisis guardan su titular y resumen publicados en el registro
  desde el 13 dic 2026; los anteriores salen sin texto. No llama a ningún modelo; cada hora.
- `backtest_zones.py`: backtest de las zonas de soporte y resistencia sin el modelo. Cada día desde 2023 calcula las
  candidatas con las velas hasta entonces y mide si aguantan frente a su azar (la misma zona en otros momentos), en
  variantes de ancho, filtros y fuentes de nivel. Solo librería estándar; las velas se guardan en
  `news/state/zones_cache/`. En local: `python3 news/backtest_zones.py` (unos 2 minutos).
- `backtest_cascades.py`: cascadas de liquidaciones de largos (velas de 4 h que caen un 3 % o más con liquidaciones de
  largos de 3 veces su media) y estrujones de cortos: qué había al abrir la vela (cuentas en largo, interés abierto,
  financiación, volatilidad, distancia al mínimo de 7 días, compras a mercado, prima de Coinbase, hora y fin de semana)
  y qué combinaciones avisan, con su cobertura y su precisión. Coinalyze solo guarda unos 8 meses en 4 h.
  `news/run.sh backtest_cascades.py` (usa `COINALYZE_API_KEY`).
- `backtest_cascades_daily.py`: el aviso de riesgo de cascada de la web con más histórico, en velas diarias (cuentas en
  largo desde 2020 y liquidaciones desde 2021): qué parte de los días con aviso trae una cascada, cuántas avisa y qué
  pasa en los 7 días siguientes, con el precio sobre y bajo su media de 200 días. Sus cifras son las del texto del aviso.
  `news/run.sh backtest_cascades_daily.py` (usa `COINALYZE_API_KEY`).
- `backtest_capitulation_hourly.py`: la regla de capitulación con ventanas de 24 h cada hora frente a días naturales,
  desde 2018 (datos horarios de Bitview y contado de Binance). Para la intensa y los niveles, exigiendo 1, 3, 6 o 12 horas
  seguidas: los episodios que comparte con la regla diaria y cuántas horas antes avisa, los nuevos y qué hizo BTC después.
  De él sale la regla actual (diciembre de 2026): la intensa en cuanto se cumple; los niveles, tras 6 horas seguidas.
  Solo librería estándar, sin claves: `python3 news/backtest_capitulation_hourly.py` (unos minutos, sobre todo por las
  velas de 1 h de Binance).
- `collect_derivatives.py`: va guardando en `news/state/derivatives_{1h,4h}.csv` el open interest, las cuentas en largo y
  las compras a mercado de Binance con el precio de cada vela. Binance solo guarda 30 días (500 puntos en 1 h), así que
  sin este histórico propio no se puede comprobar con un backtest si el sentimiento de 1 h y 4 h anticipa el precio: con
  20 días (11 nov 2026) reaccionaba al precio y, si acaso, iba a favor de él, al revés de como lo puntúa el índice. Cada
  ejecución añade solo las velas que faltan; no llama a ningún modelo.
- `build_liquidations.py`: genera `news/out/liquidations.json` (`/news/liquidations.json`) con las liquidaciones de
  largos y cortos de los perpetuos de BTC (Binance, Bybit, OKX, Huobi y Bitfinex) en velas diarias desde 2022 y de 4 h
  (unos 8 meses), con el precio, para la tarjeta informativa de la página de sentimiento. Datos de Coinalyze con la clave
  gratuita `COINALYZE_API_KEY` de `news/.env`; no llama a ningún modelo. Sin el fichero, la tarjeta no se muestra.
  En la misma ejecución escribe `news/out/derivatives.json` (`/news/derivatives.json`): las cuentas en largo, el interés
  abierto y las compras a mercado del perpetuo BTCUSDT de Binance, en diario desde 2020 y en 4 h y 1 h con lo que guarda
  Coinalyze (unos 11 y 3 meses). Binance solo da 30 días de estas estadísticas; la página de sentimiento añade sus
  últimos puntos en vivo. Son informativas: el índice no las usa. Sin el fichero, la página usa solo los 30 días de
  Binance.

- `build_snapshot.py`: escribe en `news/out/snapshot/` el dato del día para los buscadores (score diario, precio,
  categorías y último análisis en la portada; titular, resumen, sesgo y zonas en la de análisis) y la meta description
  de esas dos páginas, en español e inglés. nginx los inserta con SSI en el HTML (`web/nginx.conf`, directivas puestas
  por `web/vite.config.ts`): sin JavaScript, Google solo veía el texto fijo. Sin los ficheros, queda el texto fijo. Solo
  librería estándar; no llama a ningún modelo.

En el droplet, una vez:

```bash
cd ~/isbtccheap && git pull && docker compose up -d --build
cp news/.env.example news/.env && chmod 600 news/.env   # y pon las claves: DO_MODEL_ACCESS_KEY, GROQ_API_KEY, GEMINI_API_KEY
news/run.sh build_news.py && news/run.sh build_calendar.py && news/run.sh build_analysis.py   # primera ejecución
crontab -e
```

```cron
# Horas en UTC (la zona del droplet: compruébalo con `date`); en invierno, todo lo de Europa y EE. UU. va una hora más
# tarde que en verano. Noticias cada 15 min (minutos 5, 20, 35 y 50) de lunes a viernes de 06:00 a 21:59 UTC, que cubre
# en las dos estaciones (verano/invierno): datos de Alemania (06:00/07:00), bolsas europeas (07:00-15:30/08:00-16:30),
# BCE (12:15-13:30/13:15-14:30), datos de EE. UU. (12:30-14:00/13:30-15:00), Wall Street (13:30-20:00/14:30-21:00),
# Fed (18:00-19:30/19:00-20:30) y los resultados empresariales tras el cierre. El resto del tiempo y los fines de semana,
# cada hora
5,20,35,50 6-21 * * 1-5 /root/isbtccheap/news/run.sh build_news.py >> /var/log/isbtccheap-news.log 2>&1
5 0-5,22,23 * * 1-5     /root/isbtccheap/news/run.sh build_news.py >> /var/log/isbtccheap-news.log 2>&1
5 * * * 0,6             /root/isbtccheap/news/run.sh build_news.py >> /var/log/isbtccheap-news.log 2>&1
# Agenda: cada 30 min (minutos 2 y 32) cuando salen los datos de EE. UU. (12:00-15:59 UTC: 8:30 y 10:00 en Nueva York
# con horario de verano o de invierno) y la Fed (18:00-20:59 UTC); cada hora en el resto del horario europeo, de lunes a
# viernes. Fines de semana no hay datos: solo el domingo a las 08:02 UTC, cuando Forex Factory ya publica la nueva semana
2 6-11,16,17 * * 1-5    /root/isbtccheap/news/run.sh build_calendar.py >> /var/log/isbtccheap-news.log 2>&1
2,32 12-15,18-20 * * 1-5 /root/isbtccheap/news/run.sh build_calendar.py >> /var/log/isbtccheap-news.log 2>&1
2 8 * * 0               /root/isbtccheap/news/run.sh build_calendar.py >> /var/log/isbtccheap-news.log 2>&1
# Análisis (hora de Madrid): lunes, miércoles y viernes a las 12:00 (desde el 13 dic 2026; antes, a diario). Su escenario
# cubre hasta el siguiente (build_analysis.py SCHEDULE_DAYS: si se cambian los días aquí, también allí).
# Se lanza a las dos horas UTC posibles (invierno y verano) y solo sigue si en Madrid es la hora buscada: así no hay que
# tocarlo con el cambio de hora. En crontab, % se escribe \%
0 10,11 * * 1,3,5       [ "$(TZ=Europe/Madrid date +\%H)" = 12 ] && /root/isbtccheap/news/run.sh build_analysis.py >> /var/log/isbtccheap-news.log 2>&1
# Si el precio toca el objetivo o la invalidación antes, se adelanta uno (como mucho uno entre dos programados)
*/15 * * * *            /root/isbtccheap/news/run.sh check_analysis.py >> /var/log/isbtccheap-news.log 2>&1
# Tendencia de fondo (trend.json): los lunes a las 08:00 de Madrid, con la vela semanal ya cerrada (00:00 UTC). Los
# análisis la usan como contexto; si un cierre diario supera uno de sus niveles, check_analysis.py la revisa antes
0 6,7 * * 1             [ "$(TZ=Europe/Madrid date +\%H)" = 08 ] && /root/isbtccheap/news/run.sh build_analysis.py --weekly >> /var/log/isbtccheap-news.log 2>&1
# Histórico de derivados de Binance (solo guarda 30 días): cada 6 h, con margen de sobra
40 */6 * * *            /root/isbtccheap/news/run.sh collect_derivatives.py >> /var/log/isbtccheap-news.log 2>&1
# Liquidaciones de futuros (Coinalyze): cada hora, con la vela de 4 h y la diaria en curso
50 * * * *              /root/isbtccheap/news/run.sh build_liquidations.py >> /var/log/isbtccheap-news.log 2>&1
# Dominancia de USDT y de BTC (CoinGecko): cada día, recién cerrada la vela diaria
5 0 * * *               /root/isbtccheap/news/run.sh collect_usdt_dominance.py >> /var/log/isbtccheap-news.log 2>&1
# Posiciones en BTC de las wallets más rentables de Hyperliquid: cada hora
35 * * * *              /root/isbtccheap/news/run.sh collect_hyperliquid.py >> /var/log/isbtccheap-news.log 2>&1
# Histórico de los análisis con sus resultados: cada hora, a los 25 min (tras el análisis y con la vela de 1 h cerrada)
25 * * * *              /root/isbtccheap/news/run.sh build_history.py >> /var/log/isbtccheap-news.log 2>&1
# Dato del día para los buscadores (SSI): cada hora, a los 15 min (el análisis de las 12:00 de Madrid ya ha terminado)
15 * * * *              /root/isbtccheap/news/run.sh build_snapshot.py >> /var/log/isbtccheap-news.log 2>&1
```

Coste orientativo: menos de 1 $/mes en noticias y agenda (los duplicados, la tarea que más tokens gasta, van con el nivel gratuito de Gemini), más el análisis (unas 52 consultas al mes: unos 0,50 $ con GLM-5.3 Flash). En local: `python3 news/build_news.py` (o `--dry-run`, sin modelo) y `npm run dev`, que
sirve `news/out` en `/news/`.

## Estructura

```
pipeline/
  config.py     métricas, categorías, pesos por temporalidad, etiquetas
  sources.py    descargas de las APIs gratuitas
  metrics.py    cálculo de métricas brutas
  scoring.py    percentiles, categorías y score compuesto
  build.py      punto de entrada: genera los JSON
web/
  public/data/  JSON generados por el pipeline
  src/lib/      Binance, indicadores técnicos y cálculo del score en vivo
  src/components/  medidor, selector de temporalidad, desglose, gráfico histórico
.github/workflows/update-data.yml   cron diario
```

## Avisos

- **Licencias**: Coin Metrics Community es CC BY-NC 4.0, es decir, sin uso comercial. Si vas a monetizar la web
  (anuncios, suscripciones), sustituye esa fuente o pide una licencia. Alternative.me y CoinGecko piden
  atribución; ya aparece en el pie de la web. Bitview (SOPR y precio realizado de corto plazo) es gratuito y sin
  clave; su código es MIT, pero no publica condiciones explícitas sobre el uso de los datos: se cita en el pie.
  Los flujos de ETF (The Commoner Bitcoin ETF Tracker, TFTC) son CC BY 4.0: hay que citar la fuente y la fecha de
  los datos, y el pipeline la añade a la atribución del pie.
- **Binance** bloquea algunas regiones, como EE. UU. Si falla, la web usa el técnico diario del pipeline.
- La regresión power law se ajusta con todo el histórico, así que tiene algo de lookahead en el backtest.
- Bitcoin solo tiene unos 4 ciclos completos. Evita sobreajustar los pesos.
- No es asesoramiento financiero.
