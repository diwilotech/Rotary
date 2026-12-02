// Enlace de registro de socios: la presidencia o la junta generan un enlace del club y lo comparten (WhatsApp, grupo del club).
// Cada socio abre /unirse/<token>, escribe sus datos y crea su contraseña: queda con usuario y acceso de Socio (staff).
//  · Si su correo ya está en la lista del club (ficha sin usuario), se enlaza a esa ficha; si no, entra como aspirante nuevo.
//  · Si ya tiene cuenta en Diwilo (otro club o el distrito), entra con su contraseña de siempre y se le suma este club.
// Un solo enlace por club: se guarda (token y hash) para volver a mostrarlo siempre; cambiarlo invalida el anterior y apagarlo lo deja sin efecto.
// Traslado: si quien se registra ya es socio de otro club, se le pregunta (código TRASLADO) y con traslado:'si' su ficha allá queda
// inactiva con nota, sale de ese club y sus datos pasan a la ficha nueva. La presidencia (owner) no se puede trasladar sola.
//   GET/POST/DELETE /api/socios/registro           (junta) ver · crear o cambiar · apagar el enlace
//   GET  /api/registro/:token                     (público) datos del club para la página
//   POST /api/socios/socios/:id/invitacion        (junta) enlace PERSONAL para un socio sin acceso (se manda por WhatsApp):
//        abre la misma página, ya con su nombre; solo pone correo, confirma nombre, cédula y contraseña, y queda en SU ficha.
//        Crear otro invalida el anterior; sirve una vez (al registrarse se borra).
//   POST /api/registro/:token                     (público, con Turnstile) { primer_nombre, segundo_nombre, primer_apellido, segundo_apellido,
//        nombre_usual: 1|2, apellido_usual: 1|2, email, telefono, documento, fecha_nacimiento, password, consent, adult, traslado?: 'si'|'no', turnstile }
import { json, readJson, HttpError } from '../lib/http.js';
import { one, all, today, cast } from '../lib/crud.js';
import { db, uuid } from '../lib/db.js';
import { audit } from '../lib/audit.js';
import { userByEmail, checkPassword, setPassword } from '../lib/auth.js';
import { verifyTurnstile } from '../lib/turnstile.js';
import { programa, conSigla } from '../lib/rotaract.js';
import { startSession, POLICY_VERSION } from './auth.js';
import { enviar } from '../lib/correo.js';
import { datosGoogle } from './ingreso-externo.js';

const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const nuevoToken = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join('');
const enlace = (c, token) => new URL(`/unirse/${token}`, c.url.origin).toString();

export async function clubDelToken(env, token) {
  if (!/^[0-9a-f]{36}$/.test(String(token || ''))) return null;
  return one(env, `SELECT b.id, b.name, b.status, b.archived_at, k.programa, k.es_distrito FROM ro_club_config k JOIN businesses b ON b.id = k.business_id
    WHERE k.registro_hash = ? AND b.archived_at IS NULL AND b.status = 'active'`, await sha(token));
}

