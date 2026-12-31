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
