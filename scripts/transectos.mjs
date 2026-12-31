// Genera data/transectos.json desde las mallas 3D incrustadas en index.html (CALA3D).
// Fuente de las mallas: modelo topobatimétrico ICGC (LiDAR/sonda 2022-2024, resolución
// nativa 1 m; la app muestrea a 4 m en calas, 9 m Ullastres, 3 m Boreas).
// Transecto: desde el punto de entrada (ent) hacia mar adentro según az, cada 4 m.
// Pendiente de rompiente: banda nivel+1 m .. nivel-1 m para nivel del mar -0,3/0/+0,3 m
// (rango típico mediterráneo sin dato de marea en la app).
import fs from "node:fs";
const s = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const j = s.indexOf("const CALA3D="), k = s.indexOf("let V3", j);
const CALA3D = eval("(" + s.slice(j + 13, k).trim().replace(/;$/, "") + ")");

function grid(d) {
  const N = d.N, q = d.q || 4;
  const g = d.z.split(";").map(r => {
    const v = [];
    r.split(",").forEach(t => { const [a, n] = t.split("*"); for (let i = 0; i < (n ? +n : 1); i++) v.push(a === "x" ? null : +a / q); });
    return v;
  });
  for (let it = 0; it < 80; it++) {
    let left = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (g[r][c] != null) continue;
      let sm = 0, n = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = g[r + a] && g[r + a][c + b]; if (v != null) { sm += v; n++; } }
      if (n) g[r][c] = sm / n; else left++;
    }
    if (!left) break;
  }
  return g;
}

const out = { fuente: "ICGC modelo topobatimétrico (LiDAR/sonda 2022-2024), mallas CALA3D de index.html", generado: new Date().toISOString().slice(0, 10), puntos: {} };
for (const [id, d] of Object.entries(CALA3D)) {
  const G = grid(d), N = d.N, S = d.S;
  const ky = 110574, kx = 111320 * Math.cos(d.c[0] * Math.PI / 180);
  const sample = (x, y) => {
    const c = (x + (N - 1) * S / 2) / S, r = ((N - 1) * S / 2 - y) / S;
    if (r < 0 || c < 0 || r > N - 1 || c > N - 1) return null;
    const r0 = Math.min(N - 2, Math.floor(r)), c0 = Math.min(N - 2, Math.floor(c)), fr = r - r0, fc = c - c0;
    return G[r0][c0] * (1 - fr) * (1 - fc) + G[r0 + 1][c0] * fr * (1 - fc) + G[r0][c0 + 1] * (1 - fr) * fc + G[r0 + 1][c0 + 1] * fr * fc;
  };
  const ex = (d.ent[1] - d.c[1]) * kx, ey = (d.ent[0] - d.c[0]) * ky;
  const az = d.az * Math.PI / 180, ux = Math.sin(az), uy = Math.cos(az);
  const perfil = [];
  for (let dist = -20; dist <= 100; dist += 4) {
    const z = sample(ex + ux * dist, ey + uy * dist);
    perfil.push([dist, z == null ? null : +z.toFixed(2)]);
  }
  const cross = target => {
    for (let i = 1; i < perfil.length; i++) {
      const [a, za] = perfil[i - 1], [b, zb] = perfil[i];
      if (za == null || zb == null || za === zb) continue;
      if ((za - target) * (zb - target) <= 0) return a + (target - za) * (b - a) / (zb - za);
    }
    return null;
  };
  const pendiente = nivel => {
    const a = cross(nivel + 1), b = cross(nivel - 1);
    return a == null || b == null || a === b ? null : +(2 / Math.abs(b - a)).toFixed(3);
  };
  const zEn = dist => { const p = perfil.find(x => x[0] === dist); return p ? p[1] : null; };
  out.puntos[id] = {
    centro: d.c, entrada: d.ent, azimut_mar: d.az, malla_m: S, n: N,
    perfil_m: perfil,
    pendiente_rompiente: { "nivel_-0.3": pendiente(-0.3), "nivel_0": pendiente(0), "nivel_+0.3": pendiente(0.3) },
    profundidad_boca_m: { "40m": zEn(40), "60m": zEn(60), "80m": zEn(80) }
  };
}
fs.writeFileSync(new URL("../data/transectos.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
for (const [id, p] of Object.entries(out.puntos))
  console.log(id, "pendiente", p.pendiente_rompiente, "boca", p.profundidad_boca_m);
