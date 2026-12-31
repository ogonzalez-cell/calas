// Worker de Cloudflare para la app de buceo.
// Secretos: AEMET_KEY, APP_PIN. Variable: ALLOWED_ORIGIN (p. ej. https://tuusuario.github.io). KV: DATA. D1: DB.
// Hora local Europe/Madrid (para la foto de las 06:30 todo el año: los crons de
// Cloudflare van en UTC y Madrid es UTC+1 en invierno y UTC+2 en verano).
export function horaMadrid(fecha) {
  const partes = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(fecha);
  const get = t => +partes.find(x => x.type === t).value;
  return { hora: get("hour") % 24, minuto: get("minute") };
}
// Disparos "30 4" y "30 5" UTC: solo es la foto de las 06:30 si en Madrid son las 06:30.
export function esFoto0630(cron, fecha) {
  if (!/^30 [45] /.test(cron || "")) return false;
  const { hora, minuto } = horaMadrid(fecha);
  return hora === 6 && minuto === 30;
}

export default {
  async fetch(req, env, ctx) {
    const origin = env.ALLOWED_ORIGIN || "*";
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,X-Pin",
      "Vary": "Origin"
    };
    const json = (obj, status = 200, extra = {}) =>
      new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors, ...extra } });
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");
    const authed = () => env.APP_PIN && req.headers.get("X-Pin") === env.APP_PIN;

    try {
      if (path === "" || path === "/") return json({ ok: true, servicio: "buceo-api" });

      // ---------- AEMET (público, con caché de 1 h) ----------
      let m = path.match(/^\/aemet\/playa\/(\d{6,8})$/);
      if (m && req.method === "GET") {
        const cache = caches.default;
        const key = new Request(`https://cache.local/v2/aemet/playa/${m[1]}`);
        const hit = await cache.match(key);
        if (hit) { const r = new Response(hit.body, hit); Object.entries(cors).forEach(([k, v]) => r.headers.set(k, v)); return r; }
        if (!env.AEMET_KEY) return json({ error: "Falta el secreto AEMET_KEY en el Worker" }, 500);
        let lastErr = "";
        for (let intento = 0; intento < 3; intento++) {
          if (intento) await new Promise(r => setTimeout(r, 800 * intento));
          const mr = await fetch(`https://opendata.aemet.es/opendata/api/prediccion/especifica/playa/${m[1]}`, {
            headers: { api_key: env.AEMET_KEY, "cache-control": "no-cache" }
          });
          let meta;
          try { meta = await mr.json(); } catch (e) { lastErr = `AEMET respondió ${mr.status}`; continue; }
          if (meta.estado === 404) return json({ error: meta.descripcion || "No hay datos para esta playa" }, 404);
          if (meta.estado === 401) return json({ error: "La clave de AEMET no es válida" }, 502);
          if (meta.estado !== 200) { lastErr = meta.descripcion || `AEMET ${meta.estado}`; continue; }
          const dr = await fetch(meta.datos);
          if (!dr.ok) { lastErr = `Datos de AEMET no disponibles (${dr.status})`; continue; }
          const text = new TextDecoder("iso-8859-15").decode(await dr.arrayBuffer());
          try { JSON.parse(text); } catch (e) { lastErr = "AEMET devolvió datos no válidos"; continue; }
          const res = new Response(text, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=3600", ...cors } });
          ctx.waitUntil(cache.put(key, res.clone()));
          return res;
        }
        return json({ error: lastErr || "AEMET no responde" }, 503);
      }

      // ---------- Copernicus Marine (transparencia del agua por satélite, público) ----------
      if (path === "/cop/capas" && req.method === "GET") {
        const prod = url.searchParams.get("producto") || "";
        if (!/^[A-Z0-9_]+$/.test(prod)) return json({ error: "Producto no válido" }, 400);
        const xml = await fetch(`https://wmts.marine.copernicus.eu/teroWmts/${prod}?service=WMTS&version=1.0.0&request=GetCapabilities`).then(r => r.text());
        const capas = [...xml.matchAll(/<(?:\w+:)?Layer\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Layer>/g)].map(m => {
          const blk = m[1];
          const id = (blk.match(/<(?:\w+:)?Identifier>([^<]+)<\/(?:\w+:)?Identifier>/) || [])[1];
          const tiempos = (blk.match(/<(?:\w+:)?Value>([^<]+)<\/(?:\w+:)?Value>/g) || []).slice(-2).map(v => v.replace(/<[^>]+>/g, ""));
          return { id, tiempos };
        }).filter(c => c.id);
        const filtro = url.searchParams.get("filtro");
        const lista = filtro ? capas.filter(c => c.id.toLowerCase().includes(filtro.toLowerCase())) : capas;
        if (!capas.length) return json({ producto: prod, total: 0, muestra: xml.slice(0, 1200) });
        return json({ producto: prod, total: capas.length, capas: lista.slice(0, 60) });
      }
      if (path === "/cop/valor" && req.method === "GET") {
        const layer = url.searchParams.get("layer") || "", lat = +url.searchParams.get("lat"), lon = +url.searchParams.get("lon");
        const time = url.searchParams.get("time") || "", z = Math.min(10, Math.max(3, +(url.searchParams.get("z") || 8)));
        if (!/^[A-Za-z0-9_.\-\/]+$/.test(layer) || !isFinite(lat) || !isFinite(lon)) return json({ error: "Parámetros no válidos" }, 400);
        const cache = caches.default;
        const key = new Request(`https://cache.local/cop/${encodeURIComponent(layer)}/${lat.toFixed(4)}/${lon.toFixed(4)}/${time}/${z}`);
        const hit = await cache.match(key);
        if (hit) { const r = new Response(hit.body, hit); Object.entries(cors).forEach(([k, v]) => r.headers.set(k, v)); return r; }
        // EPSG:4326: en el nivel z hay 2^(z+1) columnas y 2^z filas de 256 px, origen arriba a la izquierda (90N, 180W)
        const deg = 180 / Math.pow(2, z), px = deg / 256;
        const col = Math.floor((lon + 180) / deg), row = Math.floor((90 - lat) / deg);
        const i = Math.floor(((lon + 180) - col * deg) / px), j = Math.floor(((90 - lat) - row * deg) / px);
        const q = `service=WMTS&version=1.0.0&request=GetFeatureInfo&layer=${layer}&tilematrixset=EPSG:4326&tilematrix=${z}&tilerow=${row}&tilecol=${col}&i=${i}&j=${j}&infoformat=application/json${time ? "&time=" + encodeURIComponent(time) : ""}`;
        const r = await fetch(`https://wmts.marine.copernicus.eu/teroWmts/?${q}`);
        const text = await r.text();
        let body; try { body = JSON.parse(text); } catch (e) { body = { bruto: text.slice(0, 1500) }; }
        const res = new Response(JSON.stringify({ estado: r.status, layer, lat, lon, time, z, row, col, i, j, respuesta: body }), { status: r.ok ? 200 : 502, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=21600", ...cors } });
        if (r.ok) ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      }

      // ---------- Radar HF ICATMAR (corrientes + oleaje, requiere PIN) ----------
      // Ficheros estáticos públicos de ICATMAR (CC BY 4.0, citar la fuente).
      // Corrientes L3: GeoJSON horario UTC, malla ~3 km, latencia >1 h: se prueban
      // horas hacia atrás como hace su visor. var_data[0]=U este y [1]=V norte en m/s
      // (comprobado con datos reales: valores típicos 0,05-0,6; [2]/[3] son varianzas,
      // [4] GDOP y [6..10] banderas QC, no magnitud/dirección). Magnitud y dirección
      // se calculan aquí desde U/V.
      // Oleaje por antena: fichero mensual .wls cada 10 min (BEGU/TOSS); se lee la cola
      // y se filtra el 999 de "sin dato" (TOSS puede venir todo 999: se prueba la otra).
      if (path === "/radar" && req.method === "GET") {
        if (!authed()) return json({ error: "PIN incorrecto" }, 401);
        const lat = +url.searchParams.get("lat"), lon = +url.searchParams.get("lon");
        if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
          return json({ error: "Parámetros no válidos" }, 400);
        const cache = caches.default;
        const ckey = new Request(`https://cache.local/radar/${lat.toFixed(2)}/${lon.toFixed(2)}`);
        const hit = await cache.match(ckey);
        if (hit) { const r = new Response(hit.body, hit); Object.entries(cors).forEach(([k, v]) => r.headers.set(k, v)); return r; }
        const distKm = (a1, o1, a2, o2) => Math.hypot((a2 - a1) * 110.57, (o2 - o1) * 111.32 * Math.cos((a1 + a2) / 2 * Math.PI / 180));
        const pad = n => String(n).padStart(2, "0");
        const hosts = ["https://www.icatmar.cat/", "https://icatmar.github.io/"];
        let corriente = null;
        for (let back = 0; back <= 7 && !corriente; back++) {
          const t = new Date(Date.now() - back * 36e5); t.setUTCMinutes(0, 0, 0);
          const rel = `data/observational/hf_radar/currents/L3/geojson/${t.getUTCFullYear()}/${pad(t.getUTCMonth() + 1)}/TOTL_CATS_${t.getUTCFullYear()}_${pad(t.getUTCMonth() + 1)}_${pad(t.getUTCDate())}_${pad(t.getUTCHours())}00.geojson`;
          for (const host of hosts) {
            try {
              const r = await fetch(host + rel, { headers: { "User-Agent": "ISR-buceo (app del grupo)" } });
              if (!r.ok) continue;
              const j = await r.json();
              // Media ponderada por inversa de distancia de las celdas válidas a <=15 km:
              // la malla tiene huecos junto a la costa (p. ej. Sant Feliu, celda más cercana ~12 km).
              let sw = 0, su = 0, sv = 0, n = 0, dmin = 1e9, gdop = null;
              for (const f of (j.features || [])) {
                const c = f.geometry && f.geometry.coordinates, v = f.properties && f.properties.var_data;
                if (!c || !v || !isFinite(v[0]) || !isFinite(v[1]) || Math.abs(v[0]) > 3 || Math.abs(v[1]) > 3) continue;
                const d = distKm(lat, lon, c[1], c[0]);
                if (d > 15) continue;
                const w = 1 / (1 + d * d);
                sw += w; su += w * v[0]; sv += w * v[1]; n++;
                if (d < dmin) { dmin = d; gdop = isFinite(v[4]) ? +v[4].toFixed(2) : null; }
              }
              if (!n) continue;
              const u = su / sw, vv = sv / sw;
              corriente = {
                u_ms: +u.toFixed(3), v_ms: +vv.toFixed(3),
                velocidad_cm_s: Math.round(Math.hypot(u, vv) * 100),
                direccion_deg: Math.round((Math.atan2(u, vv) * 180 / Math.PI + 360) % 360), // hacia dónde va
                hora_utc: t.toISOString(), edad_h: +((Date.now() - t) / 36e5).toFixed(1),
                distancia_km: +dmin.toFixed(1), celdas: n, gdop
              };
              break;
            } catch (e) { /* se prueba el espejo / la hora anterior */ }
          }
        }
        // Oleaje radar: antena más cercana primero; si viene sin dato válido, la otra.
        const ANT = [["BEGU", 41.9671667, 3.2305333], ["TOSS", 41.7157, 2.9339]]
          .sort((a, b) => distKm(lat, lon, a[1], a[2]) - distKm(lat, lon, b[1], b[2]));
        let oleaje = null;
        for (const [ant] of ANT) {
          if (oleaje) break;
          for (let mesBack = 0; mesBack <= 1 && !oleaje; mesBack++) {
            const t = new Date(); t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() - mesBack);
            const rel = `data/observational/hf_radar/waves/${ant}/WVLM_${ant}_${t.getUTCFullYear()}_${pad(t.getUTCMonth() + 1)}_01_0000.wls`;
            for (const host of hosts) {
              try {
                const r = await fetch(host + rel, { headers: { "User-Agent": "ISR-buceo (app del grupo)", Range: "bytes=-131072" } });
                if (!r.ok) continue;
                const cola = (await r.text()).slice(-131072);
                const lineas = cola.split("\n");
                for (let k = lineas.length - 1; k >= 0; k--) {
                  const c = lineas[k].trim().split(/\s+/);
                  if (c.length < 22 || c[0].startsWith("%")) continue;
                  const hs = +c[1], per = +c[2], dir = +c[3];
                  if (!isFinite(hs) || hs >= 99 || hs < 0 || hs > 10 || !isFinite(per) || per < 1 || per > 20) continue;
                  const hora = new Date(Date.UTC(+c[16], +c[17] - 1, +c[18], +c[19], +c[20], +c[21] || 0));
                  if (isNaN(hora) || Date.now() - hora > 6 * 36e5) break; // último válido ya es viejo
                  oleaje = { antena: ant, hs_m: hs, periodo_s: per, direccion_deg: isFinite(dir) ? dir : null, hora_utc: hora.toISOString(), edad_h: +((Date.now() - hora) / 36e5).toFixed(1) };
                  break;
                }
                if (oleaje) break;
              } catch (e) { /* espejo / mes anterior */ }
            }
          }
        }
        if (!corriente && !oleaje) return json({ error: "Radar ICATMAR sin datos ahora" }, 503);
        const res = new Response(JSON.stringify({ ok: true, fuente: "ICATMAR radar HF (CC BY 4.0)", corriente, oleaje }),
          { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=900", ...cors } });
        ctx.waitUntil(cache.put(ckey, res.clone()));
        return res;
      }

      // ---------- Calibración entrada/visibilidad (D1, requiere PIN) ----------
      if (path === "/forecasts" || path === "/observations" || path === "/calibration/summary") {
        if (!authed()) return json({ error: "PIN incorrecto" }, 401);
        if (!env.DB) return json({ error: "Falta la base D1 con nombre DB" }, 503);
        const num = (v, min, max) => v == null || v === "" ? null : (isFinite(+v) ? Math.max(min, Math.min(max, +v)) : null);
        const int = (v, min, max) => { const n = num(v, min, max); return n == null ? null : Math.round(n); };
        const str = (v, max = 120) => v == null ? null : String(v).slice(0, max);
        if (path === "/forecasts" && req.method === "POST") {
          const b = await req.json();
          if (!b || !b.id || !b.point_id || !b.valid_at) return json({ error: "Predicción incompleta" }, 400);
          const payload = JSON.stringify(b.payload || {}).slice(0, 30000);
          await env.DB.prepare(`INSERT INTO forecast_snapshots
            (id,created_at,valid_at,point_id,lead_hours,entry_level,entry_probability,wave_inside_m,wave_outside_m,period_s,direction_deg,wind_kmh,wind_gust_kmh,visibility_min_m,visibility_max_m,visibility_confidence,model_payload_json)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO NOTHING`).bind(
            str(b.id, 180), str(b.created_at, 40) || new Date().toISOString(), str(b.valid_at, 40), str(b.point_id, 80),
            num(b.lead_hours, -24, 240), int(b.entry_level, 0, 2), num(b.entry_probability, 0, 1),
            num(b.wave_inside_m, 0, 10), num(b.wave_outside_m, 0, 15), num(b.period_s, 0, 30), num(b.direction_deg, 0, 360),
            num(b.wind_kmh, 0, 200), num(b.wind_gust_kmh, 0, 250), num(b.visibility_min_m, 0, 60),
            num(b.visibility_max_m, 0, 60), str(b.visibility_confidence, 30), payload).run();
          return json({ ok: true });
        }
        if (path === "/observations" && req.method === "POST") {
          const b = await req.json();
          if (!b || !b.id || !b.point_id || !b.observed_at) return json({ error: "Observación incompleta" }, 400);
          await env.DB.prepare(`INSERT INTO observations
            (id,created_at,observed_at,point_id,diver,entry_difficulty,exit_difficulty,shore_surge,visibility_surface_m,visibility_bottom_m,current_level,notes,forecast_snapshot_id)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET entry_difficulty=excluded.entry_difficulty,exit_difficulty=excluded.exit_difficulty,
              shore_surge=excluded.shore_surge,visibility_surface_m=excluded.visibility_surface_m,
              visibility_bottom_m=excluded.visibility_bottom_m,current_level=excluded.current_level,notes=excluded.notes`).bind(
            str(b.id, 180), new Date().toISOString(), str(b.observed_at, 40), str(b.point_id, 80), str(b.diver, 80),
            int(b.entry_difficulty, 0, 3), int(b.exit_difficulty, 0, 3), int(b.shore_surge, 0, 2),
            num(b.visibility_surface_m, 0, 60), num(b.visibility_bottom_m, 0, 60), int(b.current_level, 0, 3),
            str(b.notes, 1000), str(b.forecast_snapshot_id, 180)).run();
          return json({ ok: true });
        }
        if (path === "/calibration/summary" && req.method === "GET") {
          const f = await env.DB.prepare("SELECT point_id,COUNT(*) n FROM forecast_snapshots GROUP BY point_id").all();
          const o = await env.DB.prepare("SELECT point_id,COUNT(*) n,AVG(entry_difficulty) entry_avg,AVG(visibility_bottom_m) vis_bottom_avg FROM observations GROUP BY point_id").all();
          return json({ forecasts: f.results || [], observations: o.results || [] });
        }
        return json({ error: "Método no permitido" }, 405);
      }

      // ---------- Datos privados (requieren PIN) ----------
      if (path === "/logs" || path.startsWith("/logs/") || path === "/config") {
        if (!authed()) return json({ error: "PIN incorrecto" }, 401);
        if (!env.DATA) return json({ error: "Falta el espacio KV con nombre DATA" }, 500);
      }

      if (path === "/logs" && req.method === "GET") {
        return json((await env.DATA.get("logs", "json")) || []);
      }
      if (path === "/logs" && req.method === "POST") {
        const entry = await req.json();
        if (!entry || !entry.id || !entry.cala || !entry.date) return json({ error: "Registro incompleto" }, 400);
        const logs = (await env.DATA.get("logs", "json")) || [];
        const i = logs.findIndex(x => x.id === entry.id);
        if (i >= 0) logs[i] = entry; else logs.push(entry);
        await env.DATA.put("logs", JSON.stringify(logs));
        return json({ ok: true, total: logs.length });
      }
      m = path.match(/^\/logs\/([\w-]+)$/);
      if (m && req.method === "DELETE") {
        const logs = ((await env.DATA.get("logs", "json")) || []).filter(x => x.id !== m[1]);
        await env.DATA.put("logs", JSON.stringify(logs));
        return json({ ok: true, total: logs.length });
      }
      if (path === "/config" && req.method === "GET") {
        return json((await env.DATA.get("config", "json")) || {});
      }
      if (path === "/config" && req.method === "PUT") {
        const cfg = await req.json();
        await env.DATA.put("config", JSON.stringify(cfg));
        return json({ ok: true });
      }

      return json({ error: "Ruta no encontrada" }, 404);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }
  },

  // Foto automática diaria de modelos para todos los puntos, abra quien abra la app.
  // No sustituye la foto de la app: permite pesar modelos por cala y antelación.
  async scheduled(event, env, ctx) {
    if (!env.DB) return;
    const cuando = new Date(event.scheduledTime || Date.now());
    const foto0630 = esFoto0630(event.cron, cuando);
    // Los disparos de las 04:30/05:30 UTC solo actúan cuando en Madrid son las 06:30
    // (uno de los dos cada día, según horario de verano/invierno): sin duplicados.
    if (/^30 [45] /.test(event.cron || "") && !foto0630) return;
    const PUNTOS = [
      ["blanes", 41.6742, 2.8018], ["tossa", 41.72172, 2.93958], ["sfg", 41.7714, 3.0304],
      ["boreas", 41.83429, 3.11799], ["vedell", 41.8474, 3.1377], ["ullastres", 41.88453, 3.20367],
      ["begur", 41.9605, 3.2320]
    ];
    const modelos = ["ecmwf_wam025", "meteofrance_wave", "ewam", "gwam", "ncep_gfswave025"];
    const self = this;
    const run = async () => {
      const now = new Date(), stamp = now.toISOString().slice(0, 16) + (foto0630 ? "|0630" : "");
      for (const [id, lat, lon] of PUNTOS) {
        try {
          const vars = modelos.flatMap(m => [`wave_height_${m}`, `wave_period_${m}`, `wave_direction_${m}`]).join(",");
          const u = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&hourly=${vars}&forecast_days=8&timezone=Europe%2FMadrid&cell_selection=sea`;
          const j = await (await fetch(u)).json();
          let radar = null;
          if (foto0630 && env.APP_PIN) {
            try {
              const rr = await self.fetch(new Request(`https://internal/radar?lat=${lat}&lon=${lon}`, { headers: { "X-Pin": env.APP_PIN } }), env, ctx);
              if (rr.ok) radar = await rr.json();
            } catch (e) { /* sin radar, la foto de modelos se guarda igual */ }
          }
          const times = j.hourly?.time || [];
          const stmt = env.DB.prepare(`INSERT INTO forecast_snapshots
            (id,created_at,valid_at,point_id,lead_hours,entry_level,wave_outside_m,period_s,direction_deg,model_payload_json)
            VALUES (?,?,?,?,?,NULL,?,?,?,?) ON CONFLICT(id) DO NOTHING`);
          const batch = [];
          times.forEach((t, i) => {
            const hour = +t.slice(11, 13);
            if (![8, 10, 12, 16].includes(hour)) return;
            const lead = (new Date(t) - now) / 36e5;
            if (lead < -3 || lead > 24 * 8) return;
            const per = modelos.map(m => ({ m, h: j.hourly[`wave_height_${m}`]?.[i] ?? null, t: j.hourly[`wave_period_${m}`]?.[i] ?? null, d: j.hourly[`wave_direction_${m}`]?.[i] ?? null })).filter(x => x.h != null);
            if (!per.length) return;
            const ref = per[0];
            batch.push(stmt.bind(`auto|${id}|${t}|${stamp}`, now.toISOString(), t, id, +lead.toFixed(1), ref.h, ref.t, ref.d, JSON.stringify({ auto: true, foto: foto0630 ? "06:30" : "diaria", hora_local: horaMadrid(now), models: per, ...(radar ? { radar } : {}) })));
          });
          if (batch.length) await env.DB.batch(batch);
        } catch (e) { /* un punto caído no para el resto */ }
      }
    };
    ctx.waitUntil(run());
  }
};
