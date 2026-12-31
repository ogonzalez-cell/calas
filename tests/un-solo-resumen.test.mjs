import {readFileSync} from 'fs';import assert from 'assert';
const s=readFileSync(new URL('../index.html',import.meta.url),'utf8');
// Un solo resumen: la tarjeta glance; sin tarjeta cexp bajo brújula ni resumen bajo el 3D
assert(!s.includes('id="cexp"'),'sin resumen bajo la brújula');
assert(!s.includes('$("cexp")'),'sin escritura del resumen duplicado');
assert((s.match(/class="glance"/g)||[]).length===1,'una sola tarjeta resumen');
const c3=s.slice(s.indexOf('$("cexp3d").innerHTML=corrTxt'),s.indexOf('$("cexp3d").innerHTML=corrTxt')+120);
assert(c3.includes('corrTxt'),'bajo el 3D solo la corriente de las partículas');
for(const t of ['LVTXT[lvD]','Ola en la cala','vientoNombre'])assert(!c3.includes(t),'sin duplicar '+t+' bajo el 3D');
// Agua/traje en el resumen único; detalle por profundidades y webcam en el técnico
const glance=s.slice(s.indexOf('class="glance"'),s.indexOf('<details class="tech">'));
assert(glance.includes('tempRow(cur.id'),'agua/traje compacto en el resumen');
const tech=s.slice(s.indexOf('<details class="tech">'));
assert(tech.includes('tempTxt(cur.id')&&tech.includes('camTxt(cur.id'),'detalle agua/webcam en el técnico');
console.log('un solo resumen tests ok');
assert(s.includes('columna mezclada'),'perfil homogéneo se presenta como columna mezclada');
assert(s.includes('MEDSEA 4,2 km'),'fuente temperatura citada sin falsa precisión');
