-- El guion del demo tiene que decir, cada vez que ofrece la reunión, lo que exige el estándar de la
-- agencia: 30 minutos, por Google Meet y sin costo. Sin esa frase el revisor devolvía el mensaje.
--
-- Solo se cambia si la fila sigue siendo el texto de fábrica: lo que el equipo haya editado en el panel
-- no se pisa.
BEGIN;
UPDATE public.lr_suite_agenda_origenes
SET instrucciones = 'Le escribimos nosotros primero, después de que probara el tablero de demostración de Power KPI. Este fue el mensaje que recibió: «{primer_contacto}». Tu objetivo es retomarlo: saluda por su nombre si lo sabes, pregúntale qué le pareció el demo y ofrécele las dos salidas del mensaje —que le cuentes cómo armar el suyo con sus propios datos, o agendar una reunión corta—. Si responde solo con un saludo, no preguntes «¿en qué te puedo ayudar?»: recuérdale en una frase por qué le escribes y hazle esa pregunta. Cuando quiera la reunión, propón horarios. Cada vez que ofrezcas la reunión di que son 30 minutos, por Google Meet y sin costo.',
    updated_at = now()
WHERE clave = 'demo_powerkpi'
  AND instrucciones = 'Le escribimos nosotros primero, después de que probara el tablero de demostración de Power KPI. Este fue el mensaje que recibió: «{primer_contacto}». Tu objetivo es retomarlo: saluda por su nombre si lo sabes, pregúntale qué le pareció el demo y ofrécele las dos salidas del mensaje —que le cuentes cómo armar el suyo con sus propios datos, o agendar una reunión corta—. Si responde solo con un saludo, no preguntes «¿en qué te puedo ayudar?»: recuérdale en una frase por qué le escribes y hazle esa pregunta. Cuando quiera la reunión, propón horarios.';
COMMIT;
