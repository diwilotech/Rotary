// Finanzas del club: solo dos cajas. Caja menor (Club) para el funcionamiento y las cuotas; Caja mayor (Obras) para los proyectos.
// Cada caja tiene su propio flujo de categorías. Los ingresos de cuotas entran solos a la caja menor (api/cuotas.js).
//   CRUD /api/cajas/movimientos           ?f_caja=menor|mayor   (junta)
//   POST /api/cajas/traslado              { desde, hacia, monto, fecha, concepto }  egreso en una caja + ingreso en la otra
//   POST /api/cajas/movimientos/:id/comprobante   (cuerpo = foto o PDF)   ·   GET …/comprobante
//   GET  /api/cajas/resumen?anio=2026     saldos, mes, los 12 meses del año rotario y gasto por categoría de cada caja
//   GET  /api/cajas/proyectado?anio=2026  Caja menor: real + proyectado por mes (cuotas de socios, otros ingresos, obligaciones)
//   POST /api/cajas/distrital/:id/pagar   paga una cuota distrital (egreso de la Caja menor)
//   PUT  /api/cajas/rubros {categoria, anio, valor} · POST /api/cajas/rubros/pagar {categoria, monto, fecha, concepto}   obligaciones = rubros de gasto
import { json, readJson, HttpError } from '../lib/http.js';
import { crud, all, one, today, cast } from '../lib/crud.js';
import { audit } from '../lib/audit.js';
import { recalcularAporte } from './impacto.js';
import { guardarArchivo, servirArchivo, borrarArchivo } from '../lib/archivos.js';
import { CAJAS, CATEGORIAS, saldos, anioRotarioDe, mesesDelAnio, proyeccion, distritoDe, RUBROS, RUBRO_DISTRITO, RUBRO_BONOS, finDeAnio, obligacionesClub, bonosClub } from '../lib/rotaract.js';

const MOD = 'cajas';

export const ENTITIES = {
  movimientos: { table: 'ro_movimientos', label: 'el movimiento', title: 'concepto', search: ['concepto', 'categoria', 'observaciones'], crear: 'manager', leer: 'manager', order: 'fecha DESC, id DESC',
    fields: { caja: ['menor', 'mayor'], tipo: ['ingreso', 'egreso'], fecha: 'date!', concepto: 'text!', categoria: 'text', monto: 'money', proyecto_id: 'int', socio_id: 'int', observaciones: 'long' },
    refs: { proyecto_id: 'ro_proyectos', socio_id: 'ro_socios' },
    prepareBody: (b) => ({ caja: 'menor', tipo: 'egreso', ...b }),
    beforeCreate(c, row) { if (!(row.monto > 0)) throw new HttpError(400, 'El monto debe ser mayor que cero'); row.registrado_por = c.session.user_id; },
    beforeUpdate(c, row, before) {
      if (before.anulado_at) throw new HttpError(409, 'Este movimiento está anulado: reactívalo para editarlo');
      if (before.pago_id) throw new HttpError(409, 'Este ingreso viene de una cuota: edítalo con el botón de la cuota (o desde Cuotas)');
      if (before.traslado && ('monto' in row || 'caja' in row || 'tipo' in row)) throw new HttpError(409, 'Es parte de un traslado: bórralo y hazlo de nuevo');
      if ('monto' in row && !(row.monto > 0)) throw new HttpError(400, 'El monto debe ser mayor que cero');
    },
    async beforeDelete(c, before) {
      if (before.pago_id) throw new HttpError(409, 'Este ingreso viene de una cuota: anúlalo desde Cuotas');
      if (before.traslado) await c.env.DB.prepare('DELETE FROM ro_movimientos WHERE business_id = ? AND traslado = ? AND id <> ?').bind(c.businessId, before.traslado, before.id).run();
      await borrarArchivo(c.env, before.comprobante_key);
    },
    // Gastos de un proyecto registrados como soporte de un aporte del club (Impacto): lo ejecutado sigue a Finanzas
    async afterUpdate(c, id) {
      const s = await one(c.env, 'SELECT aporte_id FROM ro_aporte_soportes WHERE business_id = ? AND movimiento_id = ?', c.businessId, id);
      if (s) await recalcularAporte(c.env, c.businessId, s.aporte_id);
    },
    async afterDelete(c, before) {
      const ss = await all(c.env, 'SELECT id, aporte_id FROM ro_aporte_soportes WHERE business_id = ? AND movimiento_id = ?', c.businessId, before.id);
      for (const s of ss) {
        await c.env.DB.prepare('DELETE FROM ro_aporte_soportes WHERE id = ? AND business_id = ?').bind(s.id, c.businessId).run();
        await recalcularAporte(c.env, c.businessId, s.aporte_id);
      }
    },
    async decorate(c, rows) {
      if (!rows.length) return rows;
      const [ps, ss, pg] = await Promise.all([all(c.env, 'SELECT id, nombre FROM ro_proyectos WHERE business_id = ?', c.businessId), all(c.env, 'SELECT id, nombre FROM ro_socios WHERE business_id = ?', c.businessId),
        rows.some((m) => m.pago_id) ? all(c.env, 'SELECT id, metodo, estado, comprobante_key, comprobante_url, observaciones FROM ro_pagos WHERE business_id = ?', c.businessId) : []]);
      const cuota = (m) => { const p = m.pago_id && pg.find((x) => x.id === m.pago_id); return p ? { metodo: p.metodo, estado: p.estado, observaciones: p.observaciones, comprobante: !!(p.comprobante_key || p.comprobante_url) } : null; };
      return rows.map((m) => ({ ...m, proyecto: ps.find((p) => p.id === m.proyecto_id)?.nombre || null, socio: ss.find((s) => s.id === m.socio_id)?.nombre || null, comprobante: !!(m.comprobante_key || m.comprobante_url), comprobante_key: undefined, cuota: cuota(m) }));
    } },
};

