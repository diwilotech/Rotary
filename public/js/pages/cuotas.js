// Cuotas: arriba la cartera (cómo va cada socio) y abajo los ingresos de esas cuotas con su comprobante.
// Los pagos que reportan los socios desde «Lo tuyo» llegan pendientes; al verificarlos entran a la Caja menor.
DW.ready.then(async (me) => {
  if (!me.pageAllowed) return;
  const { api, esc, toast, modal } = window.App;
  const C = window.App.Crud, RO = window.RO;
  const view = document.querySelector('[data-view]'), acciones = document.querySelector('[data-acciones]');
  const W = !me.business.readOnly;
  const EST = { al_dia: ['ok', 'Al día'], adelantado: ['ok', 'Adelantado'], por_vencer: ['soon', 'Por vencer'], debe: ['bad', 'Debe'] };
  const PEST = { pendiente: ['soon', 'Por verificar'], verificado: ['ok', 'Verificado'], rechazado: ['bad', 'Rechazado'], anulado: ['free', 'Anulado'] };
  const METODOS = [['transferencia', 'Transferencia'], ['nequi', 'Nequi'], ['daviplata', 'Daviplata'], ['efectivo', 'Efectivo'], ['bre-b', 'Bre-B'], ['otro', 'Otro']];
  let cartera = [], pagos = [], filtro = '', anio = null, fEst = '', cfg = { aspirantes: false, honorarios: false };
  const ICO = { debe: 'bi-exclamation-circle-fill', por_vencer: 'bi-clock-fill', al_dia: 'bi-check-circle-fill', adelantado: 'bi-star-fill' };
  RO.nav('cuotas');

  if (W) {
    acciones.innerHTML = (me.correos ? '<button class="btn btn-outline-secondary" data-recordar title="Recordar por correo a quienes deben"><i class="bi bi-envelope-exclamation"></i><span class="d-none d-lg-inline ms-1">Recordar</span></button>' : '') + '<button class="btn btn-outline-secondary" data-quien><i class="bi bi-people me-1"></i>¿Quién paga?</button><button class="btn btn-outline-secondary" data-per><i class="bi bi-calendar3 me-1"></i>Periodos</button><button class="btn btn-primary" data-pago><i class="bi bi-plus-lg me-1"></i>Registrar pago</button>';
    acciones.querySelector('[data-pago]').onclick = () => registrar();
    // Recordatorio por correo (plantilla del distrito) a los socios con saldo pendiente que no lo hayan apagado
    if (me.correos) acciones.querySelector('[data-recordar]').onclick = async () => {
      const { api, toast, confirm } = window.App;
      if (!(await confirm({ title: '¿Recordar las cuotas por correo?', text: 'Les llega a los socios con saldo pendiente y correo en su ficha, con el valor que deben. Quien apagó los avisos de finanzas no lo recibe.', ok: 'Enviar', danger: false }))) return;
      try { const r = await api('/api/correos/cuotas', { method: 'POST', body: {} });
        toast(!r.con_saldo ? 'Nadie tiene saldo pendiente' : r.sin_servicio ? 'El envío de correos aún no está activo' : `Enviados: ${r.enviados}${r.omitidos ? ` · sin enviar: ${r.omitidos}` : ''}${r.fallidos ? ` · fallaron: ${r.fallidos}` : ''}`); }
      catch (x) { toast(x.message, false); }
    };
    acciones.querySelector('[data-quien]').onclick = async () => {
      const out = await C.form({ title: '¿Quién paga cuota?', fields: [
        { k: 'aspirantes', label: 'Aspirantes', type: 'bool', check: 'Los aspirantes también pagan cuota', hint: 'Siempre pagan los socios activos y la junta; los externos y voluntarios nunca.' },
        { k: 'honorarios', label: 'Honorarios', type: 'bool', check: 'Los socios honorarios también pagan cuota' }], values: cfg, okText: 'Guardar' });
      if (!out) return;
      try { cfg = await api('/api/cuotas/config', { method: 'PUT', body: out }); toast('Listo: la cartera se recalculó'); cargar(); } catch (x) { toast(x.message, false); }
    };
    acciones.querySelector('[data-per]').onclick = periodos;
  }

  async function registrar(socioId) {
    const socios = (await RO.socios()).filter((s) => s.estado === 'activo');
    const out = await C.form({ title: 'Registrar pago de cuota', fields: [{ k: 'socio_id', label: 'Socio', type: 'select', options: RO.opts(socios, 'Elige…'), required: true, full: true },
      { k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha del pago', type: 'date', default: C.todayCo() }, { k: 'metodo', label: 'Medio', type: 'select', options: METODOS },
      { k: 'observaciones', label: 'Observaciones', type: 'long' }], values: { socio_id: socioId || '' }, okText: 'Registrar' });
    if (!out) return;
    try {
      const p = await api('/api/cuotas/pagos', { method: 'POST', body: out });
      toast('Pago registrado: entró a la Caja menor');
      const f = (await window.App.confirm({ title: '¿Adjuntar el comprobante?', text: 'Puedes subir la foto o el PDF del pago ahora o después desde la lista.', ok: 'Adjuntar', danger: false })) ? await RO.elegirArchivo() : null;
      if (f) await RO.subir(`/api/cuotas/pagos/${p.id}/comprobante`, f).then(() => toast('Comprobante adjunto')).catch((x) => toast(x.message, false));
      cargar();
    } catch (x) { toast(x.message, false); }
  }

  async function periodos() {
    const { el, m } = modal('<div class="modal-body p-4 text-body-secondary">Cargando…</div>', { size: 'modal-lg' });
    const pintar = async () => {
      const rows = (await api('/api/cuotas/periodos')).rows;
      el.querySelector('.modal-content').innerHTML = `<div class="modal-header border-0 pb-0"><h2 class="modal-title h5">Periodos de cuota</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
        <div class="modal-body"><form class="row g-2 align-items-end mb-3" data-gen><div class="col-6 col-md-3"><label class="form-label small mb-1">Desde</label><input class="form-control" type="month" name="desde" required></div>
          <div class="col-6 col-md-3"><label class="form-label small mb-1">Hasta</label><input class="form-control" type="month" name="hasta" required></div><div class="col-6 col-md-3"><label class="form-label small mb-1">Valor mensual</label><input class="form-control" type="number" min="1" name="monto" value="${rows[0]?.monto || 25000}" required></div>
          <div class="col-6 col-md-3"><button class="btn btn-primary w-100">Generar meses</button></div></form>
          ${rows.length ? window.App.table([{ label: 'Mes', main: true, html: (p) => esc(p.nombre) }, { label: 'Valor', html: (p) => C.money(p.monto) }, { label: 'Vence', html: (p) => C.day(p.vence) },
            { label: '', cls: 'text-end', html: (p) => `<button class="btn btn-sm btn-light" data-borrar="${p.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button>` }], rows) : window.App.empty('bi-calendar3', 'Genera los meses del año rotario con el valor de la cuota.')}</div>`;
      el.querySelector('[data-gen]').onsubmit = async (e) => { e.preventDefault(); const f = e.target; try { const r = await api('/api/cuotas/periodos/generar', { method: 'POST', body: { desde: f.desde.value, hasta: f.hasta.value, monto: f.monto.value } }); toast(`${r.creados} meses creados`); pintar(); } catch (x) { toast(x.message, false); } };
      el.querySelectorAll('[data-borrar]').forEach((b) => (b.onclick = async () => { try { await api(`/api/cuotas/periodos/${b.dataset.borrar}`, { method: 'DELETE' }); pintar(); } catch (x) { toast(x.message, false); } }));
    };
    el.addEventListener('hidden.bs.modal', cargar);
    pintar();
  }

  async function accion(a, p) {
    try {
      if (a === 'editar') {
        const out = await C.form({ title: `Editar pago · ${p.socio || ''}`, fields: [{ k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha del pago', type: 'date', required: true },
          { k: 'metodo', label: 'Método', type: 'select', options: METODOS }, { k: 'observaciones', label: 'Observaciones', type: 'long' }], values: p, okText: 'Guardar' });
        if (!out) return;
        await api(`/api/cuotas/pagos/${p.id}`, { method: 'PATCH', body: out }); toast('Pago actualizado (también en la Caja menor)');
      }
      if (a === 'verificar') { await api(`/api/cuotas/pagos/${p.id}/verificar`, { method: 'POST', body: {} }); toast('Verificado: entró a la Caja menor'); }
      if (a === 'rechazar') {
        const out = await C.form({ title: `Rechazar pago · ${p.socio || ''}`, fields: [{ k: 'motivo', label: '¿Por qué se rechaza?', type: 'long', required: true, hint: 'el socio lo verá en «Lo tuyo»' }], okText: 'Rechazar' });
        if (!out?.motivo) return; await api(`/api/cuotas/pagos/${p.id}/rechazar`, { method: 'POST', body: { motivo: out.motivo } }); toast('Rechazado');
      }
      if (a === 'anular') { if (!(await window.App.confirm({ title: '¿Anular este pago?', text: 'Sale de la Caja menor y deja de contar en la cartera.', ok: 'Anular' }))) return; await api(`/api/cuotas/pagos/${p.id}/anular`, { method: 'POST', body: {} }); toast('Anulado'); }
      if (a === 'reactivar') { await api(`/api/cuotas/pagos/${p.id}/reactivar`, { method: 'POST', body: {} }); toast('Pago reactivado: volvió a la Caja menor'); }
      if (a === 'subir') { const f = await RO.elegirArchivo(); if (!f) return; await RO.subir(`/api/cuotas/pagos/${p.id}/comprobante`, f); toast('Comprobante adjunto'); }
      cargar();
    } catch (x) { toast(x.message, false); }
  }

  // Comprobante que quedó en el sistema anterior: el texto «Comprobante en el sistema anterior: pagos/…» va como etiqueta, no como texto largo
  const ANT = /\s*comprobante en el sistema anterior:\s*(\S+)/i;
  const obsLimpia = (o) => String(o || '').replace(ANT, '').replace(/\s*·\s*$/, '').trim();
  const mesHoy = C.todayCo().slice(0, 7);
  let fPago = '', fMes = '';
  // Recordatorio por WhatsApp: abre el chat con el mensaje listo (lo envía quien está en la junta, desde su WhatsApp)
  const wa = (x) => { let t = String(x.telefono || '').replace(/\D/g, ''); if (!t) return ''; if (t.length === 10) t = `57${t}`;
    const nom = x.nombre.split(' ')[0], txt = x.estado === 'debe' ? `Hola ${nom}, te escribimos de ${me.business.name}. Según la cartera del club tienes ${C.money(x.saldo)} pendientes en cuotas${x.vencido ? ` (${C.money(x.vencido)} vencidos)` : ''}. Puedes reportar tu pago con el comprobante en la app, en «Lo tuyo». ¡Gracias!`
      : `Hola ${nom}, te recordamos de ${me.business.name} que tu cuota de ${C.money(x.saldo)} está por vencer. Puedes reportar el pago en la app, en «Lo tuyo». ¡Gracias!`;
    return `https://wa.me/${t}?text=${encodeURIComponent(txt)}`; };

  // Indicadores: lo vencido se mide contra lo que ya debía pagarse (no contra el año entero)
  function pintarKpis(d) {
    const el = view.querySelector('[data-kpis]');
    const venc = d ? d.meses.filter((m) => m.mes <= mesHoy) : [];
    const esp = venc.reduce((t, m) => t + m.esperado, 0), rec = venc.reduce((t, m) => t + m.recaudado, 0);
    const deben = cartera.filter((x) => x.estado === 'debe'), vencido = cartera.reduce((t, x) => t + x.vencido, 0);
    const favor = cartera.reduce((t, x) => t + x.a_favor, 0), pend = pagos.filter((x) => x.estado === 'pendiente');
    const porCobrar = d ? d.meses.filter((m) => m.mes > mesHoy).reduce((t, m) => t + Math.max(0, m.esperado - m.recaudado), 0) : 0;
    const k = [
      { titulo: 'Recaudado a hoy', valor: esp ? `${Math.round((rec / esp) * 100)}%` : '—', detalle: `${C.money(rec)} de ${C.money(esp)} vencidos`, icono: 'bi-graph-up-arrow' },
      { titulo: 'Vencido sin pagar', valor: C.money(vencido), detalle: deben.length ? `${deben.length} socio${deben.length > 1 ? 's' : ''} deben` : 'nadie debe', icono: 'bi-exclamation-circle' },
      { titulo: 'Por verificar', valor: C.num(pend.length), detalle: pend.length ? C.money(pend.reduce((t, x) => t + x.monto, 0)) : 'sin pagos reportados', icono: 'bi-hourglass-split' },
      { titulo: 'Saldo a favor', valor: C.money(favor), detalle: `${cartera.filter((x) => x.a_favor > 0).length} adelantados`, icono: 'bi-star' },
      { titulo: 'Por cobrar en el año', valor: C.money(porCobrar), detalle: 'meses que aún no vencen', icono: 'bi-calendar2-week' }];
    el.innerHTML = `<div class="ro-kpis">${k.map((w) => window.App.kpi(w)).join('')}</div>`;
    el.querySelectorAll('.dw-kpi').forEach((x, i) => { if (i === 1 && vencido) x.classList.add('ro-kpi-mal'); if (i === 2 && pend.length) x.classList.add('ro-kpi-ojo'); });
  }

  // Pagos que reportaron los socios: arriba, con comprobante y botones para verificar o rechazar
  function pintarPend() {
    const pend = pagos.filter((x) => x.estado === 'pendiente');
    view.querySelector('[data-pend]').innerHTML = pend.length ? `<div class="dw-card mb-4 ro-pend"><div class="d-flex align-items-center gap-2 mb-2"><i class="bi bi-hourglass-split text-warning"></i><b class="flex-grow-1">Pagos por verificar (${pend.length})</b><span class="small text-body-secondary">al verificarlos entran a la Caja menor</span></div>
      ${pend.map((p) => `<div class="ro-pend-f"><div class="min-w-0 flex-grow-1"><b>${esc(p.socio || 'Socio')}</b> <span class="text-body-secondary small">· ${C.day(p.fecha)} · <span class="text-capitalize">${esc(p.metodo || '')}</span></span>${obsLimpia(p.observaciones) ? `<div class="small text-body-secondary text-truncate">${esc(obsLimpia(p.observaciones))}</div>` : ''}</div>
        <b class="text-nowrap">${C.money(p.monto)}</b>${p.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cuotas/pagos/${p.id}/comprobante" target="_blank" rel="noopener"><i class="bi bi-paperclip me-1"></i>Comprobante</a>` : '<span class="badge text-bg-warning">Sin comprobante</span>'}
        ${W ? `<button class="btn btn-sm btn-light" data-a="editar" data-p="${p.id}" title="Editar" aria-label="Editar"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-success" data-a="verificar" data-p="${p.id}"><i class="bi bi-check-lg me-1"></i>Verificar</button><button class="btn btn-sm btn-outline-danger" data-a="rechazar" data-p="${p.id}">Rechazar</button>` : ''}</div>`).join('')}</div>` : '';
  }

  function pintarCartera() {
    const q = filtro.toLowerCase(), k = cartera.filter((x) => !q || x.nombre.toLowerCase().includes(q));
    const n = (e) => cartera.filter((x) => x.estado === e).length;
    const ORD = { debe: 0, por_vencer: 1, al_dia: 2, adelantado: 3 };
    const vis = k.filter((x) => !fEst || x.estado === fEst).sort((a, b) => ORD[a.estado] - ORD[b.estado] || b.saldo - a.saldo || a.nombre.localeCompare(b.nombre));
    const monto = (x) => x.estado === 'debe' ? C.money(x.saldo) : x.estado === 'por_vencer' ? C.money(x.saldo) : x.estado === 'adelantado' ? `+${C.money(x.a_favor)}` : C.money(x.pagado);
    const nota = (x) => x.estado === 'debe' ? (x.vencido ? `${C.money(x.vencido)} vencido` : 'debe') : x.estado === 'por_vencer' ? 'por vencer' : x.estado === 'adelantado' ? 'a favor' : 'pagado';
    view.querySelector('[data-cartera]').innerHTML = cartera.length ? `<div class="d-flex flex-wrap gap-1 mb-2">${[['', 'Todos', cartera.length], ['debe', 'Deben', n('debe')], ['por_vencer', 'Por vencer', n('por_vencer')], ['al_dia', 'Al día', n('al_dia')], ['adelantado', 'Adelantados', n('adelantado')]]
        .map(([e, l, c]) => `<button type="button" class="btn btn-sm ${fEst === e ? 'btn-primary' : 'btn-light'} rounded-pill" data-fe="${e}">${l} <span class="badge rounded-pill text-bg-${fEst === e ? 'light' : 'secondary'}">${c}</span></button>`).join('')}</div>
      ${vis.length ? `<div class="ro-cart">${vis.map((x) => `<div class="ro-cc ro-cc-${x.estado}" data-s="${x.socio_id}" ${W ? 'role="button" tabindex="0" title="Registrar un pago"' : ''}>
          <div class="d-flex align-items-center gap-2 min-w-0">${RO.avatar(x, 40)}<div class="min-w-0 flex-grow-1"><b class="ro-cc-n" title="${esc(x.nombre)}">${esc(x.nombre)}</b><div class="small text-body-secondary text-truncate" title="${esc(x.cargo || '')}">${esc(x.cargo || RO.TIPO?.[x.tipo] || 'Socio')}</div></div></div>
          <div class="ro-cc-pie"><span class="ro-cc-e"><i class="bi ${ICO[x.estado]} me-1"></i>${(EST[x.estado] || EST.debe)[1]}</span><span class="text-end"><b class="ro-cc-m">${monto(x)}</b><span class="d-block small">${nota(x)}</span></span></div>
          <div class="ro-cc-d"><span><i class="bi bi-calendar3 me-1"></i>Desde ${x.desde ? `<b class="text-capitalize">${C.monthName(x.desde)}</b>` : '—'} · ${x.periodos} ${x.periodos === 1 ? 'mes' : 'meses'}</span><span><i class="bi bi-receipt me-1"></i>${x.ultimo_pago ? `Último pago ${C.day(x.ultimo_pago)}` : 'Sin pagos'}</span></div>
          ${['debe', 'por_vencer'].includes(x.estado) && wa(x) ? `<a class="btn btn-sm btn-outline-success" href="${wa(x)}" target="_blank" rel="noopener" data-wa><i class="bi bi-whatsapp me-1"></i>Recordar por WhatsApp</a>` : ''}</div>`).join('')}</div>`
        : '<p class="small text-body-secondary">Nadie en este estado.</p>'}`
      : window.App.empty('bi-wallet2', 'No hay socios que paguen cuota, o aún no hay periodos. Crea los meses en «Periodos».');
  }

  function pintarPagos() {
    const enCartera = new Set(cartera.map((x) => x.socio_id));
    const meses = [...new Set(pagos.map((p) => String(p.fecha).slice(0, 7)))].sort().reverse();
    const lista = pagos.filter((p) => (!fPago || p.estado === fPago) && (!fMes || String(p.fecha).startsWith(fMes)) && (!filtro || String(p.socio || '').toLowerCase().includes(filtro.toLowerCase())));
    const total = lista.filter((p) => p.estado === 'verificado').reduce((t, p) => t + p.monto, 0);
    const n = (e) => pagos.filter((p) => p.estado === e).length;
    view.querySelector('[data-pfil]').innerHTML = `${[['', 'Todos', pagos.length], ['verificado', 'Verificados', n('verificado')], ['pendiente', 'Por verificar', n('pendiente')], ['rechazado', 'Rechazados', n('rechazado')], ['anulado', 'Anulados', n('anulado')]]
        .filter(([e, , c]) => !e || c).map(([e, l, c]) => `<button type="button" class="btn btn-sm ${fPago === e ? 'btn-primary' : 'btn-light'} rounded-pill" data-fp="${e}">${l} <span class="badge rounded-pill text-bg-${fPago === e ? 'light' : 'secondary'}">${c}</span></button>`).join('')}
      <select class="form-select form-select-sm ms-auto" style="max-width:190px" data-fm aria-label="Mes del pago"><option value="">Todos los meses</option>${meses.map((m) => `<option value="${m}" ${m === fMes ? 'selected' : ''}>${C.monthName(m)}</option>`).join('')}</select>
      <span class="small text-body-secondary">Verificado: <b class="text-body">${C.money(total)}</b></span>`;
    view.querySelector('[data-pagos]').innerHTML = lista.length ? window.App.table([
      { label: 'Fecha', html: (p) => `<span data-order="${esc(p.fecha)}">${C.day(p.fecha)}</span>` },
      { label: 'Socio', main: true, html: (p) => `${esc(p.socio || '')}${p.socio_id && !enCartera.has(p.socio_id) ? ' <span class="badge rounded-pill text-bg-light border" title="Esta persona no está entre los que pagan cuota (revisa su tipo o estado en Socios)">fuera de la cartera</span>' : ''}
        <div class="small text-body-secondary fw-normal"><span class="text-capitalize">${esc(p.metodo || '')}</span>${obsLimpia(p.observaciones) ? ` · ${esc(obsLimpia(p.observaciones))}` : ''}${p.motivo_rechazo ? ` · <span class="text-danger">${esc(p.motivo_rechazo)}</span>` : ''}</div>` },
      { label: 'Monto', cls: 'text-end', html: (p) => `<b class="${['anulado', 'rechazado'].includes(p.estado) ? 'text-decoration-line-through text-body-secondary' : ''}">${C.money(p.monto)}</b>` }, { label: 'Estado', html: (p) => C.chip(...(PEST[p.estado] || PEST.pendiente)) },
      { label: 'Comprobante', html: (p) => (p.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cuotas/pagos/${p.id}/comprobante" target="_blank" rel="noopener"><i class="bi bi-paperclip me-1"></i>Ver</a>`
        : `${ANT.test(p.observaciones || '') ? `<span class="badge text-bg-light border me-1" title="${esc(ANT.exec(p.observaciones)[1])}"><i class="bi bi-archive me-1"></i>Sistema anterior</span>` : ''}${W && p.estado !== 'anulado' ? `<button class="btn btn-sm btn-light" data-a="subir" data-p="${p.id}" title="Subir comprobante" aria-label="Subir comprobante"><i class="bi bi-upload"></i></button>` : ANT.test(p.observaciones || '') ? '' : '<span class="text-body-secondary">—</span>'}`) },
      { label: '', cls: 'text-end text-nowrap', html: (p) => (!W ? '' : p.estado === 'pendiente' ? `<button class="btn btn-sm btn-success" data-a="verificar" data-p="${p.id}">Verificar</button> <button class="btn btn-sm btn-outline-danger" data-a="rechazar" data-p="${p.id}">Rechazar</button>`
        : p.estado === 'verificado' ? `<button class="btn btn-sm btn-light" data-a="editar" data-p="${p.id}" title="Editar" aria-label="Editar"><i class="bi bi-pencil"></i></button> <button class="btn btn-sm btn-light" data-a="anular" data-p="${p.id}" title="Anular" aria-label="Anular"><i class="bi bi-x-circle"></i></button>`
        : p.estado === 'anulado' ? `<button class="btn btn-sm btn-outline-success" data-a="reactivar" data-p="${p.id}" title="Reactivar: vuelve a verificado y a la Caja menor"><i class="bi bi-arrow-counterclockwise me-1"></i>Reactivar</button>` : '') }], lista)
      : window.App.empty('bi-receipt', pagos.length ? 'Ningún pago con ese filtro.' : 'Aún no hay ingresos de cuotas.');
  }

  function pintar() {
    view.querySelector('[data-quien]').innerHTML = `<i class="bi bi-info-circle me-1"></i>Pagan cuota: socios activos y junta${cfg.aspirantes ? ', aspirantes' : ''}${cfg.honorarios ? ', honorarios' : ''}. Cada uno desde su activación en el club (o su ingreso).${W ? ' Toca una tarjeta o una fila del año para registrarle un pago.' : ''}`;
    pintarPend(); pintarCartera(); pintarPagos();
  }

  // Año rotario (julio → junio): barras por mes (los que aún no llegan, rayados como proyectados) y una casilla por socio y mes.
  const CEL = { pagado: 'Pagado', parcial: 'Abono parcial', debe: 'Debe', pendiente: 'Aún no vence', na: 'Sin cuota' };
  const MES = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  let ultimoAnio = null;
  async function pintarAnio(a) {
    const el = view.querySelector('[data-anio]');
    let d; try { d = await api(`/api/cuotas/anio${a ? `?anio=${a}` : ''}`); } catch (x) { el.innerHTML = ''; pintarKpis(null); return; }
    anio = d.anio;
    if (d.anio === d.actual) ultimoAnio = d;
    pintarKpis(ultimoAnio || d);
    const esp = d.meses.reduce((t, m) => t + m.esperado, 0), rec = d.meses.reduce((t, m) => t + m.recaudado, 0);
    const corto = (m) => MES[+m.slice(5)];
    el.innerHTML = `<div class="dw-card mb-4">
      <div class="d-flex align-items-center gap-2 mb-1 flex-wrap"><h2 class="h6 m-0 flex-grow-1"><i class="bi bi-calendar-range me-1"></i>Año rotario ${esc(d.nombre)} <span class="small text-body-secondary fw-normal">· julio a junio</span></h2>
        <div class="btn-group btn-group-sm"><button class="btn btn-light" data-ay="${d.anio - 1}" ${d.anios[0] >= d.anio ? 'disabled' : ''} aria-label="Año anterior"><i class="bi bi-chevron-left"></i></button>
        <button class="btn btn-light" data-ay="${d.anio + 1}" ${d.anios.at(-1) <= d.anio ? 'disabled' : ''} aria-label="Año siguiente"><i class="bi bi-chevron-right"></i></button></div></div>
      <div class="small text-body-secondary mb-2">En el año: <b class="text-body">${C.money(rec)}</b> recaudados de ${C.money(esp)} esperados${esp ? ` (${Math.round((rec / esp) * 100)}%)` : ''}</div>
      <div data-abars></div>
      ${d.rows.length ? `<div class="ro-anio mt-3"><table><thead><tr><th></th>${d.meses.map((m) => `<th class="${m.mes === mesHoy ? 'ro-hoy' : ''}" title="${m.monto == null ? 'Sin periodo creado' : C.money(m.monto)}">${corto(m.mes)}</th>`).join('')}<th class="text-end">Pagados</th></tr></thead>
        <tbody>${d.rows.map((r) => `<tr ${W ? `data-s="${r.socio_id}" title="Registrar un pago de ${esc(r.nombre)}"` : ''}><td class="ro-anio-n">${RO.avatar(r, 26)}<span class="text-truncate" title="${esc(r.nombre)}">${esc(r.nombre)}</span>${r.por_verificar ? '<i class="bi bi-hourglass-split text-warning" title="Tiene pagos por verificar"></i>' : ''}</td>
          ${r.celdas.map((x) => `<td class="${x.mes === mesHoy ? 'ro-hoy' : ''}"><i class="ro-c ro-c-${x.estado}" title="${corto(x.mes)} · ${CEL[x.estado]}${x.monto ? ` · ${C.money(x.aplicado)} de ${C.money(x.monto)}` : ''}"></i></td>`).join('')}
          <td class="text-end small"><b>${r.pagados}</b>${r.a_favor ? `<div class="text-success" title="Saldo a favor">+${C.money(r.a_favor)}</div>` : ''}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td class="ro-anio-n small text-body-secondary">Recaudado</td>${d.meses.map((m) => `<td class="small ${m.mes === mesHoy ? 'ro-hoy' : ''}" title="${C.money(m.recaudado)} de ${C.money(m.esperado)}">${m.esperado ? `${Math.round((m.recaudado / m.esperado) * 100)}%` : ''}</td>`).join('')}<td></td></tr></tfoot></table></div>
        <div class="dw-legend mt-2">${['pagado', 'parcial', 'debe', 'pendiente'].map((k) => `<span><i class="ro-c ro-c-${k}"></i>${CEL[k]}</span>`).join('')}<span><i class="ro-c ro-c-na"></i>Sin cuota</span></div>` : ''}</div>`;
    C.bars(el.querySelector('[data-abars]'), d.meses.map((m) => ({ label: corto(m.mes), a: m.recaudado, b: Math.max(0, m.esperado - m.recaudado), projected: m.mes > mesHoy })), { la: 'Pagado', lb: 'Falta' });
  }

  async function cargar() {
    [cartera, pagos, cfg] = await Promise.all([api('/api/cuotas/cartera').then((d) => d.rows), api('/api/cuotas/pagos').then((d) => d.rows), api('/api/cuotas/config').catch(() => cfg)]);
    pintar(); pintarAnio(anio);
  }

  view.innerHTML = `<style>.ro-kpis{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));margin-bottom:16px}
      .ro-kpi-mal .dw-kpi__icon{background:rgba(220,53,69,.15);color:var(--bs-danger)}.ro-kpi-ojo .dw-kpi__icon{background:rgba(255,193,7,.18);color:#d97706}
      .ro-pend{border-left:4px solid var(--bs-warning)}.ro-pend-f{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--bs-border-color)}
      .ro-cart{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr))}
      .ro-cc{--c:var(--bs-secondary-color);display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;border:1px solid color-mix(in srgb,var(--c) 30%,var(--bs-border-color));border-left:5px solid var(--c);background:color-mix(in srgb,var(--c) 7%,var(--bs-body-bg));min-width:0;overflow:hidden}
      .ro-cc[role=button]{cursor:pointer}.ro-cc[role=button]:hover{background:color-mix(in srgb,var(--c) 13%,var(--bs-body-bg))}
      .ro-cc-n{display:block;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ro-cc-debe{--c:var(--bs-danger)}.ro-cc-por_vencer{--c:#d97706}.ro-cc-al_dia{--c:var(--bs-success)}.ro-cc-adelantado{--c:#0284c7}
      .ro-cc-pie{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--c) 12%,transparent);color:var(--c)}
      .ro-cc-e{font-weight:700;white-space:nowrap}.ro-cc-m{font-size:1.15rem;font-variant-numeric:tabular-nums}.ro-cc-pie .small{opacity:.85;line-height:1.1}
      .ro-cc-d{display:grid;gap:2px;font-size:.8rem;color:var(--bs-secondary-color)}
      .ro-anio{overflow-x:auto}.ro-anio table{width:100%;border-collapse:separate;border-spacing:3px;font-size:.8rem}.ro-anio th{font-weight:600;color:var(--bs-secondary-color);text-align:center}
      .ro-anio td{text-align:center;padding:0}.ro-anio-n{display:flex;align-items:center;gap:6px;text-align:left!important;min-width:190px;max-width:260px;padding-right:6px!important}
      .ro-anio tbody tr[data-s]{cursor:pointer}.ro-anio tbody tr[data-s]:hover td{background:rgba(var(--dw-p-rgb),.06)}.ro-anio .ro-hoy{background:rgba(var(--dw-p-rgb),.1);border-radius:6px}.ro-anio th.ro-hoy{color:var(--dw-p)}
      .ro-anio tfoot td{padding-top:4px;color:var(--bs-secondary-color);font-variant-numeric:tabular-nums}
      .ro-c{display:inline-block;width:100%;min-width:18px;height:18px;border-radius:5px;vertical-align:middle}.dw-legend .ro-c{width:12px;min-width:12px;height:12px;margin-right:4px}
      .ro-c-pagado{background:var(--bs-success)}.ro-c-parcial{background:var(--bs-warning)}.ro-c-debe{background:var(--bs-danger)}.ro-c-pendiente{background:rgba(var(--dw-p-rgb),.18)}.ro-c-na{border:1px dashed var(--bs-border-color)}</style>
    <div data-kpis></div><div data-pend></div><div data-anio></div>
    <div class="d-flex align-items-center gap-2 mb-1"><h2 class="h6 mb-0 flex-grow-1">Cartera</h2><input class="form-control form-control-sm" style="max-width:220px" placeholder="Buscar socio…" data-q aria-label="Buscar socio"></div>
    <p class="small text-body-secondary mb-2" data-quien></p>
    <div class="mb-4" data-cartera></div>
    <h2 class="h6 mb-2">Ingresos de cuotas</h2><div class="d-flex flex-wrap gap-1 align-items-center mb-2" data-pfil></div><div class="dw-card p-0 p-md-2" data-pagos></div>`;
  view.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.ro-cc')) e.target.click(); });
  view.querySelector('[data-q]').addEventListener('input', (e) => { filtro = e.target.value.trim(); pintarCartera(); pintarPagos(); });
  view.addEventListener('change', (e) => { if (e.target.matches('[data-fm]')) { fMes = e.target.value; pintarPagos(); } });
  view.addEventListener('click', (e) => {
    const y = e.target.closest('[data-ay]'); if (y) return pintarAnio(Number(y.dataset.ay));
    const b = e.target.closest('[data-a]'); if (b) return accion(b.dataset.a, pagos.find((p) => String(p.id) === b.dataset.p));
    const fe = e.target.closest('[data-fe]'); if (fe) { fEst = fe.dataset.fe; return pintarCartera(); }
    const fp = e.target.closest('[data-fp]'); if (fp) { fPago = fp.dataset.fp; return pintarPagos(); }
    if (e.target.closest('[data-wa]')) return;
    const s = e.target.closest('[data-s]'); if (s && W) registrar(s.dataset.s);
  });
  await cargar();
});
