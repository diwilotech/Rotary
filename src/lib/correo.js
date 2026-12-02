// Correos del club desde clubes@rotary.diwilo.com (Cloudflare Email Service, binding CORREO).
//  · Solo plantillas del distrito (las predeterminadas de aquí o las que el distrito edite en ro_correo_plantillas): el club no escribe texto libre.
//  · Solo a socios, honorarios, aspirantes y voluntarios activos con correo (nunca a externos ni retirados).
//  · Cada socio apaga o prende cada categoría desde la app o desde el enlace del pie del correo (/correo/<token>, con baja en un clic).
//  · «cuenta» (invitación de ingreso) siempre llega. Máximo LIMITE_DIA correos por club al día. Todo queda en ro_correos.
// Apagado mientras CORREOS_ACTIVOS no sea "1" (vars de wrangler.jsonc; en local va en .dev.vars): no se envía ni se registra nada.
// Sin binding no se envía nada: queda como «sin_servicio».
import { one, all } from './crud.js';
import { distritoDe } from './rotaract.js';
import { notificarUsuarios, usuariosDeSocios } from './push.js';

export const REMITENTE = 'clubes@rotary.diwilo.com';
export const LIMITE_DIA = 400;
export const correosActivos = (env) => env.CORREOS_ACTIVOS === '1';

export const CATEGORIAS = {
  cuenta: { nombre: 'Tu cuenta', desc: 'Invitación para entrar a la app (siempre llega)', fija: true },
  reuniones: { nombre: 'Reuniones', desc: 'Convocatorias y cambios de reuniones' },
  finanzas: { nombre: 'Finanzas', desc: 'Pagos recibidos y recordatorios de cuotas' },
  proyectos: { nombre: 'Proyectos y obras', desc: 'Proyectos nuevos del club' },
  tareas: { nombre: 'Tareas', desc: 'Tareas que te asignan' },
};

