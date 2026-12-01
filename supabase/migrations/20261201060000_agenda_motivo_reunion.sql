-- Por qué la reunión le conviene al cliente, en sus propias palabras.
--
-- El tope de respuestas hacía su trabajo pero se notaba el freno: el asistente dejaba de explicar
-- y proponía la llamada, y eso, dicho sin más, suena a negativa. «Eso lo vemos en la reunión» es
-- un portazo educado si no va acompañado del motivo, y el prospecto lee que le están escondiendo
-- algo para hacerle entrar en un embudo.
--
-- Con el motivo escrito, la misma frase cambia de signo: no es que no se lo quieran contar, es
-- que por chat no se puede contar bien. Va en la configuración y no en el código porque es
-- argumento comercial —cambia según lo que la agencia quiera vender— y porque el equipo tiene que
-- poder afinarlo sin desplegar nada.

BEGIN;

ALTER TABLE public.lr_suite_agenda_config
  ADD COLUMN IF NOT EXISTS motivo_reunion text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.lr_suite_agenda_config.motivo_reunion IS
  'Por qué la llamada le sirve más al cliente que seguir por chat. Entra en el prompt; vacío, manda la frase del código.';

UPDATE public.lr_suite_agenda_config
SET motivo_reunion =
  'En la llamada miramos juntos tu cuenta y lo que ya estás haciendo, y sales con una idea ' ||
  'concreta de qué cambiaría y qué puedes esperar. Por chat solo se puede hablar en general, ' ||
  'y lo general no sirve para decidir.'
WHERE app_id = 'lr-suite-agenda' AND btrim(coalesce(motivo_reunion, '')) = '';

COMMIT;

NOTIFY pgrst, 'reload schema';