export function routes(r) {
  const api = crud(r, { base: '/api/cajas', modulo: MOD, entities: ENTITIES });

  r.get('/api/cajas/categorias', `tenant:${MOD}`, async () => json({ cajas: CAJAS, categorias: CATEGORIAS }));

  r.post('/api/cajas/traslado', `manager:${MOD}`, async (c) => {
    const b = await readJson(c.req);
    const desde = cast('desde', ['menor', 'mayor'], b.desde), hacia = desde === 'menor' ? 'mayor' : 'menor';
    const monto = cast('monto', 'money', b.monto), fecha = cast('fecha', 'date', b.fecha || today()), concepto = cast('concepto', 'text', b.concepto) || `Traslado a ${CAJAS[hacia]}`;
    if (!(monto > 0)) throw new HttpError(400, 'El monto debe ser mayor que cero');
    const t = Date.now(), id = crypto.randomUUID().slice(0, 12);
    const ins = (caja, tipo) => c.env.DB.prepare(`INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, traslado, registrado_por, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'Traslado', ?, ?, ?, ?, ?)`)
      .bind(c.businessId, caja, tipo, fecha, concepto, monto, id, c.session.user_id, t, t);
    await c.env.DB.batch([ins(desde, 'egreso'), ins(hacia, 'ingreso')]);
    await audit(c, `Trasladó $${monto.toLocaleString('es-CO')} de ${CAJAS[desde]} a ${CAJAS[hacia]}`, { modulo: MOD });
    return json({ ok: true, traslado: id }, 201);
  });

  // Anular (tachar) un movimiento que no se dio, o reactivarlo. Un traslado se anula con su pareja. Las cuotas se anulan en Cuotas.
  async function anular(c, activo) {
    const m = await one(c.env, 'SELECT * FROM ro_movimientos WHERE id = ? AND business_id = ?', Number(c.params.id) || 0, c.businessId);
    if (!m) throw new HttpError(404, 'Movimiento no encontrado');
    if (m.pago_id) throw new HttpError(409, 'Este ingreso viene de una cuota: anúlalo desde Cuotas');
    if (!activo === !!m.anulado_at) throw new HttpError(409, activo ? 'El movimiento no está anulado' : 'El movimiento ya está anulado');
    const motivo = activo ? null : String((await readJson(c.req).catch(() => ({}))).motivo || '').trim().slice(0, 300) || null;
    const ids = m.traslado ? (await all(c.env, 'SELECT id FROM ro_movimientos WHERE business_id = ? AND traslado = ?', c.businessId, m.traslado)).map((x) => x.id) : [m.id];
    const t = Date.now();
    for (const id of ids) {
      await c.env.DB.prepare(activo
        ? 'UPDATE ro_movimientos SET monto = COALESCE(monto_anulado, monto), monto_anulado = NULL, anulado_at = NULL, anulado_motivo = NULL, updated_at = ? WHERE id = ? AND business_id = ? AND anulado_at IS NOT NULL'
        : 'UPDATE ro_movimientos SET monto_anulado = monto, monto = 0, anulado_at = ?1, anulado_motivo = ?4, updated_at = ?1 WHERE id = ?2 AND business_id = ?3 AND anulado_at IS NULL')
        .bind(...(activo ? [t, id, c.businessId] : [t, id, c.businessId, motivo])).run();
      const ss = await all(c.env, 'SELECT aporte_id FROM ro_aporte_soportes WHERE business_id = ? AND movimiento_id = ?', c.businessId, id);
      for (const x of ss) await recalcularAporte(c.env, c.businessId, x.aporte_id);
    }
    await audit(c, `${activo ? 'Reactivó' : 'Anuló'} el movimiento «${m.concepto}» (${m.monto_anulado ?? m.monto})${motivo ? `: ${motivo}` : ''}`, { modulo: MOD });
    return json({ ok: true, ids });
  }
  r.get('/api/cajas/anulados', `manager:${MOD}`, async (c) => {
    const caja = c.url.searchParams.get('caja') === 'mayor' ? 'mayor' : 'menor';
    const movs = await all(c.env, `SELECT id, fecha, concepto, categoria, tipo, monto_anulado monto, anulado_at, anulado_motivo motivo, traslado FROM ro_movimientos
      WHERE business_id = ? AND caja = ? AND anulado_at IS NOT NULL ORDER BY anulado_at DESC LIMIT 200`, c.businessId, caja);
    const cuotas = caja === 'menor' ? await all(c.env, `SELECT p.id, p.fecha, p.monto, p.updated_at anulado_at, s.nombre socio FROM ro_pagos p LEFT JOIN ro_socios s ON s.id = p.socio_id AND s.business_id = p.business_id
      WHERE p.business_id = ? AND p.estado = 'anulado' ORDER BY p.updated_at DESC LIMIT 200`, c.businessId) : [];
    return json({ rows: [...movs.map((m) => ({ ...m, origen: 'movimiento' })), ...cuotas.map((p) => ({ ...p, origen: 'cuota', tipo: 'ingreso', concepto: `Cuota · ${p.socio || 'socio'}`, categoria: 'Cuotas' }))]
      .sort((a, b) => (b.anulado_at || 0) - (a.anulado_at || 0)) });
  });
  r.post('/api/cajas/movimientos/:id/anular', `manager:${MOD}`, (c) => anular(c, false));
  r.post('/api/cajas/movimientos/:id/reactivar', `manager:${MOD}`, (c) => anular(c, true));

  r.post('/api/cajas/movimientos/:id/comprobante', `manager:${MOD}`, async (c) => {
    const m = await api.get(c, 'movimientos', Number(c.params.id));
    const f = await guardarArchivo(c, 'movimientos');
    await c.env.DB.prepare('UPDATE ro_movimientos SET comprobante_key = ?, updated_at = ? WHERE id = ? AND business_id = ?').bind(f.key, Date.now(), m.id, c.businessId).run();
    await borrarArchivo(c.env, m.comprobante_key);
    return json({ ok: true });
  });
  r.get('/api/cajas/movimientos/:id/comprobante', `manager:${MOD}`, async (c) => {
    const m = await api.get(c, 'movimientos', Number(c.params.id));
    if (!m.comprobante_key && m.comprobante_url && /^https:\/\//.test(m.comprobante_url)) return Response.redirect(m.comprobante_url, 302);
    const mime = /\.pdf$/.test(m.comprobante_key || '') ? 'application/pdf' : /\.png$/.test(m.comprobante_key || '') ? 'image/png' : /\.webp$/.test(m.comprobante_key || '') ? 'image/webp' : 'image/jpeg';
    return servirArchivo(c, { key: m.comprobante_key, mime, nombre: `comprobante-${m.id}` });
  });

  r.get('/api/cajas/resumen', `manager:${MOD}`, async (c) => {
    const mes = today().slice(0, 7), anio = Number(c.url.searchParams.get('anio')) || anioRotarioDe(today()), meses12 = mesesDelAnio(anio);
    const rango = [`${meses12[0]}-01`, `${anio + 1}-07-01`];
    const [s, delMes, cats, meses] = await Promise.all([
      saldos(c.env, c.businessId),
      all(c.env, "SELECT caja, tipo, SUM(monto) total FROM ro_movimientos WHERE business_id = ? AND substr(fecha, 1, 7) = ? AND traslado IS NULL GROUP BY caja, tipo", c.businessId, mes),
      all(c.env, "SELECT caja, COALESCE(categoria, 'Sin categoría') categoria, SUM(monto) total FROM ro_movimientos WHERE business_id = ? AND tipo = 'egreso' AND traslado IS NULL AND fecha >= ? AND fecha < ? GROUP BY caja, categoria ORDER BY total DESC", c.businessId, ...rango),
      all(c.env, "SELECT caja, substr(fecha, 1, 7) mes, SUM(CASE WHEN tipo = 'ingreso' THEN monto ELSE 0 END) ingresos, SUM(CASE WHEN tipo = 'egreso' THEN monto ELSE 0 END) egresos FROM ro_movimientos WHERE business_id = ? AND fecha >= ? AND fecha < ? AND traslado IS NULL GROUP BY caja, mes", c.businessId, ...rango),
    ]);
    const caja = (k) => ({ id: k, nombre: CAJAS[k], saldo: s[k], ingresos_mes: delMes.find((x) => x.caja === k && x.tipo === 'ingreso')?.total || 0, egresos_mes: delMes.find((x) => x.caja === k && x.tipo === 'egreso')?.total || 0,
      categorias: cats.filter((x) => x.caja === k).map(({ categoria, total }) => ({ categoria, total })),
      meses: meses12.map((m) => { const x = meses.find((y) => y.caja === k && y.mes === m); return { mes: m, ingresos: x?.ingresos || 0, egresos: x?.egresos || 0 }; }) });
    // Revisión de cada caja: total histórico de entradas y salidas, en qué se fue más plata (cuando queda en negativo) y
    // cuántos egresos no tienen comprobante (para el cierre del mes).
    const rev = await all(c.env, `SELECT caja, SUM(CASE WHEN tipo = 'ingreso' THEN monto ELSE 0 END) entradas, SUM(CASE WHEN tipo = 'egreso' THEN monto ELSE 0 END) salidas,
      SUM(tipo = 'egreso' AND comprobante_key IS NULL AND comprobante_url IS NULL AND traslado IS NULL AND anulado_at IS NULL) sin_comprobante, MIN(fecha) desde FROM ro_movimientos WHERE business_id = ? GROUP BY caja`, c.businessId);
    const top = await all(c.env, `SELECT m.caja, COALESCE(p.nombre, m.categoria, 'Sin categoría') rubro, SUM(m.monto) total FROM ro_movimientos m LEFT JOIN ro_proyectos p ON p.id = m.proyecto_id AND p.business_id = m.business_id
      WHERE m.business_id = ? AND m.tipo = 'egreso' GROUP BY m.caja, rubro ORDER BY total DESC`, c.businessId);
    const revision = (k) => { const r = rev.find((x) => x.caja === k) || {}; return { entradas: r.entradas || 0, salidas: r.salidas || 0, sin_comprobante: r.sin_comprobante || 0, desde: r.desde || null, salidas_por: top.filter((x) => x.caja === k).slice(0, 4).map(({ rubro, total }) => ({ rubro, total })) }; };
    const cajas = [caja('menor'), caja('mayor')].map((k) => ({ ...k, revision: revision(k.id) }));
    return json({ mes, anio, nombre_anio: `${anio}-${anio + 1}`, cajas, total: s.menor + s.mayor, valor: s.menor + s.mayor });
  });

  r.get('/api/cajas/proyectado', `manager:${MOD}`, async (c) => {
    const anio = Number(c.url.searchParams.get('anio')) || anioRotarioDe(today());
    if (anio < 2000 || anio > 2100) throw new HttpError(400, 'Año rotario no válido');
    return json(await proyeccion(c.env, c.businessId, anio));
  });

  // Caja mayor (Obras): proyectos que se alimentan de ella (aporte del club con caja mayor o egresos de la caja con ese proyecto),
  // lo comprometido (aportes), lo gastado (egresos de la caja, total y del año) y lo que falta frente al saldo de la caja.
  r.get('/api/cajas/mayor', `manager:${MOD}`, async (c) => {
    const anio = anioDe(c.url.searchParams.get('anio')), d = `${anio}-07-01`, h = `${anio + 1}-07-01`;
    const [rows, sinp, s] = await Promise.all([
      all(c.env, `SELECT p.id, p.nombre, p.estado, p.presupuesto, p.fecha_inicio, p.fecha_fin,
          COALESCE((SELECT SUM(a.monto) FROM ro_proyecto_aportes a WHERE a.business_id = p.business_id AND a.proyecto_id = p.id AND a.origen = 'club' AND COALESCE(a.caja, 'mayor') = 'mayor'), 0) comprometido,
          COALESCE((SELECT SUM(CASE WHEN m.tipo = 'egreso' THEN m.monto ELSE -m.monto END) FROM ro_movimientos m WHERE m.business_id = p.business_id AND m.proyecto_id = p.id AND m.caja = 'mayor' AND m.traslado IS NULL), 0) gastado,
          COALESCE((SELECT SUM(CASE WHEN m.tipo = 'egreso' THEN m.monto ELSE -m.monto END) FROM ro_movimientos m WHERE m.business_id = p.business_id AND m.proyecto_id = p.id AND m.caja = 'mayor' AND m.traslado IS NULL AND m.fecha >= ? AND m.fecha < ?), 0) gastado_anio,
          (SELECT COUNT(*) FROM ro_movimientos m WHERE m.business_id = p.business_id AND m.proyecto_id = p.id AND m.caja = 'mayor' AND m.fecha >= ? AND m.fecha < ?) movs_anio
        FROM ro_proyectos p WHERE p.business_id = ?`, d, h, d, h, c.businessId),
      one(c.env, "SELECT COALESCE(SUM(monto), 0) total, COUNT(*) n FROM ro_movimientos WHERE business_id = ? AND caja = 'mayor' AND tipo = 'egreso' AND traslado IS NULL AND proyecto_id IS NULL AND fecha >= ? AND fecha < ?", c.businessId, d, h),
      saldos(c.env, c.businessId),
    ]);
    const abierto = (p) => ['propuesta', 'planeacion', 'en_curso'].includes(p.estado);
    const proyectos = rows.filter((p) => p.comprometido > 0 || p.gastado !== 0 || p.movs_anio).filter((p) => abierto(p) || p.movs_anio)
      .map(({ movs_anio, ...p }) => ({ ...p, abierto: abierto(p), por_gastar: abierto(p) ? Math.max(0, p.comprometido - p.gastado) : 0 }))
      .sort((a, b) => b.abierto - a.abierto || b.comprometido - a.comprometido || b.gastado - a.gastado);
    const comprometido = proyectos.filter((p) => p.abierto).reduce((t, p) => t + p.comprometido, 0), porGastar = proyectos.reduce((t, p) => t + p.por_gastar, 0);
    return json({ anio, nombre: `${anio}-${anio + 1}`, saldo: s.mayor, comprometido, gastado_anio: proyectos.reduce((t, p) => t + p.gastado_anio, 0) + sinp.total,
      por_gastar: porGastar, falta: Math.max(0, porGastar - s.mayor), sin_proyecto: sinp, proyectos });
  });

  // Obligaciones = rubros de «¿En qué se gasta?»: editar el valor del año y pagar (egreso de la Caja menor con esa categoría;
  // en «Obligaciones RI y Distrito» el pago se aplica a la cuota distrital pendiente más vieja). El comprobante se sube después
  // al movimiento creado (/api/cajas/movimientos/:id/comprobante).
  // Inversiones del club: cualquier nombre (las sugeridas son RUBROS()), menos Traslado y lo del distrito (va en «Del distrito»)
  const rubro = (v) => {
    const x = String(cast('categoria', 'text', v) || '').replace(/\s+/g, ' ').trim();
    if (!x || x.length > 60 || x === 'Traslado') throw new HttpError(400, 'Escribe un nombre para la inversión (máx. 60 letras)');
    if (x === RUBRO_DISTRITO || x === RUBRO_BONOS) throw new HttpError(400, 'La cuota distrital y los bonos los pone el distrito: se pagan en «Del distrito»');
    return x;
  };
  const anioDe = (v) => { const a = Number(v) || anioRotarioDe(today()); if (a < 2000 || a > 2100) throw new HttpError(400, 'Año rotario no válido'); return a; };
  async function ponerRubro(c, categoria, anio, valor) {
    const fin = finDeAnio(anio), t = Date.now();
    const ya = await one(c.env, 'SELECT id FROM ro_obligaciones WHERE business_id = ? AND categoria = ? AND vence = ?', c.businessId, categoria, fin);
    if (ya) await c.env.DB.prepare('UPDATE ro_obligaciones SET monto = ?, updated_at = ? WHERE id = ?').bind(valor, t, ya.id).run();
    else await c.env.DB.prepare('INSERT INTO ro_obligaciones (business_id, categoria, nombre, monto, vence, creado_por, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(c.businessId, categoria, categoria, valor, fin, c.session.user_id, t, t).run();
  }
  r.put('/api/cajas/rubros', `manager:${MOD}`, async (c) => {
    const b = await readJson(c.req), categoria = rubro(b.categoria), anio = anioDe(b.anio);
    const valor = Math.max(0, cast('valor', 'money', b.valor) || 0);
    const antes = b.antes ? rubro(b.antes) : null;   // cambiar el nombre: pasa el valor y los pagos del año a la nueva
    if (antes && antes !== categoria) {
      const fin = finDeAnio(anio);
      await c.env.DB.prepare('DELETE FROM ro_obligaciones WHERE business_id = ? AND categoria = ? AND vence = ?').bind(c.businessId, antes, fin).run();
      await c.env.DB.prepare("UPDATE ro_movimientos SET categoria = ?, updated_at = ? WHERE business_id = ? AND caja = 'menor' AND tipo = 'egreso' AND categoria = ? AND fecha >= ? AND fecha < ?")
        .bind(categoria, Date.now(), c.businessId, antes, `${anio}-07-01`, `${anio + 1}-07-01`).run();
    }
    await ponerRubro(c, categoria, anio, valor);
    await audit(c, `Puso el valor de «${categoria}» en ${valor}`, { modulo: MOD });
    return json({ ok: true });
  });
  // Quitar una inversión del año (no se usa en ese periodo). Con pagos en el año no se puede: primero muévelos o bórralos.
  r.delete('/api/cajas/rubros', `manager:${MOD}`, async (c) => {
    const categoria = rubro(c.url.searchParams.get('categoria')), anio = anioDe(c.url.searchParams.get('anio'));
    const p = await one(c.env, "SELECT COUNT(*) n FROM ro_movimientos WHERE business_id = ? AND caja = 'menor' AND tipo = 'egreso' AND categoria = ? AND fecha >= ? AND fecha < ?", c.businessId, categoria, `${anio}-07-01`, `${anio + 1}-07-01`);
    if (p?.n) throw new HttpError(409, `«${categoria}» tiene ${p.n} pago${p.n > 1 ? 's' : ''} este año: cámbiale la categoría o bórralo en Movimientos, o ponle otro nombre`);
    await c.env.DB.prepare('DELETE FROM ro_obligaciones WHERE business_id = ? AND categoria = ? AND vence = ?').bind(c.businessId, categoria, finDeAnio(anio)).run();
    await audit(c, `Quitó «${categoria}» de las inversiones del año ${anio}-${anio + 1}`, { modulo: MOD });
    return json({ ok: true });
  });

  // Empezar el año rotario: copiar las inversiones del club del año anterior (con su valor, editable) y decir qué proyectos siguen.
  const ABIERTOS = "('propuesta', 'planeacion', 'en_curso')";
  r.get('/api/cajas/nuevo-anio', `manager:${MOD}`, async (c) => {
    const anio = anioDe(c.url.searchParams.get('anio'));
    const [ya, ant, proys] = await Promise.all([
      one(c.env, 'SELECT COUNT(*) n FROM ro_obligaciones WHERE business_id = ? AND vence = ? AND categoria NOT IN (?, ?)', c.businessId, finDeAnio(anio), RUBRO_DISTRITO, RUBRO_BONOS),
      all(c.env, `SELECT categoria, MAX(monto) valor FROM ro_obligaciones WHERE business_id = ? AND vence = ? AND categoria NOT IN (?, ?) GROUP BY categoria
        UNION SELECT categoria, 0 FROM ro_movimientos WHERE business_id = ? AND caja = 'menor' AND tipo = 'egreso' AND traslado IS NULL AND categoria IS NOT NULL AND categoria NOT IN ('Traslado', ?, ?) AND fecha >= ? AND fecha < ?
          AND categoria NOT IN (SELECT categoria FROM ro_obligaciones WHERE business_id = ? AND vence = ?)`,
        c.businessId, finDeAnio(anio - 1), RUBRO_DISTRITO, RUBRO_BONOS, c.businessId, RUBRO_DISTRITO, RUBRO_BONOS, `${anio - 1}-07-01`, `${anio}-07-01`, c.businessId, finDeAnio(anio - 1)),
      all(c.env, `SELECT id, nombre, estado FROM ro_proyectos WHERE business_id = ? AND estado IN ${ABIERTOS} ORDER BY nombre`, c.businessId),
    ]);
    return json({ anio, nombre: `${anio}-${anio + 1}`, anterior: `${anio - 1}-${anio}`, listo: !!ya?.n, rubros: ant, proyectos: proys, sugeridas: RUBROS().filter((x) => x !== RUBRO_DISTRITO && x !== RUBRO_BONOS) });
  });
  r.post('/api/cajas/nuevo-anio', `manager:${MOD}`, async (c) => {
    const b = await readJson(c.req), anio = anioDe(b.anio);
    const rs = Array.isArray(b.rubros) ? b.rubros.slice(0, 40) : [], ps = Array.isArray(b.proyectos) ? b.proyectos.slice(0, 200) : [];
    for (const x of rs) await ponerRubro(c, rubro(x.categoria), anio, Math.max(0, cast('valor', 'money', x.valor) || 0));
    let cerrados = 0;
    for (const x of ps) {
      if (!['finalizado', 'cancelado'].includes(x.estado)) continue;
      const res = await c.env.DB.prepare(`UPDATE ro_proyectos SET estado = ?, fecha_fin = COALESCE(fecha_fin, ?), updated_at = ? WHERE id = ? AND business_id = ? AND estado IN ${ABIERTOS}`)
        .bind(x.estado, `${anio}-06-30`, Date.now(), Number(x.id) || 0, c.businessId).run();
      cerrados += res.meta.changes || 0;
    }
    await audit(c, `Preparó el año rotario ${anio}-${anio + 1}: ${rs.length} inversiones${cerrados ? `, ${cerrados} proyectos cerrados` : ''}`, { modulo: MOD });
    return json({ ok: true, rubros: rs.length, cerrados });
  });

  r.post('/api/cajas/rubros/pagar', `manager:${MOD}`, async (c) => {
    const b = await readJson(c.req), categoria = [RUBRO_DISTRITO, RUBRO_BONOS].includes(b.categoria) ? b.categoria : rubro(b.categoria);
    const monto = cast('monto', 'money', b.monto), fecha = cast('fecha', 'date', b.fecha || today()), concepto = cast('concepto', 'text', b.concepto) || categoria;
    if (!(monto > 0)) throw new HttpError(400, 'El monto debe ser mayor que cero');
    let distrital = null;
    if (categoria === RUBRO_DISTRITO) {   // a la cuota distrital pendiente de ese mismo valor o, si no hay, a la más vieja
      const pend = (await obligacionesClub(c.env, c.businessId)).filter((o) => o.estado !== 'pagada');
      distrital = (pend.find((o) => o.saldo === monto) || pend[0])?.id || null;
    }
    let bono = null;
    if (categoria === RUBRO_BONOS) { const pend = (await bonosClub(c.env, c.businessId)).filter((o) => o.estado !== 'pagada'); bono = (pend.find((o) => o.saldo === monto) || pend[0])?.id || null; }
    const t = Date.now();
    const x = await c.env.DB.prepare(`INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, distrital_id, bono_id, registrado_por, created_at, updated_at)
      VALUES (?, 'menor', 'egreso', ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(c.businessId, fecha, concepto, categoria, monto, distrital, bono, c.session.user_id, t, t).run();
    await audit(c, `Pagó ${monto} de «${categoria}»`, { modulo: MOD });
    return json({ id: x.meta.last_row_id }, 201);
  });

  // Cajita de macería: lo recaudado en cada reunión (se anota al conducirla) y si ya entró a la Caja menor
  r.get('/api/cajas/cajita', `tenant:${MOD}`, async (c) => {
    const anio = Number(c.url.searchParams.get('anio')) || anioRotarioDe(today());
    const rows = await all(c.env, `SELECT r.id, r.tipo, r.titulo, r.fecha, CAST(json_extract(r.acta, '$.recaudo') AS INTEGER) recaudo,
      (SELECT m.id FROM ro_movimientos m WHERE m.business_id = r.business_id AND m.categoria = 'Cajita de macería' AND m.observaciones = 'reunion:' || r.id LIMIT 1) movimiento_id
      FROM ro_reuniones r WHERE r.business_id = ? AND r.fecha >= ? AND r.fecha < ? AND r.acta IS NOT NULL AND json_valid(r.acta) AND COALESCE(json_extract(r.acta, '$.recaudo'), 0) > 0 ORDER BY r.fecha`,
      c.businessId, `${anio}-07-01`, `${anio + 1}-07-01`);
    const total = rows.reduce((t, x) => t + x.recaudo, 0), ingresado = rows.filter((x) => x.movimiento_id).reduce((t, x) => t + x.recaudo, 0);
    return json({ anio, nombre: `${anio}-${anio + 1}`, rows, total, ingresado, pendiente: total - ingresado, promedio: rows.length ? Math.round(total / rows.length) : 0 });
  });
  r.post('/api/cajas/cajita/:id/ingresar', `manager:${MOD}`, async (c) => {
    const x = await one(c.env, "SELECT id, titulo, fecha, CAST(json_extract(acta, '$.recaudo') AS INTEGER) recaudo FROM ro_reuniones WHERE id = ? AND business_id = ? AND json_valid(acta)", Number(c.params.id) || 0, c.businessId);
    if (!x || !(x.recaudo > 0)) throw new HttpError(404, 'Esa reunión no tiene recaudo de la cajita');
    if (await one(c.env, "SELECT 1 FROM ro_movimientos WHERE business_id = ? AND categoria = 'Cajita de macería' AND observaciones = ?", c.businessId, `reunion:${x.id}`)) throw new HttpError(409, 'Ese recaudo ya está en la Caja menor');
    const t = Date.now();
    const m = await c.env.DB.prepare(`INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, observaciones, registrado_por, created_at, updated_at)
      VALUES (?, 'menor', 'ingreso', ?, ?, 'Cajita de macería', ?, ?, ?, ?, ?)`).bind(c.businessId, x.fecha, `Cajita de macería · ${x.titulo}`, x.recaudo, `reunion:${x.id}`, c.session.user_id, t, t).run();
    await audit(c, `Ingresó a la Caja menor la cajita de macería de «${x.titulo}»`, { modulo: MOD });
    return json({ id: m.meta.last_row_id }, 201);
  });

  r.post('/api/cajas/distrital/:id/pagar', `manager:${MOD}`, async (c) => {
    const b = await readJson(c.req);
    const { clave: codigo } = await distritoDe(c.env, c.businessId);
    const q = await one(c.env, 'SELECT id, nombre FROM ro_cuota_distrital WHERE id = ? AND distrito = ?', Number(c.params.id), codigo);
    if (!q) throw new HttpError(404, 'Cuota distrital no encontrada');
    const monto = cast('monto', 'money', b.monto), fecha = cast('fecha', 'date', b.fecha || today());
    if (!(monto > 0)) throw new HttpError(400, 'El monto debe ser mayor que cero');
    const t = Date.now();
    const r2 = await c.env.DB.prepare(`INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, distrital_id, registrado_por, created_at, updated_at)
      VALUES (?, 'menor', 'egreso', ?, ?, 'Obligaciones RI y Distrito', ?, ?, ?, ?, ?)`).bind(c.businessId, fecha, `Cuota distrital: ${q.nombre}`, monto, q.id, c.session.user_id, t, t).run();
    await audit(c, `Pagó la cuota distrital «${q.nombre}»`, { modulo: MOD });
    return json({ id: r2.meta.last_row_id }, 201);
  });
}
