// Datos de pago del distrito (QR de cada cuota o bono) y lo que el club hace con sus cobros desde la Caja menor.
//   Distrito: POST /api/distrito/cobros/qr (imagen cruda → {key}; se guarda luego en el `pago` de la cuota o el bono)
//   Club y distrito: GET /api/cobros/qr?cuota=ID | ?bono=ID (el QR; solo los clubes de ese distrito o el mismo distrito)
//   Club: GET|POST /api/cajas/bonos/:id/ventas {socio_id, comprador, telefono, cantidad, numeros, fecha} · PATCH|DELETE /api/cajas/bonos/ventas/:id
//   Club: POST /api/cajas/distrital/:id/plan {cuotas} (plan de pago; 1 o 0 = de contado) · POST /api/cajas/bonos/:id/pagar {monto, fecha}
import { json, readJson, HttpError } from '../lib/http.js';
import { one, all, cast, today } from '../lib/crud.js';
import { audit } from '../lib/audit.js';
import { guardarArchivo, servirArchivo } from '../lib/archivos.js';
import { distritoDe, bonosClub, RUBRO_BONOS } from '../lib/rotaract.js';
import { distritoOError } from './distrito.js';

const leer = (s) => { try { return JSON.parse(s || '') || {}; } catch { return {}; } };

