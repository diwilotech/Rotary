// Campana y avisos push. Son de la PERSONA (no del club): ve las de todos sus clubes y, al abrir una de otro club,
// la sesión se cambia a ese club. Ver src/lib/push.js.
import { json, readJson, HttpError } from '../lib/http.js';
import { all, one } from '../lib/crud.js';
import { userBusinesses } from '../lib/auth.js';
import { pushActivo } from '../lib/push.js';

const OK_URL = /^\/staff\/[\w\-./?=&%]*(#[\w\-=]*)?$/;

export function routes(r) {
  r.get('/api/notificaciones', 'session', async (c) => {
    const u = c.session.user_id;
    const rows = await all(c.env, `SELECT n.id, n.tipo, n.titulo, n.cuerpo, n.business_id, n.leida_at, n.created_at, b.name club
      FROM ro_notificaciones n LEFT JOIN businesses b ON b.id = n.business_id WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 30`, u);
    const sin = (await one(c.env, 'SELECT COUNT(*) n FROM ro_notificaciones WHERE user_id = ? AND leida_at IS NULL', u))?.n || 0;
    return json({ rows: rows.map((n) => ({ ...n, leida: !!n.leida_at, otro_club: n.business_id !== c.session.business_id })), sin_leer: sin, push: pushActivo(c.env) ? c.env.VAPID_PUBLIC : null });
  });

  r.post('/api/notificaciones/leidas', 'session', async (c) => {
    await c.env.DB.prepare('UPDATE ro_notificaciones SET leida_at = ? WHERE user_id = ? AND leida_at IS NULL').bind(Date.now(), c.session.user_id).run();
    return json({ ok: true });
  });

  // Abrir una notificación (desde la campana o el aviso push): la marca leída, entra a su club si hace falta y lleva a su página
  r.get('/api/notificaciones/:id/abrir', 'session', async (c) => {
    const n = await one(c.env, 'SELECT * FROM ro_notificaciones WHERE id = ? AND user_id = ?', Number(c.params.id) || 0, c.session.user_id);
    if (!n) return Response.redirect(new URL('/', c.url).toString(), 302);
    if (!n.leida_at) await c.env.DB.prepare('UPDATE ro_notificaciones SET leida_at = ? WHERE id = ?').bind(Date.now(), n.id).run();
    const biz = (await userBusinesses(c.env, c.session.user_id)).find((b) => b.id === n.business_id);
    if (!biz) return Response.redirect(new URL('/', c.url).toString(), 302);
    if (biz.id !== c.session.business_id) await c.env.DB.prepare('UPDATE sessions SET business_id = ? WHERE id = ?').bind(biz.id, c.session.session_id).run();
    const destino = `/${biz.slug}${OK_URL.test(n.url || '') ? `?go=${encodeURIComponent(n.url)}` : ''}`;
    return Response.redirect(new URL(destino, c.url).toString(), 302);
  });

  // Dispositivos: activar / quitar el aviso push en este navegador
  r.post('/api/notificaciones/push', 'session', async (c) => {
    if (!pushActivo(c.env)) throw new HttpError(503, 'Los avisos al celular aún no están disponibles');
    const b = await readJson(c.req), s = b.subscription || {};
    const endpoint = String(s.endpoint || ''), p256dh = String(s.keys?.p256dh || ''), auth = String(s.keys?.auth || '');
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) throw new HttpError(400, 'Suscripción no válida');
    await c.env.DB.prepare(`INSERT INTO ro_push_subs (user_id, endpoint, p256dh, auth, ua, created_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua`)
      .bind(c.session.user_id, endpoint, p256dh, auth, String(c.req.headers.get('user-agent') || '').slice(0, 200), Date.now()).run();
    return json({ ok: true });
  });

  r.post('/api/notificaciones/push/quitar', 'session', async (c) => {
    const { endpoint } = await readJson(c.req);
    await c.env.DB.prepare('DELETE FROM ro_push_subs WHERE endpoint = ? AND user_id = ?').bind(String(endpoint || ''), c.session.user_id).run();
    return json({ ok: true });
  });
}
