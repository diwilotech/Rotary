// Proyectos del distrito: el distrito crea un proyecto (convocatoria) y los clubes se unen a él con su aporte.
// Al unirse, el club recibe el proyecto en su Impacto (ro_proyectos en planeación) para manejar tareas, finanzas y beneficiarios.
//   Distrito: GET/POST /api/distrito/proyectos · PATCH/DELETE /api/distrito/proyectos/:id
//   Club: GET /api/club/proyectos-distrito · POST/DELETE /api/club/proyectos-distrito/:id/unirme { aporte, responsable, socios }
import { json, readJson, HttpError } from '../lib/http.js';
import { all, one, cast } from '../lib/crud.js';
import { audit } from '../lib/audit.js';
import { distritoDe, clubesDelDistrito } from '../lib/rotaract.js';
import { distritoOError } from './distrito.js';

export const ESTADOS_DP = ['convocatoria', 'en_curso', 'finalizado', 'cancelado'];

function campos(b, parcial) {
  const o = {};
  if (!parcial || 'nombre' in b) { o.nombre = cast('nombre', 'text', b.nombre); if (!o.nombre) throw new HttpError(400, 'Escribe el nombre del proyecto'); }
  for (const k of ['descripcion', 'objetivo', 'aporte_sugerido']) if (k in b) o[k] = cast(k, 'long', b[k]) || null;
  for (const k of ['area', 'lugar']) if (k in b) o[k] = cast(k, 'text', b[k]) || null;
  for (const k of ['fecha_inicio', 'fecha_fin']) if (k in b) o[k] = b[k] ? cast(k, 'date', b[k]) : null;
  if ('estado' in b) o.estado = ESTADOS_DP.includes(b.estado) ? b.estado : 'convocatoria';
  if ('meta_beneficiados' in b) o.meta_beneficiados = b.meta_beneficiados === '' || b.meta_beneficiados == null ? null : Math.max(0, Math.round(Number(b.meta_beneficiados) || 0));
  if ('presupuesto' in b) o.presupuesto = b.presupuesto === '' || b.presupuesto == null ? null : cast('presupuesto', 'money', b.presupuesto);
  if (o.fecha_inicio && o.fecha_fin && o.fecha_fin < o.fecha_inicio) throw new HttpError(400, 'La fecha de fin es antes del inicio');
  return o;
}
const participantes = async (env, ids) => (ids.length ? all(env, `SELECT x.*, b.name club FROM ro_dproyectos_clubes x JOIN businesses b ON b.id = x.club_id WHERE x.proyecto_id IN (${ids.map(() => '?').join(',')}) ORDER BY x.created_at`, ...ids) : []);

