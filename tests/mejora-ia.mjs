// La lista cerrada de «Mejora con IA»: qué acepta, qué rechaza y qué acaba escribiendo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { revisarCambios, contextoActual } from "../supabase/functions/_shared/mejora-ia.mjs";

const actual = () => ({
  config: { horario: { 1: [["15:00", "19:00"]], 2: [["09:00", "19:00"]] }, tope_respuestas: 5 },
  estandares: { tono: "cercano", siempre: ["Saluda"], nunca: [], derivar_si: [], requisitos_cita: [] },
  reglas: { reserva: { siempre: ["Pide el correo"], nunca: [] } },
  conocimiento: [{ id: "a1", tipo: "servicio", titulo: "Meta Ads", contenido: "Sí hacemos Meta Ads.", activo: true }],
  criterios: [],
});

test("el horario cambia solo los días pedidos", () => {
  const r = revisarCambios([{ tipo: "ajuste", campo: "horario", valor: { 1: [["09:00", "19:00"]], 2: [] } }], actual());
  assert.ok(r.ok, r.errores?.join(" "));
  assert.deepEqual(r.plan.config.horario, { 1: [["09:00", "19:00"]] });
});

test("dos líneas nuevas en la misma lista se suman", () => {
  const r = revisarCambios([
    { tipo: "lista", lista: "siempre", accion: "agregar", texto: "Responde corto" },
    { tipo: "lista", lista: "siempre", accion: "agregar", texto: "Trata de tú" },
  ], actual());
  assert.deepEqual(r.plan.estandares.siempre, ["Saluda", "Responde corto", "Trata de tú"]);
});

test("un precio que nadie escribió no entra; el que escribió el equipo, sí", () => {
  const cambio = [{ tipo: "conocimiento", accion: "agregar", categoria: "precio", titulo: "Mensualidad", contenido: "Desde S/ 1,500 al mes." }];
  assert.equal(revisarCambios(cambio, actual()).ok, false);
  assert.equal(revisarCambios(cambio, actual(), { textoEquipo: "la mensualidad es desde S/ 1500" }).ok, true);
  assert.equal(revisarCambios(cambio, actual(), { textoEquipo: "son S/ 15000" }).ok, false);
});

test("quitar del conocimiento apaga la ficha, no la borra", () => {
  const r = revisarCambios([{ tipo: "conocimiento", accion: "quitar", id: "a1" }], actual());
  assert.deepEqual(r.plan.filas, [{ tabla: "conocimiento", op: "editar", id: "a1", datos: { activo: false } }]);
});

test("repetir al aplicar no duplica; al proponer, avisa", () => {
  const cambio = [{ tipo: "regla_momento", lista: "reserva", polaridad: "siempre", accion: "agregar", texto: "Pide el correo" }];
  assert.equal(revisarCambios(cambio, actual()).ok, false);
  assert.deepEqual(revisarCambios(cambio, actual(), { aplicando: true }).plan.momentos.reserva.siempre, ["Pide el correo"]);
});

test("lo que no está en la lista cerrada se rechaza entero", () => {
  const r = revisarCambios([
    { tipo: "ajuste", campo: "tono", valor: "Directo y amable" },
    { tipo: "ajuste", campo: "calendar_id", valor: "otro" },
  ], actual());
  assert.equal(r.ok, false);
});

test("el modelo lee cada ficha entera: si la ve cortada, al editarla borra el final", () => {
  const contenido = `${"a".repeat(1900)} FINAL`;
  const texto = contextoActual({ config: {}, estandares: {}, reglas: {}, criterios: [], conocimiento: [{ id: 1, tipo: "servicio", titulo: "E", contenido }] });
  assert.match(texto, /FINAL/);
});
