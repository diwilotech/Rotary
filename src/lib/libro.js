// Libro de caja: TODA la plata del club es un movimiento (ro_movimientos). Caja menor, Caja mayor y Cuotas son vistas
// del mismo libro; un pago de cuota verificado es un ingreso de la Caja menor enlazado a su pago (pago_id).
// Aquí viven las operaciones que valen para cualquier movimiento, se llamen desde Finanzas o desde Cuotas:
//   ingresoCuota(c, pago, socio)   el pago verificado entra a la Caja menor (no se duplica)
//   anular(c, mov, motivo)          tachar: monto → monto_anulado, monto = 0 (no suma en nada). Traslado = con su pareja;
//                                   cuota = el pago queda «anulado»
//   reactivar(c, mov)               lo contrario (la cuota vuelve a «verificado»)
//   movDePago(c, pagoId)            el movimiento de un pago (si un pago viejo no lo tiene, lo crea anulado)
import { HttpError } from './http.js';
import { all, one } from './crud.js';
import { recalcularAporte } from '../api/impacto.js';

export const movOr404 = async (c, id) => {
  const m = await one(c.env, 'SELECT * FROM ro_movimientos WHERE id = ? AND business_id = ?', Number(id) || 0, c.businessId);
  if (!m) throw new HttpError(404, 'Movimiento no encontrado');
  return m;
};

export async function ingresoCuota(c, p, socio, { anulado = false } = {}) {
  if (await one(c.env, 'SELECT 1 FROM ro_movimientos WHERE business_id = ? AND pago_id = ?', c.businessId, p.id)) return;
  const t = Date.now();
  await c.env.DB.prepare(`INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, monto_anulado, anulado_at, socio_id, pago_id, observaciones, registrado_por, created_at, updated_at)
    VALUES (?, 'menor', 'ingreso', ?, ?, 'Cuotas', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(c.businessId, p.fecha, `Cuota · ${socio?.nombre || 'socio'}`, anulado ? 0 : p.monto, anulado ? p.monto : null, anulado ? t : null, p.socio_id, p.id, p.observaciones || null, c.session.user_id, t, t).run();
}

export async function movDePago(c, p) {
  let m = await one(c.env, 'SELECT * FROM ro_movimientos WHERE business_id = ? AND pago_id = ?', c.businessId, p.id);
  if (!m) {
    const s = p.socio_id ? await one(c.env, 'SELECT nombre FROM ro_socios WHERE id = ? AND business_id = ?', p.socio_id, c.businessId) : null;
    await ingresoCuota(c, p, s, { anulado: p.estado === 'anulado' });
    m = await one(c.env, 'SELECT * FROM ro_movimientos WHERE business_id = ? AND pago_id = ?', c.businessId, p.id);
  }
  return m;
}

// Los movimientos que van juntos: el traslado con su pareja; el resto, solo él
const grupo = async (c, m) => (m.traslado ? (await all(c.env, 'SELECT id FROM ro_movimientos WHERE business_id = ? AND traslado = ?', c.businessId, m.traslado)).map((x) => x.id) : [m.id]);
async function despues(c, ids) {
  const ss = await all(c.env, `SELECT DISTINCT aporte_id FROM ro_aporte_soportes WHERE business_id = ? AND movimiento_id IN (${ids.map(() => '?').join(',')})`, c.businessId, ...ids);
  for (const s of ss) await recalcularAporte(c.env, c.businessId, s.aporte_id);
}

export async function anular(c, m, motivo = null) {
  if (m.anulado_at) throw new HttpError(409, 'Ya está anulado');
  const ids = await grupo(c, m), t = Date.now(), db = c.env.DB;
  await db.batch([
    ...ids.map((id) => db.prepare('UPDATE ro_movimientos SET monto_anulado = monto, monto = 0, anulado_at = ?, anulado_motivo = ?, updated_at = ? WHERE id = ? AND business_id = ? AND anulado_at IS NULL').bind(t, motivo, t, id, c.businessId)),
    ...(m.pago_id ? [db.prepare("UPDATE ro_pagos SET estado = 'anulado', updated_at = ? WHERE id = ? AND business_id = ?").bind(t, m.pago_id, c.businessId)] : []),
  ]);
  await despues(c, ids);
  return ids;
}

export async function reactivar(c, m) {
  if (!m.anulado_at) throw new HttpError(409, 'No está anulado');
  const ids = await grupo(c, m), t = Date.now(), db = c.env.DB;
  await db.batch([
    ...ids.map((id) => db.prepare('UPDATE ro_movimientos SET monto = COALESCE(monto_anulado, monto), monto_anulado = NULL, anulado_at = NULL, anulado_motivo = NULL, updated_at = ? WHERE id = ? AND business_id = ? AND anulado_at IS NOT NULL').bind(t, id, c.businessId)),
    ...(m.pago_id ? [db.prepare("UPDATE ro_pagos SET estado = 'verificado', updated_at = ? WHERE id = ? AND business_id = ?").bind(t, m.pago_id, c.businessId)] : []),
  ]);
  await despues(c, ids);
  return ids;
}
