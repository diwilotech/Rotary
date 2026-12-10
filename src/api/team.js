// Equipo del negocio: el propietario o un administrador invitan, cambian de rol y quitan a administradores y
// personal desde la app. El propietario lo asigna Diwilo Web (api/platform.js) o lo pasa él mismo desde Equipo:
//   POST /api/team/:userId/presidencia   (solo el propietario) la otra persona queda como propietario y él como Junta.
import { json, readJson, HttpError, str, oneOf, email } from '../lib/http.js';
import { db, uuid } from '../lib/db.js';
import { createInvite, deOtroClub, invitePath } from '../lib/auth.js';
import { assignableModules, parseModulos, moduleAllowed } from '../lib/modules.js';
import { audit } from '../lib/audit.js';
import { juntaAlEquipo } from './socios.js';

const TEAM_ROLES = ['admin', 'staff'];

async function member(c, userId) {
  const m = await db(c.env).first('SELECT role FROM memberships WHERE business_id = ? AND user_id = ?', c.businessId, userId);
  if (!m) throw new HttpError(404, 'No está en el equipo');
  if (m.role === 'owner') throw new HttpError(409, 'La presidencia (propietario) solo se cambia desde Diwilo');
  return m;
}
// Lista elegida de módulos (solo ids que se pueden asignar) o error.
async function modulosDe(c, raw) {
  if (!Array.isArray(raw)) throw new HttpError(400, 'Módulos no válidos');
  const ok = new Set((await assignableModules(c.env)).map((m) => m.id));
  return JSON.stringify([...new Set(raw.map(String))].filter((id) => ok.has(id)));
}
const inviteUrl = (c, token) => new URL(invitePath(token), c.url.origin).toString();

