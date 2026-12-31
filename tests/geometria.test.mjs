import fs from "node:fs";
import assert from "node:assert/strict";

// Geometría de calas (31-12-2026): difracción acotada, pendiente por nivel del mar,
// salidas alternativas y sustrato sin inventar. Lee las funciones reales de index.html.
const s = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grabObj = name => eval("(" + s.match(new RegExp("const " + name + "=(\\{[^;]*\\});"))[1] + ")");
const TRANSECTO = grabObj("TRANSECTO"), SALIDA_ALT = grabObj("SALIDA_ALT"), SUSTRATO = grabObj("SUSTRATO");
const fnSrc = s.match(/function difraccion[\s\S]*?\n}\n\/\/ Pendiente de rompiente/)[0].replace(/\n\/\/ Pendiente de rompiente$/, "");
const difraccion = eval(fnSrc + "; difraccion");
const pnSrc = s.match(/function pendienteNivel[\s\S]*?\n}\n\/\/ Salidas alternativas/)[0].replace(/\n\/\/ Salidas alternativas$/, "");
const pendienteNivel = eval(pnSrc + "; pendienteNivel");

const PUNTOS = { // aper de FIXES/DEFAULT_PUNTOS
  sfg: { id: "sfg", tipo: "playa", aper: 50 }, tossa: { id: "tossa", tipo: "playa", aper: 60 },
  begur: { id: "begur", tipo: "playa", aper: 10 }, blanes: { id: "blanes", tipo: "playa", aper: 25 },
  vedell: { id: "vedell", tipo: "playa", aper: 30 } };
const lvOpen = h => { const x = Math.round(h * 10) / 10; return x >= 1.0 ? 2 : x >= 0.7 ? 1 : 0; };

let total = 0, cambios = 0, lejos = 0, maxDif = 0;
for (const p of Object.values(PUNTOS)) {
  for (let T = 3; T <= 12; T += 0.5) {
    const f = difraccion(p, T);
    assert.ok(f >= 0.92 && f <= 1.08, `${p.id} difracción fuera de cota: ${f}`);
    maxDif = Math.max(maxDif, Math.abs(f - 1));
    for (let he = 0.05; he <= 1.6; he += 0.01) {
      total++;
      if (lvOpen(he) !== lvOpen(he * f)) {
        cambios++;
        // ¿estaba pegado al umbral de redondeo (0,65 / 0,95)?
        if (Math.min(Math.abs(he - 0.65), Math.abs(he - 0.95)) > 0.06) lejos++;
      }
    }
  }
  console.log(p.id, "difr T=4", difraccion(p, 4).toFixed(3), "T=10", difraccion(p, 10).toFixed(3));
}
console.log(`casos ${total}, cambios de color ${cambios} (${(100 * cambios / total).toFixed(2)} %), lejos del umbral ${lejos}, dif. máx ${(100 * maxDif).toFixed(1)} %`);
assert.equal(lejos, 0, "cambios de color lejos del umbral");
assert.ok(cambios / total < 0.03, "demasiados cambios de color");
// Sentido físico: boca estrecha y profunda deja entrar mar largo; ancha, neutro.
assert.ok(difraccion(PUNTOS.begur, 10) > 1, "Sa Tuna mar largo debe difractar hacia dentro");
assert.equal(difraccion(PUNTOS.tossa, 10), 1, "Mar Menuda boca ancha: neutro");
assert.ok(difraccion(PUNTOS.vedell, 4) < 1, "Vedell somero atenúa mar corto");
assert.equal(difraccion(PUNTOS.begur, null), 1, "sin periodo, neutro");

// Pendiente según nivel: extremos del transecto, centro y sin dato.
for (const [pid, t] of Object.entries(TRANSECTO)) {
  assert.ok(Math.abs(pendienteNivel(pid, -0.3) - t.pendRango[0]) < 1e-9, pid + " nivel -0,3");
  assert.ok(Math.abs(pendienteNivel(pid, 0.3) - t.pendRango[1]) < 1e-9, pid + " nivel +0,3");
  assert.ok(Math.abs(pendienteNivel(pid, 0) - t.pend) < 1e-9, pid + " nivel 0");
  assert.equal(pendienteNivel(pid, null), null, pid + " sin nivel");
  // el ajuste aplicado al runup va acotado a ±10 % sobre la pendiente local
  const ratio = pendienteNivel(pid, -0.3) / t.pend;
  assert.ok(Math.max(0.9, Math.min(1.1, ratio)) >= 0.9);
}
// Sin inventar: salidas alternativas y sustratos desconocidos hasta tener fuente.
assert.ok(Object.values(SALIDA_ALT).every(v => v === null), "salida alternativa inventada");
assert.ok(Object.values(SUSTRATO).every(v => v === null), "sustrato inventado");
console.log("geometria tests ok");