// Enlace personal: la ficha del socio (sin usuario aún) a la que está atado el token
export async function socioDelToken(env, token) {
  if (!/^[0-9a-f]{36}$/.test(String(token || ''))) return null;
  return one(env, `SELECT s.id, s.nombre, s.email, s.documento, s.user_id, b.id AS business_id, b.name, k.programa, k.es_distrito FROM ro_socios s JOIN businesses b ON b.id = s.business_id
    LEFT JOIN ro_club_config k ON k.business_id = s.business_id WHERE s.invita_hash = ? AND b.archived_at IS NULL AND b.status = 'active'`, await sha(token));
}
const soloDigitos = (v) => String(v || '').replace(/\D/g, '');
// Nombres por partes: «Juan Carlos Pérez Gómez»; nombre_usual / apellido_usual dicen cuál es el principal (1 o 2)
const limpio = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || null;
function nombrePartes(b) {
  const p = { primer_nombre: limpio(b.primer_nombre), segundo_nombre: limpio(b.segundo_nombre), primer_apellido: limpio(b.primer_apellido), segundo_apellido: limpio(b.segundo_apellido) };
  if (!p.primer_nombre && b.nombre) {   // compatibilidad: nombre completo en un solo campo
    const w = String(b.nombre).replace(/\s+/g, ' ').trim().split(' ');
    Object.assign(p, w.length >= 4 ? { primer_nombre: w[0], segundo_nombre: w[1], primer_apellido: w[2], segundo_apellido: w.slice(3).join(' ') }
      : w.length === 3 ? { primer_nombre: w[0], primer_apellido: w[1], segundo_apellido: w[2] } : { primer_nombre: w[0], primer_apellido: w[1] || null });
  }
  p.nombre_usual = String(b.nombre_usual) === '2' && p.segundo_nombre ? p.segundo_nombre : p.primer_nombre;
  p.apellido_usual = String(b.apellido_usual) === '2' && p.segundo_apellido ? p.segundo_apellido : p.primer_apellido;
  p.nombre = [p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido].filter(Boolean).join(' ').slice(0, 100);
  return p;
}
const guardarNombre = (env, id, p) => env.DB.prepare(`UPDATE ro_socios SET nombre = ?, primer_nombre = ?, segundo_nombre = ?, primer_apellido = ?, segundo_apellido = ?, nombre_usual = ?, apellido_usual = ? WHERE id = ?`)
  .bind(p.nombre, p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido, p.nombre_usual, p.apellido_usual, id).run();
// Traslado: lo que ya tenía en el otro club pasa a la ficha nueva (sin pisar lo que ya tenga)
const traerDatos = (env, id, o) => !o ? null : env.DB.prepare(`UPDATE ro_socios SET telefono = COALESCE(telefono, ?), profesion = COALESCE(profesion, ?), instagram = COALESCE(instagram, ?),
  myrotary_id = COALESCE(myrotary_id, ?), myrotary_at = COALESCE(myrotary_at, ?) WHERE id = ?`).bind(o.telefono, o.profesion, o.instagram, o.myrotary_id, o.myrotary_at, id).run();