// Plantillas predeterminadas (el distrito las puede cambiar). {{variable}} se reemplaza; el botón lleva a {{enlace}}.
export const PLANTILLAS = {
  invitacion: { categoria: 'cuenta', nombre: 'Invitación a la app', vars: ['nombre', 'club', 'enlace'],
    asunto: 'Te invitamos a la app de {{club}}',
    cuerpo: 'Hola {{nombre}}:\n\n{{club}} te invita a su app. Allí ves las reuniones, tus cuotas, los proyectos y tu carnet de socio.\n\nEntra con el botón, confirma tu nombre, escribe tu correo y tu cédula, y crea tu contraseña. El enlace es solo para ti y sirve una vez.',
    boton: 'Entrar a la app' },
  reunion_nueva: { categoria: 'reuniones', nombre: 'Reunión convocada', vars: ['nombre', 'club', 'reunion', 'fecha', 'hora', 'lugar', 'enlace'],
    asunto: '{{club}}: {{reunion}} · {{fecha}}',
    cuerpo: 'Hola {{nombre}}:\n\nTe esperamos en {{reunion}} el {{fecha}} a las {{hora}}.\nLugar: {{lugar}}\n\nConfirma tu asistencia en la app para que la junta pueda organizarse.',
    boton: 'Ver la reunión' },
  reunion_cancelada: { categoria: 'reuniones', nombre: 'Reunión cancelada', vars: ['nombre', 'club', 'reunion', 'fecha', 'enlace'],
    asunto: '{{club}}: se canceló {{reunion}}',
    cuerpo: 'Hola {{nombre}}:\n\nLa reunión {{reunion}} del {{fecha}} se canceló. La junta avisará la nueva fecha en la app.',
    boton: 'Ver reuniones' },
  pago_recibido: { categoria: 'finanzas', nombre: 'Pago recibido', vars: ['nombre', 'club', 'valor', 'fecha', 'enlace'],
    asunto: '{{club}}: recibimos tu pago de {{valor}}',
    cuerpo: 'Hola {{nombre}}:\n\nEl club registró tu pago de {{valor}} del {{fecha}}. ¡Gracias por estar al día!\n\nPuedes ver tu estado de cuenta en la app.',
    boton: 'Ver mis cuotas' },
  cuota_recordatorio: { categoria: 'finanzas', nombre: 'Recordatorio de cuotas', vars: ['nombre', 'club', 'saldo', 'enlace'],
    asunto: '{{club}}: tienes {{saldo}} pendiente en cuotas',
    cuerpo: 'Hola {{nombre}}:\n\nSegún el club tienes {{saldo}} pendiente en cuotas. Si ya pagaste, sube el comprobante en la app o avísale a la tesorería.\n\nGracias por apoyar al club.',
    boton: 'Ver mis cuotas' },
  proyecto_nuevo: { categoria: 'proyectos', nombre: 'Proyecto nuevo', vars: ['nombre', 'club', 'proyecto', 'enlace'],
    asunto: '{{club}} tiene un proyecto nuevo: {{proyecto}}',
    cuerpo: 'Hola {{nombre}}:\n\nEl club arrancó el proyecto {{proyecto}}. Entra a la app para conocerlo y ver cómo puedes ayudar.',
    boton: 'Ver el proyecto' },
  tarea_asignada: { categoria: 'tareas', nombre: 'Tarea asignada', vars: ['nombre', 'club', 'tarea', 'fecha', 'enlace'],
    asunto: 'Te asignaron una tarea: {{tarea}}',
    cuerpo: 'Hola {{nombre}}:\n\nEn {{club}} te asignaron la tarea «{{tarea}}». Fecha límite: {{fecha}}.\n\nMárcala en la app cuando la termines.',
    boton: 'Ver mis tareas' },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const rellenar = (t, v) => String(t || '').replace(/\{\{(\w+)\}\}/g, (_, k) => (v[k] ?? '').toString());
const azar = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const apagadas = (s) => new Set(String(s?.correo_off || '').split(',').filter(Boolean));

// Plantillas del distrito del club: las predeterminadas con lo que el distrito haya cambiado
export async function plantillasDe(env, distritoClave) {
  const propias = await all(env, 'SELECT clave, asunto, cuerpo, boton, activa, updated_at FROM ro_correo_plantillas WHERE distrito = ?', distritoClave);
  return Object.fromEntries(Object.entries(PLANTILLAS).map(([k, base]) => {
    const p = propias.find((x) => x.clave === k);
    return [k, { ...base, clave: k, ...(p ? { asunto: p.asunto, cuerpo: p.cuerpo, boton: p.boton, activa: !!p.activa, editada: true, updated_at: p.updated_at } : { activa: true, editada: false }) }];
  }));
}

// HTML del correo: cabecera con el club, cuerpo en párrafos, botón y pie con el enlace de avisos
export function armar(p, v, { club, prefs }) {
  const asunto = rellenar(p.asunto, v).replace(/\s+/g, ' ').trim().slice(0, 200);
  const cuerpo = rellenar(p.cuerpo, v), boton = rellenar(p.boton, v);
  const parrafos = cuerpo.split(/\n{2,}/).map((x) => `<p style="margin:0 0 14px;line-height:1.55">${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<div style="max-width:560px;margin:0 auto;padding:24px 14px">
<div style="background:#D41367;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-size:18px;font-weight:bold">${esc(club)}</div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:22px;font-size:15px">${parrafos}
${v.enlace && boton ? `<p style="margin:20px 0 6px"><a href="${esc(v.enlace)}" style="background:#17458F;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;display:inline-block;font-weight:bold">${esc(boton)}</a></p>` : ''}</div>
<p style="font-size:12px;color:#6b7280;line-height:1.5;margin:14px 6px">Recibes este correo porque eres parte de ${esc(club)}. ${prefs ? `<a href="${esc(prefs)}" style="color:#6b7280">Elige qué avisos recibir o date de baja</a>.` : ''}<br>Enviado con la app del club · Diwilo</p>
</div></body></html>`;
  const text = `${club}\n\n${cuerpo}${v.enlace ? `\n\n${boton}: ${v.enlace}` : ''}\n\n—\nRecibes este correo porque eres parte de ${club}.${prefs ? `\nElige qué avisos recibir o date de baja: ${prefs}` : ''}`;
  return { asunto, html, text };
}

// Quién puede recibir: socios, honorarios, aspirantes y voluntarios vivos con correo
const RECEPTOR = `estado IN ('activo', 'aspirante') AND COALESCE(tipo_membresia, 'socio') <> 'socio_externo' AND email IS NOT NULL AND email LIKE '%_@_%._%'`;

/**
 * Envía una plantilla a socios del club. destino: 'todos' | [ids de socio]. datos: variables comunes (o función por socio).
 * Devuelve { enviados, omitidos, fallidos, sin_servicio }. Nunca lanza por un correo que falle.
 */
export async function enviar(c, clave, destino, datos = {}, { forzar = false } = {}) {
  const base = PLANTILLAS[clave];
  if (!base) throw new Error(`Plantilla desconocida: ${clave}`);
  const bid = c.businessId, out = { enviados: 0, omitidos: 0, fallidos: 0, sin_servicio: 0 };
  if (!correosActivos(c.env)) return { ...out, apagado: true };
  const dist = await distritoDe(c.env, bid);
  if (dist.es_distrito) return out;
  const p = (await plantillasDe(c.env, dist.clave))[clave];
  if (!p.activa) return out;
  const ids = destino === 'todos' ? null : [...new Set(destino.map(Number).filter(Boolean))];
  if (ids && !ids.length) return out;
  const socios = (await all(c.env, `SELECT id, nombre, email, correo_off, correo_token FROM ro_socios WHERE business_id = ? AND ${RECEPTOR} ORDER BY id`, bid))
    .filter((s) => !ids || ids.includes(s.id));
  const club = (await one(c.env, 'SELECT name FROM businesses WHERE id = ?', bid))?.name || 'Tu club';
  const respuesta = await one(c.env, `SELECT u.email, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.business_id = ? AND m.role = 'owner' LIMIT 1`, bid);
  const hoy = (await one(c.env, 'SELECT COUNT(*) n FROM ro_correos WHERE business_id = ? AND created_at > ? AND estado = ?', bid, Date.now() - 86400000, 'enviado'))?.n || 0;
  let cupo = LIMITE_DIA - hoy;
  const origen = c.url?.origin || 'https://cdrotaract.diwilo.com';
  const log = [];
  for (const s of socios) {
    if (!CATEGORIAS[base.categoria]?.fija) {
      const off = apagadas(s);
      if (!forzar && (off.has('todo') || off.has(base.categoria))) { out.omitidos++; continue; }
    }
    if (cupo <= 0) { out.omitidos++; log.push([s.id, s.email, 'omitido', 'Límite diario del club']); continue; }
    let token = s.correo_token;
    if (!token) { token = azar(); await c.env.DB.prepare('UPDATE ro_socios SET correo_token = ? WHERE id = ?').bind(token, s.id).run(); }
    const prefs = `${origen}/correo/${token}`;
    const v = { club, ...(typeof datos === 'function' ? datos(s) : datos), nombre: (s.nombre || '').split(' ')[0] };
    const { asunto, html, text } = armar(p, v, { club, prefs });
    if (!c.env.CORREO) { out.sin_servicio++; log.push([s.id, s.email, 'sin_servicio', null]); continue; }
    try {
      await c.env.CORREO.send({
        from: { email: c.env.CORREO_REMITENTE || REMITENTE, name: club.slice(0, 70) }, to: { email: s.email, name: s.nombre },
        ...(respuesta?.email ? { replyTo: { email: respuesta.email, name: club.slice(0, 70) } } : {}),
        subject: asunto, html, text,
        headers: CATEGORIAS[base.categoria]?.fija ? {} : { 'List-Unsubscribe': `<${origen}/api/correo/baja/${token}?c=${base.categoria}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      out.enviados++; cupo--; log.push([s.id, s.email, 'enviado', null]);
    } catch (e) { out.fallidos++; log.push([s.id, s.email, 'fallo', String(e?.message || e).slice(0, 300)]); }
  }
  if (log.length) await c.env.DB.batch(log.map(([sid, mail, estado, err]) => c.env.DB.prepare('INSERT INTO ro_correos (business_id, socio_id, plantilla, email, estado, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(bid, sid, clave, mail, estado, err, Date.now())));
  return out;
}

// En segundo plano (avisos automáticos): no demora la respuesta y nunca la rompe
// Lo mismo que el correo, como notificación de la app (campana + push): título corto y la página donde se ve
const AVISOS = {
  reunion_nueva: (v) => ({ titulo: `${v.reunion} · ${v.fecha}`, cuerpo: `${v.hora} · ${v.lugar}. Confirma tu asistencia.`, url: '/staff/reuniones.html' }),
  reunion_cancelada: (v) => ({ titulo: `Se canceló ${v.reunion}`, cuerpo: `Era el ${v.fecha}.`, url: '/staff/reuniones.html' }),
  pago_recibido: (v) => ({ titulo: `Recibimos tu pago de ${v.valor}`, cuerpo: `Del ${v.fecha}. ¡Gracias!`, url: '/staff/lotuyo.html' }),
  cuota_recordatorio: (v) => ({ titulo: `Tienes ${v.saldo} pendiente en cuotas`, cuerpo: 'Si ya pagaste, sube el comprobante.', url: '/staff/lotuyo.html' }),
  proyecto_nuevo: (v) => ({ titulo: `Proyecto nuevo: ${v.proyecto}`, cuerpo: 'Entra para ver cómo puedes ayudar.', url: '/staff/impacto.html' }),
  tarea_asignada: (v) => ({ titulo: `Te asignaron: ${v.tarea}`, cuerpo: v.fecha ? `Fecha límite: ${v.fecha}` : '', url: '/staff/tareas.html' }),
};
async function notificarAviso(c, clave, destino, datos) {
  const f = AVISOS[clave];
  if (!f || typeof datos === 'function') return;
  const yo = c.session?.user_id;
  const users = (await usuariosDeSocios(c.env, c.businessId, destino)).filter((u) => u !== yo);   // a quien lo hizo no le llega
  const club = (await one(c.env, 'SELECT name FROM businesses WHERE id = ?', c.businessId))?.name || '';
  const n = f(datos);
  await notificarUsuarios(c.env, c.businessId, users, { tipo: clave, titulo: n.titulo, cuerpo: [club, n.cuerpo].filter(Boolean).join(' · '), url: n.url });
}

export function avisar(c, clave, destino, datos) {
  const p = Promise.all([
    enviar(c, clave, destino, datos).catch((e) => console.error('correo', clave, e?.message)),
    notificarAviso(c, clave, destino, datos).catch((e) => console.error('notificar', clave, e?.message)),
  ]);
  if (c.ctx?.waitUntil) c.ctx.waitUntil(p); else return p;
}
