# Primer contacto automático de Power KPI

Quien se registra en el demo de Power KPI deja su teléfono y marca una casilla («Acepto que Agencia
Lima Retail me escriba por WhatsApp»). Con las dos cosas, el lead cae en el ACRM —canal **PowerKpi**—
y, pocos minutos después, el agente le manda **una plantilla de WhatsApp** que le dice quién escribe
y le ofrece dos caminos: que le cuenten cómo armar su tablero automático con sus datos, o una
reunión corta para resolver dudas. Lo que conteste lo atiende el agente de siempre.

Sin la casilla, el lead entra al CRM igual y **no se le escribe**.

## Cómo está armado

| Pieza | Dónde |
| --- | --- |
| Formulario con teléfono y casilla | Nexus (`views/board-signup.php`), repo aparte |
| Entrada al ACRM, cola y frenos | `supabase/migrations/20261212120000_acrm_primer_contacto.sql` |
| Cron que lanza el envío | `supabase/migrations/20261212121000_acrm_primer_contacto_cron.sql` |
| Envío de la plantilla | `supabase/functions/acrm-primer-contacto/` |
| Disparo por GitHub | `.github/workflows/acrm-primer-contacto.yml` |
| Prueba | `tests/acrm/primer-contacto.mjs` |

Es una **tanda permanente** («Power KPI · primer contacto», ver `20261201120000_acrm_tandas.sql`)
cuyos destinos nacen ya aprobados: la aprobación es el consentimiento de la propia persona, y queda
guardado en el destino (`consentimiento_en`, `consentimiento_fuente`). Se reutilizan los frenos de las
tandas y la forma de dejar en el hilo del lead el texto que recibió.

La clave del lead es `wa:<número del negocio>:<teléfono>`, la misma que reconstruye el webhook de
WhatsApp cuando esa persona escribe: su respuesta cae en **su** ficha y no abre una segunda. Quien ya
estaba en el ACRM por correo o por teléfono conserva su ficha y su canal.

## Lo que impide que salga mal

- **Apagado de fábrica.** `lr_acrm_primer_contacto_config.activo` es `false`. Nada sale hasta
  encenderlo, y eso solo después de que Meta apruebe la plantilla.
- **Caduca a las 48 horas.** Si el mensaje no pudo salir (interruptor, plantilla pendiente, fallo),
  pasado ese plazo ya no sale: escribirle a los cuatro días de pedir el demo no es lo que consintió.
- **Tope diario** (30 por defecto) para que un pico de altas no suelte decenas de plantillas y WhatsApp
  limite el número.
- **Si ya le escribió al agente** en las últimas 24 horas, no se le manda la plantilla encima.
- **Horario:** de 7 de la mañana a 9 de la noche de Lima, cada diez minutos, y solo si hay alguien
  esperando.
- Los mismos interruptores que callan al agente lo callan aquí (`bot_activo`, agente de WhatsApp
  apagado, lista de números permitidos para pruebas).
- Sin nombre al que saludar no entra en la cola: Meta no acepta una variable vacía.
- Si el mensaje salió pero no se pudo anotar en el hilo, no se reenvía: duplicarle un mensaje a una
  persona es peor que dejar uno sin anotar.
- El registro del workflow es público: solo imprime cifras, nunca teléfonos ni nombres.

## Para ponerlo en marcha, en este orden

1. **Aplicar las dos migraciones** con el workflow «Aplicar una migración».
2. **Crear la plantilla** en Meta (desde el panel de plantillas de la Agenda o desde ManyChat). Una sola
   variable, el primer nombre. Propuesta de texto, sin precios ni promesas:

   > Hola {{1}}, te escribe el asistente de Agencia Lima Retail. Vimos que te registraste para ver el
   > tablero de demostración de Power KPI. ¿Quieres que te cuente cómo armar el tuyo de forma
   > automática con tus propios datos, o prefieres que agendemos una reunión corta para resolver tus
   > dudas? Respóndeme por aquí.

   Nombre sugerido: `pk_primer_contacto`, idioma `es`. Meta decide la categoría (probablemente
   Marketing) y puede tardar. Si la aprueba con otro nombre:
   `UPDATE public.lr_acrm_tandas SET plantilla = '<nombre>' WHERE nombre = 'Power KPI · primer contacto';`
3. **Desplegar la función** con «Desplegar funciones de Supabase» → `acrm-primer-contacto`.
4. **Simular**: lanzar «Primer contacto de Power KPI» con `simulacion`. Debe decir `activo: false` y las
   cifras.
5. **Probar con un solo número**: poner el número propio en la lista de números permitidos de la
   Agenda, registrarse en el demo con la casilla marcada y encender el interruptor:
   `UPDATE public.lr_acrm_primer_contacto_config SET activo = true;`
6. Quitar la lista de pruebas cuando funcione.

Para detenerlo en cualquier momento: `UPDATE public.lr_acrm_primer_contacto_config SET activo = false;`.

## Lo que el agente tiene que saber (conocimiento, se edita en el panel de la Agenda)

El agente entra a esa conversación con la plantilla ya en el hilo y la ficha del lead (canal PowerKpi)
delante, pero **solo sabrá vender Power KPI si su conocimiento lo explica**. Esas piezas son datos del
panel, no código, y siguen las reglas del filtro: números en letras, sin precios ni «gratis», «descuento»
o «promoción». Falta redactarlas y revisarlas con quien las firma.

## Pendiente conocido

- **Baja.** El agente no tiene hoy un flujo para «no me escriban más». Antes de abrir esto a todo el
  público, una pieza de conocimiento tiene que indicarle que lo confirme y avise al equipo, y conviene
  marcar a esa persona para que ninguna tanda le vuelva a escribir.
