-- El semáforo de ventas en la bandeja: cómo de cerca está cada persona de comprar.
--
-- ── Qué es ──────────────────────────────────────────────────────────────────────────────────────
-- Un color por conversación —verde, amarillo o gris— que ordena la bandeja por quién está a punto
-- de cerrar. Verde: pidió el precio final, la cuenta, la dirección o quiere reunirse. Amarillo:
-- interesada, pregunta detalles o compara. Gris: saluda o consulta en general.
--
-- ── Quién lo pone ───────────────────────────────────────────────────────────────────────────────
-- El asistente, al responder. Cierra su texto con una marca —[FLAG: LEAD_VERDE] y sus dos
-- hermanas— que supabase/functions/_shared/asistente.ts lee y QUITA antes de enviar: el cliente no
-- la ve nunca. Cuesta unos pocos tokens de salida y ninguna llamada más al modelo.
--
-- No es una regla que se pueda calcular en la base, y por eso no hay aquí ningún trigger que lo
-- deduzca: depende de lo que la persona dijo, no de cuántos mensajes lleva ni de qué etapa tiene.
--
-- ── Por qué 'gris' y no null ────────────────────────────────────────────────────────────────────
-- 'gris' ES un valor: «todavía no se sabe». Si fuera null, la bandeja tendría que distinguir entre
-- «gris» y «sin dato», que para quien mira la pantalla es exactamente lo mismo. Las conversaciones
-- que ya existen nacen en gris con el default, así que nadie se queda sin color.
--
-- ── Qué pasa hasta que se despliegue el webhook ─────────────────────────────────────────────────
-- Esta migración y el código de la bandeja pueden ir por delante sin romper nada: todas las
-- conversaciones se quedan en gris, que es lo que la bandeja ya dibuja hoy (gris no pinta punto).
-- El color empieza a moverse cuando se despliegue a mano la función «whatsapp», que es la que
-- escribe la columna. Ese orden es a propósito: el webhook contesta a clientes reales y no se
-- actualiza solo, como dice .github/workflows/desplegar-funciones.yml.
--
-- Es idempotente: volver a ejecutarlo no hace nada nuevo.

begin;

alter table public.lr_suite_agenda_conversaciones
  add column if not exists semaforo text not null default 'gris',
  add column if not exists semaforo_at timestamptz;

-- Se quita y se vuelve a poner para que reejecutar el archivo deje la restricción como dice aquí,
-- aunque alguien la hubiera tocado a mano en el panel.
alter table public.lr_suite_agenda_conversaciones
  drop constraint if exists lr_suite_agenda_conversaciones_semaforo_valido;
alter table public.lr_suite_agenda_conversaciones
  add constraint lr_suite_agenda_conversaciones_semaforo_valido
  check (semaforo in ('verde', 'amarillo', 'gris'));

comment on column public.lr_suite_agenda_conversaciones.semaforo is
  'Semáforo de ventas: verde (lista para cerrar), amarillo (interesada), gris (sin intención clara). Lo pone el asistente.';
comment on column public.lr_suite_agenda_conversaciones.semaforo_at is
  'Cuándo se puso ese color. Un «verde» de hace tres semanas dice menos que uno de esta mañana.';

-- La bandeja filtra por color dentro de las conversaciones abiertas y ordenadas por fecha. Sin
-- este índice, «Listos para cerrar» con mil conversaciones recorre la tabla entera.
create index if not exists lr_suite_agenda_conversaciones_semaforo_idx
  on public.lr_suite_agenda_conversaciones(semaforo, ultimo_mensaje_at desc)
  where semaforo <> 'gris';

commit;

-- ── Comprobación, de solo lectura ───────────────────────────────────────────────────────────────
--
--   select semaforo, count(*)
--     from public.lr_suite_agenda_conversaciones
--    group by semaforo order by 2 desc;
--
-- Recién aplicada, todo sale en 'gris': es lo correcto, nadie ha escrito la columna todavía.
