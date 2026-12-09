# BBDD · Agentes IA

Las migraciones viven en `supabase/migrations` y se aplican a mano en el editor SQL del panel de
Supabase (pegar entera → Run). El aviso de RLS que sale al final es falso: lo dispara el bloque DO,
no la tabla.

| Migración                                  | Qué trae                                                     |
| ------------------------------------------ | ------------------------------------------------------------ |
| `20261111093000_agentes_uso.sql`            | `lr_suite_agente_uso` (una fila por llamada) y su resumen.   |
| `20261112093000_agentes_catalogo.sql`       | `lr_suite_agente`, `lr_suite_agente_recurso` y el tablero.    |
| `20261113021500_agentes_marco_y_serie.sql`  | La columna `marco` y la serie de gasto por agente en el panel. |
| `20261209020000_agente_uso_conversacion.sql` | `wa_id` y `audio_bytes` en el registro de uso, y el agente `voz` en el catálogo. |

## Tablas

- **`lr_suite_agente`** — el catálogo. La clave es la misma que la Edge Function escribe en el
  registro de uso, para que recibo y ficha hablen del mismo agente sin tabla intermedia.
- **`lr_suite_agente_recurso`** — prompts, documentos y enlaces de cada agente. Un recurso vacío no
  se guarda: el prompt necesita texto, el enlace necesita URL, el documento vale con cualquiera.

Ninguna de las dos la toca el navegador: ni `SELECT`. Todo pasa por funciones `SECURITY DEFINER`.

### Lo que cuesta una conversación, no solo un mes

`lr_suite_agente_uso` guarda además **`wa_id`**, la conversación de WhatsApp que provocó la llamada,
y **`audio_bytes`**, el tamaño del audio en la transcripción. Sin el `wa_id` solo se puede sumar el
mes; con él se puede sumar **una** conversación, y esa es la diferencia que importa: una de veinte
mensajes con tres notas de voz cuesta del orden de diez veces una de dos mensajes, y el promedio
esconde justo eso. Va nulo en los agentes que no hablan con nadie de fuera.

El agente **`voz`** es la transcripción de las notas de voz, y es el único que no llama a Anthropic:
llama a Gemini. Por eso su fila lleva el costo en **cero a propósito** —no sabemos lo que Google
cobra por ese modelo, y la tabla de precios es de Anthropic, así que calcularlo ahí le pondría el
precio de Claude a una llamada de Gemini—. La llamada **se cuenta** y los bytes quedan guardados:
con la tarifa real delante, el costo de lo ya registrado se saca de ahí. Es el mismo criterio que
ya se usa con la ejecución de código, que se cuenta y no se cobra.

Su interruptor `activo` del catálogo **sí apaga algo**: `_shared/voz.ts` lo consulta antes de llamar
a Google, y apagado las notas de voz se derivan al equipo sin transcribir, como antes de que esto
existiera.

## Funciones

| Función                                  | Para qué                                                        |
| ---------------------------------------- | --------------------------------------------------------------- |
| `lr_suite_agentes_panel(p_dias)`          | La lista: catálogo + conteo de recursos + gasto. Sin el texto.  |
| `lr_suite_agente_ficha(p_clave, p_dias)`  | La ficha: recursos completos, gasto por tipo de llamada y las últimas diez. |
| `lr_suite_agente_guardar(p_datos)`        | Alta y edición de un agente del catálogo.                        |
| `lr_suite_agente_recurso_op(p_accion, p_datos)` | `crear`, `editar`, `alternar` y `borrar` un recurso.       |

El nombre de la última lleva `_op` a propósito: una función que se llamara igual que la tabla puede
chocar con el tipo compuesto que la tabla crea.

Las Edge Functions leen `lr_suite_agente_recurso` directamente con la `service_role`, que no pasa
por RLS, desde `supabase/functions/_shared/recursos.ts`.

## Comprobación después de aplicar

```sql
SELECT jsonb_pretty(public.lr_suite_agentes_panel(30));
SELECT jsonb_pretty(public.lr_suite_agente_ficha('pendientes', 30));
```