export function routes(r) {
  r.get('/api/team', 'tenant', async (c) => {
    // La junta siempre está en el equipo (la presidencia o la junta, al abrir Equipo, completa a quien falte)
    const junta = ['owner', 'admin'].includes(c.role) ? await juntaAlEquipo(c) : null;
    // En Equipo solo está la junta (y quien tenga acceso sin ser socio). Los socios con acceso se manejan en Socios.
    const users = await db(c.env).all(
      `SELECT u.id, u.email, u.name, m.role, m.modulos, u.password_hash IS NOT NULL AS has_password,
              (SELECT s.nombre FROM ro_socios s WHERE s.business_id = m.business_id AND s.user_id = u.id) AS socio
         FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.business_id = ?
        ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, COALESCE(socio, u.name, u.email)`, c.businessId);
    const socios = (await db(c.env).first(`SELECT COUNT(*) n FROM memberships m JOIN ro_socios s ON s.business_id = m.business_id AND s.user_id = m.user_id WHERE m.business_id = ? AND m.role = 'staff'`, c.businessId))?.n || 0;
    const catalogo = (await assignableModules(c.env)).map((m) => ({ id: m.id, nombre: m.nombre, defecto: moduleAllowed('staff', null, m.id) }));
    // Socios a los que ya se les mandó su enlace personal (WhatsApp) y aún no entran
    const pendientes = ['owner', 'admin'].includes(c.role) ? await db(c.env).all(`SELECT id, nombre, telefono, invita_at FROM ro_socios WHERE business_id = ? AND invita_hash IS NOT NULL AND user_id IS NULL ORDER BY invita_at DESC`, c.businessId) : [];
    return json({ junta, catalogo, pendientes, socios_con_acceso: socios, users: users.map((u) => ({ id: u.id, email: u.email, name: u.socio || u.name, socio: !!u.socio, role: u.role, status: u.has_password ? 'active' : 'invited',
      modulos: u.role === 'staff' ? catalogo.map((m) => m.id).filter((id) => moduleAllowed('staff', parseModulos(u.modulos), id)) : null })) });
  });

  r.post('/api/team', 'manager', async (c) => {
    const body = await readJson(c.req);
    const mail = email(body.email, { required: true });
    const role = oneOf(body.role, TEAM_ROLES, { label: 'Rol', fallback: 'staff' });
    const d = db(c.env);
    let user = await d.first('SELECT id FROM users WHERE email = ?', mail);
    if (user && await d.first('SELECT 1 FROM memberships WHERE business_id = ? AND user_id = ?', c.businessId, user.id)) throw new HttpError(409, 'Esa persona ya está en el equipo');
    if (!user) { user = { id: uuid() }; await d.run('INSERT INTO users (id, email, name) VALUES (?, ?, ?)', user.id, mail, str(body.name, { max: 100 }) || mail.split('@')[0]); }
    const modulos = Array.isArray(body.modulos) && role === 'staff' ? await modulosDe(c, body.modulos) : null;
    await d.run('INSERT INTO memberships (user_id, business_id, role, modulos) VALUES (?, ?, ?, ?)', user.id, c.businessId, role, modulos);
    const ajena = await deOtroClub(c.env, user.id, c.businessId);
    return json({ id: user.id, invite_url: ajena ? null : inviteUrl(c, await createInvite(c.env, user.id)) }, 201);
  });

  r.patch('/api/team/:userId', 'manager', async (c) => {
    await member(c, c.params.userId);
    const body = await readJson(c.req);
    const d = db(c.env);
    if (body.role !== undefined) {
      const role = oneOf(body.role, TEAM_ROLES, { label: 'Rol' });
      await d.run('UPDATE memberships SET role = ? WHERE business_id = ? AND user_id = ?', role, c.businessId, c.params.userId);
    }
    if (body.modulos !== undefined) await d.run('UPDATE memberships SET modulos = ? WHERE business_id = ? AND user_id = ?', await modulosDe(c, body.modulos), c.businessId, c.params.userId);
    return json({ ok: true });
  });

  r.post('/api/team/:userId/presidencia', 'manager', async (c) => {
    if (c.role !== 'owner') throw new HttpError(403, 'Solo la presidencia (propietario) puede pasar la presidencia');
    if (c.readOnly) throw new HttpError(402, 'El club está en solo lectura');
    const otro = c.params.userId;
    if (otro === c.session.user_id) throw new HttpError(400, 'Ya eres la presidencia');
    const d = db(c.env);
    const u = await d.first('SELECT u.name, u.email, u.password_hash IS NOT NULL activo FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.business_id = ? AND m.user_id = ?', c.businessId, otro);
    if (!u) throw new HttpError(404, 'Esa persona no tiene acceso a la app del club');
    await d.batch([
      d.prepare(`UPDATE memberships SET role = 'admin' WHERE business_id = ? AND role = 'owner'`, c.businessId),
      d.prepare(`UPDATE memberships SET role = 'owner', modulos = NULL WHERE business_id = ? AND user_id = ?`, c.businessId, otro),
    ]);
    await audit(c, `Pasó la presidencia (propietario) a ${u.name || u.email}; quedó como Junta`, { modulo: 'equipo' });
    return json({ ok: true, activo: !!u.activo });
  });

  r.post('/api/team/:userId/invite', 'manager', async (c) => {
    await member(c, c.params.userId);
    if (await deOtroClub(c.env, c.params.userId, c.businessId)) throw new HttpError(409, 'Esa persona también está en otro club: por seguridad solo entra con su propia contraseña o con Google.');
    return json({ invite_url: inviteUrl(c, await createInvite(c.env, c.params.userId)) });
  });

  r.delete('/api/team/:userId', 'manager', async (c) => {
    await member(c, c.params.userId);
    const d = db(c.env);
    await d.batch([
      d.prepare('DELETE FROM memberships WHERE business_id = ? AND user_id = ?', c.businessId, c.params.userId),
      d.prepare('DELETE FROM sessions WHERE business_id = ? AND user_id = ?', c.businessId, c.params.userId),
    ]);
    return json({ ok: true });
  });
}
