// Que el mes del marcador se pida siempre en hora de Lima. Ver lib-mes.mjs para el porqué.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {mesDeLima} from './lib-mes.mjs';

test('el mes se pide en la zona de Lima, no en la del servidor',()=>{
 assert.equal(mesDeLima(new Date('2027-01-01T00:01:00Z')),'2026-12-01','recién pasada la medianoche UTC, en Lima es 31 de diciembre');
 assert.equal(mesDeLima(new Date('2027-01-01T04:59:00Z')),'2026-12-01','hasta las 05:00 UTC en Lima sigue siendo diciembre');
 assert.equal(mesDeLima(new Date('2027-01-01T05:00:00Z')),'2027-01-01','a las 05:00 UTC empieza enero en Lima');
 assert.equal(mesDeLima(new Date('2027-01-15T12:00:00Z')),'2027-01-01','a mitad de mes no hay duda');
 assert.equal(mesDeLima(new Date('2026-12-01T03:00:00Z')),'2026-11-01','el 30 de noviembre de noche en Lima');
 const antes=process.env.TZ; process.env.TZ='Asia/Tokyo';
 assert.equal(mesDeLima(new Date('2027-01-01T00:01:00Z')),'2026-12-01','la zona la fija el formateador, no el proceso');
 if(antes===undefined) delete process.env.TZ; else process.env.TZ=antes;
});

test('nadie saca del reloj un mes para el marcador sin fijar la zona',()=>{
 // No exige una forma concreta: cotizaciones.mjs ya lo hacía bien por su cuenta, nombrando la zona,
 // y así lleva desde que alguien tropezó con esto antes. Lo que se prohíbe es lo que rompió el CI:
 // sacar el mes del reloj sin decir en qué zona. Los que lo recortan en SQL con date_trunc sobre
 // now() quedan fuera a propósito: nexus.mjs y prospectos.mjs solo miran «sin_tocar», que no filtra
 // por mes, así que el desfase no los toca.
 const aqui=import.meta.dirname;
 const mios=['mes-de-lima.mjs','lib-mes.mjs'];
 const llaman=fs.readdirSync(aqui)
  .filter((f)=>f.endsWith('.mjs')&&!mios.includes(f))
  .filter((f)=>fs.readFileSync(path.join(aqui,f),'utf8').includes('lr_acrm_marcador'));
 assert.ok(llaman.length>=5,'si ya casi nadie llama al marcador, repasar esta guarda: '+llaman.join(', '));
 for(const f of llaman){
  const t=fs.readFileSync(path.join(aqui,f),'utf8');
  const delReloj=/new Date\(\)[^;\n]*(?:slice\(0, ?7\)|getMonth\(\))/.test(t)
   ||/(?:slice\(0, ?7\)|getMonth\(\)[^;\n]*)[^;\n]*new Date\(\)/.test(t);
  // Importarlo no basta: hay que usarlo. Si alguien reescribe el cálculo a mano, el import se queda
  // huérfano y la guarda se daría por contenta.
  if(t.includes("from './lib-mes.mjs'")) assert.match(t,/mesDeLima\(/,
   `${f} importa mesDeLima y no lo llama: el mes se está calculando a mano otra vez`);
  if(!delReloj) continue;
  assert.ok(t.includes("from './lib-mes.mjs'")||t.includes('America/Lima'),
   `${f} arma el mes del marcador desde el reloj sin fijar la zona: en UTC, las cinco primeras `
   +`horas del día 1 pide un mes y el marcador mide otro. Usa mesDeLima de lib-mes.mjs.`);
  assert.doesNotMatch(t,/new Date\(\)\.toISOString\(\)\.slice\(0, ?7\)/,
   `${f} recorta el mes en UTC, y el marcador recorta en Lima`);
 }
});

test('el panel de verdad elige el mes en hora de Lima',()=>{
 // Lo que ve el cliente; los tests se arreglaron copiando de aquí, así que aquí se vigila.
 const panel=fs.readFileSync(path.join(import.meta.dirname,'../../src/modules/prospeccion/acrm-panel.js'),'utf8');
 assert.match(panel,/month\s*=\s*lima\(new Date\(\)\)/,'el panel saca el mes de «lima», no del reloj del navegador');
 assert.match(panel,/const lima\s*=.*America\/Lima/,'y «lima» sigue fijando la zona');
});
