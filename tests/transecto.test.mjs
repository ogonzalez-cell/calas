import fs from "node:fs";
import assert from "node:assert/strict";

// Lee PENDIENTE y TRANSECTO de index.html y compara el runup antes/después.
const s = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const grab = name => eval("(" + s.match(new RegExp("const " + name + "=(\\{[^;]*\\});"))[1] + ")");
const PENDIENTE = grab("PENDIENTE"), TRANSECTO = grab("TRANSECTO");
const pendienteLocal = (pid, base) => {
  const t = TRANSECTO[pid]; if (!t || !t.pend) return base;
  return Math.max(base * 0.8, Math.min(base * 1.2, (base + t.pend) / 2));
};
const r2 = (tb, H, T) => { const L0 = 1.56 * T * T, sq = Math.sqrt(H * L0); return 1.1 * (0.35 * tb * sq + 0.5 * Math.sqrt(H * L0 * (0.563 * tb * tb + 0.004))); };
const lv = v => v >= 0.6 ? 2 : v >= 0.15 ? 1 : 0;

let cambios = 0, total = 0, maxDif = 0;
for (const [pid, base] of Object.entries(PENDIENTE)) {
  const nueva = pendienteLocal(pid, base);
  assert.ok(Math.abs(nueva / base - 1) <= 0.2, pid + " fuera de cota");
  console.log(pid, "pendiente", base, "->", +nueva.toFixed(3), "(transecto", TRANSECTO[pid]?.pend, ")");
  for (const acK of [0.8, 1, 2.5])
    for (let H = 0.05; H <= 1.5; H += 0.05)
      for (let T = 3; T <= 10; T += 0.5) {
        total++;
        const a = lv(r2(base, H, T) * acK), b = lv(r2(nueva, H, T) * acK);
        if (a !== b) cambios++;
        maxDif = Math.max(maxDif, Math.abs(r2(nueva, H, T) / r2(base, H, T) - 1));
      }
}
console.log(`casos ${total}, cambios de nivel mar de fondo ${cambios} (${(100 * cambios / total).toFixed(2)} %), dif. máx runup ${(100 * maxDif).toFixed(1)} %`);
assert.ok(cambios / total < 0.02, "demasiados cambios de color");
console.log("transecto tests ok");
