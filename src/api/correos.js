// Correos del club (ver src/lib/correo.js): avisos de cada socio, plantillas del distrito, historial y recordatorio de cuotas.
//   GET/PUT  /api/correo/prefs/:token            (público) avisos de un socio desde el enlace del pie del correo
//   POST     /api/correo/baja/:token?c=cat       (público) baja en un clic (List-Unsubscribe-Post); sin c = de todo
//   GET/PUT  /api/socios/mis-correos             (socio con sesión) sus propios avisos
//   GET      /api/correos/historial              (junta) últimos envíos del club y cupo del día
//   POST     /api/correos/cuotas                 (junta) recordatorio a los socios con saldo pendiente
//   GET      /api/distrito/correos               (distrito) plantillas (predeterminadas + cambios)
//   PUT/DELETE /api/distrito/correos/:clave      (distrito) cambiar · volver a la predeterminada
//   POST     /api/distrito/correos/vista         (distrito) cómo se ve una plantilla
import { json, readJson, HttpError } from '../lib/http.js';
import { one, all } from '../lib/crud.js';
import { audit } from '../lib/audit.js';
import { cartera } from '../lib/rotaract.js';
import { CATEGORIAS, PLANTILLAS, LIMITE_DIA, REMITENTE, correosActivos, plantillasDe, armar, apagadas, enviar } from '../lib/correo.js';
import { distritoOError } from './distrito.js';

const money = (n) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;
const opciones = (s) => { const off = apagadas(s);
  return Object.entries(CATEGORIAS).map(([k, x]) => ({ k, nombre: x.nombre, desc: x.desc, fija: !!x.fija, on: !!x.fija || (!off.has('todo') && !off.has(k)) })); };
// Guarda las categorías apagadas a partir de { on: { reuniones: true, ... } }
const offDe = (b) => { const on = b?.on || {};
  const off = Object.keys(CATEGORIAS).filter((k) => !CATEGORIAS[k].fija && on[k] === false);
  return off.length ? off.join(',') : null; };

async function socioDeToken(env, token) {
  if (!/^[0-9a-f]{32}$/.test(String(token || ''))) throw new HttpError(404, 'Este enlace ya no sirve');
  const s = await one(env, 'SELECT s.id, s.nombre, s.correo_off, s.business_id, b.name club FROM ro_socios s JOIN businesses b ON b.id = s.business_id WHERE s.correo_token = ?', token);
  if (!s) throw new HttpError(404, 'Este enlace ya no sirve');
  return s;
}

