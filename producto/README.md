# Esquema del producto (agente.limaretail.com)

**Este esquema ya no vive aquí.** La fuente única de verdad del instalador y de todos sus SQL es el repo del
Agente: <https://github.com/jorgeluis666/agente-lima-retail> (carpeta `producto/BBDD/` y `supabase/sql/`).

LR Suite y el Agente son proyectos independientes, cada uno con su propio proyecto de Supabase:

| Proyecto | Supabase (`project_ref`) |
|---|---|
| LR Suite (`lr-suite-pendientes`) | `brfsipssqfsuoplxxcth` |
| Agente Lima Retail | `dnoifkzzmclwlrgthojn` |

Nada de este repo se corre en el proyecto del Agente, ni al revés. Las migraciones de LR Suite van en
`supabase/migrations/` y se aplican con el workflow «Aplicar una migración». Las migraciones nuevas llevan en la
cabecera el `project_ref` al que van.