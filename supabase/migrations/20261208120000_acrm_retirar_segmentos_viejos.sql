-- Se retiran los ocho segmentos del modelo anterior.
--
-- 20261207140000 los dejó desactivados (activa = false) para no tocar la historia. El equipo pidió
-- limpiarlos del todo y quedarse solo con los de por tiempo —caliente, tibio y frío— y los que
-- dejan fuera a un lead (ya tiene reunión, en conversación, con una persona, no contactar).
--
-- Qué se borra: las ocho filas del catálogo y las asignaciones que quedaban apuntando a ellas
-- (también las fijadas a mano: la etiqueta ya no existe, y el lead lo vuelve a clasificar la
-- actualización de las 6:00).
--
-- Qué NO se borra, a propósito:
--   · lr_acrm_etiqueta_historia: es el registro de por qué se le escribió a cada lead. Sus
--     columnas son texto, sin llave a este catálogo, así que no estorba.
--   · lr_acrm_tandas y sus destinos: son los envíos que ya salieron, y los frenos de «un
--     reenganche por tramo» y de espera los leen.

BEGIN;

DELETE FROM public.lr_acrm_lead_etiqueta
WHERE etiqueta IN ('wa_lead_nuevo', 'wa_react_reunion_pendiente', 'wa_react_cotizacion_enviada',
                   'wa_react_consulta_sin_precio', 'wa_react_curso_ads', 'wa_frio_sin_contexto',
                   'wa_aparcado_sin_respuesta', 'wa_agotado_no_enviar');

DELETE FROM public.lr_acrm_etiquetas
WHERE id IN ('wa_lead_nuevo', 'wa_react_reunion_pendiente', 'wa_react_cotizacion_enviada',
             'wa_react_consulta_sin_precio', 'wa_react_curso_ads', 'wa_frio_sin_contexto',
             'wa_aparcado_sin_respuesta', 'wa_agotado_no_enviar');

COMMIT;
