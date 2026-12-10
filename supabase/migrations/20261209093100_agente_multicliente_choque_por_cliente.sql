-- ============================================================================
-- Multicliente del Agente de WhatsApp · la restricción anti-choque, por cliente
--
-- «Dos citas confirmadas no pueden pisarse» lo garantiza la base y no el código, y eso está bien.
-- El problema es que lo garantizaba **globalmente**: con dos clientes atendidos desde aquí, una
-- cita confirmada de uno bloquearía esa misma hora para el otro, y el bot del segundo ofrecería
-- horarios que la base le va a rechazar. El cliente lo viviría como un bot que promete y no cumple.
--
-- Va en su propio archivo, separado de 20261209093000, por una razón concreta: necesita la
-- extensión `btree_gist` (comparar un uuid con `=` dentro de un índice gist), que Supabase tiene y
-- **PGlite no**. Las pruebas del repositorio corren sobre PGlite, así que si esto estuviera en la
-- migración grande, esa migración no se podría probar. Partirlo deja el archivo grande cubierto por
-- las pruebas y este, que son quince líneas, legible de una sola lectura.
--
-- Aplicar DESPUÉS de 20261209093000_agente_multicliente.sql, que es la que crea `tenant_id`.
-- Se aplica con el workflow «Aplicar una migración». Es idempotente.
-- ============================================================================

-- En transacción, como el resto. create extension y la restricción de exclusión admiten las dos
-- ir dentro; lo que separa este archivo del anterior no es la transacción, es que PGlite no tiene
-- btree_gist y así la migración grande se puede probar.
BEGIN;

create extension if not exists btree_gist;

do $choque_por_cliente$
begin
  if to_regclass('public.lr_suite_agenda_citas') is null then
    raise exception 'Falta public.lr_suite_agenda_citas. Ejecuta antes src/modules/agenda/BBDD/agenda.sql';
  end if;

  if not exists (
    select 1 from pg_attribute
    where attrelid = 'public.lr_suite_agenda_citas'::regclass
      and attname = 'tenant_id' and not attisdropped
  ) then
    raise exception
      'Falta la columna tenant_id. Aplica antes 20261209093000_agente_multicliente.sql';
  end if;

  -- La vieja es global; la nueva lleva el cliente dentro. Se sueltan por nombre las dos posibles
  -- para que repetir el archivo no deje ninguna duplicada ni falle.
  alter table public.lr_suite_agenda_citas
    drop constraint if exists lr_suite_agenda_citas_sin_choque;
  alter table public.lr_suite_agenda_citas
    drop constraint if exists lr_suite_agenda_citas_sin_choque_por_cliente;

  alter table public.lr_suite_agenda_citas
    add constraint lr_suite_agenda_citas_sin_choque_por_cliente
    exclude using gist (tenant_id with =, (tstzrange(inicio, fin, '[)')) with &&)
    where (estado = 'confirmada');
end $choque_por_cliente$;

COMMIT;
