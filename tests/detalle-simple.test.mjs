import {readFileSync} from 'fs';import assert from 'assert';
const s=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const glance=s.indexOf('class="glance"'),tech=s.indexOf('<details class="tech">'),models=s.indexOf('Modelo de oleaje');
assert(glance>0&&tech>glance&&models>tech,'resumen antes que detalle técnico plegado, modelos dentro');
assert(!/<details class="tech" open/.test(s),'detalle técnico cerrado por defecto');
for(const t of ['Veredicto','Entrada / salida difíciles','Visibilidad','Viento','Ver detalle técnico'])assert(s.includes(t),t);
assert(/overflow-wrap:anywhere/.test(s)&&/minmax\(92px,auto\) 1fr/.test(s),'filas móviles sin desborde');
console.log('detalle simple tests ok');