export function routes(r) {
  // Primer ingreso: el socio completa lo que falta de su perfil (celular, profesión, Instagram; la foto con su propio endpoint)
  r.get('/api/socios/mi-perfil', 'tenant', async (c) => {
    const s = await one(c.env, 'SELECT id, nombre, nombre_usual, telefono, profesion, instagram, foto_key, perfil_pendiente FROM ro_socios WHERE business_id = ? AND user_id = ?', c.businessId, c.session.user_id);
    if (!s) throw new HttpError(404, 'Tu usuario no está enlazado a una ficha de socio', 'SIN_FICHA');
    return json({ id: s.id, nombre: s.nombre_usual || s.nombre.split(' ')[0], telefono: s.telefono, profesion: s.profesion, instagram: s.instagram, foto: !!s.foto_key, pendiente: !!s.perfil_pendiente });
  });
  r.put('/api/socios/mi-perfil', 'tenant', async (c) => {
    const b = await readJson(c.req), txt = (v, n) => String(v ?? '').trim().slice(0, n) || null;
    const r0 = await c.env.DB.prepare(`UPDATE ro_socios SET telefono = COALESCE(?, telefono), profesion = COALESCE(?, profesion), instagram = COALESCE(?, instagram), perfil_pendiente = 0, updated_at = ?
      WHERE business_id = ? AND user_id = ?`).bind(txt(b.telefono, 30), txt(b.profesion, 80), txt(b.instagram, 60)?.replace(/^@/, '') || null, Date.now(), c.businessId, c.session.user_id).run();
    if (!r0.meta?.changes) throw new HttpError(404, 'Tu usuario no está enlazado a una ficha de socio', 'SIN_FICHA');
    return json({ ok: true });
  });

  r.post('/api/socios/socios/:id/invitacion', 'manager:socios', async (c) => {
    if (c.readOnly) throw new HttpError(402, 'El club está en solo lectura');
    const b = await readJson(c.req).catch(() => ({}));
    const s = await one(c.env, 'SELECT id, nombre, telefono, email, user_id FROM ro_socios WHERE id = ? AND business_id = ?', Number(c.params.id), c.businessId);
    if (!s) throw new HttpError(404, 'No existe ese socio');
    // Por correo: a su correo (si la junta escribe uno nuevo, queda en la ficha)
    if (b.canal === 'correo') {
      if (c.env.CORREOS_ACTIVOS !== '1') throw new HttpError(409, 'El envío de correos está apagado por ahora. Usa WhatsApp.');
      const nuevo = b.email ? cast('email', 'email', b.email) : null;
      if (nuevo && nuevo !== (s.email || '').toLowerCase()) { await c.env.DB.prepare('UPDATE ro_socios SET email = ?, updated_at = ? WHERE id = ?').bind(nuevo, Date.now(), s.id).run(); s.email = nuevo; }
      if (!s.email) throw new HttpError(400, 'Escribe el correo del socio para enviarle la invitación');
    }
    if (s.user_id) throw new HttpError(409, 'Ya tiene acceso a la app: desde su ficha o Equipo mándale el enlace para restablecer la contraseña');
    const token = nuevoToken(), t = Date.now();
    await c.env.DB.prepare('UPDATE ro_socios SET invita_hash = ?, invita_at = ?, updated_at = ? WHERE id = ?').bind(await sha(token), t, t, s.id).run();
    let correo = null;
    if (b.canal === 'correo') {
      correo = await enviar(c, 'invitacion', [s.id], { enlace: enlace(c, token) });
      if (correo.fallidos) throw new HttpError(502, 'No se pudo enviar el correo. Revisa la dirección o usa WhatsApp.');
      if (!correo.enviados && !correo.sin_servicio) throw new HttpError(400, 'A este socio no se le puede escribir por correo (solo a socios y voluntarios activos con correo válido)');
    }
    await audit(c, `Creó el enlace de ingreso de ${s.nombre} (${b.canal === 'correo' ? 'correo' : 'WhatsApp'})`, { modulo: 'socios' });
    return json({ url: enlace(c, token), nombre: s.nombre, telefono: s.telefono || null, email: s.email || null, invita_at: t, correo });
  });

  r.get('/api/socios/registro', 'manager:socios', async (c) => {
    const k = await one(c.env, 'SELECT registro_hash, registro_token, registro_at FROM ro_club_config WHERE business_id = ?', c.businessId);
    return json({ activo: !!k?.registro_hash, desde: k?.registro_at || null, url: k?.registro_hash && k.registro_token ? enlace(c, k.registro_token) : null });
  });
  r.post('/api/socios/registro', 'manager:socios', async (c) => {
    if (c.readOnly) throw new HttpError(402, 'El club está en solo lectura');
    const b = await readJson(c.req).catch(() => ({}));
    // Uno por club: si ya hay uno guardado se devuelve el mismo, salvo que pidan cambiarlo
    const ya = await one(c.env, 'SELECT registro_hash, registro_token, registro_at FROM ro_club_config WHERE business_id = ?', c.businessId);
    if (ya?.registro_hash && ya.registro_token && b.cambiar !== true) return json({ activo: true, desde: ya.registro_at, url: enlace(c, ya.registro_token) });
    const token = nuevoToken(), t = Date.now();
    await c.env.DB.prepare('INSERT INTO ro_club_config (business_id, registro_hash, registro_token, registro_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(business_id) DO UPDATE SET registro_hash = excluded.registro_hash, registro_token = excluded.registro_token, registro_at = excluded.registro_at, updated_at = excluded.updated_at')
      .bind(c.businessId, await sha(token), token, t, t).run();
    await audit(c, ya?.registro_hash ? 'Cambió el enlace de registro de socios (el anterior deja de servir)' : 'Creó el enlace de registro de socios', { modulo: 'socios' });
    return json({ activo: true, desde: t, url: enlace(c, token) });
  });
  r.delete('/api/socios/registro', 'manager:socios', async (c) => {
    await c.env.DB.prepare('UPDATE ro_club_config SET registro_hash = NULL, registro_token = NULL, updated_at = ? WHERE business_id = ?').bind(Date.now(), c.businessId).run();
    await audit(c, 'Apagó el enlace de registro de socios', { modulo: 'socios' });
    return json({ activo: false });
  });

  // Registro con Google: lo que entregó Google para llenar el formulario (no gasta el pase)
  r.get('/api/registro/google/:pase', 'public', async (c) => {
    const g = await datosGoogle(c.env, c.params.pase);
    if (!g) throw new HttpError(404, 'Los datos de Google vencieron. Vuelve a tocar «Llenar con Google».');
    return json({ email: g.email, nombre: g.nombre, nombres: g.nombres, apellidos: g.apellidos, foto: g.foto });
  });

  r.get('/api/registro/:token', 'public', async (c) => {
    const k = await clubDelToken(c.env, c.params.token);
    if (!k) {
      const s = await socioDelToken(c.env, c.params.token);
      if (!s || s.user_id) throw new HttpError(404, 'Este enlace de registro ya no sirve. Pide uno nuevo a la junta de tu club.', 'BAD_LINK');
      const p = programa(s.programa);
      // Solo el nombre (lo confirma) y si el club ya tiene su cédula; el correo y la cédula los escribe la persona
      return json({ club: conSigla(s.name, p.id), programa: p.id, programa_nombre: p.nombre, menores: p.id === 'interact', personal: true, nombre: s.nombre, partes: nombrePartes({ nombre: s.nombre }), con_documento: !!soloDigitos(s.documento) });
    }
    const p = programa(k.programa);
    return json({ club: conSigla(k.name, p.id), programa: p.id, programa_nombre: p.nombre, menores: p.id === 'interact' });
  });

  r.post('/api/registro/:token', 'public', async (c) => {
    const b = await readJson(c.req);
    await verifyTurnstile(c, b.turnstile);
    let k = await clubDelToken(c.env, c.params.token), personal = null;
    if (!k) {
      personal = await socioDelToken(c.env, c.params.token);
      if (!personal || personal.user_id) throw new HttpError(404, 'Este enlace de registro ya no sirve. Pide uno nuevo a la junta de tu club.', 'BAD_LINK');
      k = { id: personal.business_id, name: personal.name, programa: personal.programa, es_distrito: personal.es_distrito };
      const doc = soloDigitos(b.documento);
      if (soloDigitos(personal.documento) && soloDigitos(personal.documento) !== doc) throw new HttpError(400, 'La cédula no coincide con la que tiene registrada el club. Revísala o pídele a la junta que la corrija.', 'DOC');
    }
    // Con Google: el correo es el que confirmó Google y no hace falta contraseña
    const g = b.google ? await datosGoogle(c.env, b.google) : null;
    if (b.google && !g) throw new HttpError(400, 'Los datos de Google vencieron. Vuelve a tocar «Llenar con Google».');
    const partes = nombrePartes(b), nombre = partes.nombre, mail = g ? g.email : cast('email', 'email', b.email);
    if (!partes.primer_nombre || !partes.primer_apellido) throw new HttpError(400, 'Escribe al menos tu primer nombre y tu primer apellido');
    if (!nombre || nombre.length < 3) throw new HttpError(400, 'Escribe tu nombre completo');
    if (!mail) throw new HttpError(400, 'Escribe tu correo');
    if (soloDigitos(b.documento).length < 5) throw new HttpError(400, 'Escribe tu número de documento de identidad');
    const nac = b.fecha_nacimiento ? cast('fecha_nacimiento', 'date', b.fecha_nacimiento) : null;
    if (!nac || nac > today() || nac < '1920-01-01') throw new HttpError(400, 'Escribe tu fecha de nacimiento');
    if (b.consent !== true || b.adult !== true) throw new HttpError(400, 'Para continuar, autoriza el tratamiento de tus datos y confirma la mayoría de edad (o la autorización de tu acudiente)', 'CONSENT');
    const datos = { telefono: cast('telefono', 'text', b.telefono), documento: cast('documento', 'text', b.documento), fecha_nacimiento: nac };
    const d = db(c.env), cx = { ...c, businessId: k.id };

    // La cuenta: si ya existe con contraseña, debe probar que es suya; si no, se crea (o se completa una invitada sin contraseña)
    let user = await userByEmail(c.env, mail);
    // Enlace personal: el correo no puede ser de otra persona del club (se revisa antes de crear nada)
    if (personal && user && await one(c.env, 'SELECT id FROM ro_socios WHERE business_id = ? AND user_id = ? AND id <> ?', k.id, user.id, personal.id))
      throw new HttpError(409, 'Ese correo ya está enlazado a otra persona del club. Usa tu propio correo o pide ayuda a la junta.');
    if (user?.password_hash && !g) await checkPassword(c.env, user, mail, b.password, c.req);
    else if (!user?.password_hash) {
      if (!user) { user = { id: uuid() }; await d.run('INSERT INTO users (id, email, name) VALUES (?, ?, ?)', user.id, mail, nombre); }
      if (!g || b.password) await setPassword(c.env, user.id, b.password);
      await d.run(`UPDATE users SET name = COALESCE(name, ?), consent_at = COALESCE(consent_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')), consent_version = COALESCE(consent_version, ?),
        adult_confirmed_at = COALESCE(adult_confirmed_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id = ?`, nombre, POLICY_VERSION, user.id);
    }
    // Traslado: ya es socio de otro club (no del distrito). Se pregunta primero; con «sí», su ficha allá queda inactiva y sale de ese club.
    let previa = null;
    if (!k.es_distrito) {
      const otras = await all(c.env, `SELECT s.*, b.name club, m.role FROM ro_socios s JOIN businesses b ON b.id = s.business_id LEFT JOIN ro_club_config k ON k.business_id = s.business_id
        LEFT JOIN memberships m ON m.business_id = s.business_id AND m.user_id = s.user_id
        WHERE s.user_id = ? AND s.business_id <> ? AND s.estado IN ('activo', 'aspirante') AND COALESCE(k.es_distrito, 0) = 0 AND b.archived_at IS NULL`, user.id, k.id);
      if (otras.length && !['si', 'no'].includes(b.traslado))
        throw new HttpError(409, `Ya eres socio de ${otras.map((x) => x.club).join(', ')}. ¿Te pasas a ${k.name} o quedas en los dos clubes?`, 'TRASLADO');
      if (otras.length && b.traslado === 'si') {
        const dueno = otras.find((x) => x.role === 'owner');
        if (dueno) throw new HttpError(409, `Tienes la presidencia de ${dueno.club}: primero pásasela a otro socio en Equipo y luego te trasladas.`, 'TRASLADO_OWNER');
        const t = Date.now(), f = today();
        for (const o of otras) {
          await c.env.DB.prepare(`UPDATE ro_socios SET estado = 'inactivo', cargo = NULL, notas = TRIM(COALESCE(notas, '') || char(10) || ?), updated_at = ? WHERE id = ?`)
            .bind(`Se trasladó a ${k.name} el ${f}.`, t, o.id).run();
          await d.run('DELETE FROM memberships WHERE business_id = ? AND user_id = ?', o.business_id, user.id);
          await audit({ ...c, businessId: o.business_id }, `${o.nombre} se trasladó a ${k.name}`, { modulo: 'socios', origen: 'registro' });
        }
        previa = otras[0];
      }
    }
    if (!(await d.first('SELECT 1 FROM memberships WHERE business_id = ? AND user_id = ?', k.id, user.id))) await d.run("INSERT INTO memberships (user_id, business_id, role) VALUES (?, ?, 'staff')", user.id, k.id);

    // La ficha de socio: la suya si ya estaba (por usuario o por correo); si no, una nueva como aspirante
    if (personal) {
      // Enlace personal: siempre SU ficha (la que se le mandó), aunque el correo no estuviera
      await c.env.DB.prepare(`UPDATE ro_socios SET user_id = ?, email = COALESCE(email, ?), documento = COALESCE(NULLIF(documento, ''), ?), fecha_nacimiento = COALESCE(fecha_nacimiento, ?),
        invita_hash = NULL, perfil_pendiente = 1, updated_at = ? WHERE id = ?`).bind(user.id, mail, datos.documento, datos.fecha_nacimiento, Date.now(), personal.id).run();
      await guardarNombre(c.env, personal.id, partes);
      await traerDatos(c.env, personal.id, previa);
      await audit(cx, `${personal.nombre} entró a la app con su enlace personal`, { modulo: 'socios', origen: 'registro' });
    } else if (!k.es_distrito) {
      const t = Date.now();
      const ya = await one(c.env, 'SELECT id FROM ro_socios WHERE business_id = ? AND user_id = ?', k.id, user.id)
        || await one(c.env, 'SELECT id FROM ro_socios WHERE business_id = ? AND lower(email) = ? AND user_id IS NULL ORDER BY id LIMIT 1', k.id, mail);
      if (ya) {
        await c.env.DB.prepare(`UPDATE ro_socios SET user_id = ?, telefono = COALESCE(telefono, ?), documento = COALESCE(documento, ?), fecha_nacimiento = COALESCE(fecha_nacimiento, ?), perfil_pendiente = 1, updated_at = ? WHERE id = ?`)
          .bind(user.id, datos.telefono, datos.documento, datos.fecha_nacimiento, t, ya.id).run();
        await guardarNombre(c.env, ya.id, partes);
        await traerDatos(c.env, ya.id, previa);
        await audit(cx, `${nombre} se registró con el enlace del club (ficha existente)`, { modulo: 'socios', origen: 'registro' });
      } else {
        const nuevo = await c.env.DB.prepare(`INSERT INTO ro_socios (business_id, user_id, nombre, email, telefono, documento, fecha_nacimiento, fecha_ingreso, tipo_membresia, estado, notas, perfil_pendiente, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'aspirante', 'aspirante', ?, 1, ?, ?)`).bind(k.id, user.id, nombre, mail, datos.telefono, datos.documento, datos.fecha_nacimiento, today(),
          previa ? `Se registró con el enlace del club. Viene trasladado de ${previa.club}.` : 'Se registró con el enlace del club', t, t).run();
        const id = nuevo.meta?.last_row_id;
        if (id) { await guardarNombre(c.env, id, partes); await traerDatos(c.env, id, previa); }
        await audit(cx, `${nombre} se registró con el enlace del club (nuevo aspirante)`, { modulo: 'socios', origen: 'registro' });
      }
    }
    if (g) {   // asocia la cuenta de Google y, si la ficha no tiene foto, pone la de Google
      await datosGoogle(c.env, b.google, true);
      await d.run(`INSERT INTO usuarios_proveedores (proveedor, sub, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(proveedor, sub) DO UPDATE SET user_id = excluded.user_id, email = excluded.email`, g.proveedor || 'google', g.sub, user.id, g.email, Date.now());
      if (g.foto) await c.env.DB.prepare("UPDATE ro_socios SET foto_url = ? WHERE business_id = ? AND user_id = ? AND foto_key IS NULL AND (foto_url IS NULL OR foto_url = '')").bind(g.foto, k.id, user.id).run();
    }
    const res = await startSession(c, user.id);
    // Lo deja dentro de este club aunque tenga otros (el club o el distrito se cambian luego en «Entrar a»)
    const cookie = res.headers.get('set-cookie'), tok = /=([^;]+)/.exec(cookie || '')?.[1];
    if (tok) await d.run('UPDATE sessions SET business_id = ? WHERE id = ?', k.id, await sha(tok));
    return json({ ok: true, club: k.id }, 200, { 'set-cookie': cookie });
  });
}
