import {readFileSync} from 'fs';import assert from 'assert';
const s=readFileSync(new URL('../index.html',import.meta.url),'utf8');
// cortes documentados en constantes
assert(/const RISK_CUTS=\[0\.20,0\.45\],RISK_TXT=\["Fácil","Con cuidado","Difícil"\]/.test(s),'cortes y palabras');
const m=s.match(/const riskLv=p=>[^;]+;/);assert(m,'riskLv presente');
const RISK_CUTS=[0.20,0.45];const riskLv=eval(m[0].replace('const riskLv=','').replace(/;$/,''));
assert.equal(riskLv(0),0);assert.equal(riskLv(0.19),0);
assert.equal(riskLv(0.20),1);assert.equal(riskLv(0.45),1);
assert.equal(riskLv(0.46),2);assert.equal(riskLv(1),2);
// resumen: pastillas, sin porcentajes; detalle técnico: porcentaje exacto conservado
const glance=s.slice(s.indexOf('class="glance"'),s.indexOf('<details class="tech">'));
assert(glance.includes('riskPill("Entrada",r.risk.entrada)')&&glance.includes('riskPill("Salida",r.risk.salida)'),'pastillas en resumen');
assert(!/risk\.(entrada|salida)\*100/.test(glance),'sin % en resumen');
const tech=s.slice(s.indexOf('<details class="tech">'));
assert(/Entrada \/ salida difíciles<\/dt><dd><strong>\$\{Math\.round\(r\.risk\.entrada\*100\)\} %/.test(tech),'% exacto en detalle técnico');
assert(tech.includes('salidaLo')&&tech.includes('heq'),'intervalo y energía en detalle técnico');
// palabra siempre junto al color
assert(/riskpill \$\{LV\[riskLv\(p\)\]\}">\$\{RISK_TXT\[riskLv\(p\)\]/.test(s),'pastilla con color y palabra');
console.log('semaforo entrada/salida tests ok');
