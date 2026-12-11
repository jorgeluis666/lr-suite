-- Guardar el `referral` de Meta, para que la atribución de un lead a un anuncio se pueda auditar.
--
-- POR QUÉ. De los 12 leads de `meta_whatsapp` que hay hoy, 4 traen `anuncio_id` y 8 no, y no es un
-- fallo: ese campo sale del objeto `referral` que Meta añade solo al PRIMER mensaje de quien llegó
-- haciendo clic en un anuncio de Click-to-WhatsApp. Quien escribe al número por su cuenta no lo
-- trae. El problema es otro: del `referral` se guardaba únicamente `source_id`, y el evento crudo no
-- se archivaba en ninguna parte —`lr_acrm_meta_recibidos` tenía solo `(id, recibido_en)`—, así que
-- no había forma de comprobar después por qué un lead quedó sin anuncio, ni de ver qué más venía en
-- ese objeto. Sin eso no se puede construir el CAC por anuncio encima de esta mesa.
--
-- QUÉ GUARDA. El `referral` entero, y no el evento completo: el payload repite el nombre, el
-- teléfono y el texto del mensaje, que ya están en `lr_acrm_capturas` y en `lr_acrm_mensajes`. Esto
-- añade los datos del anuncio y ningún dato personal nuevo. Es null para quien llegó por su cuenta,
-- que es justo la diferencia que se quería poder mirar.
--
-- CÓMO. La función se parchea sobre su definición viva (`pg_get_functiondef`) en vez de reescribirla
-- entera: así no se pisa nada de lo que le añadieron el 9 de noviembre (el orden de eventos para la
-- atribución) ni el 9 por la noche (el hilo en `lr_acrm_mensajes`), y si el ancla no aparece la
-- migración para en seco en vez de dejar una versión vieja puesta.
--
-- El webhook que rellena este campo es `supabase/functions/acrm-meta/`, que se despliega con el
-- workflow «desplegar-funciones.yml». Hasta que se despliegue, la columna se queda en null y nada
-- se rompe: la función lee `p_evento->'referral'`, que no existe en los eventos de la versión
-- anterior.

begin;

alter table public.lr_acrm_meta_recibidos
  add column if not exists referral jsonb;

comment on column public.lr_acrm_meta_recibidos.referral is
  'El objeto referral tal como lo manda Meta, para auditar la atribución a un anuncio. Null si la persona no llegó por un anuncio.';

-- ── La función archiva el referral al deduplicar el evento ──────────────────────────────────────
do $patchear$
declare
  v_oid oid;
  v_def text;
  v_nuevo text;
  v_ancla constant text :=
    'INSERT INTO public.lr_acrm_meta_recibidos(id) VALUES(p_evento->>''id'') ON CONFLICT DO NOTHING;';
  v_puesto constant text :=
    'INSERT INTO public.lr_acrm_meta_recibidos(id,referral) VALUES(p_evento->>''id'',p_evento->''referral'') ON CONFLICT DO NOTHING;';
begin
  select p.oid into v_oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'lr_acrm_recibir_meta';

  if v_oid is null then
    raise notice 'lr_acrm_recibir_meta no está instalada en esta base: se omite';
    return;
  end if;

  v_def := pg_get_functiondef(v_oid);

  if position(v_puesto in v_def) > 0 then
    raise notice 'ya archivaba el referral: nada que hacer';
    return;
  end if;

  if position(v_ancla in v_def) = 0 then
    raise exception
      'La definición viva de lr_acrm_recibir_meta no contiene el INSERT que se esperaba: revísala antes de parchearla';
  end if;

  v_nuevo := replace(v_def, v_ancla, v_puesto);
  execute v_nuevo;
  raise notice 'lr_acrm_recibir_meta archiva ahora el referral de cada evento';
end $patchear$;

commit;

notify pgrst, 'reload schema';

-- Para ver que quedó, en el campo «comprobación» del workflow «Aplicar una migración»:
--   select (select count(*) from information_schema.columns
--            where table_schema = 'public' and table_name = 'lr_acrm_meta_recibidos'
--              and column_name = 'referral') as tiene_columna,
--          (select pg_get_functiondef(p.oid) like '%lr_acrm_meta_recibidos(id,referral)%'
--             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--            where n.nspname = 'public' and p.proname = 'lr_acrm_recibir_meta') as lo_archiva;
--
-- Y una vez desplegada la función y entrado un lead nuevo por anuncio:
--   select to_char(recibido_en, 'DD-MM HH24:MI') as cuando,
--          referral->>'source_type' as tipo, referral->>'source_id' as anuncio,
--          (select string_agg(k, ', ' order by k) from jsonb_object_keys(referral) k) as campos
--     from public.lr_acrm_meta_recibidos
--    where referral is not null order by recibido_en desc limit 10;
--
-- Esa última columna es la que dirá qué manda Meta de verdad en ese objeto, que hoy no se sabe.
