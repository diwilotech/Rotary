// Datos de la persona (tabla ro_personas): una sola vez por usuario y los mismos en todos sus clubes.
//  · Al entrar a un club, lo que le falte a su ficha se completa con sus datos (solo la propia persona: así un club
//    no ve los datos de alguien que aún no ha entrado a él).
//  · Lo que la persona cambia de sí misma queda en todos sus clubes. Lo que cambia la directiva queda solo en su club.
import { all, one } from './crud.js';
import { borrarArchivo } from './archivos.js';

export const CAMPOS = ['foto_key', 'foto_url', 'telefono', 'documento', 'fecha_nacimiento', 'profesion', 'instagram', 'myrotary_id'];
const LISTA = CAMPOS.join(', ');

// Borra una foto solo si ya no la usa ninguna ficha (salvo `salvoSocio`) ni la persona.
export async function borrarFoto(env, key, salvoSocio = 0) {
  if (key && !(await one(env, 'SELECT 1 x FROM ro_socios WHERE foto_key = ?1 AND id != ?2 UNION ALL SELECT 1 FROM ro_personas WHERE foto_key = ?1 LIMIT 1', key, salvoSocio)))
    await borrarArchivo(env, key);
}

async function persona(env, userId) {
  const ver = () => one(env, 'SELECT * FROM ro_personas WHERE user_id = ?', userId);
  const p = await ver();
  if (p) return p;
  const primero = CAMPOS.map((k) => `(SELECT ${k} FROM ro_socios WHERE user_id = ?1 AND ${k} <> '' ORDER BY updated_at DESC LIMIT 1)`).join(', ');
  await env.DB.prepare(`INSERT OR IGNORE INTO ro_personas (user_id, ${LISTA}, updated_at) SELECT ?1, ${primero}, ?2`).bind(userId, Date.now()).run();
  return ver();
}

export async function completarFicha(c, s) {
  if (!s.user_id || s.user_id !== c.session.user_id) return;
  const p = await persona(c.env, s.user_id);
  const faltan = CAMPOS.filter((k) => !s[k] && p?.[k]);
  if (!faltan.length) return;
  const t = Date.now();
  await c.env.DB.prepare(`UPDATE ro_socios SET ${faltan.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...faltan.map((k) => p[k]), t, s.id).run();
  Object.assign(s, Object.fromEntries(faltan.map((k) => [k, p[k]])), { updated_at: t });
}

// La ficha `socioId` ya quedó guardada: si es la de quien tiene la sesión, esos datos pasan a la persona y a sus otras fichas.
// Sin `campos` = todos los que tengan valor (no borra nada).
export async function cambiarPersona(c, socioId, campos) {
  const s = await one(c.env, 'SELECT * FROM ro_socios WHERE id = ? AND business_id = ?', socioId, c.businessId);
  if (!s?.user_id || s.user_id !== c.session.user_id) return;
  const keys = (campos || CAMPOS.filter((k) => !k.startsWith('foto') && s[k])).filter((k) => CAMPOS.includes(k));
  if (!keys.length) return;
  await persona(c.env, s.user_id);
  const viejas = keys.includes('foto_key')
    ? await all(c.env, 'SELECT foto_key FROM ro_socios WHERE user_id = ?1 AND foto_key IS NOT NULL UNION SELECT foto_key FROM ro_personas WHERE user_id = ?1 AND foto_key IS NOT NULL', s.user_id) : [];
  const set = keys.map((k) => `${k} = ?`).join(', '), valores = keys.map((k) => s[k]), t = Date.now();
  await c.env.DB.prepare(`UPDATE ro_personas SET ${set}, updated_at = ? WHERE user_id = ?`).bind(...valores, t, s.user_id).run();
  await c.env.DB.prepare(`UPDATE ro_socios SET ${set}, updated_at = ? WHERE user_id = ? AND id != ?`).bind(...valores, t, s.user_id, s.id).run();
  for (const v of viejas) if (v.foto_key !== s.foto_key) await borrarFoto(c.env, v.foto_key);
}

export const misDatos = persona;

// Las fotos de la persona sin repetir: las subidas (primero la de la ficha más reciente) y la de Google.
export async function fotosDe(env, userId, deGoogle) {
  const p = await persona(env, userId);
  const filas = [...await all(env, 'SELECT foto_key, foto_url FROM ro_socios WHERE user_id = ? ORDER BY updated_at DESC, id', userId), p || {}];
  const google = deGoogle || filas.find((f) => f.foto_url)?.foto_url || null;
  return [...[...new Set(filas.map((f) => f.foto_key).filter(Boolean))].map((foto_key) => ({ foto_key, foto_url: null })),
    ...(google ? [{ foto_key: null, foto_url: google }] : [])];
}

// Deja una sola foto en todos sus clubes y borra las demás. Solo cuando es la propia persona (aquí, identificada con Google).
export async function unaSolaFoto(env, userId, foto) {
  const antes = await fotosDe(env, userId), t = Date.now();
  await env.DB.prepare('UPDATE ro_personas SET foto_key = ?, foto_url = ?, updated_at = ? WHERE user_id = ?').bind(foto.foto_key, foto.foto_url, t, userId).run();
  await env.DB.prepare('UPDATE ro_socios SET foto_key = ?, foto_url = ?, updated_at = ? WHERE user_id = ?').bind(foto.foto_key, foto.foto_url, t, userId).run();
  for (const v of antes) if (v.foto_key && v.foto_key !== foto.foto_key) await borrarFoto(env, v.foto_key);
}