export function routes(r) {
  r.get('/api/correo/prefs/:token', 'public', async (c) => {
    const s = await socioDeToken(c.env, c.params.token);
    return json({ nombre: s.nombre, club: s.club, categorias: opciones(s) });
  });
  r.put('/api/correo/prefs/:token', 'public', async (c) => {
    const s = await socioDeToken(c.env, c.params.token), off = offDe(await readJson(c.req));
    await c.env.DB.prepare('UPDATE ro_socios SET correo_off = ?, updated_at = ? WHERE id = ?').bind(off, Date.now(), s.id).run();
    return json({ ok: true, categorias: opciones({ correo_off: off }) });
  });
  r.post('/api/correo/baja/:token', 'public', async (c) => {
    const s = await socioDeToken(c.env, c.params.token), cat = c.url.searchParams.get('c');
    const off = apagadas(s);
    if (cat && CATEGORIAS[cat] && !CATEGORIAS[cat].fija) off.add(cat); else for (const k of Object.keys(CATEGORIAS)) if (!CATEGORIAS[k].fija) off.add(k);
    await c.env.DB.prepare('UPDATE ro_socios SET correo_off = ?, updated_at = ? WHERE id = ?').bind([...off].join(','), Date.now(), s.id).run();
    return json({ ok: true });
  });

  const miFicha = async (c) => {
    const s = await one(c.env, 'SELECT id, nombre, email, correo_off FROM ro_socios WHERE business_id = ? AND user_id = ?', c.businessId, c.session.user_id);
    if (!s) throw new HttpError(404, 'Tu usuario no está enlazado a una ficha de socio');
    return s;
  };
  r.get('/api/socios/mis-correos', 'tenant', async (c) => { const s = await miFicha(c); return json({ email: s.email, remitente: REMITENTE, categorias: opciones(s) }); });
  r.put('/api/socios/mis-correos', 'tenant', async (c) => {
    const s = await miFicha(c), off = offDe(await readJson(c.req));
    await c.env.DB.prepare('UPDATE ro_socios SET correo_off = ?, updated_at = ? WHERE id = ?').bind(off, Date.now(), s.id).run();
    return json({ ok: true, categorias: opciones({ correo_off: off }) });
  });

  r.get('/api/correos/historial', 'manager:socios', async (c) => {
    const rows = await all(c.env, `SELECT k.id, k.plantilla, k.email, k.estado, k.error, k.created_at, s.nombre FROM ro_correos k LEFT JOIN ro_socios s ON s.id = k.socio_id
      WHERE k.business_id = ? ORDER BY k.id DESC LIMIT 100`, c.businessId);
    const hoy = (await one(c.env, "SELECT COUNT(*) n FROM ro_correos WHERE business_id = ? AND created_at > ? AND estado = 'enviado'", c.businessId, Date.now() - 86400000))?.n || 0;
    return json({ rows: rows.map((x) => ({ ...x, plantilla_nombre: PLANTILLAS[x.plantilla]?.nombre || x.plantilla })), hoy, limite: LIMITE_DIA, remitente: REMITENTE, activo: !!c.env.CORREO && correosActivos(c.env) });
  });

  r.post('/api/correos/cuotas', 'manager:cuotas', async (c) => {
    if (c.readOnly) throw new HttpError(402, 'El club está en solo lectura');
    const k = (await cartera(c)).filter((x) => x.saldo > 0);
    if (!k.length) return json({ enviados: 0, omitidos: 0, fallidos: 0, sin_servicio: 0, con_saldo: 0 });
    const saldo = Object.fromEntries(k.map((x) => [x.socio_id, x.saldo]));
    const res = await enviar(c, 'cuota_recordatorio', k.map((x) => x.socio_id), (s) => ({ saldo: money(saldo[s.id]), enlace: `${c.url.origin}/staff/cuotas.html` }));
    await audit(c, `Envió el recordatorio de cuotas por correo (${res.enviados} enviados)`, { modulo: 'cuotas' });
    return json({ ...res, con_saldo: k.length });
  });

  // Distrito: las plantillas de todos sus clubes
  r.get('/api/distrito/correos', 'tenant', async (c) => {
    const d = await distritoOError(c);
    return json({ remitente: REMITENTE, categorias: CATEGORIAS, plantillas: Object.values(await plantillasDe(c.env, d.clave)), base: PLANTILLAS });
  });
  r.put('/api/distrito/correos/:clave', 'manager', async (c) => {
    const d = await distritoOError(c), k = c.params.clave;
    if (!PLANTILLAS[k]) throw new HttpError(404, 'No existe esa plantilla');
    const b = await readJson(c.req), txt = (v, max) => String(v ?? '').trim().slice(0, max);
    const asunto = txt(b.asunto, 200), cuerpo = txt(b.cuerpo, 4000), boton = txt(b.boton, 40) || null;
    if (asunto.length < 3 || cuerpo.length < 10) throw new HttpError(400, 'Escribe el asunto y el texto del correo');
    await c.env.DB.prepare(`INSERT INTO ro_correo_plantillas (distrito, clave, asunto, cuerpo, boton, activa, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(distrito, clave) DO UPDATE SET asunto = excluded.asunto, cuerpo = excluded.cuerpo, boton = excluded.boton, activa = excluded.activa, updated_at = excluded.updated_at`)
      .bind(d.clave, k, asunto, cuerpo, boton, b.activa === false ? 0 : 1, Date.now()).run();
    await audit(c, `Cambió la plantilla de correo «${PLANTILLAS[k].nombre}»`, { modulo: 'distrito' });
    return json((await plantillasDe(c.env, d.clave))[k]);
  });
  r.delete('/api/distrito/correos/:clave', 'manager', async (c) => {
    const d = await distritoOError(c);
    await c.env.DB.prepare('DELETE FROM ro_correo_plantillas WHERE distrito = ? AND clave = ?').bind(d.clave, c.params.clave).run();
    return json((await plantillasDe(c.env, d.clave))[c.params.clave] || null);
  });
  r.post('/api/distrito/correos/vista', 'tenant', async (c) => {
    await distritoOError(c);
    const b = await readJson(c.req), base = PLANTILLAS[b.clave];
    if (!base) throw new HttpError(404, 'No existe esa plantilla');
    const ej = { nombre: 'Laura', club: 'Rotaract Club Ejemplo', enlace: 'https://cdrotaract.diwilo.com', reunion: 'Reunión ordinaria', fecha: '12 de febrero', hora: '7:00 p. m.', lugar: 'Sede del club',
      valor: '$50.000', saldo: '$120.000', proyecto: 'Huerta comunitaria', tarea: 'Llevar el acta' };
    const out = armar({ ...base, asunto: b.asunto ?? base.asunto, cuerpo: b.cuerpo ?? base.cuerpo, boton: b.boton ?? base.boton }, ej, { club: ej.club, prefs: 'https://cdrotaract.diwilo.com/correo/ejemplo' });
    return json({ asunto: out.asunto, html: out.html, remitente: `${ej.club} <${REMITENTE}>` });
  });
}
