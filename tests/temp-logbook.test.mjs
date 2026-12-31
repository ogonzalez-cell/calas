import assert from "node:assert/strict";import fs from "node:fs";
const html=fs.readFileSync("index.html","utf8");
const fn=html.slice(html.indexOf("function tempAtDepth"),html.indexOf("function tempExact"));
const {tempAtDepth,tempBiasCalc}=eval(fn+"; ({tempAtDepth,tempBiasCalc})");
const T=Date.parse("2026-12-31T12:00:00"),day=864e5;
const pair=(age,diff)=>({ms:T-age*day,diff});
// Sin pares o con menos de 3: modelo tal cual.
assert.deepEqual(tempBiasCalc([],T),{delta:0,n:0,active:false});
assert.equal(tempBiasCalc([pair(1,-1),pair(2,-1)],T).active,false);
assert.equal(tempBiasCalc([pair(1,-1),pair(2,-1)],T).delta,0);
// Sesgo constante: con muchos pares converge al sesgo; con 3 encoge (n/(n+2)).
const many=Array.from({length:30},(_,i)=>pair(i,-1));
assert.ok(Math.abs(tempBiasCalc(many,T).delta+0.94)<0.05,"converge a -1: "+tempBiasCalc(many,T).delta);
assert.equal(tempBiasCalc([pair(0,-1),pair(1,-1),pair(2,-1)],T).delta,-0.6);
// Dato atípico acotado: un par de +10 no descoloca.
const out=tempBiasCalc([pair(0,0),pair(1,0),pair(2,10)],T);
assert.ok(out.delta<=0.61&&out.delta>0,"atípico acotado: "+out.delta);
// Corrección final acotada a ±2 °C aunque todos los pares sean extremos.
assert.equal(tempBiasCalc(Array.from({length:20},(_,i)=>pair(i,-9)),T).delta,-2);
// Decaimiento temporal: el sesgo reciente manda sobre el antiguo de signo contrario.
const decay=tempBiasCalc([pair(0,-1),pair(1,-1),pair(2,-1),pair(200,2),pair(201,2),pair(202,2)],T);
assert.ok(decay.delta<0,"lo reciente pesa más: "+decay.delta);
// Pares posteriores a la fecha objetivo no cuentan.
assert.equal(tempBiasCalc([pair(-10,-1),pair(-11,-1),pair(-12,-1)],T).active,false);
// Interpolación por profundidad.
const lv=[{dep:1,t:20},{dep:10,t:19},{dep:20,t:15},{dep:30,t:14}];
assert.equal(tempAtDepth(lv,1),20);assert.equal(tempAtDepth(lv,15),17);
assert.equal(tempAtDepth(lv,45),14);assert.equal(tempAtDepth(lv,0),20);
// Presentación y guardado: resumen corregido, frase en técnico, modelo en snapshot y en pred.
assert.ok(html.includes("tempCorrected(id,iso)"),"resumen y detalle usan temperatura corregida");
assert.ok(html.includes("inmersiones del grupo en esta cala"),"frase de corrección en detalle técnico");
assert.ok(html.includes("temp:(()=>{const t=tempGet(p.id,valid)"),"snapshot guarda temperatura modelo");
assert.ok(html.includes("tempModel:(()=>{"),"pred del logbook guarda temperatura modelo");
assert.ok(html.includes("suitTxt(o.fondo)"),"traje con temperatura corregida");
console.log("temp logbook tests ok");
