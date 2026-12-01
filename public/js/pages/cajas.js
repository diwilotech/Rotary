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
  let caja = ['menor', 'mayor'].includes(location.hash.slice(1)) ? location.hash.slice(1) : (() => { try { return localStorage.getItem('ro_caja') || 'menor'; } catch (_) { return 'menor'; } })(), res = null, pro = null, tabla = null, anio = null;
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
    const top = view.querySelector('[data-otop]'), lista = view.querySelector('[data-olista]');
    const menor = caja === 'menor' && !!pro;
    view.querySelector('[data-cats-t]').hidden = menor; view.querySelector('[data-cats]').hidden = menor;
    const dist = view.querySelector('[data-dist]');
    if (!menor) { top.innerHTML = ''; lista.innerHTML = ''; dist.innerHTML = ''; dist.hidden = true; return; }
    const p = pro, pct = Math.round((p.pagado / (p.total_obligaciones || 1)) * 100);
    top.innerHTML = `<div class="ro-h mt-0">Obligaciones · año rotario ${esc(p.nombre)}</div>
      <div class="d-flex align-items-baseline gap-2 flex-wrap"><span class="ro-saldo" style="font-size:1.5rem">${C.money(p.total_obligaciones)}</span><span class="small text-body-secondary">en total · ${pct}% pagado</span></div>
      ${C.meter(p.pagado, p.total_obligaciones || 1)}
      <div class="ro-ob mt-2"><div><span>Pagado</span><b>${C.money(p.pagado)}</b></div><div><span>Por pagar</span><b>${C.money(p.por_pagar)}</b></div><div><span>En caja</span><b>${C.money(p.saldo)}</b></div>
        <div class="${p.falta ? 'bad' : 'ok'}"><span>${p.falta ? 'Faltan' : 'Alcanza'}</span><b>${p.falta ? C.money(p.falta) : '<i class="bi bi-check-lg"></i>'}</b></div></div>
      ${p.cuota_mes ? `<div class="small text-body-secondary mt-2"><i class="bi bi-people me-1"></i>Cuotas de socios proyectadas: ${C.money(p.cuota_mes)} al mes${p.meses_para_cubrir ? ` · cubren lo que falta en ${p.meses_para_cubrir} ${p.meses_para_cubrir === 1 ? 'mes' : 'meses'}` : ''}</div>` : ''}
      <div class="ro-h">Inversión del club</div>`;
    const dd = delDistrito(p);
    dist.hidden = false;
    dist.innerHTML = `<div class="dw-card mb-3">${dd}<div data-myr></div></div>`;
    myRotary(dist.querySelector('[data-myr]')).then(() => { if (!dd && !myr.length) dist.hidden = true; });
    lista.innerHTML = `<div class="ro-rubros">${p.rubros.map((r) => `<div class="ro-rubro">
        <div class="d-flex align-items-center gap-2"><b class="flex-grow-1 text-truncate small" title="${esc(r.categoria)}">${esc(r.categoria)}</b>${C.chip(...OEST[r.estado])}</div>
        <div class="d-flex justify-content-between small"><span>${C.money(r.pagado)}${r.valor ? ` de ${C.money(r.valor)}` : ' invertido'}</span>${r.valor_distrito ? `<span class="text-body-secondary" title="Cuota distrital">incl. distrito ${C.money(r.valor_distrito)}</span>` : ''}</div>
        ${r.valor ? C.meter(r.pagado, r.valor) : ''}
        ${W ? `<div class="d-flex gap-1 mt-1"><button class="btn btn-sm btn-primary py-0" data-rpagar="${esc(r.categoria)}"><i class="bi bi-cash me-1"></i>Pagar</button>
          <button class="btn btn-sm btn-light py-0" data-reditar="${esc(r.categoria)}"><i class="bi bi-pencil me-1"></i>Editar valor</button></div>` : ''}</div>`).join('')}</div>
      ${W ? '<button class="btn btn-sm btn-link px-0" data-ragregar><i class="bi bi-plus-lg me-1"></i>Otra obligación</button>' : ''}`;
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
        ${q.tipo !== 'por_club' || q.planes?.length || q.pronto?.length ? `<div class="small fw-semibold mt-2 mb-1">Cómo pagarla</div>${RO.opcionesPago({ planes: q.planes, pronto: q.pronto }, q.base, q.vence, { sel: RO.opcionDe(q), pagar: (f) => {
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
        <div class="small d-flex justify-content-between mt-2"><span>Pagado ${C.money(b.pagado)}</span><span>${C.num(b.vendidos)} vendidos</span></div>${C.meter(b.pagado, b.total || 1)}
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
    const r = rub(cat) || { categoria: cat, valor: 0, valor_distrito: 0 };
    const out = await C.form({ title: `Valor de «${cat}»`, fields: [{ k: 'valor', label: `Valor para el año ${pro.nombre}`, type: 'money', required: true,
      hint: r.valor_distrito ? `Incluye la cuota distrital (${C.money(r.valor_distrito)}): súbelo para agregar más.` : 'Súbelo o bájalo cuando cambie lo que hay que pagar.' }], values: { valor: r.valor }, okText: 'Guardar' });
    if (!out) return;
    try { await api('/api/cajas/rubros', { method: 'PUT', body: { categoria: cat, anio: pro.anio, valor: out.valor } }); toast('Valor actualizado'); await resumen(); } catch (x) { toast(x.message, false); }
  }
  async function agregar() {
    const usados = new Set(pro.rubros.map((r) => r.categoria));
    const opciones = cat.categorias.menor.egreso.filter((x) => x !== 'Traslado' && !usados.has(x));
    if (!opciones.length) return toast('Todas las categorías ya están en la lista', false);
    const out = await C.form({ title: 'Otra obligación', fields: [{ k: 'categoria', label: 'Categoría', type: 'select', options: opciones.map((x) => [x, x]) }, { k: 'valor', label: `Valor para el año ${pro.nombre}`, type: 'money', required: true }], okText: 'Guardar' });
    if (!out) return;
    try { await api('/api/cajas/rubros', { method: 'PUT', body: { categoria: out.categoria, anio: pro.anio, valor: out.valor } }); toast('Obligación agregada'); await resumen(); } catch (x) { toast(x.message, false); }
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
      columns: [{ label: 'Fecha', html: (m) => C.day(m.fecha) }, { label: 'Concepto', main: true, html: (m) => `${esc(m.concepto)}<div class="small text-body-secondary fw-normal">${esc(m.categoria || '')}${m.proyecto ? ` · ${esc(m.proyecto)}` : ''}${m.pago_id ? ' · <i class="bi bi-wallet2"></i> cuota' : ''}${m.traslado ? ' · <i class="bi bi-arrow-left-right"></i> traslado' : ''}</div>` },
        { label: 'Monto', cls: 'text-end', html: (m) => `<b class="${m.tipo === 'egreso' ? 'text-danger' : 'text-success'}">${m.tipo === 'egreso' ? '−' : '+'}${C.money(m.monto)}</b>` }],
      // Ingreso de una cuota: su comprobante y su edición son los de la cuota (solo quien tiene Cuotas)
      rowActions: (m) => (m.pago_id ? (CUO ? `${m.cuota?.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cuotas/pagos/${m.pago_id}/comprobante" target="_blank" rel="noopener" title="Ver comprobante de la cuota"><i class="bi bi-paperclip"></i></a>` : ''}
          ${W ? ` <button class="btn btn-sm btn-light" data-act="csubir" title="${m.cuota?.comprobante ? 'Cambiar' : 'Subir'} comprobante"><i class="bi bi-upload"></i></button> <button class="btn btn-sm btn-light" data-act="ceditar" title="Editar la cuota"><i class="bi bi-pencil"></i></button>` : ''}`
          : '<span class="small text-body-secondary" title="Solo quien tiene Cuotas la edita"><i class="bi bi-lock"></i></span>')
        : `${m.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cajas/movimientos/${m.id}/comprobante" target="_blank" rel="noopener" title="Ver comprobante"><i class="bi bi-paperclip"></i></a>` : ''}${W ? ` <button class="btn btn-sm btn-light" data-act="subir" title="Adjuntar comprobante"><i class="bi bi-upload"></i></button>` : ''}`),
      onRow: (m) => { if (!m.pago_id) return true; if (CUO && W) editarCuota(m); return false; },
      onAction: async (a, m) => {
        if (a === 'ceditar') return editarCuota(m);
        if (a !== 'subir' && a !== 'csubir') return;
        const f = await RO.elegirArchivo(); if (!f) return;
        try { await RO.subir(a === 'csubir' ? `/api/cuotas/pagos/${m.pago_id}/comprobante` : `/api/cajas/movimientos/${m.id}/comprobante`, f); toast('Comprobante adjunto'); tabla.load(); } catch (x) { toast(x.message, false); }
      } });
    tabla.load();
  }

  async function editarCuota(m) {
    const out = await C.form({ title: `Editar cuota · ${m.socio || ''}`, fields: [{ k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha del pago', type: 'date', required: true },
      { k: 'metodo', label: 'Método', type: 'select', options: [['transferencia', 'Transferencia'], ['nequi', 'Nequi'], ['daviplata', 'Daviplata'], ['efectivo', 'Efectivo'], ['bre-b', 'Bre-B'], ['otro', 'Otro']] },
      { k: 'observaciones', label: 'Observaciones', type: 'long' }], values: { monto: m.monto, fecha: m.fecha, metodo: m.cuota?.metodo || 'transferencia', observaciones: m.cuota?.observaciones || '' }, okText: 'Guardar' });
    if (!out) return;
    try { await api(`/api/cuotas/pagos/${m.pago_id}`, { method: 'PATCH', body: out }); toast('Cuota actualizada (también en Cuotas)'); await cargar(); } catch (x) { toast(x.message, false); }
  }

  async function resumen() {
    [res, pro] = await Promise.all([api(`/api/cajas/resumen${anio ? `?anio=${anio}` : ''}`), api(`/api/cajas/proyectado${anio ? `?anio=${anio}` : ''}`).catch(() => null)]);
    anio = res.anio;
    pintarCajas();
  }
  async function cargar() { await resumen(); pintarTabla(); }

  view.innerHTML = `<style>.ro-modo-cajita>:not([data-cajita]):not(style){display:none!important}.ro-cajas{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));margin-bottom:16px}
    .ro-caja{display:grid;gap:4px;text-align:left;padding:16px;border-radius:16px;border:2px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit}
    .ro-caja.on{border-color:var(--dw-p);background:linear-gradient(160deg,rgba(var(--dw-p-rgb),.12),var(--bs-body-bg) 70%)}.ro-caja.on i{color:var(--dw-p)}.ro-saldo{font-size:1.8rem;font-weight:700;font-variant-numeric:tabular-nums}
    .ro-dgrid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));align-items:start}
    .ro-dist{padding:14px;border-radius:14px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg)}
    .ro-plan{display:flex;gap:6px;overflow-x:auto}.ro-plan>span{flex:none;display:flex;flex-direction:column;align-items:center;min-width:74px;padding:6px;border-radius:10px;border:1px solid var(--bs-border-color);font-size:.72rem;position:relative}
    .ro-plan>span b{font-size:.95rem}.ro-plan>span small{font-weight:600}.ro-plan>span.ok{border-color:#198754;background:rgba(25,135,84,.08)}.ro-plan>span.bad{border-color:#dc3545;background:rgba(220,53,69,.06)}
    .ro-plan>span i{position:absolute;top:3px;right:5px;color:#198754}
    .ro-rubros{display:grid;gap:8px;max-height:250px;overflow-y:auto;padding-right:4px}.ro-rubro{padding:8px 10px;border-radius:12px;border:1px solid var(--bs-border-color);background:rgba(var(--dw-p-rgb),.03)}
    .ro-ob{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ro-ob>div{flex:1 1 calc(50% - 8px);min-width:110px;padding:10px 12px;border-radius:12px;background:rgba(var(--dw-p-rgb),.06)}.ro-ob>i{color:var(--bs-secondary-color)}
    .ro-ob span{display:block;font-size:.75rem;color:var(--bs-secondary-color)}.ro-ob b{font-size:1.25rem;font-variant-numeric:tabular-nums}
    .ro-ob .ok{background:rgba(25,135,84,.12)}.ro-ob .ok b{color:var(--bs-success)}.ro-ob .bad{background:rgba(220,53,69,.12)}.ro-ob .bad b{color:var(--bs-danger)}</style>
    <div class="ro-cajas" data-cajas></div><div data-revision></div>
    <div class="row g-3 mb-3"><div class="col-lg-7"><div class="dw-card h-100"><div class="d-flex align-items-center gap-2 mb-2" data-flujo-t></div><div data-flujo></div><div class="small text-body-secondary mt-1" data-tot></div></div></div>
      <div class="col-lg-5"><div class="dw-card h-100 d-flex flex-column"><div data-otop></div><div class="ro-h mt-0" data-cats-t>Inversión del club · año rotario</div><div data-cats></div><div data-olista></div></div></div></div>
    <div data-dist hidden></div>
    <h2 class="h6 mb-2" data-tit></h2><div data-movs></div><div data-cajita></div>`;
  view.addEventListener('click', async (e) => {
    const y = e.target.closest('[data-ay]'); if (y) { anio += Number(y.dataset.ay); return resumen(); }
    const rp = e.target.closest('[data-rpagar]'); if (rp) return pagarRubro(rp.dataset.rpagar);
    const dp = e.target.closest('[data-dpagar]'); if (dp) { const q = cuotasD(pro).find((x) => String(x.id) === dp.dataset.dpagar); return pagarDistrito(`/api/cajas/distrital/${q.id}/pagar`, `Pagar: ${q.nombre}`, dp.dataset.monto ? Number(dp.dataset.monto) : q.oferta ? Math.max(0, q.oferta.monto - q.pagado) : q.a_pagar || q.saldo); }
    const bp = e.target.closest('[data-bpagar]'); if (bp) { const b = bonosD(pro).find((x) => String(x.id) === bp.dataset.bpagar); return pagarDistrito(`/api/cajas/bonos/${b.id}/pagar`, `Pagar: ${b.nombre}`, b.saldo); }
    const pl = e.target.closest('[data-dplan]'); if (pl) { try { await api(`/api/cajas/distrital/${pl.dataset.dplan}/plan`, { method: 'POST', body: { cuotas: Number(pl.dataset.n) } }); toast(Number(pl.dataset.n) > 1 ? `Plan de ${pl.dataset.n} cuotas elegido` : 'Pagarás de contado'); await cargar(); } catch (x) { toast(x.message, false); } return; }
    const ms = e.target.closest('[data-mysub]'); if (ms) return subirMyR(ms.dataset.mysub);
    const re = e.target.closest('[data-reditar]'); if (re) return editarValor(re.dataset.reditar);
    if (e.target.closest('[data-ragregar]')) return agregar();
    const b = e.target.closest('[data-caja]'); if (!b || b.dataset.caja === caja) return;
    history.replaceState(null, '', `#${b.dataset.caja}`);
    nav?.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x.dataset.club === b.dataset.caja));
    elegir(b.dataset.caja);
  });
  await cargar();
  if (cajita) elegir('cajita');
});
