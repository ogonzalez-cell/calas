# Arquitectura I.S.R.

Decisión de Oliver (31-12-2026): **GitHub como casa del código y Cloudflare como servidor**.

## Estado actual comprobado

- Front publicado en GitHub Pages: https://ogonzalez-cell.github.io/calas/
- Repositorio público `ogonzalez-cell/calas`, rama `main`, app en un único `index.html`.
- Backend ya existente en Cloudflare: Worker `buceo-api`.
  - KV `DATA` para `logs` y `config`.
  - Variables/secretos por nombre: `AEMET_KEY`, `APP_PIN`, `ALLOWED_ORIGIN` (valores fuera del repo).
  - Endpoints: `/aemet/playa/:codigo`, `/cop/capas`, `/cop/valor`, `/logs`, `/config`.
- El código del Worker no estaba en GitHub; se incorpora en `worker/buceo-api.js` tal como está desplegado, sin cambiar su comportamiento.

## Objetivo

1. Versionar en GitHub front, Worker, migraciones y documentación.
2. Mantener GitHub Pages como enlace del grupo hasta verificar paridad en Cloudflare.
3. Añadir en Cloudflare D1 para predicciones y observaciones, sin migrar de golpe el logbook actual en KV.
4. Guardar una foto de cada predicción (modelos, componentes, color, visibilidad y confianza) para calibrar entrada y visibilidad con resultados reales.
5. Añadir parte rápido de entrada/salida y de días abortados; sin etiquetas de días malos el modelo no aprende el límite rojo.
6. Desplegar primero una vista previa separada; producción solo con visto bueno de Oliver.

## Modelo: mejoras previstas

### Entrada

- Separar componentes de oleaje y sumar en energía, no en altura.
- Función de abrigo por cala según dirección y periodo.
- Índice con energía, periodo, resaca/runup, pendiente, sustrato y dificultad de salida.
- Probabilidad de entrada difícil y confianza según desacuerdo entre modelos.
- Ponderación de modelos por acierto histórico por cala, dirección y plazo; corrección del día en curso con boyas.

### Visibilidad

- Estado de turbidez con memoria de 24-72 h y asentamiento por tipo de fondo.
- Lluvia y caudal con retardos por cuenca/riera.
- Kd490/clorofila de Copernicus como anomalía regional calibrada con el logbook.
- Separar visibilidad de entrada/superficie y de fondo.
- Rangos con cobertura medida: comprobar si el intervalo acierta al ritmo que promete.

## Seguridad

- Ningún PIN, clave AEMET ni token en GitHub.
- Secretos solo en Cloudflare.
- Cambios en rama y revisión antes de fusionar a `main`.

## Visibilidad con radar HF de ICATMAR (31-12-2026, v2026-12-31d)

Decisión de Oliver: la visibilidad mostrada (cuadrícula, resumen del día y detalle, una
sola) es el modelo superficie/fondo (lluvia 72 h + dosis de energía 72 h) corregido por
el transporte de la corriente superficial real del radar HF de ICATMAR. El modelo sin
radar queda como respaldo automático (sin PIN, error o dato de más de 6 h) y se guarda
en el snapshot (`payload.vis.base`) junto a la nueva y a los datos radar usados, para
comparar aciertos con los partes superficie/fondo. No se muestra duplicado. Semáforo de
entrada, logbook y config no cambian.

- Endpoint Worker `GET /radar?lat=&lon=` con el mismo PIN (`X-Pin`), caché 15 min.
- Corrientes L3 GeoJSON horario UTC:
  `https://www.icatmar.cat/data/observational/hf_radar/currents/L3/geojson/{AAAA}/{MM}/TOTL_CATS_{AAAA}_{MM}_{DD}_{HH}00.geojson`
  (espejo `icatmar.github.io`, misma ruta). Latencia >1 h: se prueban horas hacia atrás.
  `var_data[0]=U`, `[1]=V` en m/s (comprobado con datos reales; `[2]/[3]` varianzas,
  `[4]` GDOP, `[6..10]` QC). Media ponderada por inversa de distancia de celdas a
  ≤15 km (malla ~3 km con huecos costeros: Sant Feliu ~12 km a la celda más cercana,
  Blanes ~4 km sin antena propia entre Tossa y Arenys).
