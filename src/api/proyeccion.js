// Proyección del año rotario (julio a junio) del distrito y Pago a My Rotary de los clubes.
//   Proyección: GET /api/distrito/proyeccion?anio= → { anio, meses, items, proyectos_distrito, proyectos_clubes }
//               POST /api/distrito/proyeccion · PATCH/DELETE /api/distrito/proyeccion/:id
//   My Rotary (distrito): GET/POST /api/distrito/myrotary · PATCH/DELETE /api/distrito/myrotary/:id
//               PATCH /api/distrito/myrotary/comprobantes/:id { estado: aprobado|rechazado, nota }
//   My Rotary (club): GET /api/club/myrotary · POST /api/club/myrotary/:id/comprobante?fecha=&monto=&socios=&nombre= (archivo crudo)
//   Archivo: GET /api/myrotary/comprobantes/:id/archivo (el club dueño o su distrito)
import { json, readJson, HttpError } from '../lib/http.js';
import { all, one, today, cast } from '../lib/crud.js';
import { audit } from '../lib/audit.js';
import { guardarArchivo, servirArchivo } from '../lib/archivos.js';
import { distritoDe, clubesDelDistrito, anioRotarioDe, mesesDelAnio, EN_DISTRITO, enDistrito, PAGA_CUOTA } from '../lib/rotaract.js';
import { distritoOError } from './distrito.js';

// D1 acepta máx. 100 parámetros por consulta: listas de ids de a 90
const porGrupos = async (ids, fn) => { const out = []; for (let i = 0; i < ids.length; i += 90) out.push(...await fn(ids.slice(i, i + 90))); return out; };
const TIPOS = ['ingreso', 'egreso', 'proyecto'];   // proyecto = proyecto o evento del distrito (cuenta como gasto)
const ESTADOS_COMP = ['enviado', 'aprobado', 'rechazado'];

function camposItem(b, parcial) {
  const o = {};
  if (!parcial || 'concepto' in b) { o.concepto = cast('concepto', 'text', b.concepto); if (!o.concepto) throw new HttpError(400, 'Escribe el concepto'); }
  if (!parcial || 'tipo' in b) o.tipo = TIPOS.includes(b.tipo) ? b.tipo : 'egreso';
  if (!parcial || 'monto' in b) o.monto = cast('monto', 'money', b.monto) || 0;
  if ('categoria' in b) o.categoria = cast('categoria', 'text', b.categoria) || null;
  if ('mes' in b) { o.mes = b.mes ? String(b.mes).slice(0, 7) : null; if (o.mes && !/^\d{4}-(0[1-9]|1[0-2])$/.test(o.mes)) throw new HttpError(400, 'Mes no válido'); }
  if ('responsable' in b) o.responsable = cast('responsable', 'text', b.responsable) || null;
  if ('notas' in b) o.notas = cast('notas', 'long', b.notas) || null;
  return o;
}
function camposCobro(b, parcial) {
  const o = {};
  if ('periodo' in b) { o.periodo = cast('periodo', 'text', b.periodo) || null; if (o.periodo && !/^\d{4}-\d{4}$/.test(o.periodo)) throw new HttpError(400, 'El periodo es el año rotario, p. ej. 2026-2027'); }
  if (!parcial || 'nombre' in b) o.nombre = cast('nombre', 'text', b.nombre) || `My Rotary ${o.periodo || ''}`.trim();
  if (!parcial || 'modo' in b) o.modo = b.modo === 'total' ? 'total' : 'por_socio';
  if ('valor_socio' in b) { const n = Number(b.valor_socio); o.valor_socio = b.valor_socio === '' || b.valor_socio == null ? null : Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : (() => { throw new HttpError(400, 'Valor por socio no válido'); })(); }
  if ('moneda' in b) o.moneda = ['USD', 'COP'].includes(b.moneda) ? b.moneda : 'USD';
  if ('vence' in b) o.vence = b.vence ? cast('vence', 'date', b.vence) : null;
  if ('instrucciones' in b) o.instrucciones = cast('instrucciones', 'long', b.instrucciones) || null;
  return o;
}
const rango = (anio) => [`${anio}-07-01`, `${anio + 1}-06-30`];
const enAnio = "(COALESCE(p.fecha_inicio, p.fecha_fin) IS NULL OR COALESCE(p.fecha_inicio, p.fecha_fin) BETWEEN ? AND ? OR (p.fecha_inicio <= ? AND COALESCE(p.fecha_fin, p.fecha_inicio) >= ?))";
const compPublico = (x) => ({ id: x.id, fecha: x.fecha, monto: x.monto, socios: x.socios, estado: x.estado, nota: x.nota, archivo: x.archivo_key ? `/api/myrotary/comprobantes/${x.id}/archivo` : null, archivo_nombre: x.archivo_nombre, created_at: x.created_at });
// Lo que le toca a un club: valor × socios (por socio) o el valor tal cual (total del club)
const esperadoDe = (q, socios) => (q.valor_socio == null ? null : q.modo === 'total' ? q.valor_socio : Math.round(q.valor_socio * socios * 100) / 100);
const estadoClub = (cs) => (cs.some((x) => x.estado === 'aprobado') ? 'aprobado' : cs.some((x) => x.estado === 'enviado') ? 'enviado' : cs.length ? 'rechazado' : 'pendiente');

