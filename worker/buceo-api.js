// Worker de Cloudflare para la app de buceo.
// Secretos: AEMET_KEY, APP_PIN. Variable: ALLOWED_ORIGIN (p. ej. https://tuusuario.github.io). KV: DATA.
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
  }
};
