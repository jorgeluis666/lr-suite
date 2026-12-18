-- Cuándo avisó Meta que el primer contacto se entregó y se leyó. Lo anota acrm-meta cruzando el
-- id del mensaje (wa_message_id); la fila de quien no recibió nada se queda en null.
alter table public.lr_acrm_tanda_destinos
  add column if not exists entregado_en timestamptz,
  add column if not exists leido_en timestamptz;
