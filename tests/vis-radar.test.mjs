import assert from "node:assert/strict";import fs from "node:fs";
const html=fs.readFileSync("index.html","utf8");
const fn=html.match(/function radarFactor[\s\S]*?\n}\n\/\/ Única visibilidad/)[0].replace(/\n\/\/ Única visibilidad$/,"");
const radarFactor=eval(fn+"; radarFactor");
// Boca mirando al este (orient 90): corriente hacia el este (u>0) sale de la cala.
const p={orient:90},split={rain:10,dose:0.5};
const now=Date.parse("2027-01-01T08:00:00");
const mk=(u,v,edad=1.5,oleaje=null)=>({corriente:{u_ms:u,v_ms:v,edad_h:edad,velocidad_cm_s:Math.round(Math.hypot(u,v)*100),direccion_deg:90},oleaje});
const saliente=radarFactor(p,split,mk(0.25,0),"2027-01-01T10:00",now,0.5);
const entrante=radarFactor(p,split,mk(-0.25,0),"2027-01-01T10:00",now,0.5);
assert.ok(saliente.fMain>1.05,"corriente saliente de mañana mejora la visibilidad");
assert.ok(entrante.fMain<0.95,"corriente entrante de mañana empeora la visibilidad");
assert.ok(saliente.fSup>saliente.fFon&&entrante.fSup<entrante.fFon,"superficie se mueve más que fondo");
// Sin radar / dato viejo: null => visModel devuelve exactamente el modelo superficie/fondo.
assert.equal(radarFactor(p,split,null,"2027-01-01T10:00",now,0.5),null);
assert.equal(radarFactor(p,split,mk(0.25,0,7),"2027-01-01T10:00",now,0.5),null,"dato >6 h: respaldo sin radar");
// Tarde y días siguientes: el peso decae, no se finge previsión del radar.
const tarde=radarFactor(p,split,mk(0.25,0),"2027-01-01T19:00",now,0.5);
const manana=radarFactor(p,split,mk(0.25,0),"2027-01-02T10:00",now,0.5);
const lejos=radarFactor(p,split,mk(0.25,0),"2027-01-04T10:00",now,0.5);
assert.ok(tarde.peso<saliente.peso&&manana.peso<saliente.peso,"tarde y mañana siguiente pesan menos que esta mañana");
assert.ok(!lejos||lejos.peso<0.15,"a 3 días casi vuelve al modelo superficie/fondo");
// Límites: ni con corriente extrema se sale del factor acotado.
const extrema=radarFactor(p,{rain:50,dose:3},mk(1.2,0),"2027-01-01T10:00",now,0.5);
assert.ok(extrema.fSup<=1.30&&extrema.fFon<=1.20,"factor acotado");
// Oleaje radar mayor que el modelo castiga el fondo un poco.
const ola=radarFactor(p,split,mk(0,0,1.5,{hs_m:1.5,edad_h:1}),"2027-01-01T10:00",now,0.5);
assert.ok(ola.fFon<1,"oleaje radar > modelo: fondo peor");
console.log("vis radar tests ok",{saliente,entrante,tarde,manana,lejos});
