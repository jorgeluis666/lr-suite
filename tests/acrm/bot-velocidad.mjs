// Velocidad del bot: cuándo se llama al revisor, qué ve y cuánto se espera antes de contestar.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const ts = readFileSync(new URL('../../supabase/functions/_shared/asistente.ts', import.meta.url), 'utf8');
const webhook = readFileSync(new URL('../../supabase/functions/whatsapp/index.ts', import.meta.url), 'utf8');

assert.match(webhook, /const ESPERA_TANDA_MS = 2000;/);
const revisar = ts.slice(ts.indexOf('export async function revisar('), ts.indexOf('export async function responder('));
assert.match(revisar, /criteriosParaRevisor\(ctx\)/, 'el revisor ve la Afinación de criterio');

const patron = new RegExp(ts.match(/const PIDE_REVISION =\s*\/(.+)\/;/)[1]);
const plano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
for (const t of ['Cuesta S/ 500', 'Te propongo el jueves', 'Queda anotado', 'Es sin costo', 'Te garantizo resultados', 'Te mando el link de pago']) {
  assert.ok(patron.test(plano(t)), t);
}
for (const t of ['¡Hola! ¿Cómo te llamas?', 'Entiendo. ¿Qué vende tu marca?']) {
  assert.ok(!patron.test(plano(t)), t);
}
console.log('✓ velocidad: espera corta, revisor solo cuando hace falta y con el criterio del equipo');
