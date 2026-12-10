// Ingreso con Google (y luego otros proveedores) a través de Diwilo. Igual en todas las apps de Diwilo.
//
//  1. Ingreso: el botón «Continuar con Google» lleva a https://diwilo.com/ingreso/google?app=<DIWILO_APP>.
//     Diwilo hace todo con Google y llama aquí por el service binding (Platform.call) a
//     POST /api/platform/ingreso-externo { proveedor, sub, email, email_verificado, nombre, asociar } → { token }.
//     Se reconoce a la persona por su cuenta de Google ya asociada o, si no, por su correo (verificado por Google).
//     Luego Diwilo lleva el navegador a GET /api/auth/externo?t=<token>: pase de un solo uso (2 min) → sesión.
//  2. Asociar: quien entra con otro correo pide aquí un pase (POST /api/auth/externo/asociar, con sesión) y va a
//     Diwilo con &asociar=<pase>; al volver, su cuenta de Google queda asociada a su usuario.
// Tablas: ingreso_pases (con datos = lo de Google para el registro), usuarios_proveedores (migraciones 0046-0047).
// Registro con Google: Diwilo manda { registro: <token del enlace> } → { path: /unirse/<token>#google=<pase> } y la página de registro se llena sola.
import { json, readJson, HttpError } from '../lib/http.js';
import { db } from '../lib/db.js';
import { userByEmail, userBusinesses, createSession, sessionCookie, sha256Hex, randomHex } from '../lib/auth.js';
import { pendingBusinessNames, POLICY_VERSION } from './auth.js';
import { clubDelToken, socioDelToken, clubPorId } from './registro.js';

const PROVEEDORES = { google: 'Google' };
const PASE_MIN = 2;

async function crearPase(env, userId, tipo, minutos = PASE_MIN, datos = null) {
  const token = randomHex(24);
  await db(env).run('DELETE FROM ingreso_pases WHERE expira < ?', Date.now());
  await db(env).run('INSERT INTO ingreso_pases (hash, user_id, tipo, expira, datos) VALUES (?, ?, ?, ?, ?)', await sha256Hex(token), userId, tipo, Date.now() + minutos * 60000, datos ? JSON.stringify(datos) : null);
  return token;
}
// Usa el pase una sola vez: devuelve el user_id o null
async function usarPase(env, token, tipo) {
  if (!/^[a-f0-9]{40,64}$/.test(String(token || ''))) return null;
  const h = await sha256Hex(token);
  const p = await db(env).first('SELECT * FROM ingreso_pases WHERE hash = ? AND tipo = ?', h, tipo);
  if (!p) return null;
  await db(env).run('DELETE FROM ingreso_pases WHERE hash = ?', h);
  return p.expira >= Date.now() ? p.user_id : null;
}

// Lo que Google entregó para un registro (pase «google»): leer sin gastarlo o gastarlo al crear la cuenta
export async function datosGoogle(env, token, gastar = false) {
  if (!/^[a-f0-9]{40,64}$/.test(String(token || ''))) return null;
  const h = await sha256Hex(token), p = await db(env).first("SELECT * FROM ingreso_pases WHERE hash = ? AND tipo = 'google'", h);
  if (!p || p.expira < Date.now()) return null;
  if (gastar) await db(env).run('DELETE FROM ingreso_pases WHERE hash = ?', h);
  try { return JSON.parse(p.datos || 'null'); } catch { return null; }
}