export function routes(r) {
  /* ---------- Proyección del año rotario ---------- */
  r.get('/api/distrito/proyeccion', 'tenant', async (c) => {
    const d = await distritoOError(c), q = Number(c.url.searchParams.get('anio')), anio = Number.isInteger(q) && q > 2000 ? q : anioRotarioDe(today());
    const [ini, fin] = rango(anio), P = enDistrito(c.env, d.codigo, d.programa);
    const cols = 'p.id, p.nombre, p.estado, p.fecha_inicio, p.fecha_fin, p.presupuesto, p.beneficiados, p.horas_servicio, p.financiador';
    const [items, pd, pc, dp] = await Promise.all([
      all(c.env, 'SELECT * FROM ro_proyeccion WHERE business_id = ? AND anio = ? ORDER BY tipo DESC, COALESCE(mes, \'9999\'), id', c.businessId, anio),
      all(c.env, `SELECT ${cols} FROM ro_proyectos p WHERE p.business_id = ? AND ${enAnio} ORDER BY COALESCE(p.fecha_inicio, '9999'), p.nombre`, c.businessId, ini, fin, fin, ini),
      all(c.env, `SELECT ${cols}, b.name club FROM ro_proyectos p JOIN businesses b ON b.id = p.business_id WHERE p.${EN_DISTRITO} AND ${enAnio} ORDER BY COALESCE(p.fecha_inicio, '9999'), b.name, p.nombre`, ...P, ini, fin, fin, ini),
      all(c.env, `SELECT p.id, p.nombre, p.estado, p.fecha_inicio, p.fecha_fin, p.presupuesto, p.meta_beneficiados beneficiados, (SELECT COUNT(*) FROM ro_dproyectos_clubes x WHERE x.proyecto_id = p.id) clubes
        FROM ro_dproyectos p WHERE p.business_id = ? AND p.estado <> 'cancelado' AND ${enAnio} ORDER BY COALESCE(p.fecha_inicio, '9999')`, c.businessId, ini, fin, fin, ini),
    ]);
    return json({ anio, nombre: `${anio}-${anio + 1}`, meses: mesesDelAnio(anio), items, proyectos_distrito: [...dp.map((p) => ({ ...p, con_clubes: true })), ...pd], proyectos_clubes: pc });
  });
  r.post('/api/distrito/proyeccion', 'manager', async (c) => {
    await distritoOError(c);
    const b = await readJson(c.req), o = camposItem(b, false), anio = Number(b.anio) || anioRotarioDe(today()), t = Date.now();
    if (o.mes && anioRotarioDe(o.mes) !== anio) throw new HttpError(400, `El mes debe estar dentro del año rotario ${anio}-${anio + 1} (julio a junio)`);
    const x = await c.env.DB.prepare('INSERT INTO ro_proyeccion (business_id, anio, tipo, categoria, concepto, monto, mes, responsable, notas, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(c.businessId, anio, o.tipo, o.categoria || null, o.concepto, o.monto, o.mes || null, o.responsable || null, o.notas || null, t, t).run();
    await audit(c, `Agregó a la proyección «${o.concepto}»`, { modulo: 'distrito' });
    return json({ id: x.meta.last_row_id }, 201);
  });
  const item = async (c) => { const x = await one(c.env, 'SELECT * FROM ro_proyeccion WHERE id = ? AND business_id = ?', Number(c.params.id) || 0, c.businessId); if (!x) throw new HttpError(404, 'Ítem no encontrado'); return x; };
  r.patch('/api/distrito/proyeccion/:id', 'manager', async (c) => {
    await distritoOError(c);
    const x = await item(c), o = camposItem(await readJson(c.req), true), ks = Object.keys(o);
    if (o.mes && anioRotarioDe(o.mes) !== x.anio) throw new HttpError(400, `El mes debe estar dentro del año rotario ${x.anio}-${x.anio + 1}`);
    if (ks.length) await c.env.DB.prepare(`UPDATE ro_proyeccion SET ${ks.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...ks.map((k) => o[k]), Date.now(), x.id).run();
    return json({ ok: true });
  });
  r.delete('/api/distrito/proyeccion/:id', 'manager', async (c) => {
    await distritoOError(c);
    const x = await item(c);
    await c.env.DB.prepare('DELETE FROM ro_proyeccion WHERE id = ?').bind(x.id).run();
    await audit(c, `Quitó de la proyección «${x.concepto}»`, { modulo: 'distrito' });
    return json({ ok: true });
  });

  /* ---------- Pago a My Rotary: el distrito ---------- */
  r.get('/api/distrito/myrotary', 'tenant', async (c) => {
    const d = await distritoOError(c), P = enDistrito(c.env, d.codigo, d.programa);
    const [cobros, clubes, soc] = await Promise.all([
      all(c.env, 'SELECT * FROM ro_myrotary_cobros WHERE distrito = ? AND business_id = ? ORDER BY created_at DESC', d.clave, c.businessId),
      clubesDelDistrito(c.env, d.codigo, d.programa),
      all(c.env, `SELECT business_id, COUNT(*) n FROM ro_socios WHERE ${EN_DISTRITO} AND ${PAGA_CUOTA} GROUP BY business_id`, ...P),
    ]);
    const comps = await porGrupos(cobros.map((x) => x.id), (g) => all(c.env, `SELECT * FROM ro_myrotary_comprobantes WHERE cobro_id IN (${g.map(() => '?').join(',')}) ORDER BY created_at DESC`, ...g));
    return json({ rows: cobros.map((q) => {
      const por = clubes.map((k) => { const cs = comps.filter((x) => x.cobro_id === q.id && x.club_id === k.id).map(compPublico), socios = soc.find((x) => x.business_id === k.id)?.n || 0;
        return { club_id: k.id, club: k.name, socios, esperado: esperadoDe(q, socios), comprobantes: cs, estado: estadoClub(cs) }; });
      return { ...q, clubes: por, aprobados: por.filter((x) => x.estado === 'aprobado').length, enviados: por.filter((x) => x.estado === 'enviado').length };
    }) });
  });
  r.post('/api/distrito/myrotary', 'manager', async (c) => {
    const d = await distritoOError(c), o = camposCobro(await readJson(c.req), false), t = Date.now();
    const x = await c.env.DB.prepare('INSERT INTO ro_myrotary_cobros (business_id, distrito, nombre, periodo, modo, valor_socio, moneda, vence, instrucciones, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(c.businessId, d.clave, o.nombre, o.periodo || null, o.modo, o.valor_socio ?? null, o.moneda || 'USD', o.vence || null, o.instrucciones || null, t, t).run();
    await audit(c, `Creó el pago a My Rotary «${o.nombre}»`, { modulo: 'distrito' });
    return json({ id: x.meta.last_row_id }, 201);
  });
  const cobro = async (c, d) => { const x = await one(c.env, 'SELECT * FROM ro_myrotary_cobros WHERE id = ? AND distrito = ? AND business_id = ?', Number(c.params.id) || 0, d.clave, c.businessId); if (!x) throw new HttpError(404, 'Pago a My Rotary no encontrado'); return x; };
  r.patch('/api/distrito/myrotary/:id', 'manager', async (c) => {
    const d = await distritoOError(c), x = await cobro(c, d), o = camposCobro(await readJson(c.req), true), ks = Object.keys(o);
    if (ks.length) await c.env.DB.prepare(`UPDATE ro_myrotary_cobros SET ${ks.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...ks.map((k) => o[k]), Date.now(), x.id).run();
    return json({ ok: true });
  });
  r.delete('/api/distrito/myrotary/:id', 'manager', async (c) => {
    const d = await distritoOError(c), x = await cobro(c, d);
    if (await one(c.env, 'SELECT 1 FROM ro_myrotary_comprobantes WHERE cobro_id = ? LIMIT 1', x.id)) throw new HttpError(409, 'Algún club ya subió su comprobante: no se puede borrar');
    await c.env.DB.prepare('DELETE FROM ro_myrotary_cobros WHERE id = ?').bind(x.id).run();
    await audit(c, `Borró el pago a My Rotary «${x.nombre}»`, { modulo: 'distrito' });
    return json({ ok: true });
  });
  r.patch('/api/distrito/myrotary/comprobantes/:id', 'manager', async (c) => {
    const d = await distritoOError(c), b = await readJson(c.req);
    const x = await one(c.env, 'SELECT m.*, q.nombre cobro FROM ro_myrotary_comprobantes m JOIN ro_myrotary_cobros q ON q.id = m.cobro_id WHERE m.id = ? AND q.distrito = ? AND q.business_id = ?', Number(c.params.id) || 0, d.clave, c.businessId);
    if (!x) throw new HttpError(404, 'Comprobante no encontrado');
    const estado = ESTADOS_COMP.includes(b.estado) ? b.estado : null;
    if (!estado) throw new HttpError(400, 'Estado no válido');
    await c.env.DB.prepare('UPDATE ro_myrotary_comprobantes SET estado = ?, nota = ?, revisado_por = ?, updated_at = ? WHERE id = ?').bind(estado, cast('nota', 'long', b.nota || '') || null, c.session.user_id, Date.now(), x.id).run();
    await audit(c, `${estado === 'aprobado' ? 'Aprobó' : estado === 'rechazado' ? 'Rechazó' : 'Reabrió'} un comprobante de «${x.cobro}»`, { modulo: 'distrito' });
    return json({ ok: true });
  });

  /* ---------- Pago a My Rotary: el club ---------- */
  r.get('/api/club/myrotary', 'tenant', async (c) => {
    const d = await distritoDe(c.env, c.businessId);
    if (d.es_distrito) return json({ rows: [] });
    const [cobros, soc] = await Promise.all([
      all(c.env, 'SELECT id, nombre, periodo, modo, valor_socio, moneda, vence, instrucciones FROM ro_myrotary_cobros WHERE distrito = ? ORDER BY COALESCE(vence, \'9999\'), created_at DESC', d.clave),
      one(c.env, `SELECT COUNT(*) n FROM ro_socios WHERE business_id = ? AND ${PAGA_CUOTA}`, c.businessId),
    ]);
    const comps = await porGrupos(cobros.map((x) => x.id), (g) => all(c.env, `SELECT * FROM ro_myrotary_comprobantes WHERE club_id = ? AND cobro_id IN (${g.map(() => '?').join(',')}) ORDER BY created_at DESC`, c.businessId, ...g));
    const socios = soc?.n || 0;
    return json({ socios, rows: cobros.map((q) => { const cs = comps.filter((x) => x.cobro_id === q.id).map(compPublico);
      return { ...q, socios, esperado: esperadoDe(q, socios), comprobantes: cs, estado: estadoClub(cs) }; }) });
  });
  r.post('/api/club/myrotary/:id/comprobante', 'manager:cajas', async (c) => {
    const d = await distritoDe(c.env, c.businessId), sp = c.url.searchParams;
    const q = await one(c.env, 'SELECT id, nombre FROM ro_myrotary_cobros WHERE id = ? AND distrito = ?', Number(c.params.id) || 0, d.clave);
    if (!q || d.es_distrito) throw new HttpError(404, 'Pago a My Rotary no encontrado');
    const fecha = sp.get('fecha') ? cast('fecha', 'date', sp.get('fecha')) : today();
    const monto = sp.get('monto') ? Number(sp.get('monto')) : null, socios = sp.get('socios') ? Math.max(0, Math.round(Number(sp.get('socios')) || 0)) : null;
    if (monto != null && !(Number.isFinite(monto) && monto >= 0)) throw new HttpError(400, 'Monto no válido');
    const f = await guardarArchivo(c, 'myrotary', { max: 8 * 1024 * 1024 }), t = Date.now();
    const x = await c.env.DB.prepare(`INSERT INTO ro_myrotary_comprobantes (cobro_id, club_id, fecha, monto, socios, archivo_key, archivo_mime, archivo_nombre, estado, subido_por, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'enviado', ?, ?, ?)`).bind(q.id, c.businessId, fecha, monto, socios, f.key, f.mime, f.nombre, c.session.user_id, t, t).run();
    await audit(c, `Subió el comprobante de «${q.nombre}» (My Rotary)`, { modulo: 'cajas' });
    return json({ id: x.meta.last_row_id }, 201);
  });
  r.get('/api/myrotary/comprobantes/:id/archivo', 'tenant', async (c) => {
    const x = await one(c.env, 'SELECT m.*, q.distrito, q.business_id distrito_id FROM ro_myrotary_comprobantes m JOIN ro_myrotary_cobros q ON q.id = m.cobro_id WHERE m.id = ?', Number(c.params.id) || 0);
    if (!x || (x.club_id !== c.businessId && x.distrito_id !== c.businessId)) throw new HttpError(404, 'Comprobante no encontrado');
    return servirArchivo(c, { key: x.archivo_key, mime: x.archivo_mime, nombre: x.archivo_nombre || 'comprobante' });
  });
}
