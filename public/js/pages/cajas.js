// Finanzas: solo dos cajas. Arriba se elige la caja (Caja menor · Club o Caja mayor · Obras) y abajo se ven SUS movimientos,
// su flujo de los 12 meses del año rotario (julio a junio) y en qué se gasta. Cada caja tiene sus propias categorías. Traslados.
// En la Caja menor, «Obligaciones del club»: lo que el club debe pagar (cuota distrital) frente a la plata que hay → cuánto falta,
// y las cuotas de los socios que se esperan cada mes (en la gráfica, rayado = proyectado).
DW.ready.then(async (me) => {
  if (!me.pageAllowed) return;
  const { api, esc, toast } = window.App;
  const C = window.App.Crud, RO = window.RO;
  const view = document.querySelector('[data-view]'), acciones = document.querySelector('[data-acciones]');
  const W = !me.business.readOnly;
  const CUO = me.canManage && me.modules.some((x) => x.id === 'cuotas');   // ver/editar las cuotas desde la caja
  const [cat, proys] = await Promise.all([api('/api/cajas/categorias'), me.modules.some((m) => m.id === 'impacto') ? RO.proyectos() : []]);
  const ICON = { menor: 'bi-cup-hot', mayor: 'bi-bricks' };
  const corto = (m) => ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][+m.slice(5)];
  let caja = ['menor', 'mayor'].includes(location.hash.slice(1)) ? location.hash.slice(1) : (() => { try { return localStorage.getItem('ro_caja') || 'menor'; } catch (_) { return 'menor'; } })(), res = null, pro = null, may = null, tabla = null, anio = null;
  let cajita = location.hash === '#cajita';
  const elegir = (k) => {
    if (k === 'cajita') { cajita = true; view.classList.add('ro-modo-cajita'); return pintarCajita(); }
    cajita = false; view.classList.remove('ro-modo-cajita');
    caja = k; try { localStorage.setItem('ro_caja', caja); } catch (_) {} if (res) { pintarCajas(); pintarTabla(); }
  };
  const nav = RO.nav(cajita ? 'cajita' : caja, elegir);

  /* ---------- Cajita de macería: lo que se recoge en cada reunión (se anota al conducirla) ---------- */
  let anioC = null;
  async function pintarCajita() {
    const el = view.querySelector('[data-cajita]'); el.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    let d; try { d = await api(`/api/cajas/cajita${anioC ? `?anio=${anioC}` : ''}`); } catch (x) { el.innerHTML = `<div class="dw-card">${esc(x.message)}</div>`; return; }
    anioC = d.anio; const max = Math.max(1, ...d.rows.map((x) => x.recaudo));
    el.innerHTML = `<div class="dw-card mb-3"><div class="d-flex align-items-center gap-2 flex-wrap"><i class="bi bi-coin fs-2" style="color:#E08E0B"></i>
        <div class="flex-grow-1"><div class="small text-body-secondary">Cajita de macería · año rotario ${esc(d.nombre)}</div><div class="ro-saldo">${C.money(d.total)}</div>
        <div class="small">${d.rows.length} reuniones · promedio ${C.money(d.promedio)} por reunión${d.pendiente ? ` · <b class="text-warning-emphasis">${C.money(d.pendiente)} por pasar a la Caja menor</b>` : d.total ? ' · <span class="text-success">todo está en la Caja menor</span>' : ''}</div></div>
        <div class="btn-group btn-group-sm"><button class="btn btn-light" data-cay="-1" aria-label="Año anterior"><i class="bi bi-chevron-left"></i></button><button class="btn btn-light" data-cay="1" aria-label="Año siguiente"><i class="bi bi-chevron-right"></i></button></div></div></div>
      ${d.rows.length ? `<div class="dw-card">${d.rows.map((x) => `<div class="d-flex align-items-center gap-3 py-2 border-bottom flex-wrap">
          <div style="min-width:92px" class="small text-capitalize">${C.day(x.fecha)}</div>
          <div class="flex-grow-1 min-w-0"><b class="d-block text-truncate small">${esc(x.titulo)}</b><div class="progress mt-1" style="height:8px"><div class="progress-bar" style="width:${Math.round((x.recaudo / max) * 100)}%;background:#E08E0B"></div></div></div>
          <b style="min-width:90px" class="text-end">${C.money(x.recaudo)}</b>
          ${x.movimiento_id ? '<span class="badge rounded-pill text-bg-success"><i class="bi bi-check2 me-1"></i>En la caja</span>' : W ? `<button class="btn btn-sm btn-outline-primary" data-cing="${x.id}">Pasar a la Caja menor</button>` : '<span class="badge rounded-pill text-bg-warning">Pendiente</span>'}</div>`).join('')}</div>`
        : window.App.empty('bi-coin', 'Aún no hay recaudos. Se anotan al conducir cada reunión, en el punto «Cajita de macería».')}`;
    el.onclick = async (e) => {
      const y = e.target.closest('[data-cay]'); if (y) { anioC += Number(y.dataset.cay); return pintarCajita(); }
      const b = e.target.closest('[data-cing]'); if (!b) return;
      b.disabled = true;
      try { await api(`/api/cajas/cajita/${b.dataset.cing}/ingresar`, { method: 'POST', body: {} }); toast('Listo: entró a la Caja menor'); pintarCajita(); resumen(); } catch (x) { toast(x.message, false); b.disabled = false; }
    };
  }

  if (W) {
    acciones.innerHTML = '<button class="btn btn-outline-primary" data-tras><i class="bi bi-arrow-left-right me-1"></i>Trasladar</button>';
    acciones.querySelector('[data-tras]').onclick = async () => {
      const out = await C.form({ title: 'Trasladar entre cajas', fields: [{ k: 'desde', label: 'Sale de', type: 'select', options: Object.entries(cat.cajas) }, { k: 'monto', label: 'Monto', type: 'money', required: true },
        { k: 'fecha', label: 'Fecha', type: 'date', default: C.todayCo() }, { k: 'concepto', label: 'Concepto', type: 'text' }], values: { desde: caja }, okText: 'Trasladar' });
      if (!out) return;
      try { await api('/api/cajas/traslado', { method: 'POST', body: out }); toast('Traslado hecho'); cargar(); } catch (x) { toast(x.message, false); }
    };
  }

  const opcionesCat = (k) => { const c = cat.categorias[k]; return [...new Set([...c.egreso, ...c.ingreso])].map((x) => [x, x]); };

  // Selector del año rotario (‹ 2026-2027 ›)
  const selAnio = (nombre) => `<div class="btn-group btn-group-sm ms-auto"><button class="btn btn-light" data-ay="-1" aria-label="Año anterior"><i class="bi bi-chevron-left"></i></button>
    <span class="btn btn-light disabled text-body fw-semibold">${esc(nombre)}</span><button class="btn btn-light" data-ay="1" aria-label="Año siguiente"><i class="bi bi-chevron-right"></i></button></div>`;

  function pintarCajas() {
    view.querySelector('[data-cajas]').innerHTML = res.cajas.map((k) => `<button type="button" class="ro-caja ${k.id === caja ? 'on' : ''}" data-caja="${k.id}">
      <span class="d-flex align-items-center gap-2"><i class="bi ${ICON[k.id]} fs-4"></i><b>${esc(k.nombre)}</b>${k.id === caja ? '<i class="bi bi-check-circle-fill ms-auto"></i>' : ''}</span>
      <span class="ro-saldo ${k.saldo < 0 ? 'text-danger' : ''}">${C.money(k.saldo)}</span>
      <span class="small">Este mes: <span class="text-success">+${C.money(k.ingresos_mes)}</span> · <span class="text-danger">−${C.money(k.egresos_mes)}</span></span></button>`).join('');
    const k = res.cajas.find((x) => x.id === caja);
    // Revisión de la caja: si quedó en negativo, de dónde sale (entradas vs. salidas y en qué se fue la plata);
    // y cuántos egresos no tienen comprobante (para el cierre del mes).
    const rv = k.revision || {};
    view.querySelector('[data-revision]').innerHTML = (k.saldo < 0 ? `<div class="alert alert-danger d-flex gap-2 mb-2"><i class="bi bi-exclamation-octagon-fill fs-5"></i><div>
        <b>${esc(k.nombre)} en negativo (${C.money(k.saldo)}).</b> Desde ${rv.desde ? C.day(rv.desde) : 'el inicio'} entraron <b>${C.money(rv.entradas)}</b> y salieron <b>${C.money(rv.salidas)}</b>.
        ${rv.salidas_por?.length ? `<div class="small mt-1">Salió sobre todo en: ${rv.salidas_por.map((x) => `${esc(x.rubro)} (${C.money(x.total)})`).join(' · ')}.</div>` : ''}
        <div class="small mt-1">Lo más común: falta registrar un ingreso (aporte de una alianza, traslado desde la otra caja o el saldo inicial). Regístralo con «Nuevo movimiento» o «Trasladar».</div></div></div>` : '')
      + (rv.sin_comprobante ? `<div class="alert alert-warning py-2 small d-flex gap-2 align-items-center mb-2"><i class="bi bi-receipt"></i><span>${rv.sin_comprobante} egreso${rv.sin_comprobante > 1 ? 's' : ''} sin comprobante en esta caja. Súbelos antes del cierre del mes.</span></div>` : '');
    // Caja menor: los meses que vienen muestran lo proyectado (rayado): cuotas de socios esperadas y obligaciones que vencen
    const pm = caja === 'menor' && pro ? Object.fromEntries(pro.meses.map((m) => [m.mes, m])) : {};
    const filas = k.meses.map((x) => { const p = pm[x.mes]; return p?.proyectado && x.mes > res.mes ? { label: corto(x.mes), a: p.cuotas_proy, b: p.oblig_proy, projected: true } : { label: corto(x.mes), a: x.ingresos, b: x.egresos }; });
    pintarObligaciones();
    view.querySelector('[data-flujo-t]').innerHTML = `<span class="ro-h m-0">Flujo del año rotario · julio a junio</span>${selAnio(res.nombre_anio)}`;
    C.bars(view.querySelector('[data-flujo]'), filas, { la: 'Ingresos', lb: 'Egresos' });
    view.querySelector('[data-tot]').innerHTML = `${caja === 'menor' && pro ? '<i class="bi bi-info-circle me-1"></i>Rayado = proyectado: cuotas que deben pagar los socios y obligaciones que vencen. ' : ''}Año: <span class="text-success">+${C.money(k.meses.reduce((t, x) => t + x.ingresos, 0))}</span> · <span class="text-danger">−${C.money(k.meses.reduce((t, x) => t + x.egresos, 0))}</span>`;
    C.rank(view.querySelector('[data-cats]'), k.categorias.slice(0, caja === 'menor' && pro ? 5 : 8).map((x) => ({ k: x.categoria, n: x.total })), C.money);
    if (!k.categorias.length) view.querySelector('[data-cats]').innerHTML = '<p class="small text-body-secondary mb-0">Sin inversiones en este año rotario.</p>';
    view.querySelector('[data-tit]').innerHTML = `Movimientos · ${esc(k.nombre)}`;
  }

  /* ---------- Obligaciones (solo Caja menor) = «¿En qué se gasta?» ----------
     Cada rubro de gasto es una obligación del año rotario: valor (se edita), pagado y botón Pagar (con comprobante; queda en
     Movimientos). Arriba el total de obligaciones. La lista tiene alto fijo y se desplaza por dentro: la tarjeta no crece. */
  const OEST = { pagada: ['ok', 'Pagada'], pendiente: ['soon', 'Pendiente'], sin_valor: ['free', 'Sin valor'] };
  function pintarObligaciones() {
    const top = view.querySelector('[data-otop]'), lista = view.querySelector('[data-olista]'), dist = view.querySelector('[data-dist]');
    const col = (k) => view.querySelector(`[data-col="${k}"]`), menor = caja === 'menor' && !!pro;
    view.querySelector('[data-cats-t]').hidden = menor; view.querySelector('[data-cats]').hidden = menor;
    view.querySelector('[data-cats-t]').textContent = caja === 'mayor' ? 'En qué se gasta · año rotario' : 'Inversión del club · año rotario';
    const conMayor = caja === 'mayor' && !!may;
    col('res').hidden = !menor && !conMayor; col('graf').className = menor || conMayor ? 'col-lg-8' : 'col-12'; col('inv').className = menor || conMayor ? 'col-lg-4' : 'col-12';
    view.querySelector('[data-nuevo]').innerHTML = '';
    if (conMayor) { lista.innerHTML = ''; return pintarMayor(top, dist, col); }
    if (!menor) { top.innerHTML = ''; lista.innerHTML = ''; dist.innerHTML = ''; col('dist').hidden = true; return; }
    const p = pro, pct = Math.round((p.pagado / (p.total_obligaciones || 1)) * 100);
    const deDist = p.rubros.filter((r) => r.distrito), totDist = deDist.reduce((t, r) => t + r.valor, 0), totClub = p.total_obligaciones - totDist;
    top.innerHTML = `<div class="ro-h mt-0">Obligaciones · ${esc(p.nombre)}</div>
      <div class="d-flex align-items-baseline gap-2 flex-wrap"><span class="ro-saldo" style="font-size:1.6rem">${C.money(p.total_obligaciones)}</span><span class="small text-body-secondary">${pct}% pagado</span></div>
      ${C.meter(p.pagado, p.total_obligaciones || 1)}
      <div class="ro-ob mt-2"><div><span>Pagado</span><b>${C.money(p.pagado)}</b></div><div><span>Por pagar</span><b>${C.money(p.por_pagar)}</b></div><div><span>En caja</span><b>${C.money(p.saldo)}</b></div>
        <div class="${p.falta ? 'bad' : 'ok'}"><span>${p.falta ? 'Faltan' : 'Alcanza'}</span><b>${p.falta ? C.money(p.falta) : '<i class="bi bi-check-lg"></i>'}</b></div></div>
      <div class="ro-split mt-2"><span><i class="bi bi-diagram-3"></i>Del distrito <b>${C.money(totDist)}</b></span><span><i class="bi bi-cup-hot"></i>Inversión del club <b>${C.money(totClub)}</b></span></div>
      ${p.cuota_mes ? `<div class="small text-body-secondary mt-2"><i class="bi bi-people me-1"></i>Cuotas de socios: ${C.money(p.cuota_mes)} al mes${p.meses_para_cubrir ? ` · cubren lo que falta en ${p.meses_para_cubrir} ${p.meses_para_cubrir === 1 ? 'mes' : 'meses'}` : ''}</div>` : ''}`;
    const dd = delDistrito(p);
    col('dist').hidden = false;
    dist.innerHTML = `${dd || '<div class="ro-h mt-0"><i class="bi bi-diagram-3 me-1"></i>Del distrito</div>'}<div data-myr></div>`;
    myRotary(dist.querySelector('[data-myr]')).then(() => { const sin = !dd && !myr.length; col('dist').hidden = sin; col('inv').className = sin ? 'col-12' : 'col-lg-4'; });
    const inv = p.rubros.filter((r) => !r.distrito);
    lista.innerHTML = `<div class="d-flex align-items-center gap-2 mb-2"><div class="ro-h m-0 flex-grow-1">Inversión del club</div>${W ? '<button class="btn btn-sm btn-link p-0" data-nanio title="Copiar del año anterior y decir qué proyectos siguen"><i class="bi bi-calendar-plus me-1"></i>Preparar año</button>' : ''}</div>
      ${inv.length ? `<div class="ro-rubros">${inv.map((r) => `<div class="ro-rubro">
        <div class="ro-rubro__n" title="${esc(r.categoria)}">${esc(r.categoria)}</div>
        <div class="ro-rubro__v"><b>${C.money(r.pagado)}</b><span>${r.valor ? `de ${C.money(r.valor)}` : 'invertido'}</span></div>
        ${r.valor ? C.meter(r.pagado, r.valor) : ''}
        <div class="ro-rubro__f">${C.chip(...OEST[r.estado])}${W ? `<span class="ms-auto d-flex gap-1"><button class="btn btn-sm btn-primary" data-rpagar="${esc(r.categoria)}"><i class="bi bi-cash me-1"></i>Pagar</button>
          <button class="btn btn-sm btn-light" data-reditar="${esc(r.categoria)}" aria-label="Editar"><i class="bi bi-pencil"></i></button></span>` : ''}</div></div>`).join('')}</div>`
        : '<p class="small text-body-secondary mb-2">Sin inversiones este año. Agrega las que el club va a pagar (reconocimientos, camisetas, pines…).</p>'}
      ${W ? '<button class="btn btn-sm btn-link px-0" data-ragregar><i class="bi bi-plus-lg me-1"></i>Nueva inversión</button>' : ''}`;
    avisoNuevoAnio();
  }
  /* ---------- Caja mayor: obligaciones con los proyectos (comprometido vs. gastado) y la lista de proyectos que se alimentan de ella ---------- */
  const PEST = { propuesta: ['free', 'Propuesta'], planeacion: ['soon', 'Planeación'], en_curso: ['ok', 'En curso'], finalizado: ['free', 'Finalizado'], cancelado: ['bad', 'Cancelado'] };
  function pintarMayor(top, dist, col) {
    const m = may, pct = m.comprometido ? Math.round(((m.comprometido - m.por_gastar) / m.comprometido) * 100) : 0;
    top.innerHTML = `<div class="ro-h mt-0">Obligaciones · ${esc(m.nombre)}</div>
      <div class="d-flex align-items-baseline gap-2 flex-wrap"><span class="ro-saldo" style="font-size:1.6rem">${C.money(m.comprometido)}</span><span class="small text-body-secondary">comprometido con proyectos${m.comprometido ? ` · ${pct}% gastado` : ''}</span></div>
      ${m.comprometido ? C.meter(m.comprometido - m.por_gastar, m.comprometido) : ''}
      <div class="ro-ob mt-2"><div><span>Gastado este año</span><b>${C.money(m.gastado_anio)}</b></div><div><span>Por gastar</span><b>${C.money(m.por_gastar)}</b></div><div><span>En caja</span><b>${C.money(m.saldo)}</b></div>
        <div class="${m.falta ? 'bad' : 'ok'}"><span>${m.falta ? 'Faltan' : 'Alcanza'}</span><b>${m.falta ? C.money(m.falta) : '<i class="bi bi-check-lg"></i>'}</b></div></div>
      <div class="ro-split mt-2"><span><i class="bi bi-kanban"></i>Proyectos abiertos <b>${m.proyectos.filter((p) => p.abierto).length}</b></span>${m.sin_proyecto.n ? `<span><i class="bi bi-question-circle"></i>Gastos sin proyecto <b>${C.money(m.sin_proyecto.total)}</b></span>` : ''}</div>
      ${m.sin_proyecto.n ? `<div class="small text-body-secondary mt-2"><i class="bi bi-info-circle me-1"></i>${m.sin_proyecto.n} egreso${m.sin_proyecto.n > 1 ? 's' : ''} de este año sin proyecto: edítalos en Movimientos y elige su proyecto.</div>` : ''}`;
    col('dist').hidden = false;
    const imp = me.modules.some((x) => x.id === 'impacto');
    dist.innerHTML = `<div class="d-flex align-items-center gap-2 mb-2"><div class="ro-h m-0 flex-grow-1"><i class="bi bi-bricks me-1"></i>Proyectos de la Caja mayor</div>${imp ? '<a class="small" href="/staff/impacto.html">Ir a Impacto</a>' : ''}</div>
      <div class="small text-body-secondary mb-3">Los proyectos con aporte del club desde esta caja o con gastos en ella. Comprometido = el aporte del club; llevan = lo que ha salido de la caja para el proyecto.</div>
      ${m.proyectos.length ? `<div class="ro-proys">${m.proyectos.map((p) => `<div class="ro-proy">
        <div class="d-flex align-items-start gap-2"><div class="flex-grow-1 min-w-0">${imp ? `<a class="ro-rubro__n d-block text-reset text-decoration-none" href="/staff/impacto.html#p=${p.id}">${esc(p.nombre)}</a>` : `<div class="ro-rubro__n">${esc(p.nombre)}</div>`}
          <div class="small text-body-secondary">${[p.fecha_inicio ? C.day(p.fecha_inicio) : '', p.fecha_fin ? `a ${C.day(p.fecha_fin)}` : ''].filter(Boolean).join(' ')}</div></div>${C.chip(...(PEST[p.estado] || ['free', p.estado]))}</div>
        <div class="ro-rubro__v"><b>${C.money(p.gastado)}</b><span>${p.comprometido ? `llevan de ${C.money(p.comprometido)}` : 'llevan (sin aporte registrado)'}</span></div>
        ${p.comprometido ? C.meter(p.gastado, p.comprometido) : ''}
        <div class="ro-rubro__f small"><span>Este año ${C.money(p.gastado_anio)}</span>${p.abierto && p.comprometido ? `<span class="ms-auto ${p.por_gastar ? '' : 'text-success'}">${p.por_gastar ? `Faltan ${C.money(p.por_gastar)}` : 'Completo'}</span>` : ''}</div></div>`).join('')}</div>`
        : `<p class="small text-body-secondary mb-0">Ningún proyecto se alimenta todavía de esta caja. Registra el aporte del club (Caja mayor) en el proyecto${imp ? ' desde Impacto' : ''} o elige el proyecto al registrar un egreso.</p>`}`;
  }
  /* ---------- Ventas de bonos: qué socio vendió cada bono y a quién ---------- */
  let socios = null;
  async function ventasBono(id) {
    let d; try { d = await api(`/api/cajas/bonos/${id}/ventas`); } catch (x) { return toast(x.message, false); }
    const { el, m } = window.App.modal(`<div class="modal-header border-0 pb-0"><h2 class="modal-title h5">Ventas · ${esc(d.bono.nombre)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div><div class="modal-body" data-vb></div>`, { size: 'modal-lg' });
    const pintar = () => {
      const falta = d.bono.asignados - d.con_comprador;
      el.querySelector('[data-vb]').innerHTML = `<div class="ro-ob mb-3"><div><span>Bonos del club</span><b>${C.num(d.bono.asignados)}</b></div><div><span>Vendidos</span><b>${C.num(d.bono.vendidos)}</b></div><div class="${falta ? '' : 'ok'}"><span>Con comprador</span><b>${C.num(d.con_comprador)}</b></div></div>
        ${d.bono.vendidos > d.con_comprador ? `<div class="alert alert-warning py-2 small">Faltan ${C.num(d.bono.vendidos - d.con_comprador)} bonos por registrar: a quién se vendió y qué socio lo vendió.</div>` : ''}
        ${d.rows.length ? `<div class="table-responsive"><table class="table table-sm align-middle"><thead><tr><th>Socio que vendió</th><th>Comprador</th><th class="text-end">Bonos</th><th>Fecha</th>${W ? '<th></th>' : ''}</tr></thead><tbody>
          ${d.rows.map((v) => `<tr><td>${v.socio ? esc(v.socio) : '<span class="text-body-secondary">—</span>'}</td><td><b>${esc(v.comprador)}</b>${v.telefono ? `<div class="small text-body-secondary">${esc(v.telefono)}</div>` : ''}${v.numeros ? `<div class="small text-body-secondary">N.º ${esc(v.numeros)}</div>` : ''}</td>
            <td class="text-end">${C.num(v.cantidad)}</td><td class="small">${C.day(v.fecha)}</td>${W ? `<td class="text-end"><button class="btn btn-sm btn-light" data-ved="${v.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
          : '<p class="small text-body-secondary">Todavía no hay ventas registradas.</p>'}
        ${W && falta > 0 ? '<button class="btn btn-primary btn-sm" data-vnueva><i class="bi bi-plus-lg me-1"></i>Registrar venta</button>' : ''}`;
    };
    const form = async (v) => {
      socios = socios || await RO.socios();
      const out = await C.form({ title: v ? 'Editar venta' : 'Registrar venta', fields: [
        { k: 'socio_id', label: 'Socio que lo vendió', type: 'select', options: RO.optsSocios(socios, 'Sin socio', v?.socio_id) },
        { k: 'comprador', label: 'A quién se le vendió', type: 'text', required: true }, { k: 'telefono', label: 'Teléfono del comprador', type: 'text' },
        { k: 'cantidad', label: 'Bonos', type: 'int', required: true }, { k: 'numeros', label: 'Números de los bonos', type: 'text', hint: 'opcional' },
        { k: 'fecha', label: 'Fecha', type: 'date', required: true }, { k: 'notas', label: 'Notas', type: 'long' }],
        values: v || { cantidad: 1, fecha: C.todayCo() }, okText: 'Guardar',
        onDelete: v ? () => api(`/api/cajas/bonos/ventas/${v.id}`, { method: 'DELETE' }) : undefined });
      if (!out) return;
      if (out !== 'deleted') { try { await api(v ? `/api/cajas/bonos/ventas/${v.id}` : `/api/cajas/bonos/${id}/ventas`, { method: v ? 'PATCH' : 'POST', body: out }); toast('Venta guardada'); } catch (x) { return toast(x.message, false); } }
      d = await api(`/api/cajas/bonos/${id}/ventas`); pintar(); resumen();
    };
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-vnueva]')) return form(null);
      const ed = e.target.closest('[data-ved]'); if (ed) return form(d.rows.find((x) => x.id === Number(ed.dataset.ved)));
    });
    pintar();
  }
  /* ---------- Empezar el año rotario: inversiones del año anterior + proyectos que siguen ---------- */
  let nuevo = null;
  const anioHoy = () => { const d = C.todayCo(); return +d.slice(0, 4) - (+d.slice(5, 7) < 7 ? 1 : 0); };
  const noAhora = (a) => { try { return localStorage.getItem(`ro_nanio_${me.business.id}_${a}`) === '1'; } catch (_) { return false; } };
  async function avisoNuevoAnio() {
    if (!W || pro.anio < anioHoy() || noAhora(pro.anio)) return;
    try { nuevo = await api(`/api/cajas/nuevo-anio?anio=${pro.anio}`); } catch { return; }
    if (nuevo.listo || (!nuevo.rubros.length && !nuevo.proyectos.length) || caja !== 'menor') return;
    view.querySelector('[data-nuevo]').innerHTML = `<div class="alert alert-info d-flex flex-wrap gap-2 align-items-center mb-3"><i class="bi bi-calendar-plus fs-5"></i>
      <div class="flex-grow-1"><b>Año rotario ${esc(nuevo.nombre)}.</b> Trae las inversiones del club de ${esc(nuevo.anterior)} (con su valor) y cuéntanos qué proyectos siguen.</div>
      <button class="btn btn-sm btn-primary" data-nanio>Preparar el año</button><button class="btn btn-sm btn-link" data-nanio-no>Ahora no</button></div>`;
  }
  async function prepararAnio() {
    try { nuevo = await api(`/api/cajas/nuevo-anio?anio=${pro.anio}`); } catch (x) { return toast(x.message, false); }
    const ya = new Set(pro.rubros.map((r) => r.categoria)), nombres = new Set(nuevo.rubros.map((r) => r.categoria));
    const filas = [...nuevo.rubros.map((r) => ({ ...r, on: true })), ...nuevo.sugeridas.filter((x) => !nombres.has(x)).map((x) => ({ categoria: x, valor: 0, on: false }))]
      .map((r) => ({ ...r, on: r.on && !ya.has(r.categoria) || false, ya: ya.has(r.categoria) }));
    const fila = (r, i) => `<div class="ro-nfila"><input class="form-check-input" type="checkbox" data-i="${i}" ${r.on ? 'checked' : ''} ${r.ya ? 'disabled' : ''} id="nr${i}">
      <label class="flex-grow-1 small" for="nr${i}">${esc(r.categoria)}${r.ya ? ' <span class="text-body-secondary">· ya está</span>' : ''}</label>
      <input class="form-control form-control-sm" style="max-width:140px" inputmode="numeric" placeholder="Valor" data-v="${i}" value="${r.valor ? C.money(r.valor) : ''}" ${r.ya ? 'disabled' : ''}></div>`;
    const EST = { propuesta: 'Propuesta', planeacion: 'Planeación', en_curso: 'En curso' };
    const { el, m } = window.App.modal(`<div class="modal-header border-0 pb-0"><h2 class="modal-title h5">Preparar el año ${esc(nuevo.nombre)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body"><style>.ro-nfila{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--bs-border-color)}</style>
        <div class="ro-h mt-0">Inversiones del club</div><p class="small text-body-secondary">Marcadas = las del año ${esc(nuevo.anterior)}. Cambia el valor, desmarca las que no vas a usar o agrega otra. La cuota distrital y los bonos los pone el distrito.</p>
        <div data-nfilas>${filas.map(fila).join('')}</div>
        <div class="d-flex gap-2 mt-2"><input class="form-control form-control-sm" placeholder="Otra inversión (nombre)" data-otra><button type="button" class="btn btn-sm btn-outline-primary text-nowrap" data-otra-add><i class="bi bi-plus-lg"></i> Agregar</button></div>
        ${nuevo.proyectos.length ? `<div class="ro-h">Proyectos abiertos</div><p class="small text-body-secondary">¿Siguen en el año ${esc(nuevo.nombre)}? Los que terminaron o se cancelaron se cierran (puedes reabrirlos en Impacto).</p>
        ${nuevo.proyectos.map((p) => `<div class="ro-nfila"><span class="flex-grow-1 small"><b>${esc(p.nombre)}</b> <span class="text-body-secondary">· ${EST[p.estado] || p.estado}</span></span>
          <select class="form-select form-select-sm" style="max-width:150px" data-p="${p.id}"><option value="sigue">Sigue</option><option value="finalizado">Terminó</option><option value="cancelado">Se canceló</option></select></div>`).join('')}` : ''}
        <div class="small text-danger mt-2" data-err></div></div>
      <div class="modal-footer border-0 pt-0"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancelar</button><button type="button" class="btn btn-primary" data-ok>Guardar el año</button></div>`, { size: 'modal-lg' });
    el.querySelector('[data-otra-add]').onclick = () => {
      const inp = el.querySelector('[data-otra]'), n = inp.value.trim(); if (!n) return;
      filas.push({ categoria: n, valor: 0, on: true }); el.querySelector('[data-nfilas]').insertAdjacentHTML('beforeend', fila(filas.at(-1), filas.length - 1)); inp.value = '';
    };
    el.querySelector('[data-ok]').onclick = async () => {
      const rubros = filas.map((r, i) => ({ r, i })).filter(({ i }) => el.querySelector(`[data-i="${i}"]`)?.checked && !filas[i].ya)
        .map(({ r, i }) => ({ categoria: r.categoria, valor: Number(String(el.querySelector(`[data-v="${i}"]`).value).replace(/\D/g, '')) || 0 }));
      const proyectos = [...el.querySelectorAll('[data-p]')].filter((s) => s.value !== 'sigue').map((s) => ({ id: Number(s.dataset.p), estado: s.value }));
      try { const r = await api('/api/cajas/nuevo-anio', { method: 'POST', body: { anio: pro.anio, rubros, proyectos } }); m.hide();
        toast(`Año listo: ${r.rubros} inversiones${r.cerrados ? ` · ${r.cerrados} proyectos cerrados` : ''}`); await resumen(); } catch (x) { el.querySelector('[data-err]').textContent = x.message; }
    };
  }
  /* ---------- Pago a My Rotary: el club paga en My Rotary y sube aquí el comprobante; el distrito lo aprueba ---------- */
  const MYR_EST = { pendiente: ['soon', 'Sin comprobante'], enviado: ['soon', 'En revisión'], aprobado: ['ok', 'Aprobado'], rechazado: ['bad', 'Rechazado'] };
  const valorMyR = (v, mon) => (v == null ? '' : mon === 'COP' ? C.money(v) : `US$ ${Number(v).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  let myr = [];
  async function myRotary(el) {
    if (!el) return;
    try { myr = (await api('/api/club/myrotary')).rows; } catch { myr = []; }
    if (!myr.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="ro-h"><i class="bi bi-globe2 me-1"></i>My Rotary</div><div class="small text-body-secondary mb-2">Las cuotas de Rotary International: el club paga en my.rotary.org y sube aquí el comprobante para que el distrito lo apruebe. No sale de la Caja menor: si lo pagaste con plata del club, regístralo también como gasto.</div>` + myr.map((q) => `<div class="ro-dist mb-2">
      <div class="d-flex align-items-start gap-2"><span class="ro-cobro__i" style="width:36px;height:36px;font-size:1.05rem"><i class="bi bi-globe2"></i></span><div class="flex-grow-1 min-w-0"><b class="d-block">${esc(q.nombre)}</b>
        <span class="small text-body-secondary">${[q.periodo, q.esperado != null ? (q.modo === 'total' ? `${valorMyR(q.esperado, q.moneda)} total del club` : `${valorMyR(q.valor_socio, q.moneda)} × ${q.socios} socios = ${valorMyR(q.esperado, q.moneda)}`) : '', q.vence ? `hasta ${C.day(q.vence)}` : ''].filter(Boolean).map(esc).join(' · ')}</span></div>${C.chip(...MYR_EST[q.estado])}</div>
      ${q.instrucciones ? `<div class="small mt-1 p-2 rounded-3" style="background:rgba(var(--dw-p-rgb),.06)"><i class="bi bi-info-circle me-1"></i>${esc(q.instrucciones)}</div>` : ''}
      <div class="small mt-1">Las cuotas de Rotary International se pagan en <a href="https://my.rotary.org" target="_blank" rel="noopener">my.rotary.org</a> y aquí subes el comprobante para el distrito.</div>
      ${q.comprobantes.map((c) => `<div class="d-flex align-items-center gap-2 flex-wrap small mt-1"><i class="bi bi-file-earmark-check"></i>${C.day(c.fecha)}${c.monto != null ? ` · ${esc(String(c.monto))}` : ''}${c.archivo ? ` <a href="${c.archivo}" target="_blank" rel="noopener">Ver</a>` : ''} ${C.chip(...MYR_EST[c.estado])}${c.nota ? `<span class="text-danger">${esc(c.nota)}</span>` : ''}</div>`).join('')}
      ${W && q.estado !== 'aprobado' ? `<button class="btn btn-primary btn-sm mt-2" data-mysub="${q.id}"><i class="bi bi-upload me-1"></i>${q.comprobantes.length ? 'Subir otro comprobante' : 'Subir comprobante'}</button>` : ''}</div>`).join('');
  }
  async function subirMyR(id) {
    const q = myr.find((x) => String(x.id) === String(id)); if (!q) return;
    const out = await C.form({ title: `Comprobante: ${q.nombre}`, fields: [{ k: 'fecha', label: 'Fecha del pago', type: 'date', required: true }, { k: 'monto', label: `Valor pagado (${q.moneda})`, type: q.moneda === 'COP' ? 'money' : 'usd' }, { k: 'socios', label: 'Socios pagados', type: 'int' }],
      values: { fecha: C.todayCo(), monto: q.esperado ?? '', socios: q.socios }, okText: 'Elegir archivo' });
    if (!out) return;
    const f = await RO.elegirArchivo(); if (!f) return;
    const qs = new URLSearchParams({ fecha: out.fecha, ...(out.monto !== '' && out.monto != null ? { monto: out.monto } : {}), ...(out.socios !== '' && out.socios != null ? { socios: out.socios } : {}) });
    try { await RO.subir(`/api/club/myrotary/${q.id}/comprobante?${qs}`, f); toast('Comprobante enviado al distrito'); myRotary(view.querySelector('[data-myr]')); } catch (x) { toast(x.message, false); }
  }
  /* ---------- Del distrito: cuota distrital (descuentos, plan de cuotas) y bonos, con sus datos de pago ---------- */
  const DEST = { pagada: ['ok', 'Pagada'], pendiente: ['soon', 'Pendiente'], vencida: ['bad', 'Vencida'] };
  const cuotasD = (p) => p.rubros.flatMap((r) => r.cuotas_distritales || []), bonosD = (p) => p.rubros.flatMap((r) => r.bonos || []);
  function delDistrito(p) {
    const cs = cuotasD(p), bs = bonosD(p);
    if (!cs.length && !bs.length) return '';
    const cuota = (q) => `<div class="ro-dist">
        <div class="d-flex align-items-start gap-2"><span class="ro-cobro__i" style="width:36px;height:36px;font-size:1.05rem"><i class="bi bi-bank"></i></span><div class="flex-grow-1 min-w-0"><b class="d-block">${esc(q.nombre)}</b>
          <span class="small text-body-secondary">${q.tipo === 'por_club' ? 'Por club' : `${C.money(q.valor_socio)} × ${q.socios} socios${q.corte ? ' (a corte del distrito)' : ''}`} · ${q.cuotas_plan ? `próxima cuota ${C.day(q.proxima_fecha)}` : `vence ${C.day(q.vence)}`}</span></div>${C.chip(...DEST[q.estado])}</div>
        <div class="d-flex align-items-baseline gap-2 mt-1 flex-wrap"><span class="ro-cobro__v">${C.money(q.total)}</span>${q.descuento ? `<s class="small text-body-secondary">${C.money(q.base)}</s><span class="ro-dchip">−${C.money(q.descuento)}</span>` : ''}<span class="small text-body-secondary ms-auto">pagado ${C.money(q.pagado)}</span></div>
        ${C.meter(q.pagado, q.total || 1)}
        ${q.oferta ? `<div class="ro-oferta"><i class="bi bi-lightning-charge-fill"></i><span>Paga <b>${C.money(Math.max(0, q.oferta.monto - q.pagado))}</b> antes del ${C.day(q.oferta.hasta)} y ahorras <b>${C.money(q.oferta.ahorro)}</b>. Después se cobra completo (${C.money(q.base)}).</span></div>` : ''}
        ${q.tipo !== 'por_club' || q.planes?.length || q.pronto?.length ? `<div class="small fw-semibold mt-2 mb-1">Cómo pagarla</div>${RO.opcionesPago({ planes: q.planes, pronto: q.pronto, perdido: q.plan_perdido, hoy: C.todayCo(), pronto_ok: /^Pronto/.test(q.motivo || '') }, q.base, q.vence, { sel: RO.opcionDe(q), pagar: (f) => {
          if (!W || q.estado === 'pagada') return '';
          const m = f.k === 'cuotas' ? (q.cuotas_plan ? q.a_pagar : 0) : f.k === 'completo' ? (q.oferta ? Math.max(0, q.oferta.monto - q.pagado) : 0) : Math.max(0, q.base - q.pagado);
          return m ? `<button class="btn btn-sm btn-outline-primary" data-dpagar="${q.id}" data-monto="${m}">${f.k === 'cuotas' ? 'Pagar cuota' : 'Pagar'} ${C.money(m)}</button>` : ''; } })}` : ''}
        ${q.planes?.length && !q.planes.some((pl) => pl.fechas) && q.estado !== 'pagada' ? `<div class="small fw-semibold mt-2">¿Cómo vas a pagar?</div><div class="d-flex flex-wrap gap-1 mt-1">${[{ cuotas: 1, pct: 0 }, ...q.planes].map((pl) => { const on = (q.plan?.cuotas || 1) === pl.cuotas;
          return `<button type="button" class="btn btn-sm rounded-pill ${on ? 'btn-primary' : 'btn-outline-secondary'}" ${W && !on ? `data-dplan="${q.id}" data-n="${pl.cuotas}"` : 'disabled'}>${pl.cuotas === 1 ? 'De contado' : `${pl.cuotas} cuotas`}${pl.pct ? ` · −${pl.pct}%` : ''}</button>`; }).join('')}</div>` : ''}
        ${q.cuotas_plan ? `<div class="ro-plan mt-2">${q.cuotas_plan.map((c) => `<span class="${c.pagada ? 'ok' : c.fecha < C.todayCo() ? 'bad' : ''}"><b>${c.n}</b>${C.day(c.fecha)}<small>${C.money(c.monto)}</small>${c.completo && c.monto < c.completo ? `<small class="text-success">−${C.money(c.completo - c.monto)} a tiempo</small>` : c.completo && c.fecha < C.todayCo() && !c.pagada ? '<small class="text-danger">sin descuento</small>' : ''}${c.pagada ? '<i class="bi bi-check-circle-fill"></i>' : ''}</span>`).join('')}</div>` : ''}
        ${q.pago ? `<div class="mt-2">${RO.fichaPago(q.pago, { compacta: true })}</div>` : ''}
        ${W && q.estado !== 'pagada' ? `<button class="btn btn-primary btn-sm mt-2" data-dpagar="${q.id}"><i class="bi bi-cash me-1"></i>Registrar pago${q.a_pagar ? ` · ${C.money(q.oferta ? Math.max(0, q.oferta.monto - q.pagado) : q.a_pagar)}` : ''}</button>` : ''}</div>`;
    const bono = (b) => `<div class="ro-dist">
        <div class="d-flex align-items-start gap-2"><span class="ro-cobro__i" style="width:36px;height:36px;font-size:1.05rem"><i class="bi bi-ticket-perforated"></i></span><div class="flex-grow-1 min-w-0"><b class="d-block">${esc(b.nombre)}</b>
          <span class="small text-body-secondary">${b.reparto === 'por_socio' ? `${b.cantidad} por socio · ${b.socios} socios` : b.reparto === 'por_club' ? `${b.cantidad} para el club` : 'asignados por el distrito'}${b.vence ? ` · hasta ${C.day(b.vence)}` : ''}</span></div>${C.chip(...DEST[b.estado])}</div>
        <div class="ro-bonos mt-2"><span><b>${C.num(b.asignados)}</b>bonos</span><span>×</span><span><b>${C.money(b.valor)}</b>cada uno</span><span>=</span><span class="t"><b>${C.money(b.total)}</b>total</span></div>
        <div class="small d-flex justify-content-between mt-2"><span>Pagado ${C.money(b.pagado)}</span><span><b>${C.num(b.vendidos)}</b> de ${C.num(b.asignados)} vendidos</span></div>${C.meter(b.pagado, b.total || 1)}
        <div class="ro-bventas mt-2"><i class="bi bi-person-check"></i><span class="flex-grow-1">${b.con_comprador ? `<b>${C.num(b.con_comprador)}</b> con comprador registrado` : 'Aún no se registra a quién se vendieron'}${b.vendidos > b.con_comprador ? ` · <span class="text-danger">faltan ${C.num(b.vendidos - b.con_comprador)}</span>` : ''}</span>
          <button class="btn btn-sm btn-outline-primary" data-bventas="${b.id}"><i class="bi bi-list-check me-1"></i>${W ? 'Ventas' : 'Ver ventas'}</button></div>
        ${b.pago ? `<div class="mt-2">${RO.fichaPago(b.pago, { compacta: true })}</div>` : ''}
        ${W && b.estado !== 'pagada' ? `<button class="btn btn-primary btn-sm mt-2" data-bpagar="${b.id}"><i class="bi bi-cash me-1"></i>Registrar pago · ${C.money(b.saldo)}</button>` : ''}</div>`;
    return `<div class="ro-h mt-0"><i class="bi bi-diagram-3 me-1"></i>Del distrito</div><div class="small text-body-secondary mb-3">Lo que el club le paga al distrito: la cuota distrital o de representación (con sus formas de pago) y los bonos. Al pagar desde aquí, sale de la Caja menor y queda en Movimientos con su comprobante.</div><div class="ro-dgrid">${cs.map(cuota).join('')}${bs.map(bono).join('')}</div>`;
  }
  async function pagarDistrito(url, titulo, monto) {
    const out = await C.form({ title: titulo, fields: [{ k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha del pago', type: 'date', required: true }], values: { monto, fecha: C.todayCo() }, okText: 'Registrar pago' });
    if (!out) return;
    let id;
    try { id = (await api(url, { method: 'POST', body: out })).id; } catch (x) { return toast(x.message, false); }
    await cargar();
    if (await window.App.confirm({ title: 'Pago registrado', text: 'Salió de la Caja menor y quedó en Movimientos. ¿Subes el comprobante?', ok: 'Subir comprobante' })) {
      const f = await RO.elegirArchivo(); if (!f) return;
      try { await RO.subir(`/api/cajas/movimientos/${id}/comprobante`, f); toast('Comprobante adjunto'); tabla?.load(); } catch (x) { toast(x.message, false); }
    }
  }
  const rub = (cat) => pro.rubros.find((r) => r.categoria === cat);
  async function editarValor(cat) {
    const r = rub(cat) || { categoria: cat, valor: 0 };
    const out = await C.form({ title: `Editar «${cat}»`, fields: [{ k: 'categoria', label: 'Nombre', type: 'text', required: true, full: true, hint: 'si lo cambias, sus pagos del año pasan al nuevo nombre' },
      { k: 'valor', label: `Valor para el año ${pro.nombre}`, type: 'money', hint: 'lo que el club piensa pagar' }], values: { categoria: cat, valor: r.valor || '' }, okText: 'Guardar',
      onDelete: () => api(`/api/cajas/rubros?categoria=${encodeURIComponent(cat)}&anio=${pro.anio}`, { method: 'DELETE' }) });
    if (out === 'deleted') { toast(`«${cat}» quitada de este año`); return resumen(); }
    if (!out) return;
    try { await api('/api/cajas/rubros', { method: 'PUT', body: { categoria: out.categoria, antes: cat, anio: pro.anio, valor: out.valor || 0 } }); toast('Inversión actualizada'); await cargar(); } catch (x) { toast(x.message, false); }
  }
  async function agregar() {
    const usados = new Set(pro.rubros.map((r) => r.categoria));
    const opciones = cat.categorias.menor.egreso.filter((x) => !['Traslado', 'Obligaciones RI y Distrito', 'Bonos distritales'].includes(x) && !usados.has(x));
    const out = await C.form({ title: 'Nueva inversión del club', fields: [{ k: 'categoria', label: 'Elige una', type: 'select', options: [['', '— Otra (escríbela abajo) —'], ...opciones.map((x) => [x, x])] },
      { k: 'otra', label: 'U otra con este nombre', type: 'text' }, { k: 'valor', label: `Valor para el año ${pro.nombre}`, type: 'money' }], okText: 'Guardar' });
    if (!out) return;
    const nombre = out.otra || out.categoria; if (!nombre) return toast('Elige o escribe el nombre de la inversión', false);
    try { await api('/api/cajas/rubros', { method: 'PUT', body: { categoria: nombre, anio: pro.anio, valor: out.valor || 0 } }); toast('Inversión agregada'); await resumen(); } catch (x) { toast(x.message, false); }
  }
  async function pagarRubro(cat) {
    const r = rub(cat);
    const out = await C.form({ title: `Pagar: ${cat}`, fields: [{ k: 'concepto', label: 'Concepto', type: 'text', full: true }, { k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha', type: 'date', required: true }],
      values: { concepto: cat, monto: r?.saldo || '', fecha: C.todayCo() }, okText: 'Registrar pago' });
    if (!out) return;
    let id;
    try { id = (await api('/api/cajas/rubros/pagar', { method: 'POST', body: { ...out, categoria: cat } })).id; } catch (x) { return toast(x.message, false); }
    await cargar();
    if (await window.App.confirm({ title: 'Pago registrado', text: 'Salió de la Caja menor y quedó en Movimientos. ¿Subes el comprobante?', ok: 'Subir comprobante' })) {
      const f = await RO.elegirArchivo(); if (!f) return;
      try { await RO.subir(`/api/cajas/movimientos/${id}/comprobante`, f); toast('Comprobante adjunto'); tabla?.load(); } catch (x) { toast(x.message, false); }
    }
  }

  function pintarTabla() {
    tabla = C.table({ el: view.querySelector('[data-movs]'), base: '/api/cajas', entity: 'movimientos', title: 'movimiento', newText: 'Nuevo movimiento', readOnly: !W, fixed: { caja }, emptyIcon: 'bi-cash-stack', empty: 'Esta caja aún no tiene movimientos.',
      defaults: () => ({ caja, tipo: 'egreso', fecha: C.todayCo() }), onChanged: () => resumen(),
      filters: [{ k: 'tipo', options: [['', 'Ingresos y egresos'], ['ingreso', 'Ingresos'], ['egreso', 'Egresos']] }],
      fields: (row) => [{ k: 'tipo', label: 'Tipo', type: 'select', options: [['egreso', 'Egreso'], ['ingreso', 'Ingreso']] }, { k: 'fecha', label: 'Fecha', type: 'date', required: true },
        { k: 'concepto', label: 'Concepto', type: 'text', required: true, full: true }, { k: 'categoria', label: 'Categoría', type: 'select', options: opcionesCat(caja) }, { k: 'monto', label: 'Monto', type: 'money', required: true },
        ...(proys.length ? [{ k: 'proyecto_id', label: 'Proyecto (obra)', type: 'select', options: RO.optsProyectos(proys, row?.proyecto_id) }] : []), { k: 'observaciones', label: 'Observaciones', type: 'long' }],
      columns: [{ label: 'Fecha', html: (m) => C.day(m.fecha) }, { label: 'Concepto', main: true, html: (m) => `${m.anulado_at ? `<s class="text-body-secondary">${esc(m.concepto)}</s> <span class="badge text-bg-secondary">Anulado</span>` : esc(m.concepto)}${m.anulado_motivo ? `<div class="small text-body-secondary fw-normal fst-italic">${esc(m.anulado_motivo)}</div>` : ''}<div class="small text-body-secondary fw-normal">${esc(m.categoria || '')}${m.proyecto ? ` · ${esc(m.proyecto)}` : ''}${m.pago_id ? ' · <i class="bi bi-wallet2"></i> cuota' : ''}${m.traslado ? ' · <i class="bi bi-arrow-left-right"></i> traslado' : ''}</div>` },
        { label: 'Monto', cls: 'text-end', html: (m) => (m.anulado_at ? `<s class="text-body-secondary">${m.tipo === 'egreso' ? '−' : '+'}${C.money(m.monto_anulado)}</s>` : `<b class="${m.tipo === 'egreso' ? 'text-danger' : 'text-success'}">${m.tipo === 'egreso' ? '−' : '+'}${C.money(m.monto)}</b>`) }],
      // Ingreso de una cuota: su comprobante y su edición son los de la cuota (solo quien tiene Cuotas)
      rowActions: (m) => (m.pago_id ? (CUO ? `${m.cuota?.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cuotas/pagos/${m.pago_id}/comprobante" target="_blank" rel="noopener" title="Ver comprobante de la cuota"><i class="bi bi-paperclip"></i></a>` : ''}
          ${W ? ` <button class="btn btn-sm btn-light" data-act="csubir" title="${m.cuota?.comprobante ? 'Cambiar' : 'Subir'} comprobante"><i class="bi bi-upload"></i></button> <button class="btn btn-sm btn-light" data-act="ceditar" title="Editar la cuota"><i class="bi bi-pencil"></i></button>` : ''}`
          : '<span class="small text-body-secondary" title="Solo quien tiene Cuotas la edita"><i class="bi bi-lock"></i></span>')
        : `${m.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cajas/movimientos/${m.id}/comprobante" target="_blank" rel="noopener" title="Ver comprobante"><i class="bi bi-paperclip"></i></a>` : ''}${W && !m.anulado_at ? ` <button class="btn btn-sm btn-light" data-act="subir" title="Adjuntar comprobante"><i class="bi bi-upload"></i></button>` : ''}${W ? (m.anulado_at
          ? ` <button class="btn btn-sm btn-outline-success" data-act="reactivar" title="Reactivar: vuelve a contar"><i class="bi bi-arrow-counterclockwise"></i></button>`
          : ` <button class="btn btn-sm btn-light text-danger" data-act="anular" title="Anular (tachar): no se dio"><i class="bi bi-slash-circle"></i></button>`) : ''}`),
      onRow: (m) => { if (m.anulado_at) { toast('Está anulado: reactívalo para editarlo', false); return false; } if (!m.pago_id) return true; if (CUO && W) editarCuota(m); return false; },
      onAction: async (a, m) => {
        if (a === 'ceditar') return editarCuota(m);
        if (a === 'anular') {
          const out = await C.form({ title: `Anular «${m.concepto}»`, fields: [{ k: 'motivo', label: 'Por qué (no se dio, se devolvió, quedó repetido…)', type: 'text', full: true }], okText: 'Anular' });
          if (!out) return;
          try { await api(`/api/cajas/movimientos/${m.id}/anular`, { method: 'POST', body: out }); toast(m.traslado ? 'Traslado anulado (las dos cajas)' : 'Movimiento anulado: ya no suma'); await cargar(); } catch (x) { toast(x.message, false); }
          return;
        }
        if (a === 'reactivar') { try { await api(`/api/cajas/movimientos/${m.id}/reactivar`, { method: 'POST' }); toast('Movimiento reactivado'); await cargar(); } catch (x) { toast(x.message, false); } return; }
        if (a !== 'subir' && a !== 'csubir') return;
        const f = await RO.elegirArchivo(); if (!f) return;
        try { await RO.subir(a === 'csubir' ? `/api/cuotas/pagos/${m.pago_id}/comprobante` : `/api/cajas/movimientos/${m.id}/comprobante`, f); toast('Comprobante adjunto'); tabla.load(); } catch (x) { toast(x.message, false); }
      } });
    tabla.load();
    pintarAnulados();
  }
  /* ---------- Anulados de la caja (movimientos y cuotas de socios): se ven y se reactivan ---------- */
  async function pintarAnulados() {
    const el = view.querySelector('[data-anulados]'); if (!el) return;
    let d; try { d = await api(`/api/cajas/anulados?caja=${caja}`); } catch { el.innerHTML = ''; return; }
    if (!d.rows.length) { el.innerHTML = ''; return; }
    let abierto = false; try { abierto = sessionStorage.getItem('ro_anul') === '1'; } catch (_) {}
    el.innerHTML = `<details class="dw-card mt-3" ${abierto ? 'open' : ''}><summary class="fw-semibold"><i class="bi bi-slash-circle me-1 text-danger"></i>Anulados <span class="badge text-bg-secondary">${d.rows.length}</span> <span class="small text-body-secondary fw-normal">· no suman; se pueden reactivar</span></summary>
      <div class="table-responsive mt-2"><table class="table table-sm align-middle mb-0"><tbody>${d.rows.map((m) => `<tr>
        <td class="small text-nowrap">${C.day(m.fecha)}</td><td><s class="text-body-secondary">${esc(m.concepto)}</s>${m.origen === 'cuota' ? ' <span class="badge text-bg-light border">cuota</span>' : ''}${m.traslado ? ' <span class="badge text-bg-light border">traslado</span>' : ''}
          <div class="small text-body-secondary">${esc(m.categoria || '')}${m.motivo ? ` · <i>${esc(m.motivo)}</i>` : ''}</div></td>
        <td class="text-end text-nowrap"><s class="text-body-secondary">${m.tipo === 'egreso' ? '−' : '+'}${C.money(m.monto)}</s></td>
        <td class="text-end">${W && (m.origen === 'movimiento' || CUO) ? `<button class="btn btn-sm btn-outline-success text-nowrap" data-react="${m.origen}:${m.id}"><i class="bi bi-arrow-counterclockwise me-1"></i>Reactivar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></details>`;
    el.querySelector('details').addEventListener('toggle', (e) => { try { sessionStorage.setItem('ro_anul', e.target.open ? '1' : '0'); } catch (_) {} });
  }

  async function editarCuota(m) {
    const out = await C.form({ title: `Editar cuota · ${m.socio || ''}`, fields: [{ k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha del pago', type: 'date', required: true },
      { k: 'metodo', label: 'Método', type: 'select', options: [['transferencia', 'Transferencia'], ['nequi', 'Nequi'], ['daviplata', 'Daviplata'], ['efectivo', 'Efectivo'], ['bre-b', 'Bre-B'], ['otro', 'Otro']] },
      { k: 'observaciones', label: 'Observaciones', type: 'long' }], values: { monto: m.monto, fecha: m.fecha, metodo: m.cuota?.metodo || 'transferencia', observaciones: m.cuota?.observaciones || '' }, okText: 'Guardar' });
    if (!out) return;
    try { await api(`/api/cuotas/pagos/${m.pago_id}`, { method: 'PATCH', body: out }); toast('Cuota actualizada (también en Cuotas)'); await cargar(); } catch (x) { toast(x.message, false); }
  }

  async function resumen() {
    const q = anio ? `?anio=${anio}` : '';
    [res, pro, may] = await Promise.all([api(`/api/cajas/resumen${q}`), api(`/api/cajas/proyectado${q}`).catch(() => null), api(`/api/cajas/mayor${q}`).catch(() => null)]);
    anio = res.anio;
    pintarCajas();
  }
  async function cargar() { await resumen(); pintarTabla(); }

  view.innerHTML = `<style>.ro-modo-cajita>:not([data-cajita]):not(style){display:none!important}.ro-cajas{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));margin-bottom:16px}
    .ro-caja{display:grid;gap:4px;text-align:left;padding:16px;border-radius:16px;border:2px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit}
    .ro-caja.on{border-color:var(--dw-p);background:linear-gradient(160deg,rgba(var(--dw-p-rgb),.12),var(--bs-body-bg) 70%)}.ro-caja.on i{color:var(--dw-p)}.ro-saldo{font-size:1.8rem;font-weight:700;font-variant-numeric:tabular-nums}
    .ro-dgrid{display:grid;gap:12px}.ro-bventas{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:rgba(var(--dw-p-rgb),.06);font-size:.85rem}.ro-bventas>i{color:var(--dw-p)}.ro-proys{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}.ro-proy{display:flex;flex-direction:column;gap:6px;min-width:0;padding:12px;border-radius:14px;border:1px solid var(--bs-border-color);border-left:4px solid var(--dw-p);background:rgba(var(--dw-p-rgb),.04)}.ro-flujo>.dw-bars{flex:1 1 auto;height:auto;min-height:220px}.ro-split{display:grid;gap:4px;font-size:.82rem}.ro-split span{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:10px;border:1px solid var(--bs-border-color)}.ro-split b{margin-left:auto;font-variant-numeric:tabular-nums}.ro-split i{color:var(--dw-p)}.ro-dist .ro-ops{grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))}.ro-dist .ro-op{flex-direction:column;align-items:flex-start;gap:6px;height:100%}.ro-dist .ro-op>i{font-size:1.4rem}.ro-dist .ro-op__t{flex:1 1 auto;width:100%}.ro-dist .ro-op .btn{width:100%;margin-top:auto}
    .ro-dist{padding:14px;border-radius:14px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg)}
    .ro-plan{display:flex;gap:6px;overflow-x:auto}.ro-plan>span{flex:none;display:flex;flex-direction:column;align-items:center;min-width:74px;padding:6px;border-radius:10px;border:1px solid var(--bs-border-color);font-size:.72rem;position:relative}
    .ro-plan>span b{font-size:.95rem}.ro-plan>span small{font-weight:600}.ro-plan>span.ok{border-color:#198754;background:rgba(25,135,84,.08)}.ro-plan>span.bad{border-color:#dc3545;background:rgba(220,53,69,.06)}
    .ro-plan>span i{position:absolute;top:3px;right:5px;color:#198754}
    .ro-rubros{display:grid;gap:10px;max-height:460px;overflow-y:auto;overflow-x:hidden}.ro-rubro{display:flex;flex-direction:column;gap:6px;min-width:0;padding:12px;border-radius:14px;border:1px solid var(--bs-border-color);border-left:4px solid var(--dw-p);background:rgba(var(--dw-p-rgb),.04)}
    .ro-rubro__n{font-weight:600;overflow-wrap:anywhere;line-height:1.25}.ro-rubro__v{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;font-variant-numeric:tabular-nums}.ro-rubro__v b{font-size:1.15rem}.ro-rubro__v span{font-size:.8rem;color:var(--bs-secondary-color)}
    .ro-rubro__f{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:6px;border-top:1px dashed var(--bs-border-color)}.ro-rubro .progress{min-width:0}
    .ro-ob{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ro-ob>div{flex:1 1 calc(50% - 8px);min-width:110px;padding:10px 12px;border-radius:12px;background:rgba(var(--dw-p-rgb),.06)}.ro-ob>i{color:var(--bs-secondary-color)}
    .ro-ob span{display:block;font-size:.75rem;color:var(--bs-secondary-color)}.ro-ob b{font-size:1.25rem;font-variant-numeric:tabular-nums}
    .ro-ob .ok{background:rgba(25,135,84,.12)}.ro-ob .ok b{color:var(--bs-success)}.ro-ob .bad{background:rgba(220,53,69,.12)}.ro-ob .bad b{color:var(--bs-danger)}</style>
    <div class="ro-cajas" data-cajas></div><div data-revision></div>
    <div data-nuevo></div>
    <div class="row g-3 mb-3">
      <div class="col-lg-8" data-col="graf"><div class="dw-card h-100 d-flex flex-column"><div class="d-flex align-items-center gap-2 mb-2" data-flujo-t></div><div class="flex-grow-1 d-flex flex-column ro-flujo" data-flujo></div><div class="small text-body-secondary mt-1" data-tot></div></div></div>
      <div class="col-lg-4" data-col="res"><div class="dw-card h-100" data-otop></div></div></div>
    <div class="row g-3 mb-3 align-items-start">
      <div class="col-lg-8" data-col="dist" hidden><div class="dw-card" data-dist></div></div>
      <div class="col-lg-4" data-col="inv"><div class="dw-card"><div class="ro-h mt-0" data-cats-t>Inversión del club · año rotario</div><div data-cats></div><div data-olista></div></div></div></div>
    <h2 class="h6 mb-2" data-tit></h2><div data-movs></div><div data-anulados></div><div data-cajita></div>`;
  view.addEventListener('click', async (e) => {
    const y = e.target.closest('[data-ay]'); if (y) { anio += Number(y.dataset.ay); return resumen(); }
    const rp = e.target.closest('[data-rpagar]'); if (rp) return pagarRubro(rp.dataset.rpagar);
    const dp = e.target.closest('[data-dpagar]'); if (dp) { const q = cuotasD(pro).find((x) => String(x.id) === dp.dataset.dpagar); return pagarDistrito(`/api/cajas/distrital/${q.id}/pagar`, `Pagar: ${q.nombre}`, dp.dataset.monto ? Number(dp.dataset.monto) : q.oferta ? Math.max(0, q.oferta.monto - q.pagado) : q.a_pagar || q.saldo); }
    const bp = e.target.closest('[data-bpagar]'); if (bp) { const b = bonosD(pro).find((x) => String(x.id) === bp.dataset.bpagar); return pagarDistrito(`/api/cajas/bonos/${b.id}/pagar`, `Pagar: ${b.nombre}`, b.saldo); }
    const pl = e.target.closest('[data-dplan]'); if (pl) { try { await api(`/api/cajas/distrital/${pl.dataset.dplan}/plan`, { method: 'POST', body: { cuotas: Number(pl.dataset.n) } }); toast(Number(pl.dataset.n) > 1 ? `Plan de ${pl.dataset.n} cuotas elegido` : 'Pagarás de contado'); await cargar(); } catch (x) { toast(x.message, false); } return; }
    const ms = e.target.closest('[data-mysub]'); if (ms) return subirMyR(ms.dataset.mysub);
    const re = e.target.closest('[data-reditar]'); if (re) return editarValor(re.dataset.reditar);
    if (e.target.closest('[data-ragregar]')) return agregar();
    if (e.target.closest('[data-nanio]')) return prepararAnio();
    const ra = e.target.closest('[data-react]');
    if (ra) { const [o, id] = ra.dataset.react.split(':'); try { await api(o === 'cuota' ? `/api/cuotas/pagos/${id}/reactivar` : `/api/cajas/movimientos/${id}/reactivar`, { method: 'POST', body: {} }); toast(o === 'cuota' ? 'Cuota reactivada: volvió a la Caja menor' : 'Movimiento reactivado'); await cargar(); } catch (x) { toast(x.message, false); } return; }
    const bv = e.target.closest('[data-bventas]'); if (bv) return ventasBono(Number(bv.dataset.bventas));
    if (e.target.closest('[data-nanio-no]')) { try { localStorage.setItem(`ro_nanio_${me.business.id}_${pro.anio}`, '1'); } catch (_) {} view.querySelector('[data-nuevo]').innerHTML = ''; return; }
    const b = e.target.closest('[data-caja]'); if (!b || b.dataset.caja === caja) return;
    history.replaceState(null, '', `#${b.dataset.caja}`);
    nav?.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x.dataset.club === b.dataset.caja));
    elegir(b.dataset.caja);
  });
  await cargar();
  if (cajita) elegir('cajita');
});