export function routes(r) {
  // Diwilo pide el pase (solo por el service binding)
  r.post('/api/platform/ingreso-externo', 'platform', async (c) => {
    const b = await readJson(c.req);
    const prov = String(b.proveedor || ''), sub = String(b.sub || '').slice(0, 200), email = String(b.email || '').trim().toLowerCase();
    if (!PROVEEDORES[prov] || !sub) throw new HttpError(400, 'Datos de ingreso incompletos');
    const foto = /^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(String(b.foto || '')) ? String(b.foto).slice(0, 500) : null;
    // Registro con Google: llena el formulario del enlace del club (o el personal) con lo que entregó Google
    if (b.registro) {
      const porClub = !(await clubDelToken(c.env, b.registro)) && !(await socioDelToken(c.env, b.registro));
      if (porClub && !(await clubPorId(c.env, b.registro))) throw new HttpError(404, 'Este enlace de registro ya no sirve. Pide uno nuevo a la junta de tu club.');
      if (!email || !b.email_verificado) throw new HttpError(400, 'Google no confirmó tu correo. Regístrate escribiendo tus datos.');
      const pase = await crearPase(c.env, '', 'google', 30, { proveedor: prov, sub, email, nombre: String(b.nombre || '').slice(0, 120), nombres: String(b.nombre_dado || '').slice(0, 80), apellidos: String(b.apellido || '').slice(0, 80), foto });
      return json({ path: porClub ? `/registrarme?club=${b.registro}#google=${pase}` : `/unirse/${b.registro}#google=${pase}` });
    }
    let userId = null;
    if (b.asociar) {
      userId = await usarPase(c.env, b.asociar, 'asociar');
      if (!userId) throw new HttpError(400, 'El enlace para asociar venció. Vuelve a la app y toca otra vez «Asociar Google».');
      const otro = await db(c.env).first('SELECT user_id FROM usuarios_proveedores WHERE proveedor = ? AND sub = ?', prov, sub);
      if (otro && otro.user_id !== userId) throw new HttpError(409, `Esa cuenta de ${PROVEEDORES[prov]} ya está asociada a otro usuario de la app.`);
    } else {
      userId = (await db(c.env).first('SELECT user_id FROM usuarios_proveedores WHERE proveedor = ? AND sub = ?', prov, sub))?.user_id || null;
      if (!userId && email && b.email_verificado) userId = (await userByEmail(c.env, email))?.id || null;
      if (!userId) throw new HttpError(404, `No hay una cuenta en esta app con ${email || 'ese correo'}. Entra con tu correo y contraseña y asocia tu cuenta de ${PROVEEDORES[prov]} desde el menú de tu usuario, o pide que te inviten.`);
    }
    const u = await db(c.env).first('SELECT id, email, consent_at FROM users WHERE id = ?', userId);
    if (!u) throw new HttpError(404, 'Usuario no encontrado');
    // b.consent: aceptó la política y confirmó la mayoría de edad en la invitación, antes de ir a Google
    if (!u.consent_at && b.consent === true) {
      await db(c.env).run(`UPDATE users SET consent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), consent_version = ?, adult_confirmed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, POLICY_VERSION, u.id);
      u.consent_at = new Date().toISOString();
    }
    if (!u.consent_at) throw new HttpError(409, 'Primero abre el enlace de invitación que te enviaron para aceptar la política de datos; después ya puedes entrar con Google.');
    await db(c.env).run(`INSERT INTO usuarios_proveedores (proveedor, sub, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(proveedor, sub) DO UPDATE SET user_id = excluded.user_id, email = excluded.email`, prov, sub, userId, email || null, Date.now());
    // Si su ficha de socio no tiene foto, queda la de Google
    if (foto) await c.env.DB.prepare('UPDATE ro_socios SET foto_url = ?, updated_at = ? WHERE (user_id = ? OR (user_id IS NULL AND lower(email) = lower(?))) AND foto_key IS NULL AND (foto_url IS NULL OR foto_url = \'\')').bind(foto, Date.now(), userId, u.email).run().catch(() => {});
    return json({ token: await crearPase(c.env, userId, 'entrar') });
  });

  // El navegador llega con el pase: abre la sesión y entra al panel
  r.get('/api/auth/externo', 'public', async (c) => {
    const userId = await usarPase(c.env, new URL(c.req.url).searchParams.get('t'), 'entrar');
    const inicio = new URL('/', c.req.url);
    if (!userId) {
      inicio.hash = 'ingreso=vencido';
      return new Response(null, { status: 302, headers: { location: inicio.toString(), 'cache-control': 'no-store' } });
    }
    const bizs = await userBusinesses(c.env, userId);
    if (!bizs.length) {
      const pendientes = await pendingBusinessNames(c.env, userId);
      if (pendientes.length) {
        inicio.hash = new URLSearchParams({ ingreso: 'pendiente', club: pendientes.join(', ') }).toString();
        return new Response(null, { status: 302, headers: { location: inicio.toString(), 'cache-control': 'no-store' } });
      }
    }
    if (bizs.length > 1) inicio.hash = 'ingreso=elige';
    const token = await createSession(c.env, userId, bizs.length === 1 ? bizs[0].id : null);
    return new Response(null, { status: 302, headers: { location: inicio.toString(), 'set-cookie': sessionCookie(token, c.req), 'cache-control': 'no-store' } });
  });

  // Asociar una cuenta de Google al usuario de la sesión (para quien entra con un correo que no es el de Google)
  r.post('/api/auth/externo/asociar', 'session', async (c) => {
    const prov = String((await readJson(c.req).catch(() => ({}))).proveedor || 'google');
    if (!PROVEEDORES[prov]) throw new HttpError(400, 'Proveedor no válido');
    const pase = await crearPase(c.env, c.session.user_id, 'asociar', 10);
    return json({ url: `${c.env.DIWILO_URL || 'https://diwilo.com'}/ingreso/${prov}?app=${encodeURIComponent(c.env.DIWILO_APP || '')}&asociar=${pase}` });
  });
  r.get('/api/auth/externo/cuentas', 'session', async (c) => json({
    rows: await db(c.env).all('SELECT proveedor, email, created_at FROM usuarios_proveedores WHERE user_id = ? ORDER BY created_at', c.session.user_id),
    entrar: c.env.DIWILO_APP ? `${c.env.DIWILO_URL || 'https://diwilo.com'}/ingreso/google?app=${encodeURIComponent(c.env.DIWILO_APP)}` : null,
  }));
  r.delete('/api/auth/externo/cuentas/:proveedor', 'session', async (c) => {
    await db(c.env).run('DELETE FROM usuarios_proveedores WHERE user_id = ? AND proveedor = ?', c.session.user_id, c.params.proveedor);
    return json({ ok: true });
  });
}