export function routes(r) {
  r.post('/api/distrito/cobros/qr', 'manager', async (c) => {
    await distritoOError(c);
    const f = await guardarArchivo(c, 'distrito-qr', { max: 2 * 1024 * 1024 });
    if (!f.mime.startsWith('image/')) { await c.env.FILES.delete(f.key); throw new HttpError(400, 'El QR debe ser una imagen (JPG, PNG o WebP)'); }
    return json({ key: f.key }, 201);
  });
  r.get('/api/cobros/qr', 'tenant', async (c) => {
    const q = c.url.searchParams, d = await distritoDe(c.env, c.businessId);
    const tabla = q.get('cuota') ? 'ro_cuota_distrital' : q.get('bono') ? 'ro_bonos' : null;
    if (!tabla) throw new HttpError(400, 'Falta la cuota o el bono');
    const x = await one(c.env, `SELECT business_id, distrito, pago FROM ${tabla} WHERE id = ?`, Number(q.get('cuota') || q.get('bono')) || 0);
    if (!x || (x.business_id !== c.businessId && x.distrito !== d.clave)) throw new HttpError(404, 'No encontrado');
    const key = leer(x.pago).qr_key;
    return servirArchivo(c, { key, mime: /\.png$/.test(key || '') ? 'image/png' : /\.webp$/.test(key || '') ? 'image/webp' : 'image/jpeg', nombre: 'qr-de-pago' });
  });

  r.post('/api/cajas/distrital/:id/plan', 'manager:cajas', async (c) => {
    const { clave } = await distritoDe(c.env, c.businessId), b = await readJson(c.req);
    const q = await one(c.env, 'SELECT id, nombre, descuentos FROM ro_cuota_distrital WHERE id = ? AND distrito = ?', Number(c.params.id) || 0, clave);
    if (!q) throw new HttpError(404, 'Cuota distrital no encontrada');
    const n = Math.round(Number(b.cuotas) || 0);
    if (n <= 1) {
      await c.env.DB.prepare('DELETE FROM ro_cuota_plan_club WHERE cuota_id = ? AND club_id = ?').bind(q.id, c.businessId).run();
      await audit(c, `Pagará de contado «${q.nombre}»`, { modulo: 'cajas' });
      return json({ ok: true });
    }
    const plan = (leer(q.descuentos).planes || []).find((x) => x.cuotas === n);
    if (!plan) throw new HttpError(400, 'El distrito no ofrece ese plan de pago');
    await c.env.DB.prepare(`INSERT INTO ro_cuota_plan_club (cuota_id, club_id, cuotas, pct, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(cuota_id, club_id) DO UPDATE SET cuotas = excluded.cuotas, pct = excluded.pct, updated_at = excluded.updated_at`).bind(q.id, c.businessId, n, plan.pct, Date.now()).run();
    await audit(c, `Eligió pagar «${q.nombre}» en ${n} cuotas`, { modulo: 'cajas' });
    return json({ ok: true });
  });
  r.post('/api/cajas/bonos/:id/pagar', 'manager:cajas', async (c) => {
    const b = await readJson(c.req), bono = (await bonosClub(c.env, c.businessId)).find((x) => x.id === Number(c.params.id));
    if (!bono) throw new HttpError(404, 'Bono no encontrado');
    const monto = cast('monto', 'money', b.monto), fecha = cast('fecha', 'date', b.fecha || today());
    if (!(monto > 0)) throw new HttpError(400, 'El monto debe ser mayor que cero');
    const t = Date.now();
    const x = await c.env.DB.prepare(`INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, bono_id, registrado_por, created_at, updated_at)
      VALUES (?, 'menor', 'egreso', ?, ?, ?, ?, ?, ?, ?, ?)`).bind(c.businessId, fecha, `Bonos del distrito: ${bono.nombre}`, RUBRO_BONOS, monto, bono.id, c.session.user_id, t, t).run();
    await audit(c, `Pagó ${monto} del bono «${bono.nombre}»`, { modulo: 'cajas' });
    return json({ id: x.meta.last_row_id }, 201);
  });

  // Ventas de bonos: qué socio vendió y a quién. No se registran más bonos de los asignados al club.
  const venta = async (c, b, bono, sin = 0) => {
    const comprador = String(cast('comprador', 'text', b.comprador) || '').trim().slice(0, 120);
    if (!comprador) throw new HttpError(400, 'Escribe a quién se le vendió');
    const cantidad = Math.max(1, Math.round(Number(b.cantidad) || 1));
    const ya = (await one(c.env, 'SELECT COALESCE(SUM(cantidad), 0) n FROM ro_bono_ventas WHERE business_id = ? AND bono_id = ? AND id <> ?', c.businessId, bono.id, sin)).n;
    if (ya + cantidad > bono.asignados) throw new HttpError(400, `El club tiene ${bono.asignados} bonos y ya hay ${ya} vendidos con comprador`);
    const socio = b.socio_id ? Number(b.socio_id) : null;
    if (socio && !(await one(c.env, 'SELECT 1 FROM ro_socios WHERE id = ? AND business_id = ?', socio, c.businessId))) throw new HttpError(400, 'Ese socio no es del club');
    return { socio_id: socio, comprador, telefono: String(b.telefono || '').trim().slice(0, 40) || null, cantidad, numeros: String(b.numeros || '').trim().slice(0, 200) || null,
      fecha: cast('fecha', 'date', b.fecha || today()), notas: String(b.notas || '').trim().slice(0, 300) || null };
  };
  const bonoDe = async (c, id) => { const x = (await bonosClub(c.env, c.businessId)).find((y) => y.id === Number(id)); if (!x) throw new HttpError(404, 'Bono no encontrado'); return x; };
  r.get('/api/cajas/bonos/:id/ventas', 'manager:cajas', async (c) => {
    const bono = await bonoDe(c, c.params.id);
    const rows = await all(c.env, `SELECT v.id, v.socio_id, s.nombre socio, v.comprador, v.telefono, v.cantidad, v.numeros, v.fecha, v.notas FROM ro_bono_ventas v
      LEFT JOIN ro_socios s ON s.id = v.socio_id AND s.business_id = v.business_id WHERE v.business_id = ? AND v.bono_id = ? ORDER BY v.fecha DESC, v.id DESC`, c.businessId, bono.id);
    return json({ bono, rows, con_comprador: rows.reduce((t, x) => t + x.cantidad, 0) });
  });
  r.post('/api/cajas/bonos/:id/ventas', 'manager:cajas', async (c) => {
    const bono = await bonoDe(c, c.params.id), v = await venta(c, await readJson(c.req), bono), t = Date.now();
    const x = await c.env.DB.prepare(`INSERT INTO ro_bono_ventas (business_id, bono_id, socio_id, comprador, telefono, cantidad, numeros, fecha, notas, registrado_por, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(c.businessId, bono.id, v.socio_id, v.comprador, v.telefono, v.cantidad, v.numeros, v.fecha, v.notas, c.session.user_id, t, t).run();
    await audit(c, `Registró la venta de ${v.cantidad} bono(s) «${bono.nombre}» a ${v.comprador}`, { modulo: 'cajas' });
    return json({ id: x.meta.last_row_id }, 201);
  });
  r.patch('/api/cajas/bonos/ventas/:id', 'manager:cajas', async (c) => {
    const ant = await one(c.env, 'SELECT * FROM ro_bono_ventas WHERE id = ? AND business_id = ?', Number(c.params.id) || 0, c.businessId);
    if (!ant) throw new HttpError(404, 'Venta no encontrada');
    const bono = await bonoDe(c, ant.bono_id), v = await venta(c, { ...ant, ...(await readJson(c.req)) }, bono, ant.id);
    await c.env.DB.prepare('UPDATE ro_bono_ventas SET socio_id = ?, comprador = ?, telefono = ?, cantidad = ?, numeros = ?, fecha = ?, notas = ?, updated_at = ? WHERE id = ?')
      .bind(v.socio_id, v.comprador, v.telefono, v.cantidad, v.numeros, v.fecha, v.notas, Date.now(), ant.id).run();
    await audit(c, `Editó la venta de bonos a ${v.comprador}`, { modulo: 'cajas' });
    return json({ ok: true });
  });
  r.delete('/api/cajas/bonos/ventas/:id', 'manager:cajas', async (c) => {
    const ant = await one(c.env, 'SELECT * FROM ro_bono_ventas WHERE id = ? AND business_id = ?', Number(c.params.id) || 0, c.businessId);
    if (!ant) throw new HttpError(404, 'Venta no encontrada');
    await c.env.DB.prepare('DELETE FROM ro_bono_ventas WHERE id = ?').bind(ant.id).run();
    await audit(c, `Borró la venta de bonos a ${ant.comprador}`, { modulo: 'cajas' });
    return json({ ok: true });
  });
}