- Oleaje por antena (BEGU/TOSS), fichero mensual `.wls` cada 10 min:
  `.../waves/{ANTENA}/WVLM_{ANTENA}_{AAAA}_{MM}_01_0000.wls`. Se lee la cola, se filtra
  el 999; si la antena cercana viene sin dato (TOSS el 31-12-2026), se usa la otra.
- Licencia CC BY 4.0: citar ICATMAR (la app lo hace en el detalle). Uso comercial
  requeriría contactar antes con ICATMAR según sus condiciones.
- Factor de transporte: componente de la corriente según la orientación de la boca.
  Saliente limpia, entrante enturbia/recupera más lento. Acotado 0,75-1,30 en
  superficie, raíz en fondo; oleaje radar vs modelo ±15 % en fondo. Susceptibilidad
  según turbidez presente (lluvia/dosis): sin mancha que mover, apenas corrige.
- Inmersiones de mañana: peso pleno 07:00-13:00 locales, decae por la tarde y con la
  antelación (24 h ≈ 0,37; 48 h ≈ 0,10; a 3 días vuelve al modelo superficie/fondo).
  El asentamiento nocturno ya va en la dosis 72 h con memoria; la corriente de
  madrugada/primera hora decide si la mancha entra o sale antes de la inmersión.
- Rango mostrado coherente (31-12-2026, v2026-12-31h): el rango de visibilidad ya no
  es el intervalo del modelo antiguo, sino entre la visibilidad de fondo y la de
  superficie del modelo nuevo (`visRange`: lo/hi = mín/máx de abajo/arriba redondeados
  como se muestran; valor central = media de ambas). Así arriba/abajo quedan siempre
  dentro del rango, y cuadrícula, resumen del día y detalle usan la misma cuenta
  (`visModel` + `visRangeTxt`). La confianza se muestra en el detalle técnico; el
  intervalo antiguo queda solo en el snapshot (`payload.vis.base`) para comparar.
  Test: `tests/vis-coherencia.test.mjs`.
- Foto de las 06:30 (aprobada por Oliver el 31-12-2026): crons UTC `30 4` y `30 5`
  además del diario `15 5`; el Worker filtra por hora local Europe/Madrid y solo actúa
  el disparo que cae a las 06:30 (verano 04:30 UTC, invierno 05:30 UTC), sin duplicados
  en el cambio de hora. Guarda lo mismo que la foto diaria (5 modelos, 7 puntos,
  válidos 08:00/10:00/12:00/16:00) más el dato radar ICATMAR de esa hora por punto,
  reutilizando el endpoint interno `/radar`. Tests: `tests/foto-0630.test.mjs`.

## Auditoría 3D / geometría (31-12-2026, sin cambios de fórmula)

- Bien: perfil de boca OSM cada 5° con energía direccional Mitsuyasu-Goda (s=10/25);
  orientaciones guardadas coherentes con el perfil; pendientes de batida medidas en
  ICGC (LiDAR/sonda 2022-2024, 5 perfiles/cala) en `PENDIENTE`; Stockdon con rampa por
  periodo; Banyera como poza con umbrales calibrados en días reales; acceso difícil
  ×2,5 en Port Salvi; mallas 3D 41×41 (4 m en calas, 9 m Ullastres, 3 m Boreas) solo
  visuales, no alimentan el modelo.
- Aproximación gruesa: la malla 3D no se usa para pendiente local ni transectos; una
  sola pendiente por cala sin nivel del mar/marea; sin sustrato (arena/roca/posidonia)
  para turbidez/asentamiento; difracción solo vía perfil angular, sin anchura efectiva
  de boca ni profundidad en la boca (shoaling/refracción); sombra direccional con dos
  valores de s fijos; sin puntos de salida alternativos.
- Mejoras priorizadas propuestas (requieren aprobación si tocan el color):
  1. Transectos batimétricos reales boca→entrada desde la malla ICGC: pendiente local
     en la franja de rompiente según nivel del mar y profundidad en la boca.
  2. Sustrato por cala para dosis de turbidez y velocidad de asentamiento nocturno.
  3. Anchura efectiva + difracción dependiente de periodo en la boca.
  4. Salidas alternativas con su propio riesgo de salida.