export function routes(r) {
  r.get('/api/distrito/proyectos', 'tenant', async (c) => {
    const d = await distritoOError(c);
    const [rows, clubes] = await Promise.all([all(c.env, "SELECT * FROM ro_dproyectos WHERE distrito = ? AND business_id = ? ORDER BY CASE estado WHEN 'en_curso' THEN 0 WHEN 'convocatoria' THEN 1 WHEN 'finalizado' THEN 2 ELSE 3 END, COALESCE(fecha_inicio, '9999')", d.clave, c.businessId), clubesDelDistrito(c.env, d.codigo, d.programa)]);
    const ps = await participantes(c.env, rows.map((x) => x.id)), ok = new Set(clubes.map((k) => k.id));
    return json({ total_clubes: clubes.length, rows: rows.map((p) => ({ ...p, clubes: ps.filter((x) => x.proyecto_id === p.id && ok.has(x.club_id)).map((x) => ({ club_id: x.club_id, club: clubes.find((k) => k.id === x.club_id)?.name || x.club, aporte: x.aporte, responsable: x.responsable, socios: x.socios })) })) });
  });
  r.post('/api/distrito/proyectos', 'manager', async (c) => {
    const d = await distritoOError(c), o = campos(await readJson(c.req), false), t = Date.now(), ks = Object.keys(o);
    const x = await c.env.DB.prepare(`INSERT INTO ro_dproyectos (business_id, distrito, ${ks.join(', ')}, created_at, updated_at) VALUES (?, ?, ${ks.map(() => '?').join(', ')}, ?, ?)`).bind(c.businessId, d.clave, ...ks.map((k) => o[k]), t, t).run();
    await audit(c, `Creó el proyecto del distrito «${o.nombre}»`, { modulo: 'distrito' });
    return json({ id: x.meta.last_row_id }, 201);
  });
  const delDistrito = async (c, d) => { const p = await one(c.env, 'SELECT * FROM ro_dproyectos WHERE id = ? AND distrito = ? AND business_id = ?', Number(c.params.id) || 0, d.clave, c.businessId); if (!p) throw new HttpError(404, 'Proyecto no encontrado'); return p; };
  r.patch('/api/distrito/proyectos/:id', 'manager', async (c) => {
    const d = await distritoOError(c), p = await delDistrito(c, d), o = campos(await readJson(c.req), true), ks = Object.keys(o);
    if (ks.length) await c.env.DB.prepare(`UPDATE ro_dproyectos SET ${ks.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...ks.map((k) => o[k]), Date.now(), p.id).run();
    return json({ ok: true });
  });
  r.delete('/api/distrito/proyectos/:id', 'manager', async (c) => {
    const d = await distritoOError(c), p = await delDistrito(c, d);
    if (await one(c.env, 'SELECT 1 FROM ro_dproyectos_clubes WHERE proyecto_id = ? LIMIT 1', p.id)) throw new HttpError(409, 'Ya hay clubes unidos: cámbialo a «Cancelado» en vez de borrarlo');
    await c.env.DB.prepare('DELETE FROM ro_dproyectos WHERE id = ?').bind(p.id).run();
    await audit(c, `Borró el proyecto del distrito «${p.nombre}»`, { modulo: 'distrito' });
    return json({ ok: true });
  });

  /* ---------- El club ---------- */
  r.get('/api/club/proyectos-distrito', 'tenant', async (c) => {
    const d = await distritoDe(c.env, c.businessId);
    if (d.es_distrito) return json({ rows: [] });
    const rows = await all(c.env, "SELECT p.* FROM ro_dproyectos p JOIN businesses b ON b.id = p.business_id WHERE p.distrito = ? AND p.estado <> 'cancelado' AND b.archived_at IS NULL ORDER BY CASE p.estado WHEN 'convocatoria' THEN 0 WHEN 'en_curso' THEN 1 ELSE 2 END, COALESCE(p.fecha_inicio, '9999')", d.clave);
    const ps = await participantes(c.env, rows.map((x) => x.id));
    return json({ rows: rows.map((p) => { const mio = ps.find((x) => x.proyecto_id === p.id && x.club_id === c.businessId);
      return { ...p, business_id: undefined, clubes: ps.filter((x) => x.proyecto_id === p.id).map((x) => x.club), unido: !!mio, mi_aporte: mio?.aporte || null, proyecto_local_id: mio?.proyecto_local_id || null }; }) });
  });
  const delClub = async (c) => {
    const d = await distritoDe(c.env, c.businessId);
    const p = d.es_distrito ? null : await one(c.env, 'SELECT * FROM ro_dproyectos WHERE id = ? AND distrito = ?', Number(c.params.id) || 0, d.clave);
    if (!p) throw new HttpError(404, 'Proyecto del distrito no encontrado');
    return p;
  };
  r.post('/api/club/proyectos-distrito/:id/unirme', 'manager:impacto', async (c) => {
    const p = await delClub(c), b = await readJson(c.req).catch(() => ({})), t = Date.now();
    if (!['convocatoria', 'en_curso'].includes(p.estado)) throw new HttpError(409, 'Este proyecto ya no recibe clubes');
    if (await one(c.env, 'SELECT 1 FROM ro_dproyectos_clubes WHERE proyecto_id = ? AND club_id = ?', p.id, c.businessId)) throw new HttpError(409, 'El club ya está en este proyecto');
    const aporte = cast('aporte', 'long', b.aporte || '') || null, responsable = cast('responsable', 'text', b.responsable || '') || null, socios = b.socios ? Math.max(0, Math.round(Number(b.socios) || 0)) : null;
    // El proyecto llega al Impacto del club para manejar sus tareas, finanzas y beneficiarios
    const loc = await c.env.DB.prepare(`INSERT INTO ro_proyectos (business_id, nombre, descripcion, objetivo, estado, fecha_inicio, fecha_fin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(c.businessId, `${p.nombre} (proyecto del distrito)`, p.descripcion || null, p.objetivo || null, p.estado === 'en_curso' ? 'en_curso' : 'planeacion', p.fecha_inicio || null, p.fecha_fin || null, t, t).run();
    await c.env.DB.prepare('INSERT INTO ro_dproyectos_clubes (proyecto_id, club_id, aporte, responsable, socios, proyecto_local_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(p.id, c.businessId, aporte, responsable, socios, loc.meta.last_row_id, t).run();
    await audit(c, `Unió el club al proyecto del distrito «${p.nombre}»`, { modulo: 'impacto' });
    return json({ ok: true, proyecto_local_id: loc.meta.last_row_id }, 201);
  });
  r.delete('/api/club/proyectos-distrito/:id/unirme', 'manager:impacto', async (c) => {
    const p = await delClub(c);
    await c.env.DB.prepare('DELETE FROM ro_dproyectos_clubes WHERE proyecto_id = ? AND club_id = ?').bind(p.id, c.businessId).run();
    await audit(c, `Salió del proyecto del distrito «${p.nombre}»`, { modulo: 'impacto' });
    return json({ ok: true });
  });
}
