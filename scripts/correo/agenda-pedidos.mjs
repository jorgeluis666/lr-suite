#!/usr/bin/env node
/* ============================================================
   scripts/correo/agenda-pedidos.mjs — Los pedidos de la Agenda que llevan días abiertos.

   Lo corre .github/workflows/agenda-pedidos.yml todos los días a las 8:45 a. m. de Lima, lanzado
   por pg_cron (supabase/migrations/20261208220000_agenda_pedidos_correo.sql).

   Qué avisa: cuando el asistente de WhatsApp no puede resolver algo deja un pedido en
   lr_suite_agenda_solicitudes, y el panel de la Agenda lo muestra en «Pendiente de una persona».
   Ese panel solo avisa a quien lo abre. Este correo avisa de los que ya llevan más de un día ahí.

   SI NO HAY NINGUNO VIEJO, NO MANDA NADA. Un correo diario que casi siempre dice «nada pendiente»
   se deja de leer, y entonces ya no avisa de nada.

   El umbral se cambia aquí, en DIAS_AVISO: la base devuelve todos los pedidos abiertos y el corte
   lo hace este script, así que no hace falta ninguna migración para moverlo.

   Al terminar anota su corrida en el Control de Automatización, en la pieza «correo-agenda-pedidos»
   (ver anotarCorrida() más abajo). Un día sin pedidos viejos se anota igual, y como corrida
   correcta: el correo hizo lo que tenía que hacer. Anotar nunca puede tumbar el envío.

   Lo que NO se escribe en la salida: ni teléfonos, ni nombres, ni el texto de un pedido, ni los
   correos del equipo. El registro de GitHub Actions es público. En el log van cuentas; los datos,
   solo dentro del correo.

   Uso:
     node scripts/correo/agenda-pedidos.mjs                          # envío real
     node scripts/correo/agenda-pedidos.mjs --dry-run                # arma el correo sin enviarlo
     node scripts/correo/agenda-pedidos.mjs --preview correo.html    # lo escribe en un archivo
     node scripts/correo/agenda-pedidos.mjs --datos datos.json       # usa { pedidos, destinatarios }

   Variables de entorno:
     LR_GASTO_CLAVE                              → la clave de las notificaciones del equipo, la
                                                   misma de las alertas de gasto (a propósito: así
                                                   no hay un secreto nuevo que cargar a mano)
     SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS  → cuenta de correo del hosting (alertas@limaretail.com)
     DRY_RUN=true                                → equivale a --dry-run
     SUPABASE_URL, SUPABASE_KEY                  → opcionales: por defecto, los de lr-suite-config.js
   ============================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argValue = flag => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null);
const DRY_RUN = process.argv.includes('--dry-run') || process.env.DRY_RUN === 'true';
const PREVIEW = argValue('--preview');
const DATOS = argValue('--datos');

const SUITE_URL = 'https://suite.limaretail.com/';
const LOGO = new URL('assets/lima-retail-logo.png', SUITE_URL).href;
const ZONA = 'America/Lima';

// Un pedido entra en el correo cuando lleva este número de días abierto. 1 = más de 24 horas sin
// que nadie lo toque. Los que llegaron hoy no entran: todavía es su día.
export const DIAS_AVISO = 1;
// A partir de aquí ya no es un olvido, es un problema: el correo lo marca.
export const DIAS_GRAVE = 3;

// Los mismos tipos que acepta lr_suite_agenda_solicitudes, dichos como los diría una persona.
const TIPOS = {
  reprogramar: 'Quiere mover su cita',
  cancelar: 'Quiere cancelar',
  consulta: 'Preguntó algo que el bot no supo',
  otro: 'Pidió hablar con alguien',
};

// ── Datos ─────────────────────────────────────────────────────
// La URL y la clave publicable de Supabase son las del panel (lr-suite-config.js): no son secretas.
function supabaseConfig() {
  const archivo = fs.readFileSync(path.join(ROOT, 'lr-suite-config.js'), 'utf8');
  const url = process.env.SUPABASE_URL || (archivo.match(/url:\s*"([^"]+)"/) || [])[1];
  const key = process.env.SUPABASE_KEY || (archivo.match(/anonKey:\s*"([^"]+)"/) || [])[1];
  if (!url || !key) throw new Error('no se encontró la URL o la clave publicable de Supabase en lr-suite-config.js');
  return { url, key };
}

async function leerPedidos() {
  if (DATOS) return JSON.parse(fs.readFileSync(DATOS, 'utf8'));
  const clave = process.env.LR_GASTO_CLAVE;
  if (!clave) throw new Error('falta LR_GASTO_CLAVE (la clave de las notificaciones del equipo)');
  const { url, key } = supabaseConfig();
  const res = await fetch(`${url}/rest/v1/rpc/lr_suite_agenda_pedidos`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_clave: clave }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Supabase respondió ${res.status}: ${(body && (body.message || body.hint)) || 'sin detalle'}`);
  return body;
}

// ── Cuántos días lleva esperando ──────────────────────────────
// Días cumplidos, no días de calendario: un pedido de ayer a las 6 p. m. lleva 0 días esta mañana y
// no sale en el correo hasta mañana. Así nadie recibe un aviso de algo que llegó anoche.
export const diasAbierto = (creado, ahora) =>
  Math.floor((new Date(ahora).getTime() - new Date(creado).getTime()) / 86400000);

// Parte los pedidos abiertos en los que toca avisar y los que todavía son del día. Los que avisa
// van del más viejo al más nuevo: el que lleva una semana se lee primero.
export function clasificar(pedidos, ahora) {
  const todos = (Array.isArray(pedidos) ? pedidos : [])
    .filter(p => p && p.creado_at)
    .map(p => ({ ...p, dias: diasAbierto(p.creado_at, ahora) }));
  return {
    avisar: todos.filter(p => p.dias >= DIAS_AVISO).sort((a, b) => b.dias - a.dias || a.id - b.id),
    recientes: todos.filter(p => p.dias < DIAS_AVISO).length,
  };
}

// ── Formatos ──────────────────────────────────────────────────
const fechaLarga = valor => {
  const texto = new Date(valor).toLocaleDateString('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA,
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};
const fechaHora = valor => new Date(valor).toLocaleString('es-PE', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: ZONA,
}).replace('.', '');
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ── Correo ────────────────────────────────────────────────────
// Estética de LR Suite: fondo #f6f9fc, tarjetas blancas con borde #dce3ef y radio 12px, azul
// #2563eb. Todo en tablas y estilos en línea para Gmail y Outlook.
const C = {
  bg: '#f6f9fc', card: '#ffffff', line: '#dce3ef', lineSoft: '#e2e8f0',
  ink: '#0f172a', muted: '#475569', subtle: '#64748b', brand: '#2563eb', brandSoft: '#eff6ff', brandLine: '#bfdbfe',
  rose: '#e11d48', roseSoft: '#fff1f2', roseLine: '#fecdd3', amber: '#d97706', gray: '#f1f5f9',
};
const FONT = "Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

const pill = (texto, fg, bg, bd) =>
  `<span style="display:inline-block;background:${bg};color:${fg};border:1px solid ${bd};border-radius:999px;padding:2px 9px;font-size:11px;font-weight:600;white-space:nowrap;">${texto}</span>`;

const etiqueta = texto =>
  `<div style="font-size:11px;font-weight:700;color:${C.subtle};text-transform:uppercase;letter-spacing:0.08em;margin:0 0 10px;">${texto}</div>`;

const tarjeta = cuerpo =>
  `<tr><td style="padding:12px 0 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.card};border:1px solid ${C.line};border-radius:12px;">
      <tr><td style="padding:20px;font-family:${FONT};">${cuerpo}</td></tr>
    </table>
  </td></tr>`;

// El contador de días: azul mientras es un descuido, rojo cuando ya lleva demasiado.
function diasBadge(dias) {
  const grave = dias >= DIAS_GRAVE;
  const estilo = grave ? `background:${C.rose};color:#ffffff;` : `background:${C.brandSoft};color:#1d4ed8;`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" align="right" style="border-collapse:separate;"><tr>
    <td align="center" style="${estilo}border-radius:8px;padding:4px 8px;min-width:44px;font-family:${FONT};">
      <div style="font-size:15px;font-weight:700;line-height:1.1;">${dias}</div>
      <div style="font-size:9px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;">${dias === 1 ? 'día' : 'días'}</div>
    </td></tr></table>`;
}

function filaPedido(pedido, i) {
  const borde = i ? `border-top:1px solid ${C.lineSoft};` : '';
  const quien = pedido.nombre || (pedido.wa_id ? `+${pedido.wa_id}` : 'Sin nombre');
  // El teléfono va aunque haya nombre: es con lo que se busca el chat en la Agenda.
  const contacto = [pedido.wa_id ? `+${pedido.wa_id}` : '', TIPOS[pedido.tipo] || pedido.tipo]
    .filter(Boolean).map(esc).join(' · ');
  const atendido = pedido.chat === 'humano'
    ? ` ${pill('Ya la atiende una persona', '#1d4ed8', C.brandSoft, C.brandLine)}`
    : '';
  return `<tr>
    <td style="padding:12px;${borde}font-family:${FONT};">
      <div style="font-size:13px;font-weight:700;color:${C.ink};">${esc(quien)}${atendido}</div>
      <div style="font-size:12px;color:${C.subtle};margin-top:3px;">${contacto}</div>
      ${pedido.detalle ? `<div style="font-size:13px;color:${C.muted};margin-top:6px;line-height:1.5;">${esc(pedido.detalle)}</div>` : ''}
      <div style="font-size:11px;color:${C.subtle};margin-top:6px;">Llegó el ${esc(fechaHora(pedido.creado_at))}</div>
    </td>
    <td width="64" valign="top" style="padding:12px;${borde}">${diasBadge(pedido.dias)}</td>
  </tr>`;
}

export function armarCorreo({ avisar, recientes, ahora }) {
  const viejo = avisar[0];
  const graves = avisar.filter(p => p.dias >= DIAS_GRAVE).length;

  const titular = avisar.length === 1
    ? `Un pedido lleva ${plural(viejo.dias, 'día', 'días')} esperando`
    : `${plural(avisar.length, 'pedido', 'pedidos')} esperando a una persona`;

  const asunto = `LR Suite · ${avisar.length === 1 ? 'Un pedido de la Agenda sin atender' : `${avisar.length} pedidos de la Agenda sin atender`}`
    + ` · el más viejo lleva ${plural(viejo.dias, 'día', 'días')}`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<title>LR Suite · Pedidos de la Agenda sin atender</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${FONT};color:${C.ink};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};">
  <tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;font-family:${FONT};">

    <!-- Encabezado: la marca como en la barra lateral de la Suite -->
    <tr><td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.card};border:1px solid ${C.line};border-radius:12px;">
        <tr>
          <td style="padding:14px 12px 14px 20px;width:44px;" width="44"><img src="${LOGO}" width="44" height="44" alt="Lima Retail" style="display:block;width:44px;height:44px;border:0;"></td>
          <td style="padding:14px 0;">
            <div style="font-size:18px;font-weight:800;color:${C.ink};line-height:1.1;">LR Suite</div>
            <div style="font-size:12px;color:${C.subtle};margin-top:3px;">Agenda · Pendiente de una persona</div>
          </td>
          <td align="right" style="padding:14px 20px;">${graves
            ? pill(esc(`${graves} de ${DIAS_GRAVE}+ días`), '#be123c', C.roseSoft, C.roseLine)
            : pill(esc(fechaLarga(ahora)), '#1d4ed8', C.brandSoft, C.brandLine)}</td>
        </tr>
      </table>
    </td></tr>

    ${tarjeta(`
      ${etiqueta(esc(fechaLarga(ahora)))}
      <div style="font-size:20px;font-weight:700;color:${C.ink};">${esc(titular)}</div>
      <div style="font-size:14px;color:${C.muted};margin-top:6px;line-height:1.5;">
        El asistente de WhatsApp no pudo resolverlos y los dejó en la bandeja de la Agenda.
        ${graves ? `${esc(plural(graves, 'lleva', 'llevan'))} ${DIAS_GRAVE} días o más.` : 'Nadie los ha cerrado todavía.'}
      </div>
    `)}

    ${tarjeta(`
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="font-size:15px;font-weight:700;color:${C.ink};font-family:${FONT};">Lo que está esperando</td>
          <td align="right">${pill(esc(plural(avisar.length, 'pedido', 'pedidos')), C.muted, C.gray, C.lineSoft)}</td>
        </tr>
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;border:1px solid ${C.line};border-radius:10px;border-collapse:separate;border-spacing:0;">
        ${avisar.map(filaPedido).join('')}
      </table>
      ${recientes ? `<div style="font-size:12px;color:${C.subtle};margin-top:10px;">Hay ${esc(plural(recientes, 'pedido más', 'pedidos más'))} de las últimas 24 horas. ${recientes === 1 ? 'Todavía no cumple el día' : 'Todavía no cumplen el día'}, así que no ${recientes === 1 ? 'entra' : 'entran'} en este aviso.</div>` : ''}
    `)}

    <tr><td align="center" style="padding:20px 0 0;">
      <a href="${SUITE_URL}" style="display:inline-block;background:${C.brand};color:#ffffff;text-decoration:none;padding:11px 22px;border-radius:9px;font-size:14px;font-weight:600;font-family:${FONT};">Abrir la Agenda</a>
    </td></tr>
    <tr><td align="center" style="padding:8px 0 0;font-size:11px;line-height:1.6;color:${C.subtle};font-family:${FONT};">
      En la Suite: Agenda → Chats. Arriba de los chats está «Pendiente de una persona», con el botón Resuelta.<br>
      Llega a las 8:45 a. m. solo cuando hay pedidos de más de ${esc(plural(DIAS_AVISO, 'día', 'días'))}. Si no hay ninguno, no llega.<br>
      Los correos que lo reciben se cambian con la ruedita del panel de Notificaciones de LR Suite.
    </td></tr>

  </table>
  </td></tr>
</table>
</body>
</html>`;
  return { asunto, html, graves };
}

// ── El Control de Automatización ──────────────────────────────
// Al terminar, el script anota su propia corrida en la pieza «correo-agenda-pedidos»
// (src/modules/control-automatizacion/BBDD/correos-automatizacion.sql y
// supabase/migrations/20261208234500_correo_agenda_pedidos_control.sql). Hacen falta las dos
// corridas: la de pg_cron solo dice que GitHub aceptó arrancar el workflow, y esta dice si el
// correo salió. Usa la misma clave con la que pidió los datos, así que no hay ningún secreto nuevo.
//
// UN DÍA SIN PEDIDOS VIEJOS SE ANOTA COMO CORRIDA CORRECTA. El script no manda correo esos días, y
// eso es justo lo que tiene que hacer: la pieza queda «al día», no en rojo. Si «no enviar» contara
// como fallo, el tablero estaría rojo casi todos los días y nadie volvería a mirarlo. Lo que sí
// pinta rojo es que el envío se caiga, o que el workflow no llegue a anotar nada.
//
// Nunca tumba el envío: si el Control no está instalado o la llamada falla, se avisa y ya. Un
// correo que salió bien no se convierte en una corrida fallida porque no se pudo anotar.
const PIEZA = 'correo-agenda-pedidos';
const INICIO = new Date().toISOString();

// Con --datos, --preview o --dry-run no se anota nada: son pruebas, y una prueba no es una corrida
// del correo diario. Si se anotaran, un ensayo en la máquina de alguien dejaría la pieza «al día»
// un día en que el correo no salió.
export const anotaCorrida = ({ datos, preview, dryRun }) => !(datos || preview || dryRun);

export async function anotarCorrida(estado, detalle = {}, error = null) {
  if (!anotaCorrida({ datos: DATOS, preview: PREVIEW, dryRun: DRY_RUN })) return 'omitida';
  const clave = process.env.LR_GASTO_CLAVE;
  if (!clave) return 'sin-clave';
  try {
    const { url, key } = supabaseConfig();
    const res = await fetch(`${url}/rest/v1/rpc/lr_suite_correo_anotar`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_clave: clave,
        p_pieza: PIEZA,
        p_estado: estado,
        p_detalle: detalle,
        p_error: error,
        p_desde: INICIO,
      }),
    });
    if (!res.ok) {
      const cuerpo = await res.json().catch(() => null);
      const motivo = (cuerpo && (cuerpo.message || cuerpo.hint)) || `HTTP ${res.status}`;
      // PGRST202 = la función no existe todavía: el Control no está instalado y no es un problema.
      console.warn(`⚠  No se anotó la corrida en el Control de Automatización: ${motivo}`);
      return 'fallo';
    }
    return 'anotada';
  } catch (err) {
    console.warn(`⚠  No se anotó la corrida en el Control de Automatización: ${err.message}`);
    return 'fallo';
  }
}

// ── Envío por el correo del hosting (SMTP) ────────────────────
// El remitente es la misma cuenta que se autentica: los hostings rechazan un "From" de otra cuenta.
async function enviar(destinatarios, asunto, html) {
  const faltan = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].filter(nombre => !process.env[nombre]);
  if (faltan.length) throw new Error(`faltan ${faltan.join(', ')} (correo del hosting)`);
  const { default: nodemailer } = await import('nodemailer');
  const port = Number(process.env.SMTP_PORT) || 465;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const info = await transporter.sendMail({
    from: `LR Suite <${process.env.SMTP_USER}>`,
    to: destinatarios.map(d => d.email),
    subject: asunto,
    html,
  });
  return info.messageId || '(sin id)';
}

export async function main() {
  const datos = await leerPedidos();
  const ahora = datos.ahora || new Date().toISOString();
  const destinatarios = (Array.isArray(datos.destinatarios) ? datos.destinatarios : []).filter(d => d && d.email);
  const { avisar, recientes } = clasificar(datos.pedidos, ahora);

  // Cuentas, nunca datos: este log es público.
  console.log(`▶ Pedidos de la Agenda sin atender · ${new Date(ahora).toISOString().slice(0, 10)}`);
  console.log(`  Abiertos   : ${avisar.length + recientes} (${avisar.length} de ${DIAS_AVISO}+ ${DIAS_AVISO === 1 ? 'día' : 'días'} · ${recientes} sin cumplir el día)`);
  console.log(`  Para       : ${plural(destinatarios.length, 'correo', 'correos')}`);

  if (!avisar.length) {
    console.log(`⏭  Ningún pedido lleva ${plural(DIAS_AVISO, 'día', 'días')} abierto: no se envía nada.`);
    return { enviados: 0, pedidos: 0 };
  }

  const { asunto, html, graves } = armarCorreo({ avisar, recientes, ahora });
  console.log(`  Más viejo  : ${plural(avisar[0].dias, 'día', 'días')}${graves ? ` · ${graves} de ${DIAS_GRAVE}+ días` : ''}`);

  if (PREVIEW) {
    fs.writeFileSync(PREVIEW, html, 'utf8');
    console.log(`🖼  Vista previa escrita en ${PREVIEW} (sin envío).`);
    return { enviados: 0, pedidos: avisar.length };
  }
  if (DRY_RUN) {
    console.log('[DRY-RUN] Sin envío.');
    return { enviados: 0, pedidos: avisar.length };
  }
  if (!destinatarios.length) {
    console.log('⏭  La lista de correos está vacía: no se envía.');
    return { enviados: 0, pedidos: avisar.length };
  }
  const id = await enviar(destinatarios, asunto, html);
  console.log(`✅ Correo enviado por el correo del hosting (${process.env.SMTP_HOST}). ID: ${id}`);
  return { enviados: destinatarios.length, pedidos: avisar.length };
}

// La corrida se anota solo cuando el script se corre de verdad, no cuando una prueba lo importa.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((resumen) => anotarCorrida('ok', resumen || {}))
    .catch(async (err) => {
      console.error(`❌ ${err.message}`);
      await anotarCorrida('error', {}, err.message);
      process.exit(1);
    });
}
