import worker, { horaMadrid, esFoto0630 } from "../worker/buceo-api.js";
import assert from "node:assert/strict";

// Invierno (UTC+1): 06:30 Madrid = 05:30 UTC. Verano (UTC+2): 06:30 = 04:30 UTC.
assert.deepEqual(horaMadrid(new Date("2027-01-15T05:30:00Z")), { hora: 6, minuto: 30 });
assert.deepEqual(horaMadrid(new Date("2027-07-15T04:30:00Z")), { hora: 6, minuto: 30 });
assert.equal(esFoto0630("30 5 * * *", new Date("2027-01-15T05:30:00Z")), true);
assert.equal(esFoto0630("30 4 * * *", new Date("2027-07-15T04:30:00Z")), true);
// El disparo "equivocado" de cada estación no actúa: sin duplicados.
assert.equal(esFoto0630("30 4 * * *", new Date("2027-01-15T04:30:00Z")), false); // 05:30 Madrid
assert.equal(esFoto0630("30 5 * * *", new Date("2027-07-15T05:30:00Z")), false); // 07:30 Madrid
// Cambios de hora 2027: 28 mar (adelanta) y 31 oct (atrasa).
assert.equal(esFoto0630("30 4 * * *", new Date("2027-03-28T04:30:00Z")), true);
assert.equal(esFoto0630("30 5 * * *", new Date("2027-10-31T05:30:00Z")), true);
// El cron diario de siempre no es la foto 06:30.
assert.equal(esFoto0630("15 5 * * *", new Date("2027-01-15T05:15:00Z")), false);

// scheduled() con disparo fuera de hora local no toca red ni D1.
let tocado = false;
const env = { DB: { prepare() { tocado = true; throw new Error("no debería"); } } };
await worker.scheduled({ cron: "30 4 * * *", scheduledTime: Date.parse("2027-01-15T04:30:00Z") }, env, { waitUntil() {} });
assert.equal(tocado, false);
console.log("foto 06:30 tests ok");
