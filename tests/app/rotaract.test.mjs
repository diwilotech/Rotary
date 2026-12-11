// Pruebas de los módulos de CD Rotaract: rutas clave y aislamiento entre clubes.
import { execSync } from 'node:child_process';
const sql = (q) => execSync(`npx wrangler d1 execute control-de-rotaract-db --local --persist-to .wrangler/state --command "${q}"`, { stdio: 'ignore' });
export default async function ({ check, newBusiness, newMember }) {
  const A = await newBusiness('Club A', { login: true });
  const B = await newBusiness('Club B', { login: true });
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const raw = { 'content-type': 'application/octet-stream' };
  const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10), mes = hoy.slice(0, 7);

  /* Socios: junta primero y activación */
  const pres = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Camila Presidenta', cargo: 'Presidente/a del club', email: 'camila@ejemplo.com' } });
  const sec = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Sara Secretaria', cargo: 'Secretario/a del club' } });
  const anaMail = `ana-${Date.now()}@ejemplo.com`;   // único: la base local conserva cuentas de corridas anteriores
  const ana = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Ana Socia', email: anaMail, fecha_ingreso: `${mes}-01` } });
  const lista = (await A.app('/api/socios/socios')).data.rows;
  check('Socios: la junta va primero, en orden de cargo', lista[0].id === pres.data.id && lista[1].id === sec.data.id && lista[2].id === ana.data.id && lista[0].junta && !lista[2].junta, JSON.stringify(lista.map((x) => x.nombre)));
  check('Socios: un correo repetido se rechaza', (await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Otra', email: anaMail } })).status === 409);
  check('Socios: sin activar no hay certificado', (await A.app(`/api/socios/socios/${ana.data.id}/certificado`)).status === 409);
  const act = await A.app(`/api/socios/socios/${ana.data.id}/activar`, { method: 'POST', body: { fecha: `${mes}-01` } });
  const cert = await A.app(`/api/socios/socios/${ana.data.id}/certificado`);
  check('Socios: activar (con su fecha) genera el certificado con firmas', act.data.activado_at === `${mes}-01` && cert.status === 200 && cert.data.text.includes('Ana Socia') && cert.data.text.includes('Camila Presidenta') && cert.data.text.includes('Socio del club desde') && cert.data.text.includes('socio del club'));
  const cartaAct = (await A.app('/api/socios/documentos')).data.rows.find((x) => x.socio_id === ana.data.id && x.tipo === 'activacion');
  const htmlAct = cartaAct && await A.app(`/api/socios/documentos/${cartaAct.id}`);
  check('Socios: activa y archiva una constancia separada con rueda completa y botón para volver',
    cartaAct?.estado === 'emitido' && htmlAct.status === 200 && htmlAct.data.text.includes('Volver a la app') && htmlAct.data.text.includes('Ana Socia')
      && cert.data.text.includes('width="168"'));
  await A.app(`/api/socios/socios/${ana.data.id}`, { method: 'PATCH', body: { myrotary_id: '12345678', myrotary_at: `${mes}-02` } });
  const cert2 = await A.app(`/api/socios/socios/${ana.data.id}/certificado`);
  const anaR = (await A.app('/api/socios/socios')).data.rows.find((x) => x.id === ana.data.id);
  check('Socios: 3 fechas (ingreso, activación, My Rotary)', anaR.fecha_ingreso && anaR.activado_at && anaR.myrotary_at === `${mes}-02` && anaR.en_myrotary && cert2.status === 200);
  const PNGF = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const fp = await A.app(`/api/socios/socios/${pres.data.id}/firma?nombre=firma.png`, { method: 'POST', body: PNGF, headers: raw });
  const fa = await A.app(`/api/socios/socios/${ana.data.id}/firma?nombre=firma.png`, { method: 'POST', body: PNGF, headers: raw });
  const cert3 = await A.app(`/api/socios/socios/${ana.data.id}/certificado`);
  check('Socios: la junta sube su firma y sale en el certificado; un socio sin cargo no firma', fp.status === 200 && fa.status === 400 && cert3.data.text.includes(`/api/socios/firma/${pres.data.id}`) && (await A.app(`/api/socios/firma/${pres.data.id}`)).status === 200, `${fp.status} ${fa.status}`);
  check('Socios: activación con fecha futura se rechaza', (await A.app(`/api/socios/socios/${sec.data.id}/activar`, { method: 'POST', body: { fecha: '2999-01-01' } })).status === 400);
  check('Socios: B no ve ni activa los socios de A', (await B.app('/api/socios/socios')).data.rows.length === 0 && (await B.app(`/api/socios/socios/${ana.data.id}/activar`, { method: 'POST', body: {} })).status === 404);

  // Dos cargos: el segundo cargo se suma (cuenta para la junta) y no puede repetir el primero
  const dc1 = await A.app(`/api/socios/socios/${sec.data.id}`, { method: 'PATCH', body: { cargo2: 'Director/a de Proyectos' } });
  const dcR = (await A.app('/api/socios/socios')).data.rows.find((x) => x.id === sec.data.id);
  const dcMal = await A.app(`/api/socios/socios/${sec.data.id}`, { method: 'PATCH', body: { cargo2: 'Secretario/a del club' } });
  const dcInv = await A.app(`/api/socios/socios/${sec.data.id}`, { method: 'PATCH', body: { cargo2: 'Cargo inventado' } });
  check('Cargos: un socio puede tener dos cargos (se ven los dos); repetido o fuera de la lista no (400)', dc1.status === 200 && dcR?.cargos === 'Secretario/a del club y Director/a de Proyectos' && dcR.junta && dcMal.status === 400 && dcInv.status === 400, JSON.stringify([dc1.status, dcR?.cargos, dcMal.status, dcInv.status]));

  const staff = await newMember(A.id, 'staff');
  check('Socios: el personal no crea socios (403)', (await staff.app('/api/socios/socios', { method: 'POST', body: { nombre: 'X' } })).status === 403);
  check('Socios: el personal no ve datos privados', !('email' in (await staff.app('/api/socios/socios')).data.rows.find((x) => x.id === ana.data.id)));

  /* Reuniones */
  const reu = await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'reunion', titulo: 'Reunión de club', fecha: hoy, hora_ini: '19:00', hora_fin: '21:00' } });
  await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'evento', titulo: 'Jornada', fecha: hoy } });
  check('Reuniones: hora fuera de orden se rechaza', (await A.app('/api/reuniones/reuniones', { method: 'POST', body: { titulo: 'x', fecha: hoy, hora_ini: '20:00', hora_fin: '19:00' } })).status === 400);
  const cal = await A.app(`/api/reuniones/calendario?desde=${mes}-01&hasta=${mes}-31`);
  check('Reuniones: el calendario trae reuniones y eventos', cal.data.rows.length === 2 && cal.data.rows.some((x) => x.tipo === 'evento'));
  const asis = await A.app(`/api/reuniones/reuniones/${reu.data.id}/asistencia`, { method: 'PUT', body: { marcas: [{ socio_id: ana.data.id, presente: true }, { socio_id: pres.data.id, presente: false }] } });
  const resumenAsis = (await A.app('/api/reuniones/reuniones')).data.rows.find((x) => x.id === reu.data.id);
  check('Reuniones: toma asistencia y cuenta presentes, faltas y lista marcada', asis.status === 200 && resumenAsis.presentes === 1 && resumenAsis.ausentes === 1 && resumenAsis.tiene_asistencia === true);
  check('Reuniones: B no marca asistencia en A', (await B.app(`/api/reuniones/reuniones/${reu.data.id}/asistencia`, { method: 'PUT', body: { marcas: [] } })).status === 404);

  /* Tareas */
  const t = await staff.app('/api/tareas/tareas', { method: 'POST', body: { titulo: 'Conseguir refrigerios', socio_id: ana.data.id, checklist: JSON.stringify([{ texto: 'Cotizar', hecho: false }]) } });
  await staff.app(`/api/tareas/tareas/${t.data.id}`, { method: 'PATCH', body: { estado: 'hecha' } });
  const tt = (await A.app('/api/tareas/tareas')).data.rows[0];
  check('Tareas: el socio crea y mueve tareas', t.status === 201 && tt.estado === 'hecha' && tt.completada_at && tt.responsable === 'Ana Socia' && tt.checklist.length === 1);
  check('Tareas: B no ve las tareas de A', (await B.app('/api/tareas/tareas')).data.rows.length === 0);

  /* Impacto */
  check('Impacto: externa sin financiador se rechaza', (await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Pinta', financiacion: 'externa' } })).status === 400);
  const p = await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Pinta Colombia', estado: 'en_curso', financiacion: 'doble', financiador: 'Alcaldía', monto_caja_mayor: 500000, monto_externo: 2000000, beneficiados: 145 } });
  const propuesta = await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Proyecto propuesto', estado: 'propuesta' } });
  const finalizado = await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Proyecto finalizado', estado: 'finalizado' } });
  const linkedMeeting = await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'reunion', titulo: 'Reunión de proyecto', fecha: hoy, proyecto_id: propuesta.data.id } });
  const linkedEvent = await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'evento', titulo: 'Evento de proyecto', fecha: hoy, proyecto_id: finalizado.data.id } });
  const linkedWork = await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'obra', titulo: 'Obra de proyecto', fecha: hoy, proyecto_id: p.data.id } });
  const anioRotario = +hoy.slice(5, 7) >= 7 ? +hoy.slice(0, 4) : +hoy.slice(0, 4) - 1;
  const obrasAnuales = (await A.app(`/api/reuniones/anio?anio=${anioRotario}&tipo=obra`)).data.rows;
  check('Reuniones: Obras del año incluye reuniones, eventos y obras de proyectos propuestos, activos y finalizados',
    [linkedMeeting.data.id, linkedEvent.data.id, linkedWork.data.id].every((id) => obrasAnuales.some((x) => x.id === id)));
  const todasAnuales = (await A.app(`/api/reuniones/anio?anio=${anioRotario}&tipo=todos`)).data.rows;
  check('Reuniones: el resumen anual incluye cada tipo de actividad una vez',
    [[linkedMeeting, 'reunion'], [linkedEvent, 'evento'], [linkedWork, 'obra']].every(([x, tipo]) => todasAnuales.some((y) => y.id === x.data.id && y.tipo === tipo))
      && new Set(todasAnuales.map((x) => x.id)).size === todasAnuales.length);
  const tareaProyecto = await A.app('/api/tareas/tareas', { method: 'POST', body: { titulo: 'Preparar materiales', proyecto_id: propuesta.data.id } });
  const tema = await A.app(`/api/reuniones/reuniones/${linkedMeeting.data.id}/temas-proyecto`, { method: 'POST', body: { proyecto_id: propuesta.data.id, tarea_id: tareaProyecto.data.id, texto: 'Se acordó preparar materiales antes de la jornada.' } });
  const temasReunion = (await A.app(`/api/reuniones/reuniones/${linkedMeeting.data.id}/temas-proyecto`)).data.rows;
  const detalleProyecto = (await A.app(`/api/impacto/proyectos/${propuesta.data.id}/detalle`)).data;
  const temaEnProyecto = detalleProyecto.temas_proyecto.some((x) => String(x.reunion_id) === String(linkedMeeting.data.id) && x.texto.includes('preparar materiales'));
  check('Reuniones: tema tratado queda ligado a reunión, proyecto y tarea', tema.status === 201 && temasReunion[0]?.proyecto === 'Proyecto propuesto' && temasReunion[0]?.tarea === 'Preparar materiales'
    && temaEnProyecto, JSON.stringify({ status: tema.status, reunionId: linkedMeeting.data.id, temasReunion, temasProyecto: detalleProyecto.temas_proyecto }));
  const tareaOtroProyecto = await A.app('/api/tareas/tareas', { method: 'POST', body: { titulo: 'Tarea de otro proyecto', proyecto_id: finalizado.data.id } });
  check('Reuniones: no permite asociar una tarea de otro proyecto ni acceder desde otro club',
    (await A.app(`/api/reuniones/reuniones/${linkedMeeting.data.id}/temas-proyecto`, { method: 'POST', body: { proyecto_id: propuesta.data.id, tarea_id: tareaOtroProyecto.data.id, texto: 'No corresponde' } })).status === 400
      && (await B.app(`/api/reuniones/reuniones/${linkedMeeting.data.id}/temas-proyecto`)).status === 404);
  check('Reuniones: un tema tratado se puede quitar', (await A.app(`/api/reuniones/temas-proyecto/${tema.data.id}`, { method: 'DELETE' })).status === 200
    && (await A.app(`/api/reuniones/reuniones/${linkedMeeting.data.id}/temas-proyecto`)).data.rows.length === 0);
  check('Impacto: un beneficiario sin comunidad se rechaza', (await A.app('/api/impacto/beneficiarios', { method: 'POST', body: { nombre: 'Niña 1', proyecto_id: p.data.id } })).status === 400);
  await A.app('/api/impacto/alianzas', { method: 'POST', body: { nombre: 'Proquident', proyecto_id: p.data.id, estado: 'seguimiento' } });
  await A.app('/api/tareas/tareas', { method: 'POST', body: { titulo: 'Visita', proyecto_id: p.data.id } });
  await A.app('/api/cajas/movimientos', { method: 'POST', body: { caja: 'mayor', tipo: 'egreso', fecha: hoy, concepto: 'Pintura', monto: 120000, proyecto_id: p.data.id } });
  const card = (await A.app('/api/impacto/tarjetas')).data.rows.find((x) => x.id === p.data.id);
  check('Impacto: la tarjeta suma beneficiados, tareas, alianzas y gasto de la caja mayor', card.beneficiados_total === 145 && card.tareas === 1 && card.alianzas === 1 && card.gastado_caja_mayor === 120000 && card.financiacion === 'doble', JSON.stringify(card));
  check('Impacto: B no ve los proyectos de A', (await B.app('/api/impacto/tarjetas')).data.rows.length === 0);

  /* Finanzas: dos cajas */
  await A.app('/api/cajas/movimientos', { method: 'POST', body: { caja: 'menor', tipo: 'ingreso', fecha: hoy, concepto: 'Donación', monto: 300000 } });
  const tr = await A.app('/api/cajas/traslado', { method: 'POST', body: { desde: 'menor', monto: 100000 } });
  const res = (await A.app('/api/cajas/resumen')).data;
  check('Cajas: saldos por caja con traslado', tr.status === 201 && res.cajas[0].saldo === 200000 && res.cajas[1].saldo === -20000, JSON.stringify(res.cajas.map((x) => x.saldo)));
  check('Cajas: movimientos filtrados por caja', (await A.app('/api/cajas/movimientos?f_caja=mayor')).data.rows.every((x) => x.caja === 'mayor'));
  check('Cajas: el personal no ve las finanzas (403)', (await staff.app('/api/cajas/movimientos')).status === 403);
  check('Cajas: B no ve movimientos de A', (await B.app('/api/cajas/movimientos')).data.rows.length === 0);

  /* Cuotas: cartera e ingresos que entran a la caja menor */
  await A.app('/api/cuotas/periodos', { method: 'POST', body: { mes, monto: 25000 } });
  let k = (await A.app('/api/cuotas/cartera')).data.rows.find((x) => x.socio_id === ana.data.id);
  check('Cuotas: la cartera muestra lo que debe el socio', k.esperado === 25000 && k.saldo === 25000, JSON.stringify(k));
  // Ana reporta su pago desde «Lo tuyo» (queda pendiente) con comprobante; la junta lo verifica
  const anaU = await newMember(A.id, 'staff');
  const link = await A.app(`/api/socios/socios/${ana.data.id}/acceso`, { method: 'POST', body: {} });
  check('Socios: dar acceso devuelve el link de invitación', link.status === 200 && link.data.invite_url.includes('#invite='));
  // Se enlaza la ficha de Ana con un usuario de prueba (por correo) para «Lo tuyo»
  const vacio = await anaU.app('/api/lotuyo');
  check('Lo tuyo: sin ficha enlazada responde vacío', vacio.status === 200 && vacio.data.socio === null);
  const me = (await staff.app('/api/me')).data;
  await A.app(`/api/socios/socios/${sec.data.id}`, { method: 'PATCH', body: { email: me.user.email } });
  const lt = await staff.app('/api/lotuyo');
  check('Lo tuyo: enlaza la ficha por correo y muestra el carnet', lt.data.socio?.nombre === 'Sara Secretaria' && lt.data.socio.cargo === 'Secretario/a del club y Director/a de Proyectos', JSON.stringify(lt.data.socio));   // tiene dos cargos (arriba)
  check('Lo tuyo: sus cuotas traen los 12 meses del año rotario', !lt.data.cuota || (lt.data.cuota.meses.length === 12 && lt.data.cuota.meses[0].mes.endsWith('-07')), JSON.stringify(lt.data.cuota));
  check('Lo tuyo: edita su carnet', (await staff.app('/api/lotuyo/carnet', { method: 'PATCH', body: { telefono: '3001234567', profesion: 'Ingeniera' } })).status === 200 && (await staff.app('/api/lotuyo/carnet')).data.carnet.profesion === 'Ingeniera');
  const rp = await staff.app('/api/lotuyo/pagos', { method: 'POST', body: { monto: 25000, metodo: 'nequi' } });
  const cp = await staff.app(`/api/lotuyo/pagos/${rp.data.id}/comprobante?nombre=pago`, { method: 'POST', body: PNG, headers: raw });
  check('Lo tuyo: reporta su pago con comprobante (pendiente)', rp.status === 201 && rp.data.estado === 'pendiente' && cp.status === 200);
  check('Cuotas: un pago pendiente no entra a la caja', (await A.app('/api/cajas/resumen')).data.cajas[0].saldo === 200000);
  await A.app(`/api/cuotas/pagos/${rp.data.id}/verificar`, { method: 'POST', body: {} });
  const pagos = (await A.app('/api/cuotas/pagos')).data.rows;
  check('Cuotas: verificado entra a la caja menor y se ve con comprobante', (await A.app('/api/cajas/resumen')).data.cajas[0].saldo === 225000 && pagos[0].estado === 'verificado' && pagos[0].comprobante === true);
  k = (await A.app('/api/cuotas/cartera')).data.rows.find((x) => x.socio_id === sec.data.id);
  check('Cuotas: el socio queda al día', k.estado === 'al_dia' && k.saldo === 0, JSON.stringify(k));
  { const y = (await A.app(`/api/cuotas/anio?anio=${+mes.slice(5) >= 7 ? +mes.slice(0, 4) : +mes.slice(0, 4) - 1}`)).data, f = y.rows.find((x) => x.socio_id === sec.data.id);
    check('Cuotas: año rotario de julio a junio con el mes pagado', y.meses.length === 12 && y.meses[0].mes.endsWith('-07') && f?.celdas.find((c) => c.mes === mes)?.estado === 'pagado', JSON.stringify(f)); }
  check('Cajas: el ingreso de cuota no se borra desde Finanzas (409)', (await A.app(`/api/cajas/movimientos/${(await A.app('/api/cajas/movimientos?f_categoria=Cuotas')).data.rows[0].id}`, { method: 'DELETE' })).status === 409);
  await A.app(`/api/cuotas/pagos/${rp.data.id}/anular`, { method: 'POST', body: {} });
  check('Cuotas: anular saca el ingreso de la caja', (await A.app('/api/cajas/resumen')).data.cajas[0].saldo === 200000);
  const movCuota = () => A.app('/api/cajas/movimientos?f_cuotas=1').then((r) => r.data.rows.find((x) => x.pago_id === rp.data.id));
  const mc0 = await movCuota();
  check('Libro: la cuota anulada queda tachada en la Caja menor (no se borra)', mc0?.anulado_at && mc0.monto === 0 && mc0.monto_anulado > 0
    && (await A.app('/api/cajas/movimientos?f_estado=anulados&f_caja=menor')).data.rows.some((x) => x.pago_id === rp.data.id), JSON.stringify(mc0));
  const rre = await A.app(`/api/cuotas/pagos/${rp.data.id}/reactivar`, { method: 'POST', body: {} });
  const sre = (await A.app('/api/cajas/resumen')).data.cajas[0].saldo;
  check('Cuotas: reactivar la vuelve a verificado y a la caja', rre.status === 200 && sre > 200000 && (await A.app(`/api/cuotas/pagos/${rp.data.id}/reactivar`, { method: 'POST', body: {} })).status === 409, `${rre.status} ${sre}`);
  await A.app(`/api/cuotas/pagos/${rp.data.id}/anular`, { method: 'POST', body: {} });
  // Las mismas acciones desde Finanzas: reactivar / anular la cuota por su movimiento cambia también el pago
  const mc1 = await movCuota();
  const rf = await A.app(`/api/cajas/movimientos/${mc1.id}/reactivar`, { method: 'POST', body: {} });
  const pf = (await A.app('/api/cuotas/pagos')).data.rows.find((x) => x.id === rp.data.id);
  check('Libro: reactivar la cuota desde Finanzas la vuelve a verificar', rf.status === 200 && pf?.estado === 'verificado' && (await movCuota()).monto > 0, JSON.stringify(pf));
  const sc = await A.app(`/api/cajas/movimientos/${mc1.id}/comprobante?nombre=pago`, { method: 'POST', body: PNG, headers: raw });
  const mc2 = await movCuota();
  check('Libro: el comprobante de la cuota se sube por el movimiento y queda en el pago', sc.status === 200 && mc2.comprobante === true && (await A.app('/api/cuotas/pagos')).data.rows.find((x) => x.id === rp.data.id)?.comprobante === true
    && (await A.app(`/api/cajas/movimientos/${mc1.id}/comprobante`)).status === 200);
  const af = await A.app(`/api/cajas/movimientos/${mc1.id}/anular`, { method: 'POST', body: { motivo: 'prueba' } });
  check('Libro: anular la cuota desde Finanzas la anula también en Cuotas', af.status === 200 && (await A.app('/api/cuotas/pagos?estado=anulado')).data.rows.some((x) => x.id === rp.data.id) && (await movCuota()).anulado_motivo === 'prueba');
  check('Libro: filtros por estado y mes', (await A.app(`/api/cajas/movimientos?f_estado=vigentes&f_mes=${mes}`)).data.rows.every((x) => !x.anulado_at && x.fecha.startsWith(mes)));
  check('Cuotas: el personal no ve la cartera (403) y B no ve pagos de A', (await anaU.app('/api/cuotas/cartera')).status === 403 && (await B.app('/api/cuotas/pagos')).data.rows.length === 0);

  /* Cuotas editables (solo quien tiene Cuotas) y acceso de cada socio */
  const pv2 = await A.app('/api/cuotas/pagos', { method: 'POST', body: { socio_id: ana.data.id, monto: 25000 } });
  const ed2 = await A.app(`/api/cuotas/pagos/${pv2.data.id}`, { method: 'PATCH', body: { monto: 30000, metodo: 'nequi' } });
  const mv2 = (await A.app('/api/cajas/movimientos?limit=1000')).data.rows.find((m) => m.pago_id === pv2.data.id);
  check('Cuotas: editar un pago ajusta su ingreso en la Caja menor', ed2.status === 200 && mv2?.monto === 30000 && mv2.cuota?.metodo === 'nequi', JSON.stringify(mv2));
  check('Cuotas: el personal no edita pagos (403)', (await anaU.app(`/api/cuotas/pagos/${pv2.data.id}`, { method: 'PATCH', body: { monto: 1 } })).status === 403);
  const conAcc = (await A.app('/api/socios/socios')).data.rows;
  check('Socios: cada socio muestra su acceso (la junta como Junta)', conAcc.find((x) => x.id === sec.data.id)?.acceso?.rol === 'admin' && conAcc.find((x) => x.id === ana.data.id)?.acceso?.rol === 'staff' && conAcc.find((x) => x.id === pres.data.id)?.acceso?.estado === 'invitado', JSON.stringify(conAcc.map((x) => [x.nombre, x.acceso])));

  /* Quién paga cuota y junta en el equipo */
  const asp = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Andrés Aspirante', tipo_membresia: 'aspirante' } });
  const enCart = async () => (await A.app('/api/cuotas/cartera')).data.rows.some((x) => x.socio_id === asp.data.id);
  const sinAsp = await enCart();
  await A.app('/api/cuotas/config', { method: 'PUT', body: { aspirantes: true, honorarios: false } });
  const conAsp = await enCart();
  check('Cuotas: el club decide si los aspirantes pagan cuota', !sinAsp && conAsp && (await A.app('/api/cuotas/config')).data.aspirantes === true);
  const ext = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Eva Externa', tipo_membresia: 'socio_externo' } });
  check('Cuotas: los socios externos no pagan cuota', !(await A.app('/api/cuotas/cartera')).data.rows.some((x) => x.socio_id === ext.data.id));
  const vice = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Víctor Vice', cargo: 'Vicepresidente/a del club', email: `vice${Date.now()}@ejemplo.com` } });
  const eq = (await A.app('/api/team')).data;
  const vu = (await A.app('/api/socios/socios')).data.rows.find((x) => x.id === vice.data.id);
  check('Equipo: la junta entra sola al equipo con acceso de Junta', vu?.acceso?.rol === 'admin' && eq.users.some((u) => u.id === vu.user_id && u.role === 'admin'), JSON.stringify(vu?.acceso));
  check('Equipo: avisa quién de la junta no tiene correo', eq.junta?.sin_correo?.includes('Camila Presidenta') === false && Array.isArray(eq.junta?.sin_correo), JSON.stringify(eq.junta));

  /* Impacto: comunidades con beneficiarios, aportes del club o de alianzas, documentos con tablas */
  const com = await A.app('/api/impacto/comunidades', { method: 'POST', body: { nombre: 'Fundación Jardín de Amor', lugar: 'Medellín' } });
  const pj2 = await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Navidad en Jardín de Amor', comunidad_id: com.data.id, presupuesto: 500000 } });
  await A.app('/api/impacto/beneficiarios', { method: 'POST', body: { nombre: 'Niño Jardín', comunidad_id: com.data.id } });
  await A.app('/api/impacto/beneficiarios', { method: 'POST', body: { nombre: 'Niña Jardín', proyecto_id: pj2.data.id } });
  const alc = await A.app('/api/impacto/alianzas', { method: 'POST', body: { nombre: 'Alcaldía', tipo_aporte: 'financiera' } });
  check('Impacto: aporte de alianza sin elegir la alianza se rechaza', (await A.app('/api/impacto/aportes', { method: 'POST', body: { proyecto_id: pj2.data.id, origen: 'alianza', monto: 1 } })).status === 400);
  await A.app('/api/impacto/aportes', { method: 'POST', body: { proyecto_id: pj2.data.id, origen: 'club', monto: 200000 } });
  const apA = await A.app('/api/impacto/aportes', { method: 'POST', body: { proyecto_id: pj2.data.id, origen: 'alianza', alianza_id: alc.data.id, monto: 300000, recibido: 100000 } });
  const dl = await A.app(`/api/impacto/proyectos/${pj2.data.id}/docs`, { method: 'POST', body: { nombre: 'Propuesta', url: 'https://ejemplo.com/propuesta.pdf' } });
  const df = await A.app(`/api/impacto/proyectos/${pj2.data.id}/docs?nombre=acta.png`, { method: 'POST', body: PNG, headers: raw });
  const arc = await A.app('/api/impacto/archivos?nombre=foto.png', { method: 'POST', body: PNG, headers: raw });
  const dd = await A.app(`/api/impacto/proyectos/${pj2.data.id}/docs`, { method: 'POST', body: { nombre: 'Presupuesto', bloques: [{ tipo: 'titulo', texto: 'Gastos' }, { tipo: 'tabla', filas: [['Ítem', 'Valor'], ['Regalos', '300000', 'x']] }, { tipo: 'archivo', key: arc.data?.key, nombre: 'foto.png', tipoArchivo: 'image/png' }] } });
  const leido = (await A.app(`/api/impacto/docs/${dd.data?.id}`)).data;
  check('Impacto: documento con tabla (filas parejas) e imagen', dd.status === 201 && leido.bloques?.[1]?.filas?.[0]?.length === 3 && leido.bloques[2].key === arc.data.key, JSON.stringify(leido));
  check('Impacto: B no puede usar archivos de A en sus documentos', (await B.app(`/api/impacto/archivos/${encodeURIComponent(arc.data.key)}`)).status === 404);
  check('Impacto: editar el documento', (await A.app(`/api/impacto/docs/${dd.data.id}`, { method: 'PATCH', body: { nombre: 'Presupuesto final', bloques: [{ tipo: 'texto', texto: 'ok' }] } })).status === 200);
  const det = (await A.app(`/api/impacto/proyectos/${pj2.data.id}/detalle`)).data;
  check('Impacto: el proyecto trae la comunidad con TODOS sus beneficiarios, documentos y aportes', det.comunidad?.nombre === 'Fundación Jardín de Amor' && det.beneficiarios.length === 2 && det.docs.length === 3 && det.aportes.length === 2 && dl.status === 201 && df.status === 201, JSON.stringify({ b: det.beneficiarios.length, d: det.docs.length, a: det.aportes.length }));
  check('Impacto: los aportes recalculan la financiación (doble)', det.proyecto.financiacion === 'doble' && det.proyecto.monto_caja_mayor === 200000 && det.proyecto.monto_externo === 300000 && det.proyecto.financiador === 'Alcaldía' && det.proyecto.alianzas === 1, JSON.stringify(det.proyecto));
  await A.app(`/api/impacto/aportes/${apA.data.id}`, { method: 'DELETE' });
  check('Impacto: sin alianzas vuelve a Caja mayor', (await A.app(`/api/impacto/proyectos/${pj2.data.id}/detalle`)).data.proyecto.financiacion === 'caja_mayor');
  const cd = (await A.app(`/api/impacto/comunidades/${com.data.id}/detalle`)).data;
  check('Impacto: la comunidad muestra sus proyectos y beneficiarios', cd.comunidad.beneficiarios === 2 && cd.proyectos.length === 1, JSON.stringify(cd.comunidad));
  check('Impacto: no se borra una comunidad con beneficiarios', (await A.app(`/api/impacto/comunidades/${com.data.id}`, { method: 'DELETE' })).status === 409);
  check('Impacto: B no ve los documentos ni las comunidades de A', (await B.app(`/api/impacto/docs/${dl.data.id}`)).status === 404 && (await B.app('/api/impacto/comunidades')).data.rows.length === 0);

  /* Financiadores con soportes: el gasto del club va a Finanzas con el nombre del proyecto */
  const apC = await A.app('/api/impacto/aportes', { method: 'POST', body: { proyecto_id: pj2.data.id, origen: 'club', caja: 'menor', monto: 100000 } });
  const so1 = await A.app(`/api/impacto/aportes/${apC.data.id}/soportes`, { method: 'POST', body: { fecha: '2026-11-20', monto: 40000, forma: 'factura', notas: 'Dulces' } });
  const soA = await A.app(`/api/impacto/soportes/${so1.data.id}/archivo?nombre=f.png`, { method: 'POST', body: PNG, headers: raw });
  const mv = (await A.app('/api/cajas/movimientos?f_caja=menor')).data.rows.find((x) => x.id === so1.data.movimiento_id);
  check('Impacto: el gasto del club queda en Finanzas (caja elegida, nombre del proyecto y comprobante)', mv && mv.tipo === 'egreso' && mv.monto === 40000 && mv.concepto.includes('Navidad en Jardín de Amor') && mv.proyecto_id === pj2.data.id && mv.comprobante && soA.status === 200, JSON.stringify(mv));
  const apRow = () => A.app(`/api/impacto/proyectos/${pj2.data.id}/detalle`).then((x) => x.data.aportes.find((a) => a.id === apC.data.id));
  check('Impacto: lo gastado del club sale de sus soportes', (await apRow()).recibido === 40000);
  await A.app(`/api/cajas/movimientos/${mv.id}`, { method: 'PATCH', body: { monto: 45000 } });
  check('Impacto: si Finanzas corrige el valor, el proyecto lo refleja', (await apRow()).recibido === 45000);
  await A.app(`/api/impacto/soportes/${so1.data.id}`, { method: 'DELETE' });
  check('Impacto: borrar el soporte borra el egreso de Finanzas', !(await A.app('/api/cajas/movimientos?f_caja=menor')).data.rows.some((x) => x.id === mv.id) && (await apRow()).recibido === 0);
  const apB = await A.app('/api/impacto/aportes', { method: 'POST', body: { proyecto_id: pj2.data.id, origen: 'alianza', alianza_id: alc.data.id, monto: 50000 } });
  const so2 = await A.app(`/api/impacto/aportes/${apB.data.id}/soportes`, { method: 'POST', body: { fecha: '2026-11-21', monto: 20000, forma: 'cuenta_cobro' } });
  check('Impacto: el soporte de una alianza suma lo recibido sin tocar las cajas', so2.status === 201 && !so2.data.movimiento_id && (await A.app(`/api/impacto/proyectos/${pj2.data.id}/detalle`)).data.aportes.find((a) => a.id === apB.data.id).recibido === 20000);
  const so3 = await A.app(`/api/impacto/aportes/${apC.data.id}/soportes`, { method: 'POST', body: { fecha: '2026-11-22', monto: 10000, forma: 'recibo' } });
  await A.app('/api/cajas/movimientos', { method: 'POST', body: { caja: 'mayor', tipo: 'egreso', fecha: '2026-11-22', concepto: 'Transporte directo', categoria: 'Transporte', monto: 5000, proyecto_id: pj2.data.id } });
  const fz = (await A.app(`/api/impacto/proyectos/${pj2.data.id}/detalle`)).data;
  check('Impacto: Finanzas del proyecto = soportes + movimientos directos, sin duplicar', fz.soportes.some((x) => x.id === so3.data.id) && fz.movimientos.some((x) => x.concepto === 'Transporte directo') && !fz.movimientos.some((x) => x.id === so3.data.movimiento_id), JSON.stringify(fz.movimientos));
  const so4 = await A.app(`/api/impacto/aportes/${apC.data.id}/soportes`, { method: 'POST', body: { fecha: '2026-11-23', forma: 'recibo', items: [{ descripcion: 'Pintura', cantidad: 2, valor: 15000 }, { descripcion: 'Brochas', cantidad: 3, valor: 2000 }] } });
  const m4 = () => A.app('/api/cajas/movimientos?f_caja=menor').then((x) => x.data.rows.find((y) => y.id === so4.data.movimiento_id));
  check('Impacto: comprobante con varios ítems suma su total y lo lleva a Finanzas', (await m4())?.monto === 36000, JSON.stringify(await m4()));
  const pe = await A.app(`/api/impacto/soportes/${so4.data.id}`, { method: 'PATCH', body: { fecha: '2026-11-24', forma: 'cuenta_cobro', items: [{ descripcion: 'Pintura', cantidad: 1, valor: 15000 }] } });
  const m4b = await m4();
  check('Impacto: editar el comprobante cambia también el egreso de Finanzas', pe.status === 200 && m4b.monto === 15000 && m4b.fecha === '2026-11-24' && m4b.concepto.includes('Cuenta de cobro'), JSON.stringify(m4b));
  check('Impacto: B no puede editar comprobantes de A', (await B.app(`/api/impacto/soportes/${so4.data.id}`, { method: 'PATCH', body: { monto: 1 } })).status === 404);
  /* Encuestas de la comunidad */
  const pls = (await A.app('/api/impacto/encuestas/plantillas')).data.rows;
  const pc = pls.find((x) => x.tipo === 'conocimiento');
  check('Encuestas: hay plantillas (caracterización y conocimientos con respuestas correctas)', pls.some((x) => x.tipo === 'caracterizacion') && pc?.preguntas.every((q) => q.correcta?.length));
  const en = await A.app('/api/impacto/encuestas', { method: 'POST', body: { titulo: pc.titulo, tipo: 'conocimiento', comunidad_id: com.data.id, preguntas: pc.preguntas } });
  const ben1 = (await A.app(`/api/impacto/beneficiarios?f_comunidad_id=${com.data.id}`)).data.rows[0];
  const correctas = Object.fromEntries(pc.preguntas.map((q) => [q.id, q.correcta[0]]));
  const re1 = await A.app(`/api/impacto/encuestas/${en.data.id}/respuestas`, { method: 'POST', body: { beneficiario_id: ben1.id, respuestas: correctas } });
  check('Encuestas: respuesta con puntaje (todo correcto)', re1.status === 201 && re1.data.puntaje === re1.data.max && re1.data.max === pc.preguntas.length, JSON.stringify(re1.data));
  const malas = Object.fromEntries(pc.preguntas.map((q) => [q.id, q.tema === 'Economía' ? q.correcta[0] : (q.correcta[0] + 1) % q.opciones.length]));
  await A.app(`/api/impacto/encuestas/${en.data.id}/respuestas`, { method: 'POST', body: { beneficiario_id: ben1.id, respuestas: malas } });
  const rese = (await A.app(`/api/impacto/encuestas/${en.data.id}/resultados`)).data;
  const eco = rese.temas.find((t) => t.tema === 'Economía'), emo = rese.temas.find((t) => t.tema === 'Salud emocional');
  check('Encuestas: resultados por tema y por pregunta', rese.total === 2 && eco.pct === 100 && emo.pct === 50 && rese.preguntas[0].conteo.reduce((t, n) => t + n, 0) === 2 && rese.respuestas[0].beneficiario, JSON.stringify(rese.temas));
  check('Encuestas: no se borra una encuesta con respuestas', (await A.app(`/api/impacto/encuestas/${en.data.id}`, { method: 'DELETE' })).status === 409);
  check('Encuestas: preguntas inválidas se rechazan', (await A.app('/api/impacto/encuestas', { method: 'POST', body: { titulo: 'Mala', preguntas: [{ texto: 'x', tipo: 'unica', opciones: ['solo una'] }] } })).status === 400);
  check('Encuestas: B no ve los resultados de A', (await B.app(`/api/impacto/encuestas/${en.data.id}/resultados`)).status === 404);
  const guion = JSON.stringify({ titulo: 'Caracterización IA', objetivo: 'Conocer familias', tipo: 'caracterizacion', preguntas: [{ tema: 'Hogar', texto: '¿Cuántos viven?', tipo: 'numero' }, { tema: 'Hogar', texto: 'Vivienda', tipo: 'unica', opciones: ['Propia', 'Arriendo'] }] });
  const gen = await A.app('/api/impacto/encuestas/generar', { method: 'POST', body: { pedido: `familias [[GUION]]${guion}[[/GUION]]`, comunidad_id: com.data.id } });
  check('Encuestas: crear con IA devuelve un borrador limpio', gen.status === 200 && gen.data.preguntas.length === 2 && gen.data.titulo === 'Caracterización IA', JSON.stringify(gen.data).slice(0, 300));
  check('Impacto: B no ve soportes de A', (await B.app(`/api/impacto/soportes/${so2.data.id}/archivo`)).status === 404);
  const card2 = (await A.app('/api/impacto/tarjetas')).data.rows.find((x) => x.id === pj2.data.id);
  check('Impacto: la tarjeta trae responsable y comunidades', Array.isArray(card2.comunidades) && card2.comunidades.includes('Fundación Jardín de Amor') && 'lider' in card2);

  /* Certificados: junta del año y reconocimientos */
  const cj = await A.app('/api/socios/certificados/junta', { method: 'POST', body: {} });
  const cj2 = await A.app('/api/socios/certificados/junta', { method: 'POST', body: {} });
  const cr = await A.app('/api/socios/certificados', { method: 'POST', body: { tipo: 'reconocimiento', socio_id: ana.data.id, titulo: 'Socio del año', texto: 'por su liderazgo' } });
  const tp = await A.app('/api/socios/certificados/plantillas', { method: 'POST', body: { nombre: 'Servicio al club', titulo: 'Reconocimiento al servicio', texto: 'Reconocemos a {socio} por servir en {club}. <script>alert(1)</script>' } });
  const tp2 = await A.app('/api/socios/certificados/plantillas', { method: 'POST', body: { nombre: 'Compañerismo', titulo: 'Compañerismo', texto: 'Por su compañerismo.' } });
  const ct = await A.app('/api/socios/certificados', { method: 'POST', body: { tipo: 'plantilla', plantilla_id: tp.data.id, socio_id: ana.data.id } });
  const customCert = await A.app(`/api/socios/certificados/${ct.data.id}`);
  check('Certificados: plantillas nuevas se guardan por separado y su texto se escapa al expedir',
    tp.status === 201 && tp2.status === 201 && (await A.app('/api/socios/certificados/plantillas')).data.rows.length === 2
      && customCert.status === 200 && customCert.data.text.includes('Ana Socia') && customCert.data.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;')
      && (await A.app(`/api/socios/certificados/plantillas/${tp.data.id}`, { method: 'DELETE' })).status === 409
      && (await B.app('/api/socios/certificados/plantillas')).data.rows.length === 0
      && (await anaU.app('/api/socios/certificados/plantillas')).status === 403);
  const certs = (await A.app('/api/socios/certificados')).data.rows;
  const verJ = await A.app(`/api/socios/certificados/${certs.find((k) => k.tipo === 'junta')?.id}`), verR = await A.app(`/api/socios/certificados/${cr.data.id}`);
  check('Certificados: junta del año (una vez) y reconocimiento con su título', cj.data.creados >= 2 && cj2.data.creados === 0 && cr.status === 201 && verJ.data.text?.includes('Certificado de servicio') && verR.data.text?.includes('Socio del año') && verR.data.text.includes('por su liderazgo'), JSON.stringify(cj.data));
  await A.app('/api/socios/club', { method: 'PUT', body: { numero: '215847', fundado: '2017-07-20', patrocinador: 'Club Rotario Prueba' } });
  const cclub = await A.app('/api/socios/club/certificado');
  check('Certificados: el del club (organización) lleva número, fundación y patrocinador', cclub.status === 200 && cclub.data.text.includes('Club No. 215847') && cclub.data.text.includes('Club Rotario Prueba') && cclub.data.text.includes('Certificado de organización'));
  check('Certificados: B no ve los de A y un socio no ve los de otro', (await B.app(`/api/socios/certificados/${cr.data.id}`)).status === 404 && (await anaU.app('/api/socios/certificados')).status === 403);
  const userDoc = await newMember(A.id, 'staff'), userDocInfo = (await userDoc.app('/api/me')).data.user;
  const memberDoc = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Socio con documentos', email: userDocInfo.email } });
  await userDoc.app('/api/lotuyo');
  const reqCarta = await userDoc.app('/api/lotuyo/documentos', { method: 'POST', body: { tipo: 'recomendacion', texto: 'Recomendación para ingresar al club.' } });
  const cartaArchivo = await userDoc.app(`/api/lotuyo/documentos/recibida?titulo=${encodeURIComponent('Carta del club vecino')}&fecha=${hoy}&nombre=carta.png`, { method: 'POST', body: PNGF, headers: raw });
  const misDocs = (await userDoc.app('/api/lotuyo')).data.documentos;
  check('Documentos del socio: solicita cartas y guarda archivos privados de otro club',
    reqCarta.status === 201 && cartaArchivo.status === 201 && misDocs.some((x) => x.id === reqCarta.data.id && x.estado === 'solicitado')
      && misDocs.some((x) => x.id === cartaArchivo.data.id && x.estado === 'recibido' && !('archivo_key' in x))
      && (await userDoc.app(`/api/lotuyo/documentos/${cartaArchivo.data.id}/archivo`)).status === 200);
  check('Documentos del socio: solo la persona y la junta ven sus cartas',
    (await A.app(`/api/socios/documentos/${reqCarta.data.id}`)).status === 409
      && (await anaU.app(`/api/socios/documentos/${cartaArchivo.data.id}/archivo`)).status === 404
      && (await B.app(`/api/socios/documentos/${cartaArchivo.data.id}/archivo`)).status === 404);
  const emitida = await A.app(`/api/socios/documentos/${reqCarta.data.id}`, { method: 'PATCH', body: { estado: 'emitido', titulo: 'Recomendación para ingresar al club', texto: 'Recomendamos a {socio} para ingresar a {club}.', fecha: hoy } });
  const docHtml = await userDoc.app(`/api/socios/documentos/${reqCarta.data.id}`);
  check('Documentos del socio: la junta revisa, expide y archiva la carta en su ficha',
    emitida.status === 200 && docHtml.status === 200 && docHtml.data.text.includes('Socio con documentos') && docHtml.data.text.includes('Volver a la app')
      && (await userDoc.app('/api/lotuyo')).data.documentos.some((x) => x.id === reqCarta.data.id && x.estado === 'emitido')
      && (await A.app('/api/socios/socios/' + memberDoc.data.id + '/ficha')).data.documentos.some((x) => x.id === reqCarta.data.id));

  /* Reuniones: listas del año, invitados externos (y enlace público), acta por el orden del día */
  const rr = (await A.app('/api/reuniones/reuniones', { method: 'POST', body: { titulo: 'Reunión ordinaria', fecha: hoy, hora_ini: '19:00' } })).data;
  const anioRot = +hoy.slice(5, 7) >= 7 ? +hoy.slice(0, 4) : +hoy.slice(0, 4) - 1;
  const la = (await A.app(`/api/reuniones/anio?anio=${anioRot}&tipo=reunion`)).data;
  check('Reuniones: lista del año rotario (julio a junio) sin exponer el enlace', la.rows.some((x) => x.id === rr.id) && !('token' in la.rows[0]));
  await A.app(`/api/reuniones/reuniones/${rr.id}/invitados`, { method: 'POST', body: { nombre: 'Rotario Visitante', procedencia: 'Club Rotario Prueba', tipo: 'rotario' } });
  const enl = (await A.app(`/api/reuniones/reuniones/${rr.id}/enlace`, { method: 'POST', body: {} })).data;
  const tok = enl.url.split('/r/')[1];
  const pag = await fetch(enl.url.replace(/^https?:\/\/[^/]+/, 'http://localhost:8799'));
  const pub = await fetch(`http://localhost:8799/api/publico/r/${tok}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': '1' }, body: JSON.stringify({ nombre: 'Invitada Externa', tipo: 'invitado', autoriza: true }) });
  const sinAut = await fetch(`http://localhost:8799/api/publico/r/${tok}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': '1' }, body: JSON.stringify({ nombre: 'X' }) });
  const invs = (await A.app(`/api/reuniones/reuniones/${rr.id}/invitados`)).data.rows;
  check('Reuniones: invitados externos por la junta y por el enlace (con autorización de datos)', pag.status === 200 && pub.status === 201 && sinAut.status === 400 && invs.length === 2 && invs.some((x) => x.via === 'enlace'), `${pag.status} ${pub.status} ${sinAut.status}`);
  check('Reuniones: B no ve los invitados de A', (await B.app(`/api/reuniones/reuniones/${rr.id}/invitados`)).status === 404);
  const ad = (await A.app(`/api/reuniones/reuniones/${rr.id}/acta-datos`)).data;
  ad.acta.items[0].notas = 'Se abrió a las 7:05 p. m.';
  const ga = await A.app(`/api/reuniones/reuniones/${rr.id}/acta-datos`, { method: 'PUT', body: { ...ad.acta, estado: 'aprobada' } });
  const ah = await A.app(`/api/reuniones/reuniones/${rr.id}/acta`);
  check('Reuniones: acta con el orden del día sugerido (8 puntos), guardada e imprimible', ad.acta.items.length === 8 && ad.acta.items[0].titulo === 'Toque de campana' && ga.status === 200 && ah.data.text.includes('Se abrió a las 7:05') && ah.data.text.includes('Invitada Externa') && ah.data.text.includes('APROBADA'));

  const ad2 = (await A.app(`/api/reuniones/reuniones/${rr.id}/acta-datos`)).data.acta;
  ad2.items[0].responsable_id = pres.data.id; ad2.items[0].minutos = 5; ad2.items[0].hecho = true;
  await A.app(`/api/reuniones/reuniones/${rr.id}/acta-datos`, { method: 'PUT', body: { ...ad2, inicio: '19:05', fin: '20:40', recaudo: 35000, acta_anterior: true } });
  const ad3 = (await A.app(`/api/reuniones/reuniones/${rr.id}/acta-datos`)).data.acta, ah2 = await A.app(`/api/reuniones/reuniones/${rr.id}/acta`);
  check('Reuniones: conducción guarda responsable, minutos, hora de inicio y fin, cajita y acta anterior', ad3.items[0].responsable_id === pres.data.id && ad3.items[0].minutos === 5 && ad3.inicio === '19:05' && ad3.recaudo === 35000 && ah2.data.text.includes('Camila Presidenta') && ah2.data.text.includes('Inicio 19:05'));
  const cj0 = (await A.app('/api/cajas/cajita')).data, filaC = cj0.rows.find((x) => x.id === rr.id);
  const ing = await A.app(`/api/cajas/cajita/${rr.id}/ingresar`, { method: 'POST', body: {} }), ing2 = await A.app(`/api/cajas/cajita/${rr.id}/ingresar`, { method: 'POST', body: {} });
  const cj1 = (await A.app('/api/cajas/cajita')).data;
  check('Finanzas: cajita de macería por reunión y pasa a la Caja menor una sola vez', filaC?.recaudo === 35000 && ing.status === 201 && ing2.status === 409 && cj1.rows.find((x) => x.id === rr.id)?.movimiento_id && cj1.pendiente === cj0.pendiente - 35000, JSON.stringify(filaC));
  check('Finanzas: el personal no ve la cajita', (await anaU.app('/api/cajas/cajita')).status === 403);
  const ev3 = (await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'obra', titulo: 'Jornada', fecha: hoy } })).data;
  check('Reuniones: una obra arranca con su propia agenda (no el orden del día de reunión)', (await A.app(`/api/reuniones/reuniones/${ev3.id}/acta-datos`)).data.acta.items[0].titulo === 'Llegada y registro');

  /* Obras ancladas a proyectos de Impacto */
  const pob = (await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Obra de prueba', financiacion: 'caja_mayor' } })).data;
  const ob1 = await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'obra', titulo: 'Jornada de pintura', fecha: hoy, proyecto_id: pob.id } });
  const detO = (await A.app(`/api/impacto/proyectos/${pob.id}/detalle`)).data, listO = (await A.app(`/api/reuniones/anio?anio=${anioRot}&tipo=obra`)).data.rows;
  check('Reuniones: obra anclada a un proyecto (sale en las actividades del proyecto y en la lista de obras)', ob1.status === 201 && detO.actividades?.some((x) => x.id === ob1.data.id) && listO.find((x) => x.id === ob1.data.id)?.proyecto === 'Obra de prueba', JSON.stringify(detO.actividades));

  /* Juegos: salas con código, turnos del servidor y aislamiento entre clubes */
  const meA = (await A.app('/api/me')).data;
  await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Dueño Jugador', email: meA.user.email } });
  const cat = (await A.app('/api/juegos/catalogo')).data.rows;
  const sj = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'tictactoe' } })).data;
  const un = await staff.app('/api/juegos/unirse', { method: 'POST', body: { codigo: sj.sala.codigo } });
  check('Juegos: 9 juegos; sala con código; se une otro socio', cat.length === 9 && sj.sala.codigo.length === 4 && un.status === 200 && un.data.rol === 'jugador', `${un.status}`);
  check('Juegos: solo quien creó la sala la empieza', (await staff.app(`/api/juegos/salas/${sj.sala.id}/iniciar`, { method: 'POST', body: {} })).status === 403);
  const ini = (await A.app(`/api/juegos/salas/${sj.sala.id}/iniciar`, { method: 'POST', body: {} })).data;
  const turno = ini.juego.turno, yoA = ini.yo, otroCli = turno === yoA ? staff : A, mioCli = turno === yoA ? A : staff;
  const fueraTurno = await otroCli.app(`/api/juegos/salas/${sj.sala.id}/accion`, { method: 'POST', body: { tipo: 'marcar', datos: { c: 0 } } });
  // En vivo: quien espera tiene un WebSocket con la sala y le llega el aviso apenas el otro juega; otro club no se conecta
  const abrirWs = (cli) => new Promise((ok) => { const w = new WebSocket(`ws://localhost:8799/api/juegos/salas/${sj.sala.id}/vivo`, { headers: { cookie: cli.app.cookie() } });
    const msgs = []; w.onmessage = (e) => msgs.push(String(e.data)); w.onopen = () => ok({ w, msgs, abierto: true }); w.onerror = () => ok({ w, msgs, abierto: false }); });
  const wsOtro = await abrirWs(otroCli), wsB = await abrirWs(B);
  const bien = await mioCli.app(`/api/juegos/salas/${sj.sala.id}/accion`, { method: 'POST', body: { tipo: 'marcar', datos: { c: 4 } } });
  for (let i = 0; i < 30 && !wsOtro.msgs.length; i++) await new Promise((r) => setTimeout(r, 100));
  check('Juegos en vivo: al jugar, al otro celular le llega el aviso por WebSocket; otro club no se conecta', wsOtro.abierto && wsOtro.msgs.some((m) => JSON.parse(m).v === bien.data.v) && !wsB.abierto, `${wsOtro.abierto} ${wsOtro.msgs} ${wsB.abierto}`);
  try { wsOtro.w.close(); wsB.w.close(); } catch (_) {}
  const sinCambio = (await A.app(`/api/juegos/salas/${sj.sala.id}?v=${bien.data.v}`)).data;
  check('Juegos: el servidor manda en los turnos y solo envía cambios', ini.sala.estado === 'jugando' && fueraTurno.status === 400 && bien.data.juego.tablero[4] && !sinCambio.jugadores, `${fueraTurno.status}`);
  const sd = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'domino' } })).data;
  await staff.app('/api/juegos/unirse', { method: 'POST', body: { codigo: sd.sala.codigo } });
  const dA = (await A.app(`/api/juegos/salas/${sd.sala.id}/iniciar`, { method: 'POST', body: {} })).data, dS = (await staff.app(`/api/juegos/salas/${sd.sala.id}`)).data;
  check('Juegos: cada quien ve solo sus fichas', dA.juego.mi_mano.length === 7 && dS.juego.mi_mano.length === 7 && JSON.stringify(dA.juego.mi_mano) !== JSON.stringify(dS.juego.mi_mano) && !('manos' in dA.juego));
  await A.app(`/api/juegos/salas/${sd.sala.id}/cerrar`, { method: 'POST', body: {} });
  check('Juegos: B no ve las salas de A', (await B.app(`/api/juegos/salas/${sj.sala.id}`)).status === 404 && (await B.app('/api/juegos/salas')).data.abiertas.length === 0);

  /* Distrito: ve los clubes de su código (solo lectura) y les pone la cuota distrital → Finanzas · Proyectado del club */
  const D = await newBusiness('Distrito 4271', { login: true });
  sql(`INSERT OR REPLACE INTO ro_club_config (business_id, distrito, es_distrito) VALUES ('${D.id}', '4271', 1), ('${B.id}', '9999', 0)`);
  check('Distrito: un club no entra al tablero del distrito (403)', (await A.app('/api/distrito/tablero')).status === 403);
  const tab = (await D.app('/api/distrito/tablero')).data;
  check('Distrito: ve los clubes de su código y no los de otro distrito', tab.clubes.some((k) => k.id === A.id) && !tab.clubes.some((k) => k.id === B.id || k.id === D.id) && tab.meses.length === 12, JSON.stringify(tab.clubes?.map((k) => k.nombre)));
  check('Distrito: detalle del club en solo lectura; el de otro distrito no (404)', (await D.app(`/api/distrito/clubes/${A.id}`)).data.socios?.length >= 3 && (await D.app(`/api/distrito/clubes/${B.id}`)).status === 404);
  const vence = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  const vs = 10000 + Math.floor(Math.random() * 900) + 1;   // valor único: la base local guarda cuotas de corridas anteriores
  const qd = await D.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'Cuota distrital prueba', valor_socio: vs, vence } });
  const od = await D.app('/api/distrito/orden', { method: 'PUT', body: { items: [{ titulo: 'Apertura' }, { titulo: 'Informe' }, { titulo: 'Cierre' }] } });
  check('Distrito: edita el orden del día y los clubes lo usan; un club no lo puede cambiar', od.status === 200 && (await A.app('/api/reuniones/orden')).data.items.length === 3 && (await A.app('/api/distrito/orden', { method: 'PUT', body: { items: [] } })).status === 403);
  await D.app('/api/distrito/orden', { method: 'PUT', body: { items: [] } });
  check('Distrito: un club no puede crear cuotas distritales', (await A.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'x', valor_socio: 1, vence } })).status === 403);
  let pj = (await A.app('/api/cajas/proyectado')).data, ob = pj.rubros.find((r) => r.categoria === 'Obligaciones RI y Distrito')?.cuotas_distritales.find((o) => o.id === qd.data.id);
  check('Finanzas: la cuota distrital llega al club como obligación proyectada', qd.status === 201 && ob && ob.total === ob.socios * vs && ob.socios > 0 && pj.meses.length === 12 && pj.meses.some((m) => m.oblig_proy >= ob.total) && pj.por_pagar >= ob.total && pj.falta === Math.max(0, pj.por_pagar - pj.saldo), JSON.stringify(ob));
  check('Finanzas: un club de otro distrito no la ve ni la paga', !(await B.app('/api/cajas/proyectado')).data.rubros.find((r) => r.categoria === 'Obligaciones RI y Distrito').valor_distrito && (await B.app(`/api/cajas/distrital/${qd.data.id}/pagar`, { method: 'POST', body: { monto: 1000 } })).status === 404);
  const pg = await A.app('/api/cajas/rubros/pagar', { method: 'POST', body: { categoria: 'Obligaciones RI y Distrito', monto: ob.total } });
  const cq = (await D.app('/api/distrito/cuotas')).data.rows.find((q) => q.id === qd.data.id)?.clubes.find((x) => x.club_id === A.id);
  check('Finanzas: el club la paga (egreso de la caja menor) y el distrito lo ve', pg.status === 201 && cq?.estado === 'pagada' && (await A.app('/api/cajas/proyectado')).data.rubros.find((r) => r.categoria === 'Obligaciones RI y Distrito').cuotas_distritales.find((o) => o.id === qd.data.id)?.estado === 'pagada', JSON.stringify([cq, pg.status, pg.data, ob]));
  check('Distrito: no se borra una cuota que ya pagaron (409)', (await D.app(`/api/distrito/cuotas/${qd.data.id}`, { method: 'DELETE' })).status === 409);
  const rz = (await A.app('/api/cajas/resumen')).data;
  check('Finanzas: los 12 meses del año rotario por caja', rz.cajas[0].meses.length === 12 && rz.cajas[0].meses[0].mes.endsWith('-07'));

  /* Distrito: cuota de representación, programa, solicitudes de clubes, bonos, metas y quitar un club */
  const vr = 50000 + Math.floor(Math.random() * 900) + 1;
  const qr = await D.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'Representación prueba', tipo: 'por_club', valor_socio: vr, vence } });
  const obr = (await A.app('/api/cajas/proyectado')).data.rubros.find((r) => r.categoria === 'Obligaciones RI y Distrito')?.cuotas_distritales.find((o) => o.id === qr.data.id);
  check('Distrito: la cuota de representación es un valor fijo por club', qr.status === 201 && obr?.total === vr, JSON.stringify(obr));
  const dc = await A.app('/api/socios/club', { method: 'PUT', body: { numero: '12237', pais: 'Colombia', distrito: '4271', zona: '25', programa: 'rotary' } });
  check('Datos del club: ID de Rotary, zona y programa; si pasa a Rotary sale del Distrito Rotaract', dc.status === 200 && dc.data.numero === '12237' && dc.data.zona === '25' && dc.data.programa === 'rotary'
    && !(await D.app('/api/distrito/tablero')).data.clubes.some((k) => k.id === A.id));
  check('Datos del club: programa inventado se rechaza (400)', (await A.app('/api/socios/club', { method: 'PUT', body: { programa: 'otro' } })).status === 400);
  await A.app('/api/socios/club', { method: 'PUT', body: { programa: 'rotaract' } });
  const tab2 = (await D.app('/api/distrito/tablero')).data, ka = tab2.clubes.find((k) => k.id === A.id);
  check('Distrito: avance del club (semáforo) y lo que le falta', ka?.programa === 'rotaract' && ka.avance >= 0 && ka.avance <= 100 && Array.isArray(ka.falta), JSON.stringify(ka));
  { const det = (await D.app(`/api/distrito/clubes/${A.id}`)).data, carA = (await A.app('/api/cuotas/cartera')).data.rows, oblA = det.obligaciones.filter((o) => o.anio === tab2.anio);
    check('Distrito: el tablero (todos los clubes en pocas consultas) da las mismas cifras que el club por separado', ka.caja_menor === det.saldos.menor && ka.caja_mayor === det.saldos.mayor
      && ka.cuotas_socios === carA.length && ka.cuotas_al_dia === carA.filter((x) => x.estado !== 'debe').length
      && ka.distrital_total === oblA.reduce((t, o) => t + o.total, 0) && ka.distrital_pagado === oblA.reduce((t, o) => t + Math.min(o.pagado, o.total), 0), JSON.stringify([ka, det.saldos, carA.length, oblA.map((o) => [o.total, o.pagado])])); }
    const sm = (await D.app('/api/distrito/semanas')).data, sm2 = (await D.app('/api/distrito/semanas')).data, fA = sm.clubes?.find((k) => k.id === A.id);
    check('Distrito: foto semanal (lunes) con las mismas cifras del tablero y su evolución; un club no la ve (403)', sm.foto && new Date(`${sm.semana}T12:00:00Z`).getUTCDay() === 1 && fA?.socios === ka.socios && fA.avance === ka.avance
      && sm.totales.clubes === sm.clubes.length && sm.semanas.at(-1)?.semana === sm.semana && sm2.semanas.length === sm.semanas.length && (await A.app('/api/distrito/semanas')).status === 403, JSON.stringify([sm.semana, fA, sm.semanas]).slice(0, 400));
  const so = await D.app('/api/distrito/solicitudes', { method: 'POST', body: { nombre: 'Interact Club Prueba', programa: 'interact', presidente: 'Ana' } });
  check('Distrito: solicita un club nuevo (sale por WhatsApp a Diwilo) y un club no puede', so.status === 201 && so.data.whatsapp.startsWith('https://wa.me/') && (await D.app('/api/distrito/solicitudes')).data.rows.some((x) => x.id === so.data.id)
    && (await A.app('/api/distrito/solicitudes', { method: 'POST', body: { nombre: 'x' } })).status === 403);
  check('Distrito: marca la solicitud como creada', (await D.app(`/api/distrito/solicitudes/${so.data.id}`, { method: 'PATCH', body: { estado: 'creado' } })).status === 200);
  const bo = await D.app('/api/distrito/bonos', { method: 'POST', body: { nombre: 'Rifa prueba', valor: 20000 } });
  const ba = await D.app(`/api/distrito/bonos/${bo.data.id}/clubes/${A.id}`, { method: 'PUT', body: { asignados: 10, vendidos: 4, pagado: 80000 } });
  const bnA = (await A.app('/api/club/bonos')).data.rows.find((x) => x.id === bo.data.id), bnD = (await D.app('/api/distrito/bonos')).data.rows.find((x) => x.id === bo.data.id);
  check('Distrito: bonos asignados por club; el club los ve y debe el saldo', ba.status === 200 && bnA?.saldo === 120000 && bnD?.vendidos === 4 && bnD.total === 200000, JSON.stringify(bnA));
  check('Distrito: no se venden más bonos de los asignados (400); a otro distrito no (404)', (await D.app(`/api/distrito/bonos/${bo.data.id}/clubes/${A.id}`, { method: 'PUT', body: { asignados: 1, vendidos: 2 } })).status === 400
    && (await D.app(`/api/distrito/bonos/${bo.data.id}/clubes/${B.id}`, { method: 'PUT', body: { asignados: 1 } })).status === 404);
  check('Inicio del club: aviso de bonos por pagar', (await A.app('/api/club/resumen')).data.alertas.some((a) => a.texto.startsWith('Bonos del distrito')));
  check('Distrito: no se borra un bono ya vendido (409)', (await D.app(`/api/distrito/bonos/${bo.data.id}`, { method: 'DELETE' })).status === 409);
  // Proyección del año rotario y Pago a My Rotary (el club sube el comprobante, el distrito lo aprueba)
  const pyA = (await D.app('/api/distrito/proyeccion')).data, mesPy = pyA.meses[2];
  const piA = await D.app('/api/distrito/proyeccion', { method: 'POST', body: { anio: pyA.anio, tipo: 'proyecto', concepto: 'Conferencia distrital', monto: 5000000, mes: mesPy } });
  check('Proyección: ítem del distrito en su mes; fuera del año rotario 400; el club no entra (403)', piA.status === 201
    && (await D.app('/api/distrito/proyeccion')).data.items.some((x) => x.id === piA.data.id && x.tipo === 'proyecto')
    && (await D.app('/api/distrito/proyeccion', { method: 'POST', body: { anio: pyA.anio, concepto: 'x', monto: 1, mes: `${pyA.anio}-01` } })).status === 400
    && (await A.app('/api/distrito/proyeccion')).status === 403);
  const myt = await D.app('/api/distrito/myrotary', { method: 'POST', body: { periodo: '2026-2027', modo: 'total', valor_socio: 120, moneda: 'USD' } });
  const mytA = (await A.app('/api/club/myrotary')).data.rows.find((x) => x.id === myt.data.id);
  check('My Rotary: valor total por club (no se multiplica), nombre por año rotario; periodo inválido 400', mytA?.esperado === 120 && mytA?.nombre === 'My Rotary 2026-2027'
    && (await D.app('/api/distrito/myrotary', { method: 'POST', body: { periodo: 'julio' } })).status === 400, JSON.stringify(mytA));
  const myq = await D.app('/api/distrito/myrotary', { method: 'POST', body: { periodo: '2026-2027', valor_socio: 34.5, moneda: 'USD' } });
  const mya = (await A.app('/api/club/myrotary')).data.rows.find((x) => x.id === myq.data.id);
  const myc = await A.app(`/api/club/myrotary/${myq.data.id}/comprobante?nombre=recibo.png&monto=69`, { method: 'POST', body: PNGF, headers: raw });
  const myd = (await D.app('/api/distrito/myrotary')).data.rows.find((x) => x.id === myq.data.id)?.clubes.find((x) => x.club_id === A.id);
  const myok = await D.app(`/api/distrito/myrotary/comprobantes/${myc.data?.id}`, { method: 'PATCH', body: { estado: 'aprobado' } });
  check('My Rotary: el club lo ve, sube comprobante, el distrito lo ve y aprueba; B no ve el archivo; no se borra con comprobantes', !!mya && mya.estado === 'pendiente' && myc.status === 201
    && myd?.estado === 'enviado' && myok.status === 200 && (await A.app('/api/club/myrotary')).data.rows.find((x) => x.id === myq.data.id).estado === 'aprobado'
    && (await A.app(`/api/myrotary/comprobantes/${myc.data.id}/archivo`)).status === 200 && (await B.app(`/api/myrotary/comprobantes/${myc.data.id}/archivo`)).status === 404
    && (await D.app(`/api/distrito/myrotary/${myq.data.id}`, { method: 'DELETE' })).status === 409, JSON.stringify({ a: mya?.estado, c: myc.status, d: myd?.estado, ok: myok.status }));
  // Cobros: descuentos por pronto pago y planes en cuotas, datos de pago, bonos por socio y pagos desde la Caja menor
  const manana = new Date(Date.now() + 864e5).toISOString().slice(0, 10), vd = 30000 + Math.floor(Math.random() * 900) * 100;
  check('Cobros: un QR que no es del distrito se rechaza (400)', (await D.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'x', valor_socio: vd, vence, pago: { qr_key: 'otro/qr.png' } } })).status === 400);
  const qx = await D.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'Cuota con descuento', tipo: 'por_club', valor_socio: vd, vence,
    descuentos: { pronto: [{ hasta: manana, pct: 10 }], planes: [{ cuotas: 3, pct: 5 }, { cuotas: 1, pct: 50 }] }, pago: { llave: '@distrito4271', banco: 'Bancolombia', numero: '123-456' } } });
  const obx = () => A.app('/api/cajas/proyectado').then((r) => r.data.rubros.find((x) => x.categoria === 'Obligaciones RI y Distrito').cuotas_distritales.find((o) => o.id === qx.data.id));
  let ox = await obx();
  check('Cobros: con pronto pago vigente el club ve el precio con descuento, la oferta y los datos de pago', qx.status === 201 && ox?.base === vd && ox.total === Math.round(vd * 0.9 / 100) * 100 && ox.oferta?.pct === 10
    && ox.pago?.llave === '@distrito4271' && ox.planes.length === 1, JSON.stringify(ox));
  check('Cobros: un plan que el distrito no ofrece no (400); otro distrito no (404)', (await A.app(`/api/cajas/distrital/${qx.data.id}/plan`, { method: 'POST', body: { cuotas: 7 } })).status === 400
    && (await B.app(`/api/cajas/distrital/${qx.data.id}/plan`, { method: 'POST', body: { cuotas: 3 } })).status === 404);
  await A.app(`/api/cajas/distrital/${qx.data.id}/plan`, { method: 'POST', body: { cuotas: 3 } });
  ox = await obx();
  const cqx = (await D.app('/api/distrito/cuotas')).data.rows.find((q) => q.id === qx.data.id);
  check('Cobros: el club elige 3 cuotas (fechas mensuales hasta el vencimiento); se cobra el menor valor; el distrito ve el plan', ox.plan?.cuotas === 3 && ox.cuotas_plan?.length === 3 && ox.cuotas_plan[2].fecha === vence
    && ox.total === Math.round(vd * 0.9 / 100) * 100 && cqx.clubes.find((x) => x.club_id === A.id)?.plan?.cuotas === 3 && cqx.pago?.banco === 'Bancolombia', JSON.stringify(ox));
  sql(`UPDATE ro_cuota_distrital SET descuentos = '{"pronto":[{"hasta":"2000-01-01","pct":10}],"planes":[{"cuotas":3,"pct":5}]}' WHERE id = ${qx.data.id}`);
  ox = await obx();
  check('Cobros: pasada la fecha de pronto pago sin pagar, queda el plan (5%) y ya no hay oferta', ox.total === Math.round(vd * 0.95 / 100) * 100 && !ox.oferta && ox.a_pagar > 0, JSON.stringify(ox));
  // Pago distrital real (Rotaract 4271 2026-2027): 3 cuotas en fechas fijas con 10% a tiempo en cada una, 17% pagando todo
  // antes de noviembre si está al día en la 1ª cuota; socios a corte del distrito. Barranquilla Caribe: 16 socios × 204.000.
  const { cobroCuota, limpiarDescuentos } = await import('../../src/lib/cobros.js');
  const dsc = JSON.stringify(limpiarDescuentos({ pronto: [{ hasta: '2026-11-30', pct: 17, primera: true }], planes: [{ cuotas: 3, pct: 10, fechas: ['2026-09-30', '2027-01-31', '2027-04-30'] }] }));
  const qPD = { vence: '2027-04-30', descuentos: dsc }, B16 = 16 * 204000;
  const c0 = cobroCuota(qPD, B16, [], null, '2026-08-01');
  check('Pago distrital: sin pagar aún, el plan de 3 cuotas aplica solo (979.200 c/u) y la oferta del 17% es 2.709.120',
    c0.plan?.cuotas === 3 && c0.cuotas_plan.map((c) => c.monto).join() === '979200,979200,979200' && c0.oferta?.monto === 2709120 && c0.total === 2709120, JSON.stringify(c0));
  const c1 = cobroCuota(qPD, B16, [{ fecha: '2026-09-20', monto: 979200 }], null, '2026-10-15');
  check('Pago distrital: al día en septiembre, sigue la oferta del 17% (falta 1.729.920 para noviembre)', c1.oferta?.monto === 2709120 && c1.saldo === 2709120 - 979200, JSON.stringify(c1));
  const c2 = cobroCuota(qPD, B16, [], null, '2026-10-15');
  check('Pago distrital: sin la 1ª cuota a tiempo se pierden el plan y el 17%: total sin descuento hasta el 30 de abril', !c2.oferta && !c2.cuotas_plan && c2.plan_perdido?.fecha === '2026-09-30' && c2.total === B16 && c2.a_pagar === B16 && c2.estado === 'pendiente', JSON.stringify(c2));
  const c3 = cobroCuota(qPD, B16, [{ fecha: '2026-09-30', monto: 979200 }, { fecha: '2027-01-31', monto: 979200 }, { fecha: '2027-04-30', monto: 979200 }], null, '2027-05-01');
  check('Pago distrital: las 3 cuotas a tiempo = 2.937.600 y queda pagada', c3.total === 2937600 && c3.estado === 'pagada', JSON.stringify(c3));
  const qc = await D.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'Con corte', tipo: 'por_socio', valor_socio: 204000, vence, socios_corte: { fecha: '2025-06-23', clubes: { [A.id]: 16 } } } });
  const ocA = (await A.app('/api/cajas/proyectado')).data.rubros.find((x) => x.categoria === 'Obligaciones RI y Distrito').cuotas_distritales.find((o) => o.id === qc.data.id);
  const ocD = (await D.app('/api/distrito/cuotas')).data.rows.find((q) => q.id === qc.data.id)?.clubes.find((x) => x.club_id === A.id);
  check('Pago distrital: con socios a corte el club paga por esos socios (no por los de hoy) y el distrito lo ve igual', qc.status === 201 && ocA?.socios === 16 && ocA.base === B16 && ocA.corte && ocD?.base === B16 && ocD.corte, JSON.stringify(ocA));
  sql(`DELETE FROM ro_cuota_distrital WHERE id = ${qc.data.id}`);
  const bs = await D.app('/api/distrito/bonos', { method: 'POST', body: { nombre: 'Bono por socio', valor: 5000, reparto: 'por_socio', cantidad: 6, pago: { llave: '@bonos4271' } } });
  const bsA = (await A.app('/api/club/bonos')).data.rows.find((x) => x.id === bs.data.id);
  check('Bonos: 6 por socio × valor = total del club, con su propia llave', bs.status === 201 && bsA?.asignados === 6 * bsA.socios && bsA.total === bsA.asignados * 5000 && bsA.pago?.llave === '@bonos4271', JSON.stringify(bsA));
  check('Bonos: por socio sin cantidad no (400)', (await D.app('/api/distrito/bonos', { method: 'POST', body: { nombre: 'x', valor: 1000, reparto: 'por_socio' } })).status === 400);
  const pb = await A.app(`/api/cajas/bonos/${bs.data.id}/pagar`, { method: 'POST', body: { monto: 5000 } });
  const rb = (await A.app('/api/cajas/proyectado')).data.rubros.find((x) => x.categoria === 'Bonos distritales');
  const bsD = (await D.app('/api/distrito/bonos')).data.rows.find((x) => x.id === bs.data.id)?.clubes.find((x) => x.club_id === A.id);
  check('Bonos: el club los paga desde la Caja menor; salen en sus obligaciones y el distrito lo ve', pb.status === 201 && rb?.bonos.some((x) => x.id === bs.data.id && x.pagado === 5000) && rb.valor_distrito >= bsA.total && bsD?.pagado_caja === 5000, JSON.stringify(rb));
  const sA = (await A.app('/api/socios/socios')).data.rows?.[0];
  const v1 = await A.app(`/api/cajas/bonos/${bs.data.id}/ventas`, { method: 'POST', body: { socio_id: sA?.id, comprador: 'Ana Compradora', cantidad: 2 } });
  const vl = await A.app(`/api/cajas/bonos/${bs.data.id}/ventas`);
  check('Bonos: el club registra a quién vendió y qué socio (cuenta en vendidos)', v1.status === 201 && vl.data.con_comprador === 2 && vl.data.rows[0].comprador === 'Ana Compradora' && vl.data.bono.vendidos >= 2, JSON.stringify(vl.data).slice(0, 300));
  check('Bonos: no más ventas que bonos asignados (400); otro club no las ve (404)', (await A.app(`/api/cajas/bonos/${bs.data.id}/ventas`, { method: 'POST', body: { comprador: 'X', cantidad: bsA.asignados } })).status === 400
    && (await B.app(`/api/cajas/bonos/${bs.data.id}/ventas`)).status === 404);
  check('Bonos: borrar una venta', (await A.app(`/api/cajas/bonos/ventas/${v1.data.id}`, { method: 'DELETE' })).status === 200 && (await A.app(`/api/cajas/bonos/${bs.data.id}/ventas`)).data.con_comprador === 0);
  check('Bonos: otro distrito no lo paga (404)', (await B.app(`/api/cajas/bonos/${bs.data.id}/pagar`, { method: 'POST', body: { monto: 5000 } })).status === 404);
  // Equipo distrital y certificados del distrito; le salen a la persona en «Lo tuyo» (por su correo)
  const mailA = (await A.app('/api/me')).data.user.email, prs = (await D.app('/api/distrito/personas')).data.rows;
  check('Equipo distrital: el distrito ve los socios de sus clubes para elegir; un club no arma el equipo (403)', prs.some((p) => p.club.startsWith('RTC ')) && !prs.some((p) => p.club.includes('Otro distrito'))
    && (await A.app('/api/distrito/equipo', { method: 'POST', body: { cargo: 'x', nombre: 'x' } })).status === 403);
  const eqm = await D.app('/api/distrito/equipo', { method: 'POST', body: { cargo: 'Secretaría distrital', nombre: `Persona Distrito ${vs}`, club: 'RTC Club A', correo: mailA } });
  const eqs = await D.app('/api/distrito/equipo', { method: 'POST', body: { cargo: 'Representante Distrital (RDR)', socio_id: prs[0].id } });
  const eql = (await D.app('/api/distrito/equipo')).data;
  check('Equipo distrital: con cargos del año; el socio elegido trae su club', eqm.status === 201 && eqs.status === 201 && eql.rows.find((m) => m.id === eqs.data.id)?.club === prs[0].club && eql.cargos.length > 5);
  const kc = await D.app('/api/distrito/certificados', { method: 'POST', body: { miembro_id: eqm.data.id, tipo: 'servicio' } });
  check('Equipo distrital: certificado de servicio (uno por persona y año)', kc.status === 201 && (await D.app('/api/distrito/certificados', { method: 'POST', body: { miembro_id: eqm.data.id, tipo: 'servicio' } })).status === 409);
  const misA = (await A.app('/api/lotuyo/mis-certificados')).data.rows;
  const verKA = await A.app(`/api/lotuyo/mis-certificados/distrito/${kc.data.id}`);
  check('Lo tuyo: muestra el certificado distrital de la persona y lo abre; otro no lo ve (404)', misA.some((k) => k.origen === 'distrito' && k.id === kc.data.id && k.cargo === 'Secretaría distrital') && verKA.status === 200 && (await B.app(`/api/lotuyo/mis-certificados/distrito/${kc.data.id}`)).status === 404, JSON.stringify(misA.slice(0, 3)));
  const rec = await D.app('/api/distrito/certificados', { method: 'POST', body: { tipo: 'reconocimiento', titulo: 'Mejor proyecto', socio_id: prs[0].id } });
  check('Equipo distrital: reconocimiento a un socio de un club; servicio sin estar en el equipo no (400)', rec.status === 201 && (await D.app('/api/distrito/certificados', { method: 'POST', body: { tipo: 'servicio', nombre: 'x' } })).status === 400);
  const mt = await D.app('/api/distrito/metas', { method: 'PUT', body: { anio: tab2.anio, metas: { socios: 500, clubes: 40, horas: '' } } });
  const mg = (await D.app(`/api/distrito/metas?anio=${tab2.anio}`)).data.metas;
  check('Distrito: metas del año rotario', mt.status === 200 && mg.socios === 500 && mg.clubes === 40 && !('horas' in mg), JSON.stringify(mg));
  // Tres distritos por código, uno por programa: el Distrito Rotary 4271 no ve los clubes Rotaract ni les cobra
  const DR = await newBusiness('Distrito Rotary 4271', { login: true });
  sql(`INSERT OR REPLACE INTO ro_club_config (business_id, distrito, es_distrito, programa) VALUES ('${DR.id}', '4271', 1, 'rotary')`);
  const R1 = await newBusiness('Club Rotario Prueba', { login: true });
  sql(`INSERT OR REPLACE INTO ro_club_config (business_id, distrito, programa) VALUES ('${R1.id}', '4271', 'rotary')`);
  const tR = (await DR.app('/api/distrito/tablero')).data, tA = (await D.app('/api/distrito/tablero')).data;
  check('Distrito por programa: el Rotary ve sus clubes rotarios y no los Rotaract; el Rotaract no ve los rotarios', tR.clubes.some((k) => k.id === R1.id) && !tR.clubes.some((k) => k.id === A.id) && tA.clubes.some((k) => k.id === A.id) && !tA.clubes.some((k) => k.id === R1.id), JSON.stringify(tR.clubes?.map((k) => k.nombre)));
  const qR = await DR.app('/api/distrito/cuotas', { method: 'POST', body: { nombre: 'Cuota Rotary prueba', tipo: 'por_club', valor_socio: 77000, vence } });
  const oblA = (await A.app('/api/cajas/proyectado')).data.rubros.find((r) => r.categoria === 'Obligaciones RI y Distrito')?.cuotas_distritales || [];
  check('Distrito por programa: la cuota del Distrito Rotary no le llega a un club Rotaract ni el Rotaract la ve', qR.status === 201 && !oblA.some((o) => o.id === qR.data.id) && !(await D.app('/api/distrito/cuotas')).data.rows.some((q) => q.id === qR.data.id)
    && (await DR.app('/api/distrito/cuotas')).data.rows.some((q) => q.id === qR.data.id));
  check('Distrito por programa: el Rotary no entra al detalle de un club Rotaract (404)', (await DR.app(`/api/distrito/clubes/${A.id}`)).status === 404);
  const meSa = (await A.app('/api/me')).data, meSr = (await R1.app('/api/me')).data;
  check('Siglas: RTC para Rotaract y RY para Rotary (en la barra y en la lista de a cuál entrar)', meSa.business.etiqueta.startsWith('RTC ') && meSr.business.etiqueta.startsWith('RY ') && meSa.businesses.every((b) => b.sigla && b.etiqueta), JSON.stringify(meSa.businesses));
  check('Siglas: el distrito ve sus clubes con la sigla', (await D.app('/api/distrito/tablero')).data.clubes.every((k) => k.nombre.startsWith('RTC ')) && tR.clubes.every((k) => k.nombre.startsWith('RY ')));
  // Cargos: el distrito define la lista y el club solo asigna de ella
  const cg = await D.app('/api/distrito/cargos', { method: 'PUT', body: { items: ['Presidente/a del club', 'Secretario/a del club', 'Tesorero/a del club', 'Coordinador/a de Juegos'] } });
  const lc = (await A.app('/api/socios/cargos')).data;
  check('Cargos: el distrito define la lista y sus clubes la reciben', cg.status === 200 && lc.origen === 'distrito' && lc.items.includes('Coordinador/a de Juegos'), JSON.stringify(lc));
  const sjg = await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Socio Juegos', cargo: 'Coordinador/a de Juegos' } });
  check('Cargos: el club asigna un cargo de la lista; uno inventado no (400)', sjg.status === 201 && (await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Socio X', cargo: 'Rey del club' } })).status === 400);
  check('Cargos: el club no cambia la lista (403) y la del Distrito Rotary no le llega', (await A.app('/api/distrito/cargos', { method: 'PUT', body: { items: ['x'] } })).status === 403 && (await R1.app('/api/socios/cargos')).data.origen === 'sugerido');
  check('Cargos: la lista debe tener la presidencia (400)', (await D.app('/api/distrito/cargos', { method: 'PUT', body: { items: ['Tesorero/a del club'] } })).status === 400);
  await D.app('/api/distrito/cargos', { method: 'PUT', body: { items: [] } });

  // Formatos del distrito: el distrito arma el formato, el club lo llena y lo envía, el distrito revisa y el club crea el proyecto
  const fpl = (await D.app('/api/distrito/formatos')).data;
  const fm = await D.app('/api/distrito/formatos', { method: 'POST', body: { nombre: 'Presentación de proyectos', descripcion: 'Formato oficial', secciones: fpl.plantilla } });
  check('Formatos: el distrito ya trae el formato oficial con selectores que clasifican', fpl.rows.some((f) => f.nombre === 'Presentación de proyectos' && f.secciones.filter((s) => s.clasifica).length === 3));
  check('Formatos: el distrito crea un formato desde la plantilla', fm.status === 201 && fpl.plantilla.some((s) => s.tipo === 'opciones'));
  const fnota = await D.app('/api/distrito/formatos', { method: 'POST', body: { nombre: 'Formato con nota', secciones: [{ tipo: 'nota', titulo: 'Lee esto antes de llenar', requerido: true }, { tipo: 'texto', titulo: 'Nombre', requerido: true }] } });
  const fnl = (await D.app('/api/distrito/formatos')).data.rows.find((f) => f.id === fnota.data.id);
  check('Formatos: notas de texto libre (no se responden ni son obligatorias); solo notas no basta (400)', fnota.status === 201 && fnl.secciones[0].tipo === 'nota' && !fnl.secciones[0].requerido
    && (await D.app('/api/distrito/formatos', { method: 'POST', body: { nombre: 'x', secciones: [{ tipo: 'nota', titulo: 'Solo nota' }] } })).status === 400);
  await D.app(`/api/distrito/formatos/${fnota.data.id}`, { method: 'DELETE' });
  check('Formatos: un club no crea formatos (403) ni ve lo del distrito', (await A.app('/api/distrito/formatos', { method: 'POST', body: { nombre: 'x', secciones: fpl.plantilla } })).status === 403 && (await A.app('/api/distrito/envios')).status === 403);
  const lfA = (await A.app('/api/formatos')).data, lfR = (await R1.app('/api/formatos')).data;
  check('Formatos: le llega al club de su programa y no al de otro programa', lfA.formatos.some((f) => f.id === fm.data.id) && !lfR.formatos.some((f) => f.id === fm.data.id));
  const encA = (await A.app('/api/formatos/encabezado')).data;
  check('Formatos: encabezado con el distrito y el club', encA.distrito.includes('4271') && encA.programa === 'Rotaract' && encA.club.startsWith('RTC '), JSON.stringify(encA));
  // Diseño del documento (lo pone el distrito y lo ven los clubes) y Word → formato con IA
  const dz = await D.app('/api/distrito/formato-diseno', { method: 'PUT', body: { color: '#123456', pie: 'Distrito 4271 · pie', firmas: 'Presidencia\nTesorería', numerar: false } });
  const encZ = (await A.app('/api/formatos/encabezado')).data.diseno;
  check('Formatos: diseño del distrito (colores, pie, firmas, numeración) llega al club; el club no lo cambia (403)', dz.status === 200 && encZ.color === '#123456' && encZ.pie === 'Distrito 4271 · pie' && encZ.firmas.length === 2 && encZ.numerar === false
    && (await A.app('/api/distrito/formato-diseno', { method: 'PUT', body: { color: '#000000' } })).status === 403, JSON.stringify(encZ));
  const qNom = fpl.plantilla.find((x) => x.tipo === 'parrafo' || x.tipo === 'texto');
  const guionW = JSON.stringify({ titulo: 'Proyecto desde Word', respuestas: { [qNom.id]: 'Texto leído del documento', inventada: 'x' } });
  const docTxt = new TextEncoder().encode(`Proyecto de huerta escolar para 40 niños del barrio. Objetivo: alimentación sana. [[GUION]]${guionW}[[/GUION]]`);
  const imp = await A.app(`/api/formatos/importar?formato_id=${fm.data.id}&nombre=proyecto.txt`, { method: 'POST', body: docTxt, headers: raw });
  const impE = imp.status === 201 ? (await A.app(`/api/formatos/envios/${imp.data.id}`)).data : null;
  check('Formatos: Word → formato con IA crea un borrador con lo leído (solo preguntas del formato)', imp.status === 201 && impE?.estado === 'borrador' && impE.titulo === 'Proyecto desde Word' && impE.respuestas[qNom.id] === 'Texto leído del documento' && !impE.respuestas.inventada, JSON.stringify(imp.data));
  if (imp.status === 201) await A.app(`/api/formatos/envios/${imp.data.id}`, { method: 'DELETE' });
  // Tablas e imágenes en los formatos; la lista del club trae las preguntas para llenar uno nuevo
  const ftb = await D.app('/api/distrito/formatos', { method: 'POST', body: { nombre: 'Con tabla', secciones: [{ tipo: 'tabla', titulo: 'Cronograma', columnas: ['Actividad', 'Fecha'] }, { tipo: 'imagenes', titulo: 'Fotos' }] } });
  const ftbA = (await A.app('/api/formatos')).data.formatos.find((f) => f.id === ftb.data.id);
  const imgUp = await A.app('/api/formatos/imagenes?nombre=foto.png', { method: 'POST', body: PNGF, headers: raw });
  const etb = await A.app('/api/formatos/envios', { method: 'POST', body: { formato_id: ftb.data.id, titulo: 'Tabla prueba' } });
  const [sT, sI] = ftbA?.secciones || [];
  await A.app(`/api/formatos/envios/${etb.data.id}`, { method: 'PATCH', body: { respuestas: { [sT?.id]: JSON.stringify([['Taller', '2026-03-01', 'sobra'], ['', '']]), [sI?.id]: JSON.stringify([{ k: imgUp.data.key, t: 'Lugar' }, { k: 'otro/formatos/x.png', t: 'ajena' }]) } } });
  const etbA = (await A.app(`/api/formatos/envios/${etb.data.id}`)).data;
  check('Formatos: tabla (columnas del distrito, filas vacías fuera) e imágenes del propio club; el club recibe las preguntas al llenar', ftb.status === 201 && ftbA?.secciones?.length === 2 && sT.columnas.length === 2
    && etbA.respuestas[sT.id] === JSON.stringify([['Taller', '2026-03-01']]) && JSON.parse(etbA.respuestas[sI.id]).length === 1
    && (await A.app(`/api/formatos/imagen?k=${encodeURIComponent(imgUp.data.key)}`)).status === 200 && (await B.app(`/api/formatos/imagen?k=${encodeURIComponent(imgUp.data.key)}`)).status === 404
    && (await D.app('/api/distrito/formatos', { method: 'POST', body: { nombre: 'x', secciones: [{ tipo: 'tabla', titulo: 'Sin columnas' }] } })).status === 400, JSON.stringify(etbA.respuestas));
  await A.app(`/api/formatos/envios/${etb.data.id}`, { method: 'DELETE' }); await D.app(`/api/distrito/formatos/${ftb.data.id}`, { method: 'DELETE' });
  // Proyectos del distrito: el distrito crea, el club se une y lo recibe en su Impacto
  const dpj = await D.app('/api/distrito/proyectos', { method: 'POST', body: { nombre: 'Jornada distrital de salud', aporte_sugerido: '5 voluntarios' } });
  const dpA = (await A.app('/api/club/proyectos-distrito')).data.rows.find((x) => x.id === dpj.data.id);
  const dpU = await A.app(`/api/club/proyectos-distrito/${dpj.data.id}/unirme`, { method: 'POST', body: { aporte: 'Voluntarios', socios: 4 } });
  const dpD = (await D.app('/api/distrito/proyectos')).data.rows.find((x) => x.id === dpj.data.id);
  check('Proyectos del distrito: el club lo ve, se une (proyecto en su Impacto), el distrito lo ve; no se une dos veces (409) ni se borra con clubes (409)', !!dpA && !dpA.unido && dpU.status === 201
    && !!(await A.app(`/api/impacto/proyectos/${dpU.data.proyecto_local_id}`)).data && dpD.clubes.some((x) => x.club_id === A.id)
    && (await A.app(`/api/club/proyectos-distrito/${dpj.data.id}/unirme`, { method: 'POST', body: {} })).status === 409
    && (await D.app(`/api/distrito/proyectos/${dpj.data.id}`, { method: 'DELETE' })).status === 409, JSON.stringify({ u: dpU.status, d: dpD?.clubes }));
  const crg = (await D.app('/api/distrito/cargos')).data;
  check('Cargos con descripción (sugerida) y orden del día con quién lo dirige', crg.descripciones['Presidente/a del club']?.length > 20 && (await D.app('/api/distrito/orden')).data.sugerido[0].quien === 'Presidencia');
  const fe = await A.app('/api/formatos/envios', { method: 'POST', body: { formato_id: fm.data.id, titulo: 'Huerta comunitaria' } });
  const secF = fpl.plantilla, sid = (t) => secF.find((s) => s.titulo === t).id;
  const resp = { [sid('Área de interés')]: 'Medio ambiente', [sid('Avenida de servicio')]: 'Servicio en la comunidad', [sid('Tipo de proyecto')]: 'Del club', [sid('Comunidad beneficiada')]: 'Barrio La Esperanza', [sid('Fecha de inicio')]: '2027-02-01', [sid('Responsable del proyecto')]: 'Ana',
    [sid('Justificación')]: 'Falta de alimentos frescos', [sid('Objetivo general')]: 'Sembrar una huerta', [sid('Personas beneficiadas')]: '120', [sid('Presupuesto total')]: '850000', [sid('Área de interés') + 'x']: 'no' };
  await A.app(`/api/formatos/envios/${fe.data.id}`, { method: 'PATCH', body: { respuestas: { [sid('Área de interés')]: 'Opción inventada' } } });
  const sinOp = (await A.app(`/api/formatos/envios/${fe.data.id}`)).data;
  check('Formatos: el club empieza un borrador; una opción que no está en la lista no se guarda', fe.status === 201 && sinOp.estado === 'borrador' && !sinOp.respuestas[sid('Área de interés')]);
  const ib = (await D.app('/api/distrito/impacto')).data, ibx = ib.rows.find((x) => x.id === fe.data.id);
  check('Impacto del distrito: ve el borrador del club con su avance; lo puede leer pero no revisar (409)', ibx?.estado === 'borrador' && ib.estados.borrador >= 1 && typeof ibx.avance === 'number'
    && (await D.app(`/api/distrito/envios/${fe.data.id}`)).status === 200 && (await D.app(`/api/distrito/envios/${fe.data.id}/revisar`, { method: 'POST', body: { estado: 'aprobado' } })).status === 409);
  check('Impacto del distrito: un club no lo ve (403) y el Rotary no ve los de Rotaract', (await A.app('/api/distrito/impacto')).status === 403 && !(await DR.app('/api/distrito/impacto')).data.rows.some((x) => x.id === fe.data.id));
  check('Formatos: no se envía si faltan obligatorias (400)', (await A.app(`/api/formatos/envios/${fe.data.id}/enviar`, { method: 'POST' })).status === 400);
  await A.app(`/api/formatos/envios/${fe.data.id}`, { method: 'PATCH', body: { titulo: 'Huerta comunitaria', respuestas: resp } });
  const fen = await A.app(`/api/formatos/envios/${fe.data.id}/enviar`, { method: 'POST' });
  check('Formatos: el club lo envía y ya no lo puede cambiar (409)', fen.status === 200 && (await A.app(`/api/formatos/envios/${fe.data.id}`, { method: 'PATCH', body: { titulo: 'Otro' } })).status === 409);
  const ldE = (await D.app('/api/distrito/envios?estado=enviado')).data.rows;
  check('Formatos: el distrito lo ve por revisar con el club; el Rotary no (404)', ldE.some((x) => x.id === fe.data.id && x.club.startsWith('RTC ')) && (await DR.app(`/api/distrito/envios/${fe.data.id}`)).status === 404);
  check('Formatos: devolver sin comentario no (400)', (await D.app(`/api/distrito/envios/${fe.data.id}/revisar`, { method: 'POST', body: { estado: 'devuelto' } })).status === 400);
  await D.app(`/api/distrito/envios/${fe.data.id}/revisar`, { method: 'POST', body: { estado: 'devuelto', comentario: 'Agrega el cronograma' } });
  const dev = (await A.app('/api/formatos')).data.envios.find((x) => x.id === fe.data.id);
  check('Formatos: devuelto → el club ve el comentario y lo puede corregir y reenviar', dev.estado === 'devuelto' && dev.comentario === 'Agrega el cronograma'
    && (await A.app(`/api/formatos/envios/${fe.data.id}`, { method: 'PATCH', body: { respuestas: { ...resp, [sid('Actividades y cronograma')]: 'Febrero: siembra' } } })).status === 200
    && (await A.app(`/api/formatos/envios/${fe.data.id}/enviar`, { method: 'POST' })).status === 200);
  check('Formatos: crear el proyecto antes de aprobarlo no (409)', (await A.app(`/api/formatos/envios/${fe.data.id}/proyecto`, { method: 'POST' })).status === 409);
  const apr = await D.app(`/api/distrito/envios/${fe.data.id}/revisar`, { method: 'POST', body: { estado: 'aprobado', comentario: '¡Adelante!' } });
  const fer = (await D.app('/api/distrito/feria')).data.rows.find((x) => x.id === fe.data.id);
  check('Feria de proyectos: el aprobado llega con su contenido para presentarlo; un club no entra (403)', apr.status === 200 && !!fer && fer.secciones.length > 5 && fer.club.startsWith('RTC ') && (await A.app('/api/distrito/feria')).status === 403);
  const iap = (await D.app('/api/distrito/impacto')).data, iax = iap.rows.find((x) => x.id === fe.data.id);
  check('Impacto del distrito: aprobado, con su clasificación y los selectores del distrito', iax?.estado === 'aprobado' && iax.clases['Área de interés'] === 'Medio ambiente' && iax.clases['Tipo de proyecto'] === 'Del club'
    && iap.selectores.some((x) => x.titulo === 'Avenida de servicio' && x.opciones.includes('Servicio internacional')), JSON.stringify(iax));
  const fpj = await A.app(`/api/formatos/envios/${fe.data.id}/proyecto`, { method: 'POST' });
  const docsF = (await A.app(`/api/impacto/proyectos/${fpj.data.id}/detalle`)).data, pjF = docsF.proyecto || {};
  check('Formatos: aprobado → el club crea el proyecto con sus datos y el formato en Documentación', apr.status === 200 && fpj.status === 201 && pjF.nombre === 'Huerta comunitaria' && pjF.estado === 'planeacion'
    && pjF.beneficiados === 120 && pjF.presupuesto === 850000 && pjF.fecha_inicio === '2027-02-01' && JSON.stringify((await A.app(`/api/impacto/docs/${docsF.docs[0]?.id}`)).data).includes('Barrio La Esperanza'), JSON.stringify(docsF.docs).slice(0, 300));
  check('Formatos: crearlo otra vez devuelve el mismo proyecto', (await A.app(`/api/formatos/envios/${fe.data.id}/proyecto`, { method: 'POST' })).data.id === fpj.data.id);
  check('Formatos: un formato con solicitudes no se borra (409)', (await D.app(`/api/distrito/formatos/${fm.data.id}`, { method: 'DELETE' })).status === 409);
  check('Formatos: otro club no ve la solicitud (404)', (await B.app(`/api/formatos/envios/${fe.data.id}`)).status === 404);
  const E = await newBusiness('Club para quitar', { login: true });
  check('Distrito: el club nuevo aparece en su lista', (await D.app('/api/distrito/tablero')).data.clubes.some((k) => k.id === E.id));
  const qe = await D.app(`/api/distrito/clubes/${E.id}/quitar`, { method: 'POST' });
  check('Distrito: quitar un club lo saca de su lista; el club ve el distrito vacío', qe.status === 200 && !(await D.app('/api/distrito/tablero')).data.clubes.some((k) => k.id === E.id) && (await E.app('/api/socios/club')).data.distrito === '');
  check('Distrito: un club no puede quitar a otro (403)', (await A.app(`/api/distrito/clubes/${E.id}/quitar`, { method: 'POST' })).status === 403);

  /* Obligaciones = rubros de «¿En qué se gasta?» (valor editable, pagar → movimiento) */
  const anioR = pj.anio;
  const pv = await A.app('/api/cajas/rubros', { method: 'PUT', body: { categoria: 'Pines', anio: anioR, valor: 50000 } });
  let tod = (await A.app('/api/cajas/proyectado')).data, pines = tod.rubros.find((r) => r.categoria === 'Pines');
  check('Finanzas: editar el valor de una obligación (pines)', pv.status === 200 && pines?.valor === 50000 && pines.estado === 'pendiente' && tod.total_obligaciones >= 50000, JSON.stringify(pines));
  const dist = tod.rubros.find((r) => r.categoria === 'Obligaciones RI y Distrito');
  check('Finanzas: la cuota distrital suma al rubro RI y Distrito', dist?.valor_distrito >= ob.total, JSON.stringify(dist));
  const pr1 = await A.app('/api/cajas/rubros/pagar', { method: 'POST', body: { categoria: 'Pines', monto: 50000, concepto: 'Pines de socios' } });
  const cp1 = await A.app(`/api/cajas/movimientos/${pr1.data.id}/comprobante?nombre=pago`, { method: 'POST', body: PNG, headers: raw });
  tod = (await A.app('/api/cajas/proyectado')).data;
  const mov1 = (await A.app('/api/cajas/movimientos?f_categoria=Pines')).data.rows[0];
  check('Finanzas: pagar la deja pagada y queda en Movimientos con comprobante', pr1.status === 201 && cp1.status === 200 && tod.rubros.find((r) => r.categoria === 'Pines')?.estado === 'pagada' && mov1?.comprobante === true && mov1.concepto === 'Pines de socios', JSON.stringify(mov1));
  check('Finanzas: la cuota distrital no es inversión del club (400) y B no ve el valor de A', (await A.app('/api/cajas/rubros', { method: 'PUT', body: { categoria: 'Obligaciones RI y Distrito', valor: 1 } })).status === 400
    && !(await B.app('/api/cajas/proyectado')).data.rubros.some((r) => r.categoria === 'Pines' && r.valor));
  const cmy = await A.app('/api/cajas/mayor');
  check('Caja mayor: obligaciones con proyectos (comprometido, por gastar, saldo)', cmy.status === 200 && Array.isArray(cmy.data.proyectos) && typeof cmy.data.por_gastar === 'number' && typeof cmy.data.saldo === 'number' && (await (await newMember(A.id, 'staff')).app('/api/cajas/mayor')).status === 403, JSON.stringify(cmy.data).slice(0, 300));
  const anA = await A.app('/api/cajas/movimientos', { method: 'POST', body: { caja: 'menor', tipo: 'egreso', fecha: hoy, concepto: 'Gasto que no se dio', categoria: 'Pines', monto: 7000 } });
  const s0 = (await A.app('/api/cajas/resumen')).data.cajas.find((k) => k.id === 'menor')?.saldo;
  const an1 = await A.app(`/api/cajas/movimientos/${anA.data.id}/anular`, { method: 'POST', body: { motivo: 'no se compró' } });
  const s1 = (await A.app('/api/cajas/resumen')).data.cajas.find((k) => k.id === 'menor')?.saldo;
  const mvA = (await A.app('/api/cajas/movimientos?f_caja=menor')).data.rows.find((x) => x.id === anA.data.id);
  check('Movimientos: anular lo tacha (no suma) y guarda el monto', an1.status === 200 && s1 === s0 + 7000 && mvA?.anulado_at && mvA.monto_anulado === 7000 && mvA.monto === 0, `${s0} ${s1} ${JSON.stringify(mvA)}`);
  check('Movimientos: anulado no se edita (409)', (await A.app(`/api/cajas/movimientos/${anA.data.id}`, { method: 'PATCH', body: { monto: 5000 } })).status === 409);
  const an2 = await A.app(`/api/cajas/movimientos/${anA.data.id}/reactivar`, { method: 'POST' });
  check('Movimientos: reactivar vuelve a contar', an2.status === 200 && (await A.app('/api/cajas/resumen')).data.cajas.find((k) => k.id === 'menor')?.saldo === s0);
  await A.app(`/api/cajas/movimientos/${anA.data.id}/anular`, { method: 'POST', body: {} });
  const anl = await A.app('/api/cajas/movimientos?f_caja=menor&f_estado=anulados');
  check('Movimientos: la caja lista sus anulados', anl.status === 200 && anl.data.rows.some((x) => x.id === anA.data.id && x.monto_anulado === 7000) && anl.data.rows.every((x) => x.anulado_at), JSON.stringify(anl.data).slice(0, 200));
  await A.app(`/api/cajas/movimientos/${anA.data.id}/reactivar`, { method: 'POST' });
  await A.app(`/api/cajas/movimientos/${anA.data.id}`, { method: 'DELETE' });
  /* Inversiones del club: nombre propio, cambiar nombre, quitar del año y preparar el año siguiente */
  await A.app('/api/cajas/rubros', { method: 'PUT', body: { categoria: 'Kit de bienvenida', anio: anioR, valor: 30000 } });
  const ren = await A.app('/api/cajas/rubros', { method: 'PUT', body: { categoria: 'Kit de socios', antes: 'Kit de bienvenida', anio: anioR, valor: 40000 } });
  tod = (await A.app('/api/cajas/proyectado')).data;
  check('Inversiones: con nombre propio y renombrar', ren.status === 200 && tod.rubros.some((r) => r.categoria === 'Kit de socios' && r.valor === 40000 && !r.distrito) && !tod.rubros.some((r) => r.categoria === 'Kit de bienvenida'));
  check('Inversiones: lo del distrito va aparte (distrito: true)', tod.rubros.filter((r) => r.distrito).every((r) => ['Obligaciones RI y Distrito', 'Bonos distritales'].includes(r.categoria)));
  const qd1 = await A.app(`/api/cajas/rubros?categoria=${encodeURIComponent('Kit de socios')}&anio=${anioR}`, { method: 'DELETE' });
  const qd2 = await A.app(`/api/cajas/rubros?categoria=Pines&anio=${anioR}`, { method: 'DELETE' });
  check('Inversiones: quitar del año (con pagos no: 409)', qd1.status === 200 && qd2.status === 409 && !(await A.app('/api/cajas/proyectado')).data.rubros.some((r) => r.categoria === 'Kit de socios'), `${qd1.status} ${qd2.status}`);
  const na = await A.app(`/api/cajas/nuevo-anio?anio=${anioR + 1}`);
  check('Año nuevo: trae las inversiones del año anterior y los proyectos abiertos', na.status === 200 && !na.data.listo && na.data.rubros.some((r) => r.categoria === 'Pines') && Array.isArray(na.data.proyectos), JSON.stringify(na.data).slice(0, 300));
  const nap = await A.app('/api/cajas/nuevo-anio', { method: 'POST', body: { anio: anioR + 1, rubros: [{ categoria: 'Pines', valor: 60000 }], proyectos: [] } });
  const nx = (await A.app(`/api/cajas/proyectado?anio=${anioR + 1}`)).data;
  check('Año nuevo: guarda las inversiones del año', nap.status === 200 && nx.rubros.some((r) => r.categoria === 'Pines' && r.valor === 60000) && (await A.app(`/api/cajas/nuevo-anio?anio=${anioR + 1}`)).data.listo);

  /* Calendario del club (Inicio) */
  const calA = (await A.app(`/api/club/calendario?desde=${hoy}&hasta=${vence}`)).data.rows || [];
  check('Inicio: el calendario junta reuniones, tareas y cuota distrital', calA.some((x) => x.tipo === 'distrital') && calA.every((x) => x.fecha >= hoy && x.fecha <= vence), JSON.stringify(calA.map((x) => x.tipo)));
  check('Inicio: el calendario rechaza rangos largos', (await A.app('/api/club/calendario?desde=2026-01-01&hasta=2026-12-31')).status === 400);
  const rsm = await A.app('/api/club/resumen');
  check('Inicio: la junta ve «Cómo va el club» con alertas', rsm.status === 200 && Array.isArray(rsm.data.alertas) && typeof rsm.data.cajas?.menor === 'number' && typeof rsm.data.cuotas?.pct === 'number', JSON.stringify(rsm.data).slice(0, 300));
  const rst = await (await newMember(A.id, 'staff')).app('/api/club/resumen');
  check('Inicio: un socio sin junta no ve el resumen (403)', rst.status === 403, `${rst.status} ${JSON.stringify(rst.data).slice(0, 200)}`);
  const mov = await A.app('/api/cajas/resumen');
  check('Finanzas: cada caja trae su revisión (entradas, salidas, sin comprobante)', mov.data.cajas.every((k) => k.revision && typeof k.revision.sin_comprobante === 'number'));
  check('Inicio: el distrito ve las fechas de sus cuotas', ((await D.app(`/api/club/calendario?desde=${hoy}&hasta=${vence}`)).data.rows || []).some((x) => x.tipo === 'distrital'));

  /* Juegos: contenido propio (todos añaden, la presidencia gestiona sin ver autor), contenido del distrito, Bingo, retos y ranking entre clubes */
  const q1 = await staff.app('/api/juegos/contenido', { method: 'POST', body: { juego: 'trivia', datos: { p: '¿Prueba de pregunta del club', o: ['Correcta', 'Mala 1', 'Mala 2', 'Mala 3'] } } });
  const qMal = await staff.app('/api/juegos/contenido', { method: 'POST', body: { juego: 'trivia', datos: { p: '¿Otra pregunta?', o: ['A', 'B', 'C'] } } });
  const verS = (await staff.app('/api/juegos/contenido?juego=trivia')).data, verA = (await A.app('/api/juegos/contenido?juego=trivia')).data;
  const miQ = verA.items?.find((x) => x.id === q1.data.id);
  check('Juegos: cualquier socio añade preguntas; una mal hecha se rechaza', q1.status === 201 && qMal.status === 400 && verS.gestiona === false && verS.mias.some((x) => x.id === q1.data.id) && !verS.items, `${q1.status} ${qMal.status}`);
  check('Juegos: la presidencia ve todo (del club y de la app) sin saber quién lo añadió', verA.gestiona && miQ?.origen === 'club' && !('socio_id' in miQ) && verA.items.some((x) => x.origen === 'app'));
  const apagaS = await staff.app(`/api/juegos/contenido/${q1.data.id}`, { method: 'PATCH', body: { activo: false } });
  const apagaA = await A.app(`/api/juegos/contenido/${q1.data.id}`, { method: 'PATCH', body: { activo: false } });
  const base1 = verA.items.find((x) => x.origen === 'app');
  await A.app('/api/juegos/contenido/ocultos', { method: 'PUT', body: { juego: 'trivia', clave: base1.clave, activo: false } });
  const verA2 = (await A.app('/api/juegos/contenido?juego=trivia')).data;
  check('Juegos: solo la presidencia apaga (también lo del banco de la app)', apagaS.status === 403 && apagaA.status === 200 && verA2.items.find((x) => x.id === q1.data.id)?.activo === false && verA2.items.find((x) => x.clave === base1.clave)?.activo === false && verA2.activas === verA.activas - 2);
  await A.app('/api/juegos/contenido/ocultos', { method: 'PUT', body: { juego: 'trivia', clave: base1.clave, activo: true } });
  const cdis = await D.app('/api/distrito/juegos/contenido', { method: 'POST', body: { juego: 'bingo', datos: { texto: `Casilla distrital ${vs}` } } });
  check('Juegos: el distrito añade contenido y llega a sus clubes; un club no escribe en el del distrito', cdis.status === 201 && (await A.app('/api/juegos/contenido?juego=bingo')).data.items.some((x) => x.origen === 'distrito' && x.texto.includes(String(vs)))
    && (await A.app('/api/distrito/juegos/contenido', { method: 'POST', body: { juego: 'bingo', datos: { texto: 'x club' } } })).status === 403);

  // Bingo: cartón propio, solo el anfitrión canta, canto falso resta, línea y bingo validados por el servidor
  const juegaBingo = async (salaId) => {
    let a = (await A.app(`/api/juegos/salas/${salaId}`)).data;
    for (let k = 0; k < 80 && a.juego?.fase === 'jugando'; k++) {
      const s2 = (await staff.app(`/api/juegos/salas/${salaId}`)).data;
      for (const [cli, v] of [[A, a], [staff, s2]]) {
        if (v.juego.tengo_bingo) { await cli.app(`/api/juegos/salas/${salaId}/accion`, { method: 'POST', body: { tipo: 'bingo' } }); return (await A.app(`/api/juegos/salas/${salaId}`)).data; }
        if (v.juego.tengo_linea && !v.juego.linea) await cli.app(`/api/juegos/salas/${salaId}/accion`, { method: 'POST', body: { tipo: 'linea' } });
      }
      a = (await A.app(`/api/juegos/salas/${salaId}/accion`, { method: 'POST', body: { tipo: 'cantar' } })).data;
    }
    return a;
  };
  const sb = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'bingo', modo: 'numeros' } })).data;
  await staff.app('/api/juegos/unirse', { method: 'POST', body: { codigo: sb.sala.codigo } });
  const bA = (await A.app(`/api/juegos/salas/${sb.sala.id}/iniciar`, { method: 'POST', body: {} })).data, bS = (await staff.app(`/api/juegos/salas/${sb.sala.id}`)).data;
  const cantaS = await staff.app(`/api/juegos/salas/${sb.sala.id}/accion`, { method: 'POST', body: { tipo: 'cantar' } });
  const falsa = (await staff.app(`/api/juegos/salas/${sb.sala.id}/accion`, { method: 'POST', body: { tipo: 'bingo' } })).data;
  check('Bingo: cada quien su cartón (centro libre); solo el anfitrión canta; cantar bingo sin tenerlo resta', bA.juego.carton.length === 25 && bA.juego.carton[12] === null && JSON.stringify(bA.juego.carton) !== JSON.stringify(bS.juego.carton)
    && !('cartones' in bA.juego) && !('bolsa' in bA.juego) && cantaS.status === 400 && falsa.puntos[falsa.yo] === -2, `${cantaS.status}`);
  const finB = await juegaBingo(sb.sala.id);
  check('Bingo: la partida termina con ¡Bingo! validado por el servidor y suma puntos', finB.sala.estado === 'terminada' && finB.fin?.ganador && (finB.puntos[finB.fin.ganador] || 0) >= 23, JSON.stringify(finB.fin));   // +25 del bingo; si el ganador es quien cantó el falso, −2

  // Retos del distrito y ranking entre clubes
  const retoMal = await A.app('/api/distrito/juegos/retos', { method: 'POST', body: { juego: 'bingo', nombre: 'x', desde: hoy, hasta: hoy } });
  const reto = await D.app('/api/distrito/juegos/retos', { method: 'POST', body: { juego: 'bingo', nombre: `Bingo distrital ${vs}`, desde: hoy, hasta: vence, premio: 'Reconocimiento en la conferencia', gana: 'promedio' } });
  const retosA = (await A.app('/api/juegos/retos')).data, retosB = (await B.app('/api/juegos/retos')).data;
  check('Retos: solo el distrito los crea; los ven sus clubes y no los de otro distrito', retoMal.status === 403 && reto.status === 201 && retosA.rows.some((r) => r.id === reto.data.id && r.abierto) && !retosB.rows.some((r) => r.id === reto.data.id));
  const otroJuego = await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'trivia', reto_id: reto.data.id } });
  const sr = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'bingo', reto_id: reto.data.id } })).data;
  await staff.app('/api/juegos/unirse', { method: 'POST', body: { codigo: sr.sala.codigo } });
  await A.app(`/api/juegos/salas/${sr.sala.id}/iniciar`, { method: 'POST', body: {} });
  const finR = await juegaBingo(sr.sala.id);
  const rkD = (await D.app(`/api/distrito/juegos/ranking?reto=${reto.data.id}`)).data, rkA = (await A.app(`/api/juegos/ranking-clubes?reto=${reto.data.id}`)).data;
  const filaA = rkD.rows?.find((x) => x.id === A.id);
  check('Retos: las partidas del reto suman al ranking entre clubes (lo ven el distrito y el club)', otroJuego.status === 400 && sr.sala.reto?.id === reto.data.id && finR.sala.estado === 'terminada' && filaA?.partidas === 1 && filaA.puntos === Object.values(finR.puntos).reduce((t, n) => t + n, 0) && rkA.rows.some((x) => x.id === A.id) && rkA.mio === A.id, JSON.stringify(rkD.rows));
  const rtA = (await A.app('/api/juegos/retos')).data.rows.find((r) => r.id === reto.data.id);
  check('Retos: premio, forma de ganar, puesto de mi club y mejores jugadores del distrito', rtA?.premio === 'Reconocimiento en la conferencia' && rtA.gana === 'promedio' && rtA.mio?.puesto >= 1
    && rtA.jugadores.length >= 1 && rtA.jugadores[0].club.startsWith('RTC ') && rkD.jugadores?.length >= 1, JSON.stringify(rtA));
  check('Retos: un reto con partidas no se borra (se desactiva)', (await D.app(`/api/distrito/juegos/retos/${reto.data.id}`, { method: 'DELETE' })).status === 409 && (await D.app(`/api/distrito/juegos/retos/${reto.data.id}`, { method: 'PATCH', body: { activo: false } })).status === 200);

  // Conexión: si quien creó la sala se desconecta, la sala pasa a un jugador conectado; al volver, sigue en su sala
  const sx = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'probable' } })).data;
  await staff.app('/api/juegos/unirse', { method: 'POST', body: { codigo: sx.sala.codigo } });
  sql(`UPDATE ro_juego_jugadores SET visto_at = ${Date.now() - 120000}, entro_at = ${Date.now() - 120000} WHERE sala_id = ${sx.sala.id} AND socio_id = ${sx.yo}`);
  const vx = (await staff.app(`/api/juegos/salas/${sx.sala.id}`)).data;
  const miaA = (await A.app('/api/juegos/salas')).data.mia;
  check('Conexión: relevo del anfitrión desconectado y «volver a la partida»', vx.sala.anfitrion_id === vx.yo && vx.jugadores.find((p) => p.id === sx.yo)?.conectado === false && miaA?.id === sx.sala.id, JSON.stringify(vx.sala));
  await staff.app(`/api/juegos/salas/${sx.sala.id}/cerrar`, { method: 'POST', body: {} });

  // Juegos entre clubes: compartir el código basta, también para socios de otro distrito (B); invitar es solo dentro del distrito.
  const C = await newBusiness('Club C', { login: true });
  await C.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Carlos Invitado', email: C.mail } });
  await C.app('/api/juegos/salas');   // enlaza su ficha de socio
  await B.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Berta Lejana', email: B.mail } });
  await B.app('/api/juegos/salas');
  const salaCompartidaA = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'probable' } })).data;
  const salaCompartidaC = (await C.app('/api/juegos/salas', { method: 'POST', body: { juego: 'probable' } })).data;
  let codigoDuplicadoRechazado = false;
  try { sql(`UPDATE ro_juego_salas SET codigo = 'ZZZZ' WHERE id IN (${salaCompartidaA.sala.id}, ${salaCompartidaC.sala.id})`); }
  catch (_) { codigoDuplicadoRechazado = true; }
  check('Juegos: la base rechaza el mismo código en salas activas de clubes distintos', codigoDuplicadoRechazado);
  check('Juegos: códigos únicos entre salas activas de clubes distintos', salaCompartidaA.sala.codigo !== salaCompartidaC.sala.codigo, `${salaCompartidaA.sala.codigo} ${salaCompartidaC.sala.codigo}`);
  const codigoCompartido = await C.app('/api/juegos/unirse', { method: 'POST', body: { codigo: salaCompartidaA.sala.codigo } });
  const vistaCompartida = (await A.app(`/api/juegos/salas/${salaCompartidaA.sala.id}`)).data;
  check('Juegos entre clubes: un socio del distrito entra solo con el código, sin invitación', codigoCompartido.status === 200 && vistaCompartida.jugadores.some((p) => p.id === codigoCompartido.data.yo && p.club?.startsWith('RTC ')), JSON.stringify([codigoCompartido.status, vistaCompartida.jugadores]));
  await A.app(`/api/juegos/salas/${salaCompartidaA.sala.id}/cerrar`, { method: 'POST', body: {} });
  await C.app(`/api/juegos/salas/${salaCompartidaC.sala.id}/cerrar`, { method: 'POST', body: {} });
  const si = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'probable' } })).data;
  const inv = (await A.app(`/api/juegos/salas/${si.sala.id}/invitables?q=${encodeURIComponent('Invitado')}`)).data.rows.concat((await A.app(`/api/juegos/salas/${si.sala.id}/invitables?q=Berta`)).data.rows);
  const carlos = inv.find((p) => p.nombre === 'Carlos Invitado' && p.business_id === C.id), berta = (await B.app('/api/socios/socios')).data.rows.find((p) => p.nombre === 'Berta Lejana' || (p.email || '').toLowerCase() === B.mail.toLowerCase());
  const invB = await A.app(`/api/juegos/salas/${si.sala.id}/invitar`, { method: 'POST', body: { socios: [berta.id] } });
  const invC = await A.app(`/api/juegos/salas/${si.sala.id}/invitar`, { method: 'POST', body: { socios: [carlos?.id] } });
  const bAntes = (await B.app(`/api/juegos/salas/${si.sala.id}`)).status;
  const entraB = await B.app('/api/juegos/unirse', { method: 'POST', body: { codigo: si.sala.codigo } });
  check('Juegos entre clubes: otro distrito no sale para invitar, pero entra con el código', carlos && carlos.club.startsWith('RTC ') && !carlos.mio && !inv.some((p) => p.nombre === 'Berta Lejana') && invB.status === 400 && bAntes === 404 && entraB.status === 200 && invC.data.invitados === 1, JSON.stringify([invB.status, entraB.status, invC.data]));
  const notC = (await C.app('/api/notificaciones')).data, listaC = (await C.app('/api/juegos/salas')).data;
  const nJ = notC.rows.find((n) => n.tipo === 'juego');
  check('Juegos entre clubes: al invitado le llega la notificación y ve la invitación en Juegos', nJ && nJ.titulo.includes('te invitó a jugar') && notC.sin_leer >= 1 && listaC.invitaciones.some((i) => i.id === si.sala.id && i.club.startsWith('RTC ')), JSON.stringify(notC));
  const ab = await C.app(`/api/notificaciones/${nJ?.id}/abrir`, { redirect: 'manual' });
  const entraC = await C.app('/api/juegos/unirse', { method: 'POST', body: { codigo: si.sala.codigo } });
  const vA = (await A.app(`/api/juegos/salas/${si.sala.id}`)).data, vC = (await C.app(`/api/juegos/salas/${si.sala.id}`)).data;
  check('Juegos entre clubes: entra con el código desde su club, todos lo ven con su club y la sala dice de qué club es', entraC.status === 200 && vA.jugadores.some((p) => p.id === carlos.id && p.club?.startsWith('RTC ')) && vC.sala.club?.startsWith('RTC ') && vC.yo === carlos.id
    && (await C.app('/api/notificaciones')).data.rows.find((n) => n.id === nJ.id)?.leida, JSON.stringify([entraC.status, ab.status, vC.sala]));
  check('Juegos entre clubes: C (invitado) no cierra la sala de A (403)', (await C.app(`/api/juegos/salas/${si.sala.id}/cerrar`, { method: 'POST', body: {} })).status === 403);
  { // Todo el que tenga acceso a la app juega: sin ficha en su club, se le crea una (invitado, sin cuota) al entrar con el código
    const sinFicha = await newMember(B.id, 'staff'), sl = (await A.app('/api/juegos/salas', { method: 'POST', body: { juego: 'probable' } })).data;
    const en = await sinFicha.app('/api/juegos/unirse', { method: 'POST', body: { codigo: sl.sala.codigo } });
    const ficha = (await B.app('/api/socios/socios')).data.rows.find((p) => p.id === en.data?.yo);
    check('Juegos: alguien con acceso y sin ficha entra con el código; su ficha queda como invitado sin cuota', en.status === 200 && ficha?.tipo_membresia === 'voluntario_invitado' && !ficha.paga_cuota, JSON.stringify([en.status, en.data?.error, ficha]));
    await A.app(`/api/juegos/salas/${sl.sala.id}/cerrar`, { method: 'POST', body: {} }); }
  await A.app(`/api/juegos/salas/${si.sala.id}/cerrar`, { method: 'POST', body: {} });

  { const socioA = await newMember(A.id, 'staff');   // un socio sin cargo (el `staff` de arriba ya pasó a la junta)
  // Red de clubes: los clubes del distrito (de cualquier programa) se ven y se escriben; otro distrito no
  sql(`UPDATE ro_club_config SET programa = 'rotary' WHERE business_id = '${C.id}'`);
  sql(`INSERT OR IGNORE INTO ro_club_config (business_id, programa) VALUES ('${C.id}', 'rotary')`);
  const enTres = new Date(Date.parse(hoy) + 3 * 864e5).toISOString().slice(0, 10);
  const pv = (await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Huerta visible', estado: 'en_curso', beneficiados: 40 } })).data;
  const po = (await A.app('/api/impacto/proyectos', { method: 'POST', body: { nombre: 'Proyecto secreto', estado: 'en_curso' } })).data;
  const ob = (await A.app('/api/reuniones/reuniones', { method: 'POST', body: { tipo: 'obra', titulo: 'Jornada en la huerta', fecha: enTres, hora_ini: '08:00', proyecto_id: pv.id } })).data;
  const perf = await A.app('/api/red/perfil', { method: 'PUT', body: { descripcion: 'Club de jóvenes líderes', reunion: 'Sábados 3 p.m.', instagram: '@clubA' } });
  const ocu = await A.app('/api/red/ocultar', { method: 'POST', body: { tipo: 'proyecto', id: po.id, oculto: true } });
  const dirC = (await C.app('/api/red/clubes')).data, perfA = (await C.app(`/api/red/clubes/${A.id}`)).data, mioA = (await A.app(`/api/red/clubes/${A.id}`)).data;
  check('Red: el directorio trae los clubes del distrito de todos los programas, nunca los de otro distrito ni el distrito',
    dirC.rows.some((x) => x.id === A.id) && dirC.rows.some((x) => x.id === C.id && x.sigla === 'RY') && !dirC.rows.some((x) => x.id === B.id || x.id === D.id) && perf.status === 200, JSON.stringify(dirC.rows?.map((x) => x.nombre)));
  check('Red: el perfil muestra lo del club menos lo oculto; el club propio lo ve todo con su interruptor',
    perfA.club.perfil.instagram === 'clubA' && perfA.proyectos.some((x) => x.id === pv.id) && !perfA.proyectos.some((x) => x.id === po.id) && perfA.agenda.some((x) => x.id === ob.id)
    && perfA.puede_escribir && ocu.status === 200 && mioA.proyectos.find((x) => x.id === po.id)?.oculto === true && !mioA.puede_escribir, JSON.stringify(perfA.proyectos?.map((x) => x.nombre)));
  const rB = await B.app(`/api/red/clubes/${A.id}`), rS = await socioA.app('/api/red/perfil', { method: 'PUT', body: { descripcion: 'x' } });
  check('Red: otro distrito no ve el perfil (404) y un socio no edita el perfil (403)', rB.status === 404 && rS.status === 403, JSON.stringify([rB.status, rS.status, rS.data]));
  const actC = (await C.app('/api/red/actividad')).data;
  // (la base local de pruebas acumula clubes de otras corridas: se revisa que no salga lo oculto y que todo sea de la red)
  check('Red: actividad del distrito sin lo oculto y con el club de cada cosa', actC.proximas.length > 0 && actC.proximas.every((x) => x.club?.id) && !actC.hechos.some((x) => x.id === po.id) && !actC.proximas.some((x) => x.business_id === B.id), JSON.stringify(actC.proximas?.slice(0, 3)));
  // Unirse a la obra = mensaje en la conversación club a club; A lo lee y le llega el aviso
  const un = await C.app(`/api/red/unirme/${ob.id}`, { method: 'POST', body: { socios: 5, nota: 'Llevamos palas' } });
  const canal = un.data.canal, chA = (await A.app('/api/red/chats')).data, msA = (await A.app(`/api/red/chats/${encodeURIComponent(canal)}`)).data;
  await new Promise((r) => setTimeout(r, 300));
  const notA = (await A.app('/api/notificaciones')).data.rows.find((n) => n.tipo === 'red');
  check('Red: «Unirnos» escribe en el chat club a club; A lo ve sin leer, lo lee y le llega el aviso',
    un.status === 200 && chA.rows.find((x) => x.canal === canal)?.no_leidos === 1 && msA.rows.at(-1)?.texto.includes('con 5 socios') && !msA.rows.at(-1).mio && notA?.titulo?.includes('les escribió'), JSON.stringify([un.status, chA.rows.find((x) => x.canal === canal), msA.rows.at(-1), notA]));
  const resp = await A.app(`/api/red/chats/${encodeURIComponent(canal)}`, { method: 'POST', body: { texto: '¡Bienvenidos!' } });
  const nuevos = (await C.app(`/api/red/chats/${encodeURIComponent(canal)}?desde=${msA.rows.at(-1).id}`)).data.rows;
  check('Red: la respuesta llega a C; B (fuera de la conversación) no la ve (404); un socio sin junta no entra (403)',
    resp.status === 200 && nuevos.length === 1 && nuevos[0].texto === '¡Bienvenidos!' && (await B.app(`/api/red/chats/${encodeURIComponent(canal)}`)).status === 404
    && (await socioA.app(`/api/red/chats/${encodeURIComponent(canal)}`)).status === 403 && (await A.app(`/api/red/chats/${encodeURIComponent(`cc:${B.id}:${D.id}`)}`)).status === 404,
    JSON.stringify([resp.status, nuevos.length, (await B.app(`/api/red/chats/${encodeURIComponent(canal)}`)).status, (await socioA.app(`/api/red/chats/${encodeURIComponent(canal)}`)).status, (await A.app(`/api/red/chats/${encodeURIComponent(`cc:${B.id}:${D.id}`)}`)).status]));
  // Canal de presidentes: A escribe, C y el distrito leen; B (otro distrito) no ve el mensaje
  await A.app('/api/red/chats/pres', { method: 'POST', body: { texto: 'Hola presidentes 👋' } });
  const prC = (await C.app('/api/red/chats/pres')).data, prD = (await D.app('/api/red/chats/pres')).data, prB = (await B.app('/api/red/chats/pres')).data;
  check('Red: canal de presidentes del distrito (lo leen los clubes y el distrito; otro distrito no)',
    prC.rows.some((m) => m.texto === 'Hola presidentes 👋') && prD.rows.some((m) => m.texto === 'Hola presidentes 👋') && !prB.rows?.some((m) => m.texto === 'Hola presidentes 👋'), JSON.stringify([prC.rows?.length, prD.rows?.length, prB]));
  }
}