## Malla 3D y transectos (31-12-2026, v2026-12-31e, aprobado por Oliver)

- Fuente: modelo topobatimétrico ICGC (LiDAR/sonda 2022-2024) con resolución nativa
  de 1 m; la app incrusta muestreos 41x41 (4 m calas/Vedell, 9 m Ullastres, 3 m Boreas,
  cota cuantizada a 0,25-0,5 m). Resamplear a 2 m cuadruplicaría los datos incrustados
  para una ganancia visual menor; en su lugar la malla visual se subdivide x2
  (81x81) con interpolación bilineal: suaviza facetas sin inventar relieve y sin
  aumentar el peso de la página (index.html 245.072 -> 246.526 bytes, +0,6 %, casi
  todo el código de transectos).
- Transectos boca->entrada versionados en `data/transectos.json`, generados por
  `scripts/transectos.mjs` desde las mallas incrustadas: perfil cada 4 m desde la
  entrada hacia mar adentro, pendiente en la franja de rompiente (+1..-1 m) con nivel
  del mar -0,3/0/+0,3 m (sin dato de marea en la app; rango típico mediterráneo) y
  profundidad a 40/60/80 m. La pendiente del transecto confirma la medida de 5
  perfiles: Port Salvi 0,166 vs 0,17; Mar Menuda 0,346 vs 0,33; Sa Tuna 0,125 vs 0,14;
  Blanes 0,185 vs 0,17; Vedell 0,054 vs 0,05.
- Alimenta el modelo de forma acotada: el runup de Stockdon usa la mezcla al 50 %
  de la pendiente medida y la local del transecto, acotada a ±20 % de la medida.
  Comparación antes/después en 6.525 casos sintéticos (H, T, acceso): el runup cambia
  como máximo un 4,5 % y el nivel de mar de fondo solo en el 1,3 % de casos, pegados
  al umbral. Snapshot: `payload.rech` guarda tb usada, tbBase, tbLocal y profBoca60.
- Solo calculado, sin aplicar: profundidad de boca para difracción/shoaling (guardada
  en snapshot y en el JSON) y rango de pendiente según nivel del mar. Aplicarlo al
  color requiere calibración con partes reales y visto bueno de Oliver.
- Sustrato por cala: sin fuente pública verificable localizada hoy; no se inventa.
  Queda como propuesta (arena/roca/posidonia para turbidez y asentamiento).

## Geometría de las calas (31-12-2026, v2026-12-31f, aprobado por Oliver)

- Difracción/abrigo: `exposure()` multiplica el perfil angular OSM por un factor según
  anchura angular efectiva de la boca (`aper`), profundidad a 60 m del transecto ICGC y
  periodo. Mar tendido largo en boca estrecha y profunda difracta hacia la sombra
  (Sa Tuna T=10 s: +2,0 %; Port Salvi +1,6 %); mar corto en boca estrecha y somera se
  atenúa (Sa Tuna T=4 s: -3,5 %; Vedell -3,1 %; Blanes -2,8 %; Mar Menuda, boca ancha,
  neutro). Acotado 0,92-1,08, sin periodo neutro. En 14.725 casos sintéticos
  (5 puntos, T 3-12 s, ola en cala 0,05-1,6 m) el color cambia en el 1,28 % y siempre
  pegado al umbral de redondeo (0,65/0,95 m), nunca lejos de él; diferencia máxima
  3,5 %. Con el mar real del 31-12-2026 17:00 (0,5-0,7 m, T~4,7 s) el factor va de
  0,965 a 1,000 según punto. Tests: `tests/geometria.test.mjs`.
- Pendiente según nivel del mar: se pide `sea_level_height_msl` a Open-Meteo en la misma
  llamada que la SST. Su precisión costera es limitada (malla ~8 km), así que solo se usa
  la anomalía respecto a la media de la serie de 10 días, acotada a ±0,3 m, para
  interpolar la pendiente de rompiente del transecto (-0,3/0/+0,3 m) y ajustar la
  pendiente del runup con cota ±10 %. Sin dato de nivel, el rango de pendiente ensancha
  el intervalo de probabilidad de salida difícil (`geoInc`) en vez de fingir precisión.
