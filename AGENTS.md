# LR Suite

**Esto no es una aplicación con framework.** No hay Next.js, no hay React, no hay `package.json` en
la raíz y no hay paso de compilación. Si tu primer impulso es `npm run dev`, está mal: no existe.

## Qué es

Un `index.html` de ~1,8 MB con la aplicación entera —estilos, módulos y lógica—, más el JavaScript
y el CSS que viven aparte en `src/modules/`. GitHub Pages lo sirve en `suite.limaretail.com`. Es
estático: se abre en el navegador y para la vista previa basta un servidor estático sobre la carpeta.

- `index.html` — la aplicación. **Los módulos nuevos se construyen aquí.**
- `src/modules/<modulo>/` — lo que el `index.html` carga aparte, más su carpeta `BBDD/` con el
  esquema, el SQL y las notas de ese módulo. Cada módulo lleva su `README.md`, y ahí está la verdad
  de cómo funciona.
- [`MODULARIDAD.md`](MODULARIDAD.md) — qué cuesta sacar un módulo de aquí y llevarlo a otro producto
  (Power KPI, el Agente Lima Retail), con el contrato que cumple un módulo portátil. Construir en el
  `index.html` sigue siendo lo correcto para empezar; ese documento dice qué hacer cuando el módulo
  ya está probado y toca mudarlo.
- `lr-suite-config.js` — URL y clave anónima del proyecto de Supabase. Si cambia el proyecto hay que
  cambiar también la Content-Security-Policy del `<head>` de `index.html`, o el login y el tiempo
  real dejan de funcionar para todos.
- `recuperar.html` y `privacidad.html` — páginas fuera del login. La de privacidad la exige Meta
  para la app de WhatsApp: si deja de publicarse, Meta puede despublicar la app.

## El backend

Supabase: migraciones en `supabase/migrations/`, Edge Functions en `supabase/functions/`, horarios
en `pg_cron`. El plan es el **gratuito**: las lecturas se diseñan para gastar el mínimo de egress.
Lo que protege los datos son las políticas RLS, porque la clave anónima es pública por diseño.

Lo que corre por su cuenta son los workflows de `.github/workflows/` con scripts de Node en
`scripts/`; `pg_cron` dispara algunos de ellos.

- Las migraciones se aplican con el workflow **«Aplicar una migración»**, no pegando SQL a mano en
  el editor de Supabase: si el editor ejecuta solo lo seleccionado, falla en silencio.
- Las Edge Functions se despliegan con **`desplegar-funciones.yml`**. Desde las máquinas del equipo
  no se puede: algo intercepta el TLS y la CLI no llega a `api.supabase.com`.

## Antes de dar algo por hecho

- **El repositorio es público.** Nada de datos de clientes, identificadores de Drive o de hojas, ni
  secretos. Los secretos viven en Supabase o en los secretos de GitHub; los datos privados, en
  `private/`, que está ignorada.
- `node scripts/check-index.js` comprueba que `index.html` y sus módulos compilan. Las pruebas se
  corren con `node --test` sobre `tests/`. `publicar.yml` lo pasa todo antes de publicar, así que lo
  que no compila no llega al sitio.
- Publicar es automático al empujar a `main`, y el sitio en vivo se comprueba contra el SHA del
  commit. Para volver atrás: Actions → «Publicar LR Suite» → Run workflow sobre el commit anterior.
- Tras desplegar, el `index.html` viejo puede seguir en la caché del navegador. Antes de concluir
  que un cambio no funcionó, comprueba qué versión está cargada.
