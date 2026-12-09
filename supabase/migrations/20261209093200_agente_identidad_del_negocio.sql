-- El Agente de WhatsApp: quién dice ser.
--
-- El bot lleva escrito en el prompt a qué negocio pertenece: «Agencia Lima Retail», sus cuatro
-- servicios, que el asesor se llama Diego y que lo que cierra es «una llamada de exploración de 30
-- minutos». Con un solo cliente eso era lo correcto. Con dos, es el primer sitio donde el bot de un
-- cliente se presenta como otro.
--
-- Son cuatro frases, y van donde ya está el resto del guion: en la configuración, que el equipo
-- edita desde el panel. Igual que `motivo_reunion`.
--
-- Las columnas nacen VACÍAS a propósito, y el código deja hoy la frase de Lima Retail cuando la fila
-- está vacía. Dos razones: el repositorio es público y las frases de un negocio no se escriben en
-- una migración, y mientras nadie las rellene el bot de Lima Retail sigue diciendo exactamente lo
-- que decía ayer, letra por letra. Nada de esto cambia su comportamiento.
--
-- Al dar de alta un cliente nuevo hay que rellenar las cuatro. Sin eso, su bot se presentaría como
-- la agencia, que es justo el error que esta migración existe para cerrar.

-- En transacción, como el resto. Son cuatro columnas con valor por defecto: si algo fallara, no
-- quedarían dos puestas y dos no.
BEGIN;

alter table public.lr_suite_agenda_config
  add column if not exists negocio_nombre text not null default '',
  add column if not exists negocio_servicios text not null default '',
  add column if not exists asesor_nombre text not null default '',
  add column if not exists cita_nombre text not null default '';

comment on column public.lr_suite_agenda_config.negocio_nombre is
  'Cómo se llama el negocio en el prompt. Vacío: la frase de Lima Retail que lleva el código.';
comment on column public.lr_suite_agenda_config.negocio_servicios is
  'Lo que vende, en una línea y separado por comas. Vacío: la frase de Lima Retail.';
comment on column public.lr_suite_agenda_config.asesor_nombre is
  'A quién dice que pasa la conversación y con quién es la cita. Vacío: la frase de Lima Retail.';
comment on column public.lr_suite_agenda_config.cita_nombre is
  'Cómo se llama lo que cierra, por ejemplo «llamada de 30 minutos». Vacío: la de Lima Retail.';

COMMIT;
