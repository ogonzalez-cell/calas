import assert from "node:assert/strict";import fs from "node:fs";
const html=fs.readFileSync("index.html","utf8");
const fn=html.match(/function visRange\(split\)\{[\s\S]*?\n\}\nconst visRangeTxt=[^;]+;/)[0];
const {visRange,visRangeTxt}=eval(fn+"; ({visRange,visRangeTxt})");
// Casos variados: arriba y abajo (redondeados como se muestran) dentro del rango.
for(const sup of [1,2.4,4.5,6,7,9.6,15,22,30])
 for(const fon of [1,1.6,3.5,5,6,8.4,12,18,30]){
  const rg=visRange({sup,fon});
  assert.ok(Math.round(sup)>=rg.lo&&Math.round(sup)<=rg.hi,`sup ${sup} en ${rg.lo}-${rg.hi}`);
  assert.ok(Math.round(fon)>=rg.lo&&Math.round(fon)<=rg.hi,`fon ${fon} en ${rg.lo}-${rg.hi}`);
  assert.ok(rg.v>=Math.min(sup,fon)&&rg.v<=Math.max(sup,fon),"valor central entre fondo y superficie");
 }
// Ejemplo de Oliver: 7 arriba y 6 abajo => rango 6-7, no 4-10.
assert.equal(visRangeTxt(visRange({sup:7,fon:6})),"6–7");
assert.equal(visRangeTxt(visRange({sup:7.2,fon:6.8})),"7");
// Cuadrícula, resumen y detalle usan la misma cuenta (visModel + visRangeTxt).
assert.ok((html.match(/visRangeTxt\(ve\)/g)||[]).length>=2,"cuadrícula y detalle técnico con visRangeTxt");
assert.ok(html.includes("visRangeTxt(ve0)"),"resumen con visRangeTxt");
assert.ok(!/\$\{ve\.lo\}–\$\{ve\.hi\} m|\$\{ve0\.lo\}–\$\{ve0\.hi\} m/.test(html),"sin rango antiguo suelto");
// El modelo antiguo solo en snapshot/base, no mezclado en la cifra mostrada.
assert.ok(html.includes("base:{v:base.v,lo:base.lo,hi:base.hi,split:split0}"),"base guardada en snapshot");
console.log("vis coherencia tests ok");