- Salidas alternativas: sin base verificable en código/datos para ningún punto de costa
  (la Banyera es la entrada documentada de Mar Menuda, no una salida alternativa). Campo
  `SALIDA_ALT` preparado por punto (`{nombre,k}`, k<1 más fácil) y ya conectado al detalle
  y a la probabilidad de salida; hoy todo `null`, no se inventa ninguna.
- Sustrato: existe el Mapa de hàbitats del fons marí de la Generalitat (Hipermapa, hasta
  50 m de profundidad, 26 hábitats), pero sin acceso verificable por punto en esta sesión
  (el catálogo IDEC no respondía). Campo `SUSTRATO` preparado (arena/posidonia/roca) con
  factor de dosis de turbidez listo (1,25/0,7/0,85) y neutro mientras sea desconocido.
  Rellenarlo con esa cartografía o con el conocimiento del grupo, citando la fuente.
- Snapshot: `payload.geo` guarda aper, profundidad de boca, factor de difracción, nivel
  del mar, pendiente por nivel y rango, salida alternativa y sustrato; `payload.rech`
  añade nivel/pendiente/incertidumbre y `vis.split.sustrato`, para calibrar contra los
  partes de entrada/salida y visibilidad superficie/fondo.
- Detalle: fila «Geometría de la cala» con boca, fondo a 60 m, difracción si supera el
  1 % y nivel del mar. Semáforo, logbook, config y dirección sin cambios; Worker sin tocar.

## Temperatura del agua por profundidad (2026-12-31i)
- Fuente: Copernicus Marine MEDSEA_ANALYSISFORECAST_PHY_006_013, dataset
  `cmems_mod_med_phy-tem_anfc_4.2km-3D_PT1H-m_202511`, variable `thetao`
  (temperatura potencial), modelo 3D de 4,2 km con niveles verticales; se pide
  por WMTS GetFeatureInfo sin credenciales, una petición por nivel
  (1/10/20/30 m según punto, 50 m en Ullastres), muestra diaria 12 UTC.
- Verificado el 31-12-2026 frente a Sant Feliu: 15,17988 °C a 1 m y
  15,17990 °C a 30 m. No es la superficie replicada: es el perfil del modelo
  en invierno, con la columna mezclada y valores casi idénticos por capa.
- Presentación honesta: si el rango entre capas es <0,5 °C se muestra
  «columna mezclada, ~15 °C de superficie a 30 m (modelo)», sin repetir el
  decimal en cada profundidad. Con termoclina se muestran las capas reales.
  Es modelo de zona 4 km, no medida en la cala; el traje es orientativo.
- Contraste posible a futuro: temperatura de la boya de Cabo Begur
  (Puertos del Estado) como medida real de superficie en el detalle técnico.

## Corrección de temperatura por logbook (2026-12-31j)
- Oliver aprobó corregir la temperatura del modelo con la temperatura de fondo que
  anota el grupo en el logbook, cala a cala.
- Par de calibración: temperatura observada menos temperatura del modelo Copernicus
  interpolada a la profundidad máxima de la inmersión, en la fecha del registro.
  El modelo histórico se reconstruye pidiendo a Copernicus la fecha del registro
  (verificado el 31-12-2026: el WMTS sirve fechas pasadas de 2026, p. ej. Sant Feliu
  10-10-2026 y 15-08-2026; 2025 devuelve error con este dataset), así que los pares
  históricos son utilizables sin inventarlos. Desde ahora, además, el modelo crudo se
  guarda en `pred.tempModel` al registrar y en `payload.temp` del snapshot.
- Sesgo por punto: media ponderada de los pares con vida media de 40 días, activación
  desde 3 pares (como la visibilidad), cada par acotado a ±3 °C, encogimiento
  n/(n+2) y corrección final acotada a ±2 °C. Las copias enlazadas de un compañero
  (`ref`) no cuentan dos veces.
- Presentación: la línea Agua del resumen y el fondo de la cuadrícula muestran la
  temperatura corregida redondeada, el traje orientativo la usa, y el detalle técnico
  dice con cuántas inmersiones se corrige y si el modelo iba caliente o frío. Sin
  corrección activa, se muestra el modelo tal cual.
