// El Registro muestra cuánto tardó cada respuesta, paso por paso.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const pantalla = readFileSync(new URL('../../src/modules/lista-pendientes/agentes-pantalla.js', import.meta.url), 'utf8');
const desde = pantalla.indexOf('function agentesWaTiempos(');
const hasta = pantalla.indexOf('function agentesWaEventos(');
const tiempos = new Function(`${pantalla.slice(desde, hasta)}; return agentesWaTiempos;`)();

assert.equal(
  tiempos({total: 6200, espera: 2000, datos: 300, modelo: 2400, llamadas: 1, revisor: 0, envio: 600}),
  '6,2 s en total · espera 2,0 · datos 0,3 · redactar 2,4 (1 llamada) · revisar no hizo falta · enviar 0,6'
);
const webhook = readFileSync(new URL('../../supabase/functions/whatsapp/index.ts', import.meta.url), 'utf8');
assert.match(webhook, /ms: tiempos/);
assert.match(tiempos({total: 9000, recibir: 700, espera: 2300}), /recibir 0,7 · espera 2,3/);
// El alta en el CRM corre a la vez que la espera de tanda, no antes.
assert.match(webhook, /Promise\.all\(\[\s*asegurarLeadAcrm\([^\n]*\n\s*new Promise\(\(listo\) => setTimeout\(listo, ESPERA_TANDA_MS\)\)/);
console.log('✓ tiempos: cada respuesta deja sus pasos y el Registro los muestra');
