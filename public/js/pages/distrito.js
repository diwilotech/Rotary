// Distrito: tablero de todos los clubes del distrito (solo lectura), los 12 meses del año rotario sumados, el detalle de cada
// club y la cuota distrital (valor por socio activo) que a cada club le llega como obligación en Finanzas → Proyectado.
// Pestaña Juegos: retos del distrito (un juego en unas fechas), ranking entre clubes y las preguntas/palabras del distrito,
// que llegan a todos sus clubes (cada presidencia puede apagarlas en su club).
DW.ready.then(async (me) => {
  if (!me.pageAllowed) return;
  const { api, esc, toast, modal } = window.App;
  const C = window.App.Crud, RO = window.RO;
  const view = document.querySelector('[data-view]'), acciones = document.querySelector('[data-acciones]');
  if (!me.distrito?.es_distrito) { view.innerHTML = `<div class="dw-card">${window.App.empty('bi-diagram-3', 'Esta sección es solo para el perfil del distrito.')}</div>`; return; }
  const M = me.canManage && !me.business.readOnly;
  const corto = (m) => ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][+m.slice(5)];
  const EST = { pagada: ['ok', 'Pagada'], pendiente: ['soon', 'Pendiente'], vencida: ['bad', 'Vencida'] };
  // El perfil del distrito tiene varios módulos en el menú, cada uno su página (misma lógica, distintas pestañas):
  //   distrito.html (Clubes · Año rotario · Metas) · impacto-distrito.html (Proyectos · Formatos) · cobros-distrito.html (Cuotas · Bonos)
  //   equipo-distrito.html (Equipo distrital) · clubes-distrito.html (Cargos de la junta · Orden del día) · juegos-distrito.html (Juegos)
  const PAGINAS = {
    distrito: { url: '/staff/distrito.html', tabs: [['clubes', 'Clubes', 'bi-diagram-3'], ['anio', 'Año rotario', 'bi-bar-chart'], ['proyeccion', 'Proyección', 'bi-graph-up-arrow'], ['metas', 'Metas', 'bi-bullseye']] },
    'impacto-distrito': { url: '/staff/impacto-distrito.html', titulo: 'Impacto', tabs: [['impacto', 'De los clubes', 'bi-people'], ['dproyectos', 'Del distrito', 'bi-star-fill'], ['feria', 'Feria de proyectos', 'bi-easel2'], ['formatos', 'Formatos', 'bi-file-earmark-text']] },
    'cobros-distrito': { url: '/staff/cobros-distrito.html', titulo: 'Cobros a los clubes', tabs: [['cuotas', 'Cuotas', 'bi-bank'], ['bonos', 'Bonos', 'bi-ticket-perforated'], ['myrotary', 'My Rotary', 'bi-globe2']] },
    'equipo-distrito': { url: '/staff/equipo-distrito.html', titulo: 'Equipo distrital', tabs: [['equipo', 'Equipo', 'bi-people']] },
    'clubes-distrito': { url: '/staff/clubes-distrito.html', titulo: 'Para los clubes', tabs: [['cargos', 'Cargos de la junta', 'bi-person-badge'], ['orden', 'Orden del día', 'bi-list-ol'], ['correos', 'Correos', 'bi-envelope-paper']] },
    'juegos-distrito': { url: '/staff/juegos-distrito.html', titulo: 'Juegos del distrito', tabs: [['juegos', 'Retos y ranking', 'bi-controller']] },
  };
  const PAG = document.querySelector('main')?.dataset.modulo || 'distrito', P = PAGINAS[PAG] || PAGINAS.distrito, SOLO_IMPACTO = PAG === 'impacto-distrito';
  // Enlaces viejos (#cuotas, #formato=5, #envio=3…) llevan a la página donde está ahora esa pestaña
  const hk = location.hash.slice(1), hTab = /^(formato|envio)=/.test(hk) ? 'formatos' : hk === 'proyectos' ? 'impacto' : hk;
  const deTab = Object.entries(PAGINAS).find(([, x]) => x.tabs.some(([k]) => k === hTab));
  if (deTab && deTab[0] !== PAG) { location.replace(`${deTab[1].url}${location.hash}`); return; }
  let tab = P.tabs.some(([k]) => k === hTab) ? hTab : P.tabs[0][0], anio = null, t = null;
  const nombreD = `Distrito ${({ rotary: 'Rotary', rotaract: 'Rotaract', interact: 'Interact' })[me.distrito.programa] || ''} ${me.distrito.codigo}`.replace(/\s+/g, ' ');
  document.querySelector('[data-h1]').textContent = P.titulo ? `${P.titulo} · Distrito ${me.distrito.codigo}` : nombreD;
  if (P.tabs.length > 1) RO.pills(P.tabs.map(([k, l, ic]) => [k, l, `#${k === 'impacto' ? 'proyectos' : k}`, ic]), tab, (k) => { tab = k; pintar(); });

  const selAnio = () => `<div class="btn-group btn-group-sm ms-auto"><button class="btn btn-light" data-ay="-1" aria-label="Año anterior"><i class="bi bi-chevron-left"></i></button>
    <span class="btn btn-light disabled text-body fw-semibold">${esc(t.nombre_anio)}</span><button class="btn btn-light" data-ay="1" aria-label="Año siguiente"><i class="bi bi-chevron-right"></i></button></div>`;
  const kpis = (el) => { const x = t.totales; C.kpis(el, [['Clubes', x.clubes, `Distrito ${esc(t.codigo)}`, 'bi-diagram-3'], ['Socios activos', C.num(x.socios), `${C.num(x.activados)} activados`, 'bi-people-fill'],
    ['Beneficiados', C.num(x.beneficiados), `${C.num(x.horas)} horas de servicio`, 'bi-globe-americas'], ['Cuota distrital', C.money(x.distrital_pagado), `de ${C.money(x.distrital_total)} · ${t.nombre_anio}`, 'bi-bank']]); };

  const PROG = { rotary: 'Rotary', rotaract: 'Rotaract', interact: 'Interact' };
  let prog = '';   // filtro por programa ('' = todos)
  const semaforo = (n) => (n >= 75 ? ['#198754', 'Va bien'] : n >= 50 ? ['#e0a800', 'Atención'] : ['#dc3545', 'Necesita apoyo']);
  function pintarClubes() {
    const hay = [...new Set(t.clubes.map((k) => k.programa))], lista = t.clubes.filter((k) => !prog || k.programa === prog).sort((a, b) => a.avance - b.avance);
    view.innerHTML = `${deCuando()}<div class="dw-grid dw-grid--kpi mb-3" data-k></div><div data-sol></div>${hay.length > 1 ? `<div class="d-flex flex-wrap gap-2 mb-3">${[['', 'Todos'], ...hay.map((p) => [p, PROG[p] || p])].map(([p, l]) => `<button type="button" class="btn btn-sm rounded-pill ${p === prog ? 'btn-primary' : 'btn-outline-secondary'}" data-prog="${p}">${esc(l)} <span class="opacity-75">${p ? t.clubes.filter((k) => k.programa === p).length : t.clubes.length}</span></button>`).join('')}</div>` : ''}${lista.length ? `<div class="ro-dclubs">${lista.map((k) => { const [col, txt] = semaforo(k.avance); return `<button type="button" class="ro-dclub" data-club="${esc(k.id)}" style="border-top:4px solid ${col}">
        <img class="ro-dlogo" src="/api/distrito/clubes/${encodeURIComponent(k.id)}/logo" alt="Logo de ${esc(k.nombre)}" loading="lazy">
        <div class="d-flex align-items-center gap-2"><span class="flex-grow-1 text-truncate"><b>${esc(k.nombre)}</b><span class="d-block small text-body-secondary">${esc(PROG[k.programa] || '')}</span></span><i class="bi bi-chevron-right"></i></div>
        <div class="d-flex align-items-center gap-2 mt-2"><span class="small fw-semibold" style="color:${col}">${txt} · ${k.avance}%</span></div>${C.meter(k.avance, 100)}${k.falta.length ? `<div class="small text-body-secondary mt-1">Le falta: ${esc(k.falta.join(' · '))}</div>` : ''}
        <div class="ro-pstats mt-2"><span><b>${k.socios}</b>socios</span><span><b>${k.asistencia == null ? '—' : `${k.asistencia}%`}</b>asistencia</span><span><b>${C.num(k.beneficiados)}</b>beneficiados</span></div>
        <div class="small mt-2 d-flex justify-content-between"><span>Activados</span><b>${k.activados}/${k.socios}</b></div>${C.meter(k.activados, k.socios)}
        <div class="small mt-1 d-flex justify-content-between"><span>Cuotas al día</span><b>${k.cuotas_al_dia}/${k.cuotas_socios}</b></div>${C.meter(k.cuotas_al_dia, k.cuotas_socios)}
        <div class="small mt-1 d-flex justify-content-between"><span>Cuota distrital</span><b>${C.money(k.distrital_pagado)} / ${C.money(k.distrital_total)}</b></div>${C.meter(k.distrital_pagado, k.distrital_total)}
        <div class="small text-body-secondary mt-2">Caja menor ${C.money(k.caja_menor)} · Caja mayor ${C.money(k.caja_mayor)} · ${k.en_curso} proyectos en curso</div></button>`; }).join('')}</div>`
      : window.App.empty('bi-diagram-3', `Aún no hay clubes en el distrito ${esc(t.codigo)}.`)}`;
    kpis(view.querySelector('[data-k]'));
    solicitudes(view.querySelector('[data-sol]'));
  }
  // Clubes nuevos: el distrito los solicita y Diwilo los crea en su admin (la solicitud sale por WhatsApp con los datos)
  const EST_SOL = { pendiente: ['soon', 'Pendiente'], creado: ['ok', 'Creado'], descartado: ['free', 'Descartado'] };
  async function solicitudes(el) {
    if (!el) return;
    const rows = (await api('/api/distrito/solicitudes').catch(() => ({ rows: [] }))).rows.filter((s) => s.estado === 'pendiente' || Date.now() - s.updated_at < 30 * 864e5);
    if (!rows.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="dw-card mb-3"><div class="ro-h mt-0"><i class="bi bi-plus-circle me-1"></i>Clubes nuevos solicitados</div>${rows.map((s) => `<div class="d-flex flex-wrap align-items-center gap-2 py-1 border-bottom small">
      <span class="flex-grow-1"><b>${esc(s.nombre)}</b> · ${esc(PROG[s.programa] || s.programa)}${s.ciudad ? ` · ${esc(s.ciudad)}` : ''}${s.presidente ? ` · ${esc(s.presidente)}` : ''}</span>${C.chip(...EST_SOL[s.estado])}
      ${M && s.estado === 'pendiente' ? `<a class="btn btn-sm btn-light" href="${esc(s.whatsapp)}" target="_blank" rel="noopener"><i class="bi bi-whatsapp me-1"></i>Reenviar</a><button class="btn btn-sm btn-light" data-sol-est="creado" data-sol-id="${s.id}">Ya se creó</button><button class="btn btn-sm btn-light" data-sol-est="descartado" data-sol-id="${s.id}">Descartar</button>` : ''}</div>`).join('')}
      <div class="small text-body-secondary mt-1">Diwilo crea el club y le envía la invitación a la presidencia. Cuando aparezca en tu lista, márcalo como creado.</div></div>`;
    el.querySelectorAll('[data-sol-id]').forEach((b) => (b.onclick = async () => { try { await api(`/api/distrito/solicitudes/${b.dataset.solId}`, { method: 'PATCH', body: { estado: b.dataset.solEst } }); solicitudes(el); } catch (x) { toast(x.message, false); } }));
  }
  async function solicitarClub() {
    const out = await C.form({ title: 'Solicitar club nuevo', fields: [{ k: 'nombre', label: 'Nombre del club', type: 'text', required: true, full: true, placeholder: 'Rotaract Club de Envigado' },
      { k: 'programa', label: 'Programa', type: 'select', options: [['rotary', 'Rotary'], ['rotaract', 'Rotaract'], ['interact', 'Interact']] }, { k: 'ciudad', label: 'Ciudad', type: 'text' },
      { k: 'presidente', label: 'Presidencia (quien lo administrará)', type: 'text' }, { k: 'correo', label: 'Correo de la presidencia', type: 'email' }, { k: 'telefono', label: 'Teléfono', type: 'text' },
      { k: 'notas', label: 'Notas', type: 'long' }], values: { programa: me.distrito.programa || 'rotaract' }, okText: 'Solicitar' });
    if (!out) return;
    try { const r = await api('/api/distrito/solicitudes', { method: 'POST', body: out }); window.open(r.whatsapp, '_blank', 'noopener'); toast('Solicitud guardada: envíala por WhatsApp a Diwilo'); pintarClubes(); } catch (x) { toast(x.message, false); }
  }

  function evolucion() {
    const ss = foto?.semanas || [];
    if (ss.length < 2) return `<div class="dw-card mb-3 small text-body-secondary"><i class="bi bi-graph-up me-1"></i>La evolución semana a semana aparece desde la segunda semana: cada semana se guarda una foto de los clubes.</div>`;
    return `<div class="ro-h">Evolución semana a semana</div><div class="row g-3 mb-3">
      <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Socios activos y activados</div><div data-e1></div></div></div>
      <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Asistencia y avance promedio (%)</div><div data-e2></div></div></div>
      <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Cuota distrital pagada</div><div data-e3></div></div></div>
      <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Beneficiados y horas de servicio</div><div data-e4></div></div></div></div>`;
  }
  function pintarEvolucion() {
    const ss = foto?.semanas || [], el = (k) => view.querySelector(`[data-e${k}]`), lab = (x) => diaCorto(x.semana);
    if (ss.length < 2 || !el(1)) return;
    C.bars(el(1), ss.map((x) => ({ label: lab(x), a: x.socios, b: x.activados })), { la: 'Socios', lb: 'Activados', fmt: C.num });
    C.bars(el(2), ss.map((x) => ({ label: lab(x), a: x.asistencia || 0, b: x.avance || 0 })), { la: 'Asistencia', lb: 'Avance', fmt: (n) => `${n}%` });
    C.bars(el(3), ss.map((x) => ({ label: lab(x), a: x.distrital_pagado, b: x.distrital_total })), { la: 'Pagado', lb: 'Total' });
    C.bars(el(4), ss.map((x) => ({ label: lab(x), a: x.beneficiados, b: x.horas })), { la: 'Beneficiados', lb: 'Horas', fmt: C.num, separate: true });
  }
  function pintarAnio() {
    if (t.foto) {
      view.innerHTML = `<div class="dw-card mb-3 d-flex align-items-center gap-2 flex-wrap"><b>Año rotario ${esc(t.nombre_anio)}</b><span class="small text-body-secondary">todos los clubes</span>${selAnio()}</div>${evolucion()}
        <div class="dw-card text-center"><p class="small text-body-secondary mb-2">Ingresos, egresos, cuotas, reuniones e inversión de los clubes mes a mes (se calculan en el momento).</p><button type="button" class="btn btn-primary" data-vivo><i class="bi bi-bar-chart me-1"></i>Ver mes a mes</button></div>`;
      return pintarEvolucion();
    }
    const sum = (k) => t.meses.reduce((s, m) => s + m[k], 0);
    view.innerHTML = `<div class="dw-card mb-3 d-flex align-items-center gap-2"><b>Año rotario ${esc(t.nombre_anio)}</b><span class="small text-body-secondary">julio a junio · todos los clubes</span>${selAnio()}</div>
      ${deCuando()}${foto && anio === foto.anio ? evolucion() : ''}<div class="ro-h">Mes a mes</div>
      <div class="row g-3">
        <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Ingresos y egresos de los clubes</div><div data-g1></div><div class="small text-body-secondary mt-1">Año: +${C.money(sum('ingresos'))} · −${C.money(sum('egresos'))}</div></div></div>
        <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Cuotas de socios recaudadas y cuota distrital pagada</div><div data-g2></div></div></div>
        <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Reuniones y eventos</div><div data-g3></div></div></div>
        <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Inversión de los clubes</div><div data-g4></div></div></div>
        <div class="col-12"><div class="dw-card p-0 p-md-2"><div class="table-responsive"><table class="table table-sm mb-0" style="font-variant-numeric:tabular-nums;font-size:.85rem"><thead><tr><th>Mes</th><th class="text-end">Ingresos</th><th class="text-end">Egresos</th><th class="text-end">Cuotas socios</th><th class="text-end">Cuota distrital</th><th class="text-end">Reuniones</th><th class="text-end">Eventos</th></tr></thead>
          <tbody>${t.meses.map((m) => `<tr><td class="text-capitalize">${C.monthName(m.mes)}</td><td class="text-end">${C.money(m.ingresos)}</td><td class="text-end">${C.money(m.egresos)}</td><td class="text-end">${C.money(m.cuotas)}</td><td class="text-end">${C.money(m.distrital)}</td><td class="text-end">${m.reuniones}</td><td class="text-end">${m.eventos}</td></tr>`).join('')}</tbody></table></div></div></div>
      </div>`;
    C.bars(view.querySelector('[data-g1]'), t.meses.map((m) => ({ label: corto(m.mes), a: m.ingresos, b: m.egresos })), { la: 'Ingresos', lb: 'Egresos' });
    C.bars(view.querySelector('[data-g2]'), t.meses.map((m) => ({ label: corto(m.mes), a: m.cuotas, b: m.distrital })), { la: 'Cuotas de socios', lb: 'Cuota distrital', separate: true });
    C.bars(view.querySelector('[data-g3]'), t.meses.map((m) => ({ label: corto(m.mes), a: m.reuniones, b: m.eventos })), { la: 'Reuniones', lb: 'Eventos', fmt: C.num });
    C.rank(view.querySelector('[data-g4]'), t.categorias.map((x) => ({ k: x.categoria, n: x.total })), C.money);
    pintarEvolucion();
    if (!t.categorias.length) view.querySelector('[data-g4]').innerHTML = '<p class="small text-body-secondary mb-0">Sin inversiones registrados este año.</p>';
  }

  /* ---------- Cobros del distrito (cuotas y bonos): tarjeta visual por cobro, todos los clubes y ficha de pago ---------- */
  const pct = (n) => `${n}%`;
  const chipsDesc = (ds) => [...(ds?.pronto || []).map((x) => `<span class="ro-dchip"><i class="bi bi-lightning-charge"></i>${pct(x.pct)} si paga todo antes del ${C.day(x.hasta)}${x.primera ? ' (al día en la 1ª cuota)' : ''}</span>`),
    ...(ds?.planes || []).map((x) => `<span class="ro-dchip"><i class="bi bi-calendar3"></i>${x.cuotas} cuotas${x.fechas ? `: ${x.fechas.map((f) => C.day(f)).join(', ')}` : ''}${x.pct ? ` · ${pct(x.pct)} menos${x.fechas ? ' en cada una a tiempo' : ''}` : ''}</span>`)].join('');
  // Clubes en vertical: cada uno con su valor, lo pagado (barra de color por estado) y cómo lo paga
  const COL = { pagada: '#198754', pendiente: '#e0a800', vencida: '#dc3545' };
  const filaClub = (x, { sub = '', extra = '', boton = '' } = {}) => { const est = x.estado || (x.total && x.pagado >= x.total ? 'pagada' : 'pendiente'), col = COL[est] || '#94a3b8', p = x.total ? Math.min(100, Math.round((x.pagado / x.total) * 100)) : 0;
    return `<div class="ro-vclub" style="--c:${col}"><span class="ro-av" style="width:38px;height:38px;font-size:14px">${esc(RO.initials(x.club))}</span>
      <div class="ro-vclub__m"><div class="d-flex align-items-baseline gap-2 flex-wrap"><b class="text-truncate">${esc(x.club)}</b><span class="small text-body-secondary">${sub}</span><span class="ms-auto small fw-semibold" style="color:${col}">${(EST[est] || ['', ''])[1] || (est === 'pagada' ? 'Pagada' : 'Pendiente')}</span></div>
        <div class="ro-vbar"><span style="width:${p}%"></span></div>
        <div class="d-flex gap-2 flex-wrap small"><span><b>${C.money(x.pagado)}</b> de ${C.money(x.total)}</span>${extra}<span class="ms-auto text-body-secondary">${x.saldo ? `falta ${C.money(x.saldo)}` : '✓ al día'}</span></div></div>${boton}</div>`; };
  // Cada club con sus tres formas de pago (sus valores) y la línea de la que va usando, en su color:
  // en cuotas = azul (segmentos por cuota), completo con descuento = verde, total sin descuento = naranja; sin pagos = gris
  const OPC = { cuotas: ['#17458f', 'En cuotas'], completo: ['#198754', 'Completo con descuento'], sin: ['#d97706', 'Total sin descuento'] };
  const filaCuota = (q, x) => {
    const ops = RO.filasPago(q.descuentos, x.base, q.vence), sel = RO.opcionDe(x), [col, lab] = OPC[sel] || ['#94a3b8', 'Sin pagos'], op = ops.find((o) => o.k === sel), hoy = C.todayCo();
    let barra, txt;
    if (sel === 'cuotas' && x.cuotas_plan?.length) {
      const n = x.cuotas_plan.length, hechas = x.cuotas_plan.filter((c) => c.pagada).length, sig = x.cuotas_plan.find((c) => !c.pagada);
      barra = `<div class="ro-segs">${x.cuotas_plan.map((c) => `<span class="${c.pagada ? 'on' : c.fecha < hoy ? 'bad' : ''}" title="Cuota ${c.n} · ${C.day(c.fecha)} · ${C.money(c.monto)}${c.pagada ? ' · pagada' : ''}"><small>${c.n}ª · ${C.money(c.monto)}</small></span>`).join('')}</div>`;
      txt = `Pagó ${hechas} de ${n} cuotas${sig ? ` · próxima ${C.day(sig.fecha)}` : ''}`;
    } else {
      const tot = op?.v || x.total || 1, pct = Math.min(100, Math.round((x.pagado / tot) * 100));
      barra = `<div class="ro-vbar mt-1"><span style="width:${pct}%;background:${col}"></span></div>`;
      txt = sel === 'completo' ? `${C.money(x.pagado)} de ${C.money(op.v)} con el descuento` : sel === 'sin' ? `${C.money(x.pagado)} de ${C.money(x.base)}, sin descuento` : 'Aún no registra pagos';
    }
    return `<div class="ro-cclub" style="--c:${col}"><div class="d-flex align-items-baseline gap-2 flex-wrap"><b>${esc(x.club)}</b><span class="small text-body-secondary">${q.tipo === 'por_club' ? '' : `${x.socios} socios${x.corte ? ' a corte' : ''}`}</span><span class="ms-auto small fw-semibold" style="color:${COL[x.estado] || '#94a3b8'}">${(EST[x.estado] || ['', ''])[1]}</span></div>
      <div class="ro-cops">${ops.map((o) => `<span class="${o.k === sel ? 'on' : ''}" style="--oc:${OPC[o.k][0]}"><small>${esc(o.t)}</small><b>${C.money(o.v)}</b></span>`).join('')}</div>
      <div class="d-flex align-items-center gap-2 flex-wrap mt-2 small"><span class="ro-cdot" style="background:${col}"></span><b style="color:${col}">${lab}</b><span class="text-body-secondary">${txt}</span><span class="ms-auto">${x.saldo ? `falta ${C.money(x.saldo)}` : '✓ al día'}</span></div>${barra}</div>`;
  };
  const kpiCobros = (el, rows, tit) => { const tot = rows.reduce((t, q) => t + q.total, 0), pag = rows.reduce((t, q) => t + q.pagado, 0), cl = rows.flatMap((q) => q.clubes);
    C.kpis(el, [[`${tit}: a recaudar`, C.money(tot), `${rows.length} ${rows.length === 1 ? 'cobro' : 'cobros'}`, 'bi-cash-stack'], ['Recaudado', C.money(pag), tot ? `${Math.round((pag / tot) * 100)}% del total` : '—', 'bi-check2-circle'],
      ['Por recaudar', C.money(Math.max(0, tot - pag)), `${cl.filter((x) => x.estado === 'vencida').length} cobros vencidos en clubes`, 'bi-hourglass-split'], ['Clubes', C.num(t.clubes.length), `Distrito ${esc(t.codigo)}`, 'bi-diagram-3']]); };
  async function pintarCuotas() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const d = await api('/api/distrito/cuotas');
    cobrosCache.cuotas = d.rows;
    view.innerHTML = `<p class="small text-body-secondary"><b>Por socio</b> (valor × socios activos que pagan cuota) o <b>por club</b> (valor fijo, p. ej. representación). Puedes dar <b>descuento por pronto pago</b> (si el club paga todo antes de una fecha; pasada la fecha se cobra completo) y <b>planes de pago en cuotas</b>. A cada club le llega en <b>Finanzas → Caja menor → Obligaciones</b>, con tus datos de pago, y la paga desde ahí.</p>
      ${d.rows.length ? d.rows.map((q) => `<div class="dw-card mb-3 ro-cobro">
        <div class="d-flex align-items-start gap-3 flex-wrap"><span class="ro-cobro__i"><i class="bi bi-bank"></i></span>
          <div class="flex-grow-1 min-w-0"><div class="d-flex align-items-center gap-2 flex-wrap"><b class="fs-6">${esc(q.nombre)}</b><span class="badge text-bg-light border">Por club</span></div>
            <div class="small text-body-secondary">${q.tipo === 'por_club' ? `${C.money(q.valor_socio)} cada club` : `Cada club paga su total (${C.money(q.valor_socio)} × sus socios a corte)`} · vence ${C.day(q.vence)} · año ${q.anio}-${q.anio + 1}${q.notas ? ` · ${esc(q.notas)}` : ''}</div>
            ${chipsDesc(q.descuentos) ? `<div class="d-flex flex-wrap gap-1 mt-2">${chipsDesc(q.descuentos)}</div>` : ''}</div>
          <div class="text-end"><div class="ro-cobro__v">${C.money(q.pagado)}</div><div class="small text-body-secondary">de ${C.money(q.total)}${q.base > q.total ? ` <s>${C.money(q.base)}</s>` : ''}</div><div class="small"><b>${q.pagaron}</b>/${q.clubes.length} clubes pagaron</div></div>
          ${M ? `<div class="d-flex gap-1"><button class="btn btn-sm btn-light" data-ed="${q.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-light" data-del="${q.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button></div>` : ''}</div>
        <div class="mt-2">${C.meter(q.pagado, q.total)}</div>
        <div class="row g-3 mt-2"><div class="col-xl-8"><div class="d-flex align-items-center gap-2 flex-wrap mb-2"><b class="small">Cómo va pagando cada club (${q.clubes.length})</b>
          <span class="ms-auto d-flex flex-wrap gap-2 small">${Object.values(OPC).map(([c, l]) => `<span><span class="ro-cdot" style="background:${c}"></span>${l}</span>`).join('')}</span></div>
          <div class="ro-vlist">${q.clubes.map((x) => filaCuota(q, x)).join('') || '<div class="small text-body-secondary">Aún no hay clubes en el distrito.</div>'}</div></div>
          <div class="col-xl-4">${q.pago ? RO.fichaPago(q.pago, { compacta: true }) : `<div class="ro-pago small text-body-secondary"><i class="bi bi-exclamation-circle me-1"></i>Sin datos de pago: ${M ? 'edita la cuota y agrega el QR, la llave o la cuenta.' : 'el distrito aún no los pone.'}</div>`}</div></div></div>`).join('')
      : `<div class="dw-card">${window.App.empty('bi-bank', 'Aún no hay cuotas distritales.')}</div>`}`;
    view.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => editarCobro('cuota', d.rows.find((q) => String(q.id) === b.dataset.ed))));
    view.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!(await window.App.confirm({ title: '¿Borrar esta cuota?', text: 'Deja de aparecer en las finanzas de los clubes.', ok: 'Borrar' }))) return;
      try { await api(`/api/distrito/cuotas/${b.dataset.del}`, { method: 'DELETE' }); toast('Borrada'); pintarCuotas(); } catch (x) { toast(x.message, false); }
    }));
  }
  const editar = (q) => editarCobro('cuota', q);
  const cobrosCache = { cuotas: [], bonos: [] };

  // Editor en la página (cuota o bono): datos, descuentos (solo cuota), reparto (solo bono) y datos de pago con QR; vista previa de cómo le llega al club
  async function editarCobro(kind, x, guardado = null) {
    const cuota = kind === 'cuota';
    if (!cobrosCache.cuotas.length && !cobrosCache.bonos.length) { [cobrosCache.cuotas, cobrosCache.bonos] = await Promise.all([api('/api/distrito/cuotas').then((r) => r.rows).catch(() => []), api('/api/distrito/bonos').then((r) => r.rows).catch(() => [])]); }
    const previo = [...cobrosCache.cuotas, ...cobrosCache.bonos].filter((y) => y.pago).sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))[0];
    const pagoDe = (y) => (y?.pago ? { ...y.pago, qr_key: y.qr_key || '', qr_ver: y.pago.qr || '' } : null);
    const st = guardado || (cuota ? { nombre: x?.nombre || `Cuota distrital ${t.nombre_anio}`, tipo: x?.tipo || 'por_socio', valor_socio: x?.valor_socio || '', vence: x?.vence || '', notas: x?.notas || '',
      pronto: (x?.descuentos?.pronto || []).map((y) => ({ ...y })), planes: (x?.descuentos?.planes || []).map((y) => ({ ...y })) }
      : { nombre: x?.nombre || '', valor: x?.valor || '', vence: x?.vence || '', notas: x?.notas || '', reparto: x?.reparto || 'por_club', cantidad: x?.cantidad || 6 });
    if (!guardado) st.pago = pagoDe(x) || (x ? {} : { ...(pagoDe(previo) || {}) });
    const ejemplo = Math.max(1, Math.round((t.totales?.socios || 20) / Math.max(1, t.clubes.length || 1))) || 20;
    acciones.innerHTML = ''; view.onclick = null; view.oninput = null; view.onchange = null;
    const salir = () => { view.onclick = null; view.oninput = null; view.onchange = null; tab = cuota ? 'cuotas' : 'bonos'; pintar(); };
    const fila = (k, i, a, b) => `<div class="d-flex gap-2 align-items-center mb-1" data-fila="${k}" data-i="${i}">${a}${b}<button type="button" class="btn btn-sm btn-light" data-qfila="${k}" data-i="${i}" aria-label="Quitar"><i class="bi bi-x-lg"></i></button></div>`;
    const inp = (k, v, attrs) => `<input class="form-control form-control-sm" data-c="${k}" value="${esc(v ?? '')}" ${attrs}>`;
    const descHtml = () => `<div class="ro-h">Descuentos</div>
      <div class="small fw-semibold mb-1"><i class="bi bi-lightning-charge me-1"></i>Pronto pago</div><div class="small text-body-secondary mb-1">Si el club paga TODO antes de la fecha, tiene el descuento. Pasada la fecha, se cobra completo.</div>
      ${st.pronto.map((y, i) => fila('pronto', i, `<span class="small text-nowrap">Hasta</span>${inp('hasta', y.hasta, 'type="date" style="max-width:170px"')}`, `${inp('pct', y.pct, 'type="number" min="1" max="90" style="max-width:80px" aria-label="Porcentaje"')}<span class="small">%</span><label class="small text-nowrap ms-1"><input type="checkbox" class="form-check-input me-1" data-cprim="${i}" ${y.primera ? 'checked' : ''}>al día en la 1ª cuota</label>`)).join('')}
      <button type="button" class="btn btn-sm btn-link px-0" data-afila="pronto"><i class="bi bi-plus-lg me-1"></i>Fecha de pronto pago</button>
      <div class="small fw-semibold mb-1 mt-2"><i class="bi bi-calendar3 me-1"></i>Pagar en cuotas</div><div class="small text-body-secondary mb-1">El club elige el plan; las cuotas son mensuales y la última cae en la fecha de vencimiento.</div>
      ${st.planes.map((y, i) => fila('planes', i, `${inp('cuotas', y.cuotas, 'type="number" min="2" max="12" style="max-width:80px" aria-label="Número de cuotas"')}<span class="small text-nowrap">cuotas con</span>`, `${inp('pct', y.pct, 'type="number" min="0" max="90" style="max-width:80px" aria-label="Porcentaje"')}<span class="small text-nowrap">% menos</span>`)
        + `<div class="d-flex flex-wrap gap-1 align-items-center mb-2 ms-1"><label class="small text-nowrap me-1"><input type="checkbox" class="form-check-input me-1" data-cfijo="${i}" ${y.fechas ? 'checked' : ''}>Fechas fijas (descuento en cada cuota pagada a tiempo, para todos)</label>${y.fechas ? y.fechas.map((f, j) => `<input type="date" class="form-control form-control-sm" style="max-width:150px" data-cfecha="${i}" data-j="${j}" value="${esc(f || '')}" aria-label="Fecha de la cuota ${j + 1}">`).join('') : ''}</div>`).join('')}
      <button type="button" class="btn btn-sm btn-link px-0" data-afila="planes"><i class="bi bi-plus-lg me-1"></i>Plan de cuotas</button>`;
    const P = (k, l, ph = '') => `<div class="col-sm-6"><label class="form-label small mb-1">${l}</label><input class="form-control form-control-sm" data-p="${k}" value="${esc(st.pago[k] || '')}" placeholder="${ph}"></div>`;
    view.innerHTML = `<div class="d-flex align-items-center gap-2 mb-3"><button type="button" class="btn btn-light btn-sm rounded-circle" data-volver aria-label="Volver"><i class="bi bi-arrow-left"></i></button>
        <h2 class="h5 mb-0">${x ? 'Editar' : 'Nuevo'} ${cuota ? 'cuota' : 'bono'}</h2><button type="button" class="btn btn-primary ms-auto" data-guardar><i class="bi bi-check-lg me-1"></i>Guardar</button></div>
      <div class="row g-3"><div class="col-lg-7"><div class="dw-card">
        <div class="row g-2"><div class="col-12"><label class="form-label small mb-1" for="cb_n">Nombre</label><input class="form-control" id="cb_n" data-s="nombre" value="${esc(st.nombre)}" placeholder="${cuota ? 'Cuota distrital' : 'Rifa conferencia distrital'}"></div>
          ${cuota ? `<div class="col-sm-6"><label class="form-label small mb-1" for="cb_t">Tipo</label><select class="form-select" id="cb_t" data-s="tipo"><option value="por_socio" ${st.tipo === 'por_socio' ? 'selected' : ''}>Por socio activo</option><option value="por_club" ${st.tipo === 'por_club' ? 'selected' : ''}>Fija por club</option></select></div>
            <div class="col-sm-6"><label class="form-label small mb-1" for="cb_v">Valor ${st.tipo === 'por_club' ? 'por club' : 'por socio'}</label><input class="form-control" id="cb_v" type="number" min="0" step="1000" data-s="valor_socio" value="${esc(st.valor_socio)}"></div>`
          : `<div class="col-sm-6"><label class="form-label small mb-1" for="cb_r">Cómo se reparten</label><select class="form-select" id="cb_r" data-s="reparto"><option value="por_club" ${st.reparto === 'por_club' ? 'selected' : ''}>Los mismos a cada club</option><option value="por_socio" ${st.reparto === 'por_socio' ? 'selected' : ''}>Por cada socio del club</option><option value="manual" ${st.reparto === 'manual' ? 'selected' : ''}>Los asigno a mano</option></select></div>
            <div class="col-sm-3"><label class="form-label small mb-1" for="cb_c">Bonos ${st.reparto === 'por_socio' ? 'por socio' : 'por club'}</label><input class="form-control" id="cb_c" type="number" min="0" data-s="cantidad" value="${esc(st.cantidad)}" ${st.reparto === 'manual' ? 'disabled' : ''}></div>
            <div class="col-sm-3"><label class="form-label small mb-1" for="cb_v">Valor de cada bono</label><input class="form-control" id="cb_v" type="number" min="0" step="500" data-s="valor" value="${esc(st.valor)}"></div>`}
          <div class="col-sm-6"><label class="form-label small mb-1" for="cb_f">${cuota ? 'Vence' : 'Fecha límite'}</label><input class="form-control" id="cb_f" type="date" data-s="vence" value="${esc(st.vence)}"></div>
          <div class="col-12"><label class="form-label small mb-1" for="cb_o">Notas para los clubes</label><textarea class="form-control" id="cb_o" rows="2" data-s="notas">${esc(st.notas)}</textarea></div></div>
        ${cuota ? descHtml() : ''}
        <div class="ro-h">Datos de pago</div><div class="small text-body-secondary mb-2">Los ve cada club junto al cobro, con botón de copiar.${!x && previo ? ' Se copiaron los del último cobro: cámbialos si este va a otra cuenta o llave.' : ''}</div>
        <div class="row g-2">${P('llave', 'Llave Bre-B', '@llave, celular o correo')}${P('titular', 'Titular', 'Distrito 4271')}${P('banco', 'Banco')}${P('tipo_cuenta', 'Tipo de cuenta', 'Ahorros / Corriente')}${P('numero', 'Número de cuenta')}${P('documento', 'NIT o documento')}
          <div class="col-12"><label class="form-label small mb-1">Instrucciones</label><textarea class="form-control form-control-sm" rows="2" data-p="instrucciones" placeholder="p. ej. Envía el comprobante al tesorero distrital">${esc(st.pago.instrucciones || '')}</textarea></div>
          <div class="col-12 d-flex gap-2 align-items-center"><button type="button" class="btn btn-outline-primary btn-sm" data-qr><i class="bi bi-qr-code me-1"></i>${st.pago.qr_key ? 'Cambiar QR' : 'Subir QR'}</button>${st.pago.qr_key ? '<button type="button" class="btn btn-light btn-sm" data-qrq>Quitar QR</button>' : ''}<span class="small text-body-secondary">Imagen del QR de tu banco o Bre-B</span></div></div>
        <div class="small text-danger mt-2" data-err></div></div></div>
        <div class="col-lg-5"><div style="position:sticky;top:76px"><div class="small text-body-secondary mb-1"><i class="bi bi-eye me-1"></i>Así le llega a un club${cuota && st.tipo === 'por_socio' ? ` de ${ejemplo} socios` : ''}</div><div class="dw-card" data-prev></div></div></div></div>`;
    const prev = view.querySelector('[data-prev]');
    const pintarPrev = () => {
      const pago = { ...st.pago, qr: st.pago.qr_ver || null };
      const tienePago = ['llave', 'numero', 'banco', 'titular', 'instrucciones', 'qr_key'].some((k) => st.pago[k]);
      if (cuota) {
        const base = (Number(st.valor_socio) || 0) * (st.tipo === 'por_socio' ? ejemplo : 1), rd = (n) => Math.round(n / 100) * 100;
        prev.innerHTML = `<div class="d-flex align-items-center gap-2"><i class="bi bi-bank fs-4" style="color:var(--dw-p)"></i><b class="flex-grow-1">${esc(st.nombre || 'Cuota')}</b>${st.vence ? `<span class="small text-body-secondary">vence ${C.day(st.vence)}</span>` : ''}</div>
          <div class="ro-cobro__v mt-1">${C.money(base)}</div><div class="small text-body-secondary mb-2">${st.tipo === 'por_socio' ? `${C.money(Number(st.valor_socio) || 0)} × ${ejemplo} socios` : 'valor fijo por club'}</div>
          ${st.pronto.filter((y) => y.hasta && y.pct).map((y) => `<div class="ro-oferta"><i class="bi bi-lightning-charge-fill"></i><span>Paga <b>${C.money(rd(base * (1 - y.pct / 100)))}</b> antes del ${C.day(y.hasta)} y ahorra ${C.money(base - rd(base * (1 - y.pct / 100)))}</span></div>`).join('')}
          ${st.planes.filter((y) => y.cuotas >= 2).map((y) => (y.fechas ? `<div class="ro-oferta ro-oferta--b"><i class="bi bi-calendar3"></i><span><b>${y.cuotas} cuotas de ${C.money(Math.round(base / y.cuotas))}</b> (${y.fechas.filter(Boolean).map((f) => C.day(f)).join(', ') || 'pon las fechas'})${y.pct ? `; pagada a tiempo, cada una queda en <b>${C.money(Math.round(base / y.cuotas * (1 - y.pct / 100)))}</b>` : ''}</span></div>`
            : `<div class="ro-oferta ro-oferta--b"><i class="bi bi-calendar3"></i><span>O en <b>${y.cuotas} cuotas de ${C.money(rd(rd(base * (1 - (y.pct || 0) / 100)) / y.cuotas))}</b>${y.pct ? ` (${y.pct}% menos)` : ''}</span></div>`)).join('')}
          <div class="mt-2">${tienePago ? RO.fichaPago(pago, { compacta: true }) : '<div class="small text-body-secondary">Sin datos de pago.</div>'}</div>`;
      } else {
        const n = st.reparto === 'por_socio' ? (Number(st.cantidad) || 0) * ejemplo : st.reparto === 'por_club' ? Number(st.cantidad) || 0 : 0, v = Number(st.valor) || 0;
        prev.innerHTML = `<div class="d-flex align-items-center gap-2"><i class="bi bi-ticket-perforated fs-4" style="color:var(--dw-p)"></i><b class="flex-grow-1">${esc(st.nombre || 'Bono')}</b>${st.vence ? `<span class="small text-body-secondary">hasta ${C.day(st.vence)}</span>` : ''}</div>
          ${st.reparto === 'manual' ? '<div class="small text-body-secondary mt-2">Asignas a cada club cuántos le tocan, en la lista de Bonos.</div>'
            : `<div class="ro-bonos mt-2"><span><b>${C.num(n)}</b>bonos${st.reparto === 'por_socio' ? ` (${st.cantidad} × ${ejemplo} socios)` : ''}</span><span>×</span><span><b>${C.money(v)}</b>cada uno</span><span>=</span><span class="t"><b>${C.money(n * v)}</b>total</span></div>`}
          <div class="mt-2">${tienePago ? RO.fichaPago(pago, { compacta: true }) : '<div class="small text-body-secondary">Sin datos de pago.</div>'}</div>`;
      }
    };
    pintarPrev();
    view.oninput = (ev) => {
      const s = ev.target.dataset.s, p = ev.target.dataset.p, cc = ev.target.dataset.c;
      if (s) st[s] = ev.target.value;
      else if (p) st.pago[p] = ev.target.value;
      else if (cc) { const f = ev.target.closest('[data-fila]'); st[f.dataset.fila][+f.dataset.i][cc] = ev.target.type === 'number' ? Number(ev.target.value) : ev.target.value; }
      pintarPrev();
    };
    view.onchange = (ev) => {
      const t = ev.target;
      if (['tipo', 'reparto'].includes(t.dataset.s)) { st[t.dataset.s] = t.value; rehacer(); }
      if (t.dataset.cprim != null) { st.pronto[+t.dataset.cprim].primera = t.checked; pintarPrev(); }
      if (t.dataset.cfijo != null) { const y = st.planes[+t.dataset.cfijo]; if (t.checked) y.fechas = Array.from({ length: Math.max(2, Number(y.cuotas) || 2) }, () => ''); else delete y.fechas; rehacer(); }
      if (t.dataset.cfecha != null) { st.planes[+t.dataset.cfecha].fechas[+t.dataset.j] = t.value; pintarPrev(); }
    };
    const rehacer = () => editarCobro(kind, x, st);
    view.onclick = async (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.volver != null) return salir();
      if (b.dataset.afila) { st[b.dataset.afila].push(b.dataset.afila === 'pronto' ? { hasta: '', pct: 10 } : { cuotas: 3, pct: 0 }); return rehacer(); }
      if (b.dataset.qfila) { st[b.dataset.qfila].splice(+b.dataset.i, 1); return rehacer(); }
      if (b.dataset.qrq != null) { st.pago.qr_key = ''; st.pago.qr_ver = ''; return rehacer(); }
      if (b.dataset.qr != null) {
        const f = await RO.elegirArchivo('image/png,image/jpeg,image/webp'); if (!f) return;
        try { st.pago.qr_key = (await RO.subir('/api/distrito/cobros/qr', f)).key; st.pago.qr_ver = URL.createObjectURL(f); toast('QR listo: guarda para que lo vean los clubes'); rehacer(); } catch (er) { toast(er.message, false); }
        return;
      }
      if (b.dataset.guardar != null) {
        const { qr_ver, ...pago } = st.pago;
        const body = cuota ? { nombre: st.nombre, tipo: st.tipo, valor_socio: Number(st.valor_socio) || 0, vence: st.vence, notas: st.notas, descuentos: { pronto: st.pronto, planes: st.planes }, pago }
          : { nombre: st.nombre, valor: Number(st.valor) || 0, vence: st.vence || null, notas: st.notas, reparto: st.reparto, cantidad: Number(st.cantidad) || 0, pago };
        b.disabled = true;
        try {
          await api(cuota ? (x ? `/api/distrito/cuotas/${x.id}` : '/api/distrito/cuotas') : (x ? `/api/distrito/bonos/${x.id}` : '/api/distrito/bonos'), { method: x ? 'PATCH' : 'POST', body });
          toast(cuota ? 'Cuota guardada: ya la ven los clubes en su Caja menor' : 'Bono guardado: ya lo ven los clubes'); cobrosCache.cuotas = []; cobrosCache.bonos = [];
          if (cuota) await cargar(); else salir();
        } catch (er) { view.querySelector('[data-err]').textContent = er.message; toast(er.message, false); b.disabled = false; }
      }
    };
  }
  async function pintarBonos() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    bonos = (await api('/api/distrito/bonos')).rows;
    cobrosCache.bonos = bonos;
    const REP = (b) => (b.reparto === 'por_socio' ? `${b.cantidad} por socio` : b.reparto === 'por_club' ? `${b.cantidad} por club` : 'asignados a mano');
    view.innerHTML = `<div class="dw-grid dw-grid--kpi mb-3" data-k></div>
      <p class="small text-body-secondary">Bonos o boletas del distrito (rifas, eventos, campañas): <b>los mismos a cada club</b>, <b>por cada socio</b> o asignados a mano, a un valor por bono. Cada club los ve en su <b>Caja menor → Obligaciones</b> con tus datos de pago y los paga desde ahí (lo que pague se suma solo).</p>
      ${bonos.length ? bonos.map((b) => `<div class="dw-card mb-3 ro-cobro"><div class="d-flex align-items-start gap-3 flex-wrap"><span class="ro-cobro__i"><i class="bi bi-ticket-perforated"></i></span>
          <div class="flex-grow-1 min-w-0"><b class="fs-6">${esc(b.nombre)}</b><div class="small text-body-secondary">${C.money(b.valor)} cada uno · ${esc(REP(b))}${b.vence ? ` · hasta ${C.day(b.vence)}` : ''}${b.notas ? ` · ${esc(b.notas)}` : ''}</div>
            <div class="ro-bonos mt-2"><span><b>${C.num(b.asignados)}</b>bonos</span><span>×</span><span><b>${C.money(b.valor)}</b>cada uno</span><span>=</span><span class="t"><b>${C.money(b.total)}</b>total</span></div></div>
          <div class="text-end"><div class="ro-cobro__v">${C.money(b.pagado)}</div><div class="small text-body-secondary">de ${C.money(b.total)}</div><div class="small">${C.num(b.vendidos)}/${C.num(b.asignados)} vendidos</div></div>
          ${M ? `<div class="d-flex gap-1"><button class="btn btn-sm btn-light" data-bed="${b.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-light" data-bdel="${b.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button></div>` : ''}</div>
        <div class="mt-2">${C.meter(b.pagado, b.total)}</div>
        <div class="row g-3 mt-1"><div class="col-xl-8"><div class="small fw-semibold mb-1">Clubes (${b.clubes.length})</div><div class="ro-vlist">${b.clubes.map((x) => filaClub({ ...x, estado: x.total && x.pagado >= x.total ? 'pagada' : b.vence && b.vence < C.todayCo() ? 'vencida' : 'pendiente' }, {
            sub: `${C.num(x.asignados)} bonos${b.reparto === 'por_socio' ? ` · ${x.socios} socios` : ''}`,
            extra: x.asignados && x.asignados <= 30 ? `<span class="ro-tickets" title="${C.num(x.vendidos)} vendidos">${Array.from({ length: x.asignados }, (_, i) => `<i class="bi ${i < Math.round((x.pagado / (b.valor || 1))) ? 'bi-ticket-perforated-fill' : 'bi-ticket-perforated'}"></i>`).join('')}</span>` : `<span>${C.num(x.vendidos)} vendidos</span>`,
            boton: M ? `<button class="btn btn-sm btn-light align-self-center" data-basig="${b.id}" data-bclub="${esc(x.club_id)}" aria-label="Registrar"><i class="bi bi-pencil"></i></button>` : '' })).join('')}</div></div>
          <div class="col-xl-4">${b.pago ? RO.fichaPago(b.pago, { compacta: true }) : '<div class="ro-pago small text-body-secondary"><i class="bi bi-exclamation-circle me-1"></i>Sin datos de pago.</div>'}</div></div></div>`).join('')
      : `<div class="dw-card">${window.App.empty('bi-ticket-perforated', 'Aún no hay bonos del distrito.')}</div>`}`;
    if (bonos.length) kpiCobros(view.querySelector('[data-k]'), bonos.map((b) => ({ ...b, clubes: b.clubes.map((x) => ({ ...x, estado: x.saldo > 0 && b.vence && b.vence < C.todayCo() ? 'vencida' : '' })) })), 'Bonos');
    view.querySelectorAll('[data-bed]').forEach((x) => (x.onclick = () => editarBono(bonos.find((b) => String(b.id) === x.dataset.bed))));
    view.querySelectorAll('[data-bdel]').forEach((x) => (x.onclick = async () => {
      if (!(await window.App.confirm({ title: '¿Borrar este bono?', text: 'Deja de aparecer en los clubes.', ok: 'Borrar' }))) return;
      try { await api(`/api/distrito/bonos/${x.dataset.bdel}`, { method: 'DELETE' }); toast('Borrado'); pintarBonos(); } catch (e) { toast(e.message, false); }
    }));
    view.querySelectorAll('[data-basig]').forEach((x) => (x.onclick = async (e) => {
      e.stopPropagation();
      const b = bonos.find((y) => String(y.id) === x.dataset.basig), k = b.clubes.find((y) => y.club_id === x.dataset.bclub);
      const out = await C.form({ title: `${b.nombre} · ${k.club}`, fields: [...(b.reparto === 'manual' ? [{ k: 'asignados', label: 'Asignados', type: 'int' }] : []), { k: 'vendidos', label: 'Vendidos', type: 'int' },
        { k: 'pagado', label: 'Pagado al distrito (fuera de la app)', type: 'money', hint: k.pagado_caja ? `Aparte, el club ya registró ${C.money(k.pagado_caja)} desde su caja.` : 'Lo que el club pague desde su Caja menor se suma solo.' }],
      values: { ...k, pagado: k.pagado_distrito }, okText: 'Guardar' });
      if (!out) return;
      try { await api(`/api/distrito/bonos/${b.id}/clubes/${encodeURIComponent(k.club_id)}`, { method: 'PUT', body: { asignados: k.asignados, ...out } }); toast('Guardado'); pintarBonos(); } catch (er) { toast(er.message, false); }
    }));
  }
  const editarBono = (b) => editarCobro('bono', b);
  // Un club del distrito en su propia vista (no modal): arriba se vuelve a la lista o se cambia de club con el selector.
  async function detalle(id) {
    const clubs = [...t.clubes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    irH(`club=${id}`); window.scrollTo(0, 0);
    acciones.innerHTML = '<button class="btn btn-light" data-volver-clubes><i class="bi bi-arrow-left me-1"></i>Clubes</button>';
    acciones.querySelector('[data-volver-clubes]').onclick = () => { irH(''); pintar(); };
    const barra = `<div class="d-flex align-items-center gap-2 flex-wrap mb-3"><select class="form-select" style="max-width:420px" data-cambiar-club aria-label="Cambiar de club">${clubs.map((k) => `<option value="${esc(k.id)}" ${k.id === id ? 'selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select>
      <div class="btn-group"><button class="btn btn-light" data-club-mov="-1" aria-label="Club anterior"><i class="bi bi-chevron-left"></i></button><button class="btn btn-light" data-club-mov="1" aria-label="Club siguiente"><i class="bi bi-chevron-right"></i></button></div>
      <span class="badge text-bg-light border ms-auto">Solo lectura</span></div>`;
    view.innerHTML = `${barra}<div class="dw-card text-body-secondary">Cargando…</div>`;
    const sel = view.querySelector('[data-cambiar-club]');
    sel.onchange = () => detalle(sel.value);
    view.querySelectorAll('[data-club-mov]').forEach((b) => (b.onclick = () => { const k = clubs.findIndex((x) => x.id === id), n = clubs[(k + Number(b.dataset.clubMov) + clubs.length) % clubs.length]; if (n) detalle(n.id); }));
    let d; try { d = await api(`/api/distrito/clubes/${encodeURIComponent(id)}`); } catch (x) { view.querySelector('.dw-card').textContent = x.message; return; }
    if (!view.querySelector(`[data-cambiar-club] option[value="${CSS.escape(id)}"]:checked`)) return;   // ya cambiaron de club mientras cargaba
    const k = t.clubes.find((x) => x.id === id) || {};
    const junta = d.socios.filter((s) => s.cargo && !/^soci[oa]$/i.test(s.cargo)), otros = d.socios.filter((s) => !junta.includes(s));
    const hoy = C.todayCo(), [col, txt] = semaforo(k.avance || 0);
    view.querySelector('.dw-card').outerHTML = `<div class="dw-card mb-3"><div class="d-flex align-items-center gap-3 flex-wrap">
        <img class="ro-dlogo m-0" src="/api/distrito/clubes/${encodeURIComponent(id)}/logo" alt="Logo de ${esc(d.club.nombre)}" style="height:88px">
        <div class="ms-auto text-end"><div class="small fw-semibold" style="color:${col}">${txt} · ${k.avance ?? 0}%</div>${k.falta?.length ? `<div class="small text-body-secondary">Le falta: ${esc(k.falta.join(' · '))}</div>` : ''}</div></div>
        <div class="ro-pstats mt-3"><span><b>${d.socios.length}</b>socios</span><span><b>${k.activados ?? '—'}</b>activados</span><span><b>${k.asistencia == null ? '—' : `${k.asistencia}%`}</b>asistencia</span></div>
        <div class="d-flex gap-3 flex-wrap small mt-2"><span>Caja menor <b>${C.money(d.saldos.menor)}</b></span><span>Caja mayor <b>${C.money(d.saldos.mayor)}</b></span>${k.cuotas_socios ? `<span>Cuotas al día <b>${k.cuotas_al_dia}/${k.cuotas_socios}</b></span>` : ''}</div></div>
      <div class="row g-3"><div class="col-lg-6">
        <div class="dw-card mb-3"><div class="ro-h mt-0">Junta</div>${junta.length ? junta.map((s) => `<div class="small py-1 border-bottom"><b>${esc(s.nombre)}</b> · <span style="color:var(--dw-p)">${esc(s.cargo)}</span>${s.activado_at ? ' <i class="bi bi-patch-check-fill text-success" title="Activado"></i>' : ''}</div>`).join('') : '<p class="small text-body-secondary mb-0">Sin junta registrada.</p>'}</div>
        <div class="dw-card mb-3"><div class="ro-h mt-0">Socios (${otros.length})</div>${otros.map((s) => `<div class="small py-1 border-bottom">${esc(s.nombre)}${s.estado === 'aspirante' ? ' (aspirante)' : ''}${s.activado_at ? ' <i class="bi bi-patch-check-fill text-success" title="Activado"></i>' : ''}</div>`).join('') || '<p class="small text-body-secondary mb-0">—</p>'}</div>
      </div><div class="col-lg-6">
        <div class="dw-card mb-3"><div class="ro-h mt-0">Cuota distrital</div>${d.obligaciones.length ? d.obligaciones.map((o) => `<div class="small py-1 border-bottom d-flex gap-2"><span class="flex-grow-1">${esc(o.nombre)} · ${C.money(o.pagado)} de ${C.money(o.total)}</span>${C.chip(...EST[o.estado])}</div>`).join('') : '<p class="small text-body-secondary mb-0">Sin cuotas.</p>'}</div>
        <div class="dw-card mb-3"><div class="ro-h mt-0">Proyectos</div>${d.proyectos.length ? d.proyectos.map((p) => `<div class="small py-1 border-bottom"><b>${esc(p.nombre)}</b> · ${esc(p.estado.replace('_', ' '))} · ${C.num(p.beneficiados || 0)} beneficiados${p.financiador ? ` · ${esc(p.financiador)}` : ''}</div>`).join('') : '<p class="small text-body-secondary mb-0">Sin proyectos.</p>'}</div>
        <div class="dw-card mb-3"><div class="ro-h mt-0">Reuniones y eventos</div><div class="small text-body-secondary mb-1">Últimos 60 días y próximos</div>${d.reuniones.length ? d.reuniones.map((r) => `<div class="small py-1 border-bottom ${r.fecha < hoy ? 'text-body-secondary' : ''}">${C.day(r.fecha)} · <b>${esc(r.titulo)}</b> · ${r.tipo === 'evento' ? 'Evento' : 'Reunión'}${r.estado === 'cancelada' ? ' (cancelada)' : ''}</div>`).join('') : '<p class="small text-body-secondary mb-0">Sin reuniones.</p>'}</div>
      </div></div>
      ${M ? '<div class="text-end"><button type="button" class="btn btn-sm btn-outline-danger" data-quitar><i class="bi bi-box-arrow-right me-1"></i>Quitar del distrito</button></div>' : ''}`;
    view.querySelector('[data-quitar]')?.addEventListener('click', async () => {
      if (!(await window.App.confirm({ title: `¿Quitar a ${d.club.nombre} del distrito?`, text: 'Deja de aparecer aquí y no recibe las cuotas ni los bonos del distrito. Sus datos no se borran; el club vuelve a unirse escribiendo el código del distrito en sus Datos del club. Borrar el club del todo se hace desde Diwilo.', ok: 'Quitar' }))) return;
      try { await api(`/api/distrito/clubes/${encodeURIComponent(id)}/quitar`, { method: 'POST' }); toast('Club quitado del distrito'); irH(''); await cargar(); } catch (x) { toast(x.message, false); }
    });
  }

  // Orden del día de las reuniones ordinarias: el distrito lo ajusta y sus clubes lo usan en el acta de cada reunión
  async function pintarOrden() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const d = await api('/api/distrito/orden'); let items = d.items.map((i) => ({ ...i }));
    const dibujar = () => {
      view.innerHTML = `<div class="dw-card mb-3 small"><b>¿Qué es el orden del día?</b> Es la lista de puntos que se tratan, en orden, en cada reunión ordinaria del club. La secretaría la usa para el acta: antes de la reunión se prepara lo que se dirá en cada punto y durante la reunión se marca lo hecho. Cada punto dice <b>quién lo dirige</b> y <b>qué se hace</b>.</div><p class="small text-body-secondary">${d.origen === 'distrito' ? 'Este es el orden del día que usan los clubes del distrito en sus actas.' : 'Los clubes usan el orden del día sugerido. Si lo cambias aquí, todos los clubes del distrito usarán el tuyo.'}</p>
        <div class="dw-card"><ol class="ps-3 mb-2" data-ol>${items.map((i, n) => `<li class="mb-2"><div class="d-flex gap-2 align-items-start"><div class="flex-grow-1"><input class="form-control form-control-sm fw-semibold" data-t="${n}" value="${esc(i.titulo)}" ${M ? '' : 'disabled'}>
            <input class="form-control form-control-sm mt-1" data-q="${n}" value="${esc(i.quien || '')}" placeholder="Quién lo dirige (Presidencia, Secretaría…)" ${M ? '' : 'disabled'}>
            <textarea class="form-control form-control-sm mt-1" rows="2" data-d="${n}" placeholder="Qué se hace en este punto y cómo" ${M ? '' : 'disabled'}>${esc(i.detalle || '')}</textarea></div>
            ${M ? `<div class="btn-group-vertical btn-group-sm"><button class="btn btn-light" data-up="${n}" aria-label="Subir"><i class="bi bi-arrow-up"></i></button><button class="btn btn-light" data-dn="${n}" aria-label="Bajar"><i class="bi bi-arrow-down"></i></button></div><button class="btn btn-sm btn-light" data-rm="${n}" aria-label="Quitar"><i class="bi bi-trash"></i></button>` : ''}</div></li>`).join('')}</ol>
          ${M ? '<div class="d-flex gap-2 flex-wrap"><button class="btn btn-sm btn-outline-primary" data-add><i class="bi bi-plus-lg me-1"></i>Agregar punto</button><button class="btn btn-sm btn-light" data-sug>Volver al sugerido</button><span class="flex-grow-1"></span><button class="btn btn-sm btn-primary" data-save><i class="bi bi-check2 me-1"></i>Guardar orden del día</button></div>' : ''}</div>`;
    };
    const leer = () => { items = items.map((i, n) => ({ titulo: view.querySelector(`[data-t="${n}"]`)?.value || i.titulo, quien: view.querySelector(`[data-q="${n}"]`)?.value || '', detalle: view.querySelector(`[data-d="${n}"]`)?.value || '' })); };
    dibujar();
    view.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || !M) return; leer();
      const n = Number(b.dataset.up ?? b.dataset.dn ?? b.dataset.rm);
      if (b.dataset.up !== undefined && n > 0) [items[n - 1], items[n]] = [items[n], items[n - 1]];
      else if (b.dataset.dn !== undefined && n < items.length - 1) [items[n + 1], items[n]] = [items[n], items[n + 1]];
      else if (b.dataset.rm !== undefined) items.splice(n, 1);
      else if (b.dataset.add !== undefined) items.push({ titulo: 'Nuevo punto', detalle: '' });
      else if (b.dataset.sug !== undefined) items = d.sugerido.map((i) => ({ ...i }));
      else if (b.dataset.save !== undefined) { try { const r = await api('/api/distrito/orden', { method: 'PUT', body: { items } }); items = r.items; d.origen = 'distrito'; toast('Orden del día guardado: ya lo usan los clubes'); } catch (x) { toast(x.message, false); } }
      dibujar();
    };
  }

  /* ---------- Juegos: retos, ranking entre clubes y contenido del distrito ---------- */
  let rkReto = '';
  async function pintarJuegos() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const [rt, rk] = await Promise.all([api('/api/distrito/juegos/retos'), api(`/api/distrito/juegos/ranking${rkReto ? `?reto=${rkReto}` : ''}`)]);
    const J = Object.fromEntries(rt.juegos.map((j) => [j.id, j])), hoy = C.todayCo();
    const estado = (r) => (!r.activo ? ['free', 'Desactivado'] : r.desde > hoy ? ['soon', 'Próximo'] : r.hasta < hoy ? ['free', 'Terminado'] : ['ok', 'Abierto']);
    acciones.innerHTML = M ? '<button class="btn btn-primary" data-rnuevo><i class="bi bi-plus-lg me-1"></i>Nuevo reto</button>' : '';
    acciones.querySelector('[data-rnuevo]')?.addEventListener('click', () => editarReto(null, rt.juegos));
    const CONT = [['trivia', 'Preguntas de Trivia'], ['impostor', 'Palabras del Impostor'], ['probable', 'Frases de ¿Quién es más probable?'], ['bingo', 'Casillas del Bingo rotario']];
    view.innerHTML = `<div class="row g-3">
      <div class="col-lg-7"><div class="dw-card h-100"><div class="d-flex align-items-center gap-2 mb-2"><span class="ro-h m-0 flex-grow-1"><i class="bi bi-trophy me-1"></i>Ranking entre clubes · ${esc(rk.nombre)}</span>
          <select class="form-select form-select-sm" style="max-width:220px" data-rkreto aria-label="Reto"><option value="">Todos los retos del año</option>${rt.rows.map((r) => `<option value="${r.id}" ${String(r.id) === String(rkReto) ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></div>
        ${rk.rows.length ? window.App.table([{ label: '#', html: (x) => ['🥇', '🥈', '🥉'][x.puesto - 1] || x.puesto }, { label: 'Club', main: true, html: (x) => esc(x.club) }, { label: 'Puntos', cls: 'text-end', html: (x) => `<b>${x.puntos}</b>` },
            { label: 'Partidas', cls: 'text-end', html: (x) => x.partidas }, { label: 'Socios', cls: 'text-end', html: (x) => x.socios }, { label: 'Promedio', cls: 'text-end', html: (x) => x.promedio }], rk.rows)
          : window.App.empty('bi-trophy', 'Aún ningún club ha terminado una partida de un reto. Crea un reto y los clubes lo verán en Juegos.')}
        ${rk.jugadores?.length ? `<div class="ro-h">Mejores jugadores del reto</div>${rk.jugadores.map((j) => `<div class="d-flex gap-2 align-items-center py-1 border-bottom small"><b style="width:22px">${['🥇', '🥈', '🥉'][j.puesto - 1] || j.puesto}</b><span class="flex-grow-1">${esc(j.nombre)} <span class="text-body-secondary">· ${esc(j.club)}</span></span><b>${j.puntos} pts</b></div>`).join('')}` : ''}
        <div class="small text-body-secondary mt-2">Suman las partidas terminadas «del reto» en cada club. Promedio = puntos por socio que jugó (para comparar clubes grandes y pequeños).</div></div></div>
      <div class="col-lg-5"><div class="dw-card h-100"><div class="ro-h mt-0">Preguntas y palabras del distrito</div><p class="small text-body-secondary">Lo que añadas aquí llega a todos los clubes del distrito y es lo que se usa en los retos (junto con el banco de la app). Cada presidencia puede apagarlo en su club, pero no en los retos.</p>
        <div class="d-grid gap-2">${CONT.map(([k, l]) => `<button class="btn btn-outline-primary text-start" data-cont="${k}">${J[k]?.emoji || '🎮'} ${l}</button>`).join('')}</div></div></div>
      <div class="col-12"><div class="dw-card"><div class="ro-h mt-0">Retos del distrito</div>
        ${rt.rows.length ? window.App.table([{ label: 'Reto', main: true, html: (r) => `${J[r.juego]?.emoji || ''} <b>${esc(r.nombre)}</b><div class="small text-body-secondary fw-normal">${esc(J[r.juego]?.nombre || r.juego)} · gana ${r.gana === 'promedio' ? 'el mejor promedio por socio' : 'el club con más puntos'}${r.premio ? ` · 🏆 ${esc(r.premio)}` : ''}${r.descripcion ? ` · ${esc(r.descripcion)}` : ''}</div>` },
            { label: 'Fechas', html: (r) => `${C.day(r.desde)} → ${C.day(r.hasta)}` }, { label: 'Estado', html: (r) => C.chip(...estado(r)) }, { label: 'Partidas', cls: 'text-end', html: (r) => r.partidas },
            { label: '', cls: 'text-end text-nowrap', html: (r) => (M ? `<button class="btn btn-sm btn-light" data-reditar="${r.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button> <button class="btn btn-sm btn-light" data-ronoff="${r.id}">${r.activo ? 'Desactivar' : 'Activar'}</button>${r.partidas ? '' : ` <button class="btn btn-sm btn-light" data-rborrar="${r.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button>`}` : '') }], rt.rows)
          : window.App.empty('bi-calendar-event', 'Aún no hay retos. Un reto es un juego en unas fechas: los clubes lo juegan y suman puntos al ranking.')}</div></div></div>`;
    view.onclick = async (e) => {
      const c = e.target.closest('[data-cont]'); if (c) { acciones.innerHTML = ''; view.onclick = null; window.scrollTo({ top: 0 }); return window.RoContenido.montar(view, { base: '/api/distrito/juegos/contenido', juego: c.dataset.cont, titulo: `Distrito ${me.distrito.codigo}`, volver: pintarJuegos }); }
      const ed = e.target.closest('[data-reditar]'); if (ed) return editarReto(rt.rows.find((r) => String(r.id) === ed.dataset.reditar), rt.juegos);
      const on = e.target.closest('[data-ronoff]'); if (on) { const r = rt.rows.find((x) => String(x.id) === on.dataset.ronoff); try { await api(`/api/distrito/juegos/retos/${r.id}`, { method: 'PATCH', body: { activo: !r.activo } }); pintarJuegos(); } catch (x) { toast(x.message, false); } return; }
      const bo = e.target.closest('[data-rborrar]'); if (bo) { if (!(await window.App.confirm({ title: '¿Borrar este reto?', text: 'Se borra para siempre.', ok: 'Borrar' }))) return; try { await api(`/api/distrito/juegos/retos/${bo.dataset.rborrar}`, { method: 'DELETE' }); pintarJuegos(); } catch (x) { toast(x.message, false); } }
    };
    view.querySelector('[data-rkreto]').onchange = (e) => { rkReto = e.target.value; pintarJuegos(); };
  }
  async function editarReto(r, juegos) {
    const out = await C.form({ title: r ? 'Editar reto' : 'Nuevo reto del distrito', fields: [{ k: 'nombre', label: 'Nombre del reto', type: 'text', required: true, full: true, placeholder: 'Trivia distrital de diciembre' },
      { k: 'juego', label: 'Juego', type: 'select', options: juegos.map((j) => [j.id, `${j.emoji} ${j.nombre}`]), required: true }, { k: 'desde', label: 'Desde', type: 'date', required: true }, { k: 'hasta', label: 'Hasta', type: 'date', required: true },
      { k: 'gana', label: 'Gana el club con', type: 'select', options: [['puntos', 'Más puntos en total'], ['promedio', 'Mejor promedio por socio (justo con clubes pequeños)']] },
      { k: 'premio', label: 'Premio', type: 'text', placeholder: 'p. ej. Reconocimiento en la conferencia distrital' },
      { k: 'descripcion', label: 'Indicaciones para los clubes', type: 'long' }], values: r || { juego: 'trivia', desde: C.todayCo(), gana: 'puntos' }, okText: r ? 'Guardar' : 'Crear reto' });
    if (!out) return;
    try { await api(r ? `/api/distrito/juegos/retos/${r.id}` : '/api/distrito/juegos/retos', { method: r ? 'PATCH' : 'POST', body: out }); toast(r ? 'Reto guardado' : 'Reto creado: ya lo ven los clubes en Juegos'); pintarJuegos(); } catch (x) { toast(x.message, false); }
  }

  /* ---------- Cargos de la junta: el distrito los define y cada presidencia los asigna a sus socios ---------- */
  async function pintarCargos() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const d = await api('/api/distrito/cargos');
    let items = d.items.map((x) => ({ c: x, d: d.descripciones?.[x] || '' }));
    const dibujar = () => {
      view.innerHTML = `<p class="small text-body-secondary">${d.origen === 'distrito' ? 'Estos son los cargos de junta que usan los clubes del distrito.' : 'Los clubes usan la lista sugerida. Cámbiala y guarda para que usen la del distrito.'} La presidencia de cada club solo asigna cargos de esta lista. Debajo de cada cargo va <b>qué hace</b>: lo ven los clubes al elegir su junta.</p>
        <div class="d-grid gap-2">${items.map((x, n) => `<div class="dw-card p-3"><div class="d-flex align-items-center gap-2"><span class="ro-oi-n">${n + 1}</span>
          ${M ? `<input class="form-control fw-semibold" value="${esc(x.c)}" data-c="${n}" aria-label="Cargo">` : `<b class="flex-grow-1">${esc(x.c)}</b>`}
          ${M ? `<div class="btn-group btn-group-sm"><button class="btn btn-light" data-up="${n}" aria-label="Subir"><i class="bi bi-arrow-up"></i></button><button class="btn btn-light" data-down="${n}" aria-label="Bajar"><i class="bi bi-arrow-down"></i></button><button class="btn btn-light" data-x="${n}" aria-label="Quitar"><i class="bi bi-x-lg"></i></button></div>` : ''}</div>
          ${M ? `<textarea class="form-control form-control-sm mt-2" rows="2" data-dc="${n}" placeholder="Qué hace este cargo: sus funciones y responsabilidades en el club">${esc(x.d)}</textarea>` : `<p class="small text-body-secondary mb-0 mt-1">${esc(x.d || 'Sin descripción.')}</p>`}</div>`).join('')}</div>
        ${M ? `<div class="d-flex flex-wrap gap-2 mt-3"><button class="btn btn-light" data-add><i class="bi bi-plus-lg me-1"></i>Agregar cargo</button><button class="btn btn-light" data-sug>Usar la sugerida</button><button class="btn btn-primary ms-auto" data-save>Guardar</button></div>` : ''}`;
    };
    dibujar();
    view.oninput = (e) => { const i = e.target.dataset?.c, k = e.target.dataset?.dc; if (i !== undefined) items[+i].c = e.target.value; if (k !== undefined) items[+k].d = e.target.value; };
    view.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.up) { const n = +b.dataset.up; if (n > 0) [items[n - 1], items[n]] = [items[n], items[n - 1]]; }
      else if (b.dataset.down) { const n = +b.dataset.down; if (n < items.length - 1) [items[n + 1], items[n]] = [items[n], items[n + 1]]; }
      else if (b.dataset.x) items.splice(+b.dataset.x, 1);
      else if (b.dataset.add !== undefined) items.push({ c: '', d: '' });
      else if (b.dataset.sug !== undefined) items = d.sugerido.map((x) => ({ c: x, d: d.desc_sugeridas?.[x] || '' }));
      else if (b.dataset.save !== undefined) {
        const l = items.map((x) => ({ c: x.c.trim(), d: x.d.trim() })).filter((x) => x.c);
        try { const r = await api('/api/distrito/cargos', { method: 'PUT', body: { items: l.map((x) => x.c), descripciones: Object.fromEntries(l.map((x) => [x.c, x.d])) } }); items = r.items.map((x) => ({ c: x, d: r.descripciones?.[x] || '' })); d.origen = r.origen; toast('Cargos guardados: ya los ven los clubes'); } catch (x) { toast(x.message, false); }
      } else return;
      dibujar();
    };
  }

  /* ---------- Metas del año rotario (avance con lo que registran los clubes) ---------- */
  const IND = [['clubes', 'Clubes', 'bi-diagram-3', C.num], ['socios', 'Socios activos', 'bi-people-fill', C.num], ['activados', 'Socios activados', 'bi-patch-check', C.num],
    ['proyectos', 'Proyectos en curso', 'bi-globe-americas', C.num], ['beneficiados', 'Beneficiados', 'bi-heart', C.num], ['horas', 'Horas de servicio', 'bi-clock', C.num],
    ['asistencia', 'Asistencia promedio (%)', 'bi-person-check', (v) => `${v}%`], ['distrital', 'Cuota distrital recaudada', 'bi-bank', C.money]];
  const actual = (k) => ({ clubes: t.totales.clubes, socios: t.totales.socios, activados: t.totales.activados, proyectos: t.totales.proyectos, beneficiados: t.totales.beneficiados,
    horas: t.totales.horas, asistencia: t.totales.asistencia || 0, distrital: t.totales.distrital_pagado })[k];
  let metas = {};
  async function pintarMetas() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    metas = (await api(`/api/distrito/metas?anio=${t.anio}`)).metas;
    const con = IND.filter(([k]) => metas[k]);
    view.innerHTML = `<div class="dw-card mb-3 d-flex align-items-center gap-2 flex-wrap"><b>Metas ${esc(t.nombre_anio)}</b><span class="small text-body-secondary">el avance sale solo de lo que registran los clubes</span>${selAnio()}</div>
      ${con.length ? `<div class="ro-dclubs">${con.map(([k, l, ic, f]) => { const v = actual(k), m = metas[k], p = Math.min(100, Math.round((v / m) * 100)), [col] = semaforo(p);
        return `<div class="ro-dclub"><div class="d-flex align-items-center gap-2"><i class="bi ${ic} fs-4" style="color:var(--dw-p)"></i><b class="flex-grow-1">${esc(l)}</b><b style="color:${col}">${p}%</b></div>
          <div class="mt-2"><span class="fs-4 fw-semibold">${f(v)}</span> <span class="text-body-secondary">de ${f(m)}</span></div>${C.meter(v, m)}</div>`; }).join('')}</div>`
        : window.App.empty('bi-bullseye', `Aún no hay metas para ${esc(t.nombre_anio)}.${M ? ' Usa «Editar metas».' : ''}`)}`;
  }
  async function editarMetas() {
    const out = await C.form({ title: `Metas del distrito ${t.nombre_anio}`, fields: IND.map(([k, l]) => ({ k, label: l, type: k === 'distrital' ? 'money' : 'int' })), values: metas, okText: 'Guardar' });
    if (!out) return;
    try { await api('/api/distrito/metas', { method: 'PUT', body: { anio: t.anio, metas: out } }); toast('Metas guardadas'); pintarMetas(); } catch (x) { toast(x.message, false); }
  }

  /* ---------- Bonos por club: el distrito asigna, registra lo vendido y lo pagado ---------- */
  let bonos = [];


  /* ---------- Formatos: el distrito los arma, los clubes los llenan y aquí se revisan ---------- */
  const F = window.ROFmt, irH = (h) => history.replaceState(null, '', h ? `#${h}` : location.pathname);
  let fmt = null;
  async function pintarFormatos() {
    irH('formatos');
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    try { fmt = await api('/api/distrito/formatos'); } catch (x) { view.innerHTML = `<div class="dw-card">${esc(x.message)}</div>`; return; }
    F.css();
    const filtros = [['enviado', 'Por revisar'], ['aprobado', 'Aprobados'], ['devuelto', 'Devueltos'], ['rechazado', 'No aprobados'], ['', 'Todos']];
    view.innerHTML = `<p class="small text-body-secondary">El formato es del distrito y lo usan todos sus clubes en <b>Impacto → Al distrito</b>. Lo que presentan, en borrador o enviado, lo revisas en la pestaña <b>Proyectos</b>.</p>
      <div class="d-flex align-items-center gap-2 flex-wrap"><div class="ro-h flex-grow-1">Formatos del distrito</div>${M ? '<button class="btn btn-sm btn-outline-primary" data-diseno><i class="bi bi-palette me-1"></i>Diseño del documento</button>' : ''}</div>
      ${fmt.rows.length ? `<div class="row g-2">${fmt.rows.map((f) => `<div class="col-md-6 col-xl-4"><button type="button" class="fmt-card w-100 h-100 text-start text-reset" data-formato="${f.id}"><i class="bi bi-file-earmark-text"></i>
          <span class="flex-grow-1 min-w-0"><b class="d-block">${esc(f.nombre)}</b><span class="small text-body-secondary">${f.secciones.filter((s) => s.tipo !== 'seccion' && s.tipo !== 'nota').length} preguntas · ${f.recibidos} recibidos${f.por_revisar ? ` · <b class="text-warning-emphasis">${f.por_revisar} por revisar</b>` : ''}</span>
          <span class="d-block mt-1">${f.activo ? C.chip('ok', 'Disponible') : C.chip('free', 'Oculto para los clubes')} <span class="btn btn-sm btn-light py-0 ms-1" role="button" data-vp="${f.id}"><i class="bi bi-eye me-1"></i>Vista previa</span>${f.fecha_limite ? ` <span class="small text-body-secondary">hasta ${esc(F.fechaLarga(f.fecha_limite))}</span>` : ''}</span></span></button></div>`).join('')}</div>`
        : `<div class="dw-card">${window.App.empty('bi-file-earmark-text', 'Crea el formato con el que los clubes presentan sus proyectos. Puedes partir de la plantilla sugerida.')}</div>`}`;
    view.onclick = (e) => {
      const vp = e.target.closest('[data-vp]'); if (vp) { e.stopPropagation(); return F.vistaPrevia(fmt.rows.find((x) => x.id === Number(vp.dataset.vp))); }
            const f = e.target.closest('[data-formato]'); if (f) return M ? editarFormato(fmt.rows.find((x) => x.id === Number(f.dataset.formato))) : null;
      const v = e.target.closest('[data-envio]'); if (v) return verEnvio(Number(v.dataset.envio), 'formatos');
      if (e.target.closest('[data-diseno]')) return editarDiseno();
    };
  }
  // Diseño de los documentos del distrito: colores, encabezado, pie, firmas y numeración. Lo ven todos los clubes en la hoja y al imprimir.
  async function editarDiseno() {
    const { diseno: z } = await api('/api/distrito/formato-diseno');
    const out = await C.form({ title: 'Diseño del documento', fields: [
      { k: 'color', label: 'Color principal (encabezado y secciones)', type: 'text', placeholder: '#17458f' },
      { k: 'acento', label: 'Color de acento (línea)', type: 'text', placeholder: '#f7a81b' },
      { k: 'subtitulo', label: 'Texto bajo el nombre del distrito', type: 'text', placeholder: 'Formato oficial' },
      { k: 'lema', label: 'Lema o línea extra del encabezado', type: 'text', placeholder: 'Año rotario 2026-2027 · …' },
      { k: 'pie', label: 'Pie de página', type: 'text', full: true, placeholder: 'Distrito 4271 · correo · teléfono' },
      { k: 'firmas', label: 'Firmas al final (una por línea, máx. 4)', type: 'long' },
      { k: 'numerar', label: 'Páginas', type: 'bool', check: 'Numerar las páginas al imprimir (Página 1 de 3)' },
      { k: 'mostrar_fecha', label: 'Fecha', type: 'bool', check: 'Mostrar la fecha en los datos del documento' }],
      values: { ...z, firmas: (z.firmas || []).join('\n') }, okText: 'Guardar diseño' });
    if (!out) return;
    try { await api('/api/distrito/formato-diseno', { method: 'PUT', body: out }); F.olvidar?.(); toast('Diseño guardado: así verán los clubes sus documentos'); } catch (x) { toast(x.message, false); }
  }
  /* ---------- Equipo distrital del año rotario y sus certificados (le llegan a cada persona en «Lo tuyo») ---------- */
  let eqAnio = null, personas = null;
  async function pintarEquipo() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const d = await api(`/api/distrito/equipo${eqAnio ? `?anio=${eqAnio}` : ''}`); eqAnio = d.anio;
    acciones.innerHTML = M ? `<button class="btn btn-primary" data-eqnuevo><i class="bi bi-person-plus me-1"></i>Agregar al equipo</button>
      <button class="btn btn-outline-primary" data-eqrec><i class="bi bi-award me-1"></i>Reconocimiento</button>${d.rows.some((m) => !m.certificado) ? '<button class="btn btn-outline-primary" data-eqtodos><i class="bi bi-patch-check me-1"></i>Certificados a todo el equipo</button>' : ''}` : '';
    const ic = (c) => (/representante|rdr|gobern/i.test(c) ? 'bi-star-fill' : /secretar/i.test(c) ? 'bi-journal-text' : /tesor/i.test(c) ? 'bi-cash-coin' : /coordin|comit/i.test(c) ? 'bi-diagram-3' : 'bi-person-badge');
    view.innerHTML = `<div class="dw-card mb-3 d-flex align-items-center gap-2 flex-wrap"><b>Equipo distrital ${esc(d.nombre_anio)}</b><span class="small text-body-secondary">${d.rows.length} ${d.rows.length === 1 ? 'persona' : 'personas'} · sus certificados les salen en «Lo tuyo» (por su correo)</span>
        <div class="btn-group btn-group-sm ms-auto"><button class="btn btn-light" data-eqa="-1" aria-label="Año anterior"><i class="bi bi-chevron-left"></i></button><span class="btn btn-light disabled text-body fw-semibold">${esc(d.nombre_anio)}</span><button class="btn btn-light" data-eqa="1" aria-label="Año siguiente"><i class="bi bi-chevron-right"></i></button></div></div>
      ${d.rows.length ? `<div class="ro-junta mb-4">${d.rows.map((m) => `<div class="ro-jcard"><span class="ro-av" style="width:58px;height:58px;font-size:20px">${esc(RO.initials(m.nombre))}</span>
          <span class="cargo"><i class="bi ${ic(m.cargo)} me-1"></i>${esc(m.cargo)}</span><b>${esc(m.nombre)}</b><span class="small text-body-secondary">${esc(m.club || 'Sin club')}${m.correo ? `<br>${esc(m.correo)}` : ''}</span>
          <div class="d-flex flex-wrap gap-1 justify-content-center mt-1">${m.certificado ? `<a class="btn btn-sm btn-light" href="/api/distrito/certificados/${m.certificado}" target="_blank" rel="noopener"><i class="bi bi-patch-check-fill text-success me-1"></i>Certificado</a>` : M ? `<button class="btn btn-sm btn-outline-primary" data-eqcert="${m.id}"><i class="bi bi-patch-check me-1"></i>Expedir certificado</button>` : ''}
            ${M ? `<button class="btn btn-sm btn-light" data-eqed="${m.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-light" data-eqdel="${m.id}" aria-label="Quitar"><i class="bi bi-trash"></i></button>` : ''}</div></div>`).join('')}</div>`
        : `<div class="dw-card mb-4">${window.App.empty('bi-people', `Arma el equipo distrital ${esc(d.nombre_anio)}: representación, secretaría, tesorería y coordinaciones. Elige a cada persona entre los socios de tus clubes.`)}</div>`}
      <div class="ro-h">Certificados del distrito · ${esc(d.nombre_anio)}</div>
      ${d.certificados.length ? `<div class="dw-card p-0">${d.certificados.map((k) => `<div class="d-flex gap-3 align-items-center p-3 border-bottom"><i class="bi ${k.tipo === 'servicio' ? 'bi-patch-check-fill' : 'bi-award-fill'} fs-4" style="color:${k.tipo === 'servicio' ? '#17458f' : '#D41367'}"></i>
          <div class="flex-grow-1 min-w-0"><b>${esc(k.nombre)}</b><div class="small text-body-secondary">${k.tipo === 'servicio' ? `Servicio · ${esc(k.cargo || '')}` : `Reconocimiento · ${esc(k.titulo || '')}`}${k.club ? ` · ${esc(k.club)}` : ''} · ${C.day(k.fecha)}${k.correo ? '' : ' · <span class="text-warning-emphasis">sin correo: no le saldrá en «Lo tuyo»</span>'}</div></div>
          <a class="btn btn-sm btn-light" href="/api/distrito/certificados/${k.id}" target="_blank" rel="noopener"><i class="bi bi-printer me-1"></i>Ver / PDF</a>${M ? `<button class="btn btn-sm btn-light" data-kdel="${k.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button>` : ''}</div>`).join('')}</div>`
        : '<div class="dw-card small text-body-secondary">Aún no hay certificados este año.</div>'}`;
    // Buscador de socios de TODOS los clubes del distrito: por club y por nombre, cédula o ID de My Rotary. Resuelve el socio, 'otro' o null.
    const buscarSocio = async (titulo) => {
      personas ||= (await api('/api/distrito/personas')).rows;
      const clubs = [...new Map(personas.map((p) => [p.club_id, p.club])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
      return new Promise((resolve) => {
        let hecho = false;
        const { el, m } = modal(`<div class="modal-header border-0 pb-0"><h2 class="modal-title h5">${esc(titulo)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
          <div class="modal-body"><p class="small text-body-secondary">Las personas del equipo distrital son socios de los clubes del distrito. Elige el club o busca en todos por <b>nombre</b>, <b>cédula</b> o <b>ID de My Rotary</b>.</p>
            <div class="d-flex gap-2 flex-wrap mb-2"><select class="form-select" style="max-width:260px" data-bclub><option value="">Todos los clubes (${personas.length} socios)</option>${clubs.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('')}</select>
              <input class="form-control flex-grow-1" style="min-width:200px" data-bq placeholder="Nombre, cédula o ID de My Rotary" autocomplete="off"></div>
            <div class="ro-bsoc" data-blist></div>
            <button type="button" class="btn btn-link px-0 mt-2" data-botro><i class="bi bi-pencil me-1"></i>No es socio de un club del distrito: escribir a mano</button></div>`, { size: 'modal-lg' });
        const sin = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const pintarL = () => {
          const club = el.querySelector('[data-bclub]').value, q = sin(el.querySelector('[data-bq]').value.trim());
          const r = personas.filter((p) => (!club || p.club_id === club) && (!q || [p.nombre, p.documento, p.myrotary_id, p.correo].some((v) => sin(v).includes(q)))).slice(0, 80);
          el.querySelector('[data-blist]').innerHTML = r.map((p) => `<button type="button" class="ro-bsoc__i" data-bp="${p.id}"><span class="ro-av" style="width:36px;height:36px;font-size:13px">${esc(RO.initials(p.nombre))}</span>
            <span class="flex-grow-1 min-w-0"><b class="d-block text-truncate">${esc(p.nombre)}</b><span class="small text-body-secondary">${[p.club, p.cargo, p.documento ? `CC ${p.documento}` : '', p.myrotary_id ? `My Rotary ${p.myrotary_id}` : ''].filter(Boolean).map(esc).join(' · ')}</span></span>${p.activado ? '<i class="bi bi-patch-check-fill text-success" title="Activado en el club"></i>' : ''}</button>`).join('')
            || '<div class="small text-body-secondary p-2">No hay socios con esa búsqueda.</div>';
        };
        el.querySelector('[data-bclub]').onchange = pintarL; el.querySelector('[data-bq]').oninput = pintarL; pintarL();
        setTimeout(() => el.querySelector('[data-bq]').focus(), 300);
        const fin = (v) => { hecho = true; resolve(v); m.hide(); };
        el.querySelector('[data-blist]').onclick = (e) => { const b = e.target.closest('[data-bp]'); if (b) fin(personas.find((p) => String(p.id) === b.dataset.bp)); };
        el.querySelector('[data-botro]').onclick = () => fin('otro');
        el.addEventListener('hidden.bs.modal', () => { if (!hecho) resolve(null); }, { once: true });
      });
    };
    const editarMiembro = async (m) => {
      const cargos = d.cargos.includes(m?.cargo) || !m ? d.cargos : [m.cargo, ...d.cargos];
      let p = m ? (m.socio_id ? { id: m.socio_id, nombre: m.nombre, club: m.club, correo: m.correo } : 'otro') : await buscarSocio(`¿Quién entra al equipo ${d.nombre_anio}?`);
      if (!p) return;
      for (;;) {
        const otro = p === 'otro';
        const out = await C.form({ title: m ? 'Editar en el equipo' : `Agregar al equipo ${d.nombre_anio}`, fields: [
          ...(otro ? [{ k: 'nombre', label: 'Nombre completo', type: 'text', required: true }, { k: 'club', label: 'Club', type: 'text' }] : [{ k: 'persona', label: 'Socio', type: 'text', hint: 'para cambiarlo marca «Cambiar de persona»' }]),
          { k: 'cargo', label: 'Cargo distrital', type: 'select', options: [...cargos.map((x) => [x, x]), ['__otro', 'Otro cargo…']] },
          { k: 'cargo_otro', label: 'Otro cargo (si no está en la lista)', type: 'text' },
          { k: 'correo', label: 'Correo (con él le llegan sus certificados)', type: 'email' },
          { k: 'cambiar', label: 'Persona', type: 'bool', check: 'Cambiar de persona (buscar otro socio)' }],
          values: { persona: otro ? '' : `${p.nombre} · ${p.club}`, nombre: otro && m ? m.nombre : '', club: otro && m ? m.club : '', cargo: m?.cargo || d.cargos[0], correo: m?.correo || (otro ? '' : p.correo || '') }, okText: 'Guardar' });
        if (!out) return;
        if (out.cambiar) { const n = await buscarSocio('Cambiar de persona'); if (n) p = n; continue; }
        const body = { anio: d.anio, cargo: out.cargo === '__otro' ? out.cargo_otro : out.cargo, ...(otro ? { nombre: out.nombre, club: out.club, correo: out.correo } : { socio_id: Number(p.id), correo: out.correo }) };
        try { await api(m ? `/api/distrito/equipo/${m.id}` : '/api/distrito/equipo', { method: m ? 'PATCH' : 'POST', body }); toast('Equipo actualizado'); pintarEquipo(); } catch (x) { toast(x.message, false); }
        return;
      }
    };
    const optsPersonas = async () => { personas ||= (await api('/api/distrito/personas')).rows; return [['', 'Otra persona (escribir abajo)'], ...personas.map((p) => [p.id, `${p.nombre} · ${p.club}${p.documento ? ` · CC ${p.documento}` : ''}`])]; };
    const reconocer = async () => {
      const out = await C.form({ title: 'Reconocimiento del distrito', fields: [{ k: 'titulo', label: 'Motivo', type: 'text', required: true, full: true, placeholder: 'Mejor proyecto de servicio del año' },
        { k: 'socio_id', label: 'A quién (socio de un club del distrito)', type: 'select', options: await optsPersonas(), full: true }, { k: 'nombre', label: 'Nombre (si no es socio)', type: 'text' }, { k: 'club', label: 'Club', type: 'text' },
        { k: 'correo', label: 'Correo', type: 'email' }, { k: 'fecha', label: 'Fecha', type: 'date', required: true }, { k: 'texto', label: 'Texto del certificado', type: 'long', full: true }], values: { fecha: C.todayCo() }, okText: 'Expedir' });
      if (!out) return;
      try { const r = await api('/api/distrito/certificados', { method: 'POST', body: { ...out, tipo: 'reconocimiento', socio_id: out.socio_id ? Number(out.socio_id) : undefined } }); toast('Reconocimiento expedido'); window.open(`/api/distrito/certificados/${r.id}`, '_blank', 'noopener'); pintarEquipo(); } catch (x) { toast(x.message, false); }
    };
    acciones.onclick = async (e) => {
      if (e.target.closest('[data-eqnuevo]')) return editarMiembro(null);
      if (e.target.closest('[data-eqrec]')) return reconocer();
      if (e.target.closest('[data-eqtodos]')) { try { const r = await api('/api/distrito/certificados/equipo', { method: 'POST', body: { anio: d.anio } }); toast(`${r.creados} certificados expedidos`); pintarEquipo(); } catch (x) { toast(x.message, false); } }
    };
    view.onclick = async (e) => {
      const a = e.target.closest('[data-eqa]'); if (a) { eqAnio = d.anio + Number(a.dataset.eqa); return pintarEquipo(); }
      const ed = e.target.closest('[data-eqed]'); if (ed) return editarMiembro(d.rows.find((m) => String(m.id) === ed.dataset.eqed));
      const de = e.target.closest('[data-eqdel]'); if (de) { if (!(await window.App.confirm({ title: '¿Quitar del equipo?', text: 'Los certificados ya expedidos se conservan.', ok: 'Quitar' }))) return; try { await api(`/api/distrito/equipo/${de.dataset.eqdel}`, { method: 'DELETE' }); pintarEquipo(); } catch (x) { toast(x.message, false); } return; }
      const ce = e.target.closest('[data-eqcert]'); if (ce) { try { const r = await api('/api/distrito/certificados', { method: 'POST', body: { miembro_id: Number(ce.dataset.eqcert), tipo: 'servicio' } }); toast('Certificado expedido'); window.open(`/api/distrito/certificados/${r.id}`, '_blank', 'noopener'); pintarEquipo(); } catch (x) { toast(x.message, false); } return; }
      const kd = e.target.closest('[data-kdel]'); if (kd) { if (!(await window.App.confirm({ title: '¿Borrar este certificado?', text: 'Deja de salirle a la persona en «Lo tuyo».', ok: 'Borrar' }))) return; try { await api(`/api/distrito/certificados/${kd.dataset.kdel}`, { method: 'DELETE' }); pintarEquipo(); } catch (x) { toast(x.message, false); } }
    };
  }

  /* ---------- Impacto: todos los proyectos que presentan los clubes, por estado y por clasificación ---------- */
  const IMP_EST = [['', 'Todos'], ['borrador', 'Borradores'], ['enviado', 'En revisión'], ['devuelto', 'Devueltos'], ['rechazado', 'No aprobados'], ['aprobado', 'Aprobados']];
  const imp = { estado: '', club: '', sel: {}, q: '' };
  async function pintarImpacto() {
    irH(SOLO_IMPACTO ? '' : 'impacto');
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    let d;
    try { d = await api('/api/distrito/impacto'); } catch (x) { view.innerHTML = `<div class="dw-card">${esc(x.message)}</div>`; return; }
    F.css();
    const clubes = [...new Set(d.rows.map((x) => x.club))].sort();
    const pasa = (x, sinEstado) => (sinEstado || !imp.estado || x.estado === imp.estado) && (!imp.club || x.club === imp.club)
      && Object.entries(imp.sel).every(([k, v]) => !v || x.clases[k] === v) && (!imp.q || `${x.titulo} ${x.club}`.toLowerCase().includes(imp.q));
    const pintarLista = () => {
      const base = d.rows.filter((x) => pasa(x, true)), lista = base.filter((x) => pasa(x));
      view.querySelector('[data-iest]').innerHTML = IMP_EST.map(([k, l]) => `<button type="button" class="btn btn-sm rounded-pill ${k === imp.estado ? 'btn-primary' : 'btn-light'}" data-iestado="${k}">${l} <span class="opacity-75">${k ? base.filter((x) => x.estado === k).length : base.length}</span></button>`).join('');
      view.querySelector('[data-ilista]').innerHTML = lista.length ? `<div class="dw-card p-0">${lista.map((x) => `<button type="button" class="d-flex gap-3 align-items-center w-100 text-start border-0 border-bottom bg-transparent p-3 text-reset" data-ienvio="${x.id}">
          <i class="bi ${x.estado === 'borrador' ? 'bi-pencil-square text-body-secondary' : 'bi-file-earmark-richtext text-primary'} fs-4"></i><span class="flex-grow-1 min-w-0"><b class="d-block text-truncate">${esc(x.titulo)}</b>
          <span class="small text-body-secondary">${esc(x.club)} · ${esc(x.formato_nombre || '')} · ${x.estado === 'borrador' ? `lleva ${x.avance}% · editado el ${esc(F.fechaLarga(new Date(x.updated_at).toISOString()))}` : x.enviado_at ? `enviado el ${esc(F.fechaLarga(new Date(x.enviado_at).toISOString()))}` : ''}</span>
          ${Object.keys(x.clases).length ? `<span class="d-flex flex-wrap gap-1 mt-1">${Object.entries(x.clases).map(([k, v]) => `<span class="badge rounded-pill text-bg-light border fw-normal" title="${esc(k)}">${esc(v)}</span>`).join('')}</span>` : ''}
          ${x.estado === 'borrador' ? `<span class="d-block mt-1" style="max-width:260px">${C.meter(x.avance, 100)}</span>` : ''}</span>${F.chip(x.estado)}${x.proyecto_id ? '<i class="bi bi-globe-americas text-success" title="Ya es proyecto del club"></i>' : ''}</button>`).join('')}</div>`
        : `<div class="dw-card small text-body-secondary">${d.rows.length ? 'Ningún proyecto con estos filtros.' : 'Los clubes aún no han empezado a presentar proyectos. Cuando un club abra el formato en Impacto → Al distrito, aparece aquí como borrador.'}</div>`;
    };
    view.innerHTML = `
      <div class="dw-card mb-3"><div class="d-flex flex-wrap gap-1 mb-2" data-iest></div>
        <div class="row g-2"><div class="col-md-4 col-xl-3"><input class="form-control form-control-sm" type="search" placeholder="Buscar proyecto o club" data-iq value="${esc(imp.q)}" aria-label="Buscar"></div>
          <div class="col-md-4 col-xl-3"><select class="form-select form-select-sm" data-iclub aria-label="Club"><option value="">Todos los clubes</option>${clubes.map((k) => `<option ${k === imp.club ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
          ${d.selectores.map((s) => `<div class="col-md-4 col-xl-3"><select class="form-select form-select-sm" data-isel="${esc(s.titulo)}" aria-label="${esc(s.titulo)}"><option value="">${esc(s.titulo)}: todas</option>${s.opciones.map((o) => `<option ${imp.sel[s.titulo] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`).join('')}</div></div>
      <div class="mb-4" data-ilista></div>
      <div class="small text-body-secondary mt-3"><i class="bi bi-info-circle me-1"></i>Los selectores salen de las preguntas «Elegir una opción» marcadas como <b>Clasifica</b> en Formatos.</div>`;
    pintarLista();
    view.onclick = (ev) => {
      const b = ev.target.closest('[data-iestado]'); if (b) { imp.estado = b.dataset.iestado; return pintarLista(); }
      const v = ev.target.closest('[data-ienvio]'); if (v) return verEnvio(Number(v.dataset.ienvio), 'impacto');
    };
    view.onchange = (ev) => { if (ev.target.matches('[data-iclub]')) imp.club = ev.target.value; else if (ev.target.dataset.isel) imp.sel[ev.target.dataset.isel] = ev.target.value; else return; pintarLista(); };
    view.oninput = (ev) => { if (!ev.target.matches('[data-iq]')) return; imp.q = ev.target.value.trim().toLowerCase(); pintarLista(); };
  }
  async function editarFormato(f) {
    if (!fmt) fmt = await api('/api/distrito/formatos');
    acciones.innerHTML = ''; view.onclick = null;
    irH(f ? `formato=${f.id}` : 'formato=nuevo');
    const salir = () => { view._fmtOff?.(); view.onclick = null; view.oninput = null; view.onchange = null; tab = 'formatos'; pintar(); };
    await F.constructor(view, f, { plantilla: fmt.plantilla,
      guardar: async (body) => { await api(f ? `/api/distrito/formatos/${f.id}` : '/api/distrito/formatos', { method: f ? 'PATCH' : 'POST', body }); toast('Formato guardado'); salir(); },
      borrar: f ? async () => { await api(`/api/distrito/formatos/${f.id}`, { method: 'DELETE' }); toast('Formato borrado'); salir(); } : null,
      volver: salir });
  }
  let origen = SOLO_IMPACTO ? 'impacto' : 'formatos';   // a qué pestaña vuelve la solicitud abierta
  async function verEnvio(id, de) {
    if (de) origen = de;
    view.onclick = null; view.oninput = null; view.onchange = null;
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    let x, e;
    try { [x, e] = await Promise.all([api(`/api/distrito/envios/${id}`), F.encabezado()]); } catch (err) { view.innerHTML = `<div class="dw-card">${esc(err.message)}</div>`; return; }
    irH(`envio=${id}`);
    acciones.innerHTML = `<button class="btn btn-light" data-volver><i class="bi bi-arrow-left me-1"></i>${origen === 'impacto' ? 'Impacto' : 'Formatos'}</button>`+'<button class="btn btn-light" data-imprimir title="Imprimir o guardar en PDF"><i class="bi bi-printer"></i></button>';
    acciones.onclick = (ev) => { if (ev.target.closest('[data-volver]')) { acciones.onclick = null; tab = origen; return pintar(); } if (ev.target.closest('[data-imprimir]')) F.imprimir(); };
    const revisar = M && (x.estado === 'enviado' || (x.estado === 'aprobado' && !x.proyecto_id));
    view.innerHTML = `<div class="row g-3"><div class="col-xl-8"><div class="fmt-fondo">${F.hoja(e, x, 'ver')}</div></div>
      <div class="col-xl-4"><div class="dw-card" style="position:sticky;top:76px"><div class="d-flex align-items-center gap-2 mb-2"><b>Revisión del distrito</b><span class="ms-auto">${F.chip(x.estado)}</span></div>
        <div class="small text-body-secondary mb-2">${esc(x.club)}${x.enviado_at ? ` · enviado el ${esc(F.fechaLarga(new Date(x.enviado_at).toISOString()))}` : ''}</div>
        ${x.comentario ? `<div class="small p-2 rounded mb-2" style="background:rgba(var(--dw-p-rgb),.07);white-space:pre-wrap"><i class="bi bi-chat-left-quote me-1"></i>${esc(x.comentario)}</div>` : ''}
        ${revisar ? `<label class="form-label small fw-semibold mb-1" for="rv_c">Comentario para el club</label><textarea class="form-control mb-2" id="rv_c" rows="4" placeholder="Obligatorio si lo devuelves o no lo apruebas">${x.estado === 'aprobado' ? esc(x.comentario || '') : ''}</textarea>
          <div class="d-grid gap-2">${x.estado === 'enviado' ? '<button class="btn btn-success" data-rv="aprobado"><i class="bi bi-patch-check me-1"></i>Aprobar</button>' : ''}<button class="btn btn-outline-warning" data-rv="devuelto"><i class="bi bi-arrow-return-left me-1"></i>Devolver para corregir</button><button class="btn btn-outline-danger" data-rv="rechazado"><i class="bi bi-x-circle me-1"></i>No aprobar</button></div>
          ${x.estado === 'aprobado' ? '<div class="small text-body-secondary mt-2">Ya está aprobado; mientras el club no cree el proyecto aún puedes devolverlo.</div>' : ''}` : x.proyecto_id ? '<div class="small text-success"><i class="bi bi-globe-americas me-1"></i>El club ya lo convirtió en proyecto.</div>' : x.estado === 'borrador' ? '<div class="small text-body-secondary"><i class="bi bi-pencil me-1"></i>Borrador: el club aún lo está llenando. Lo podrás revisar cuando lo envíe.</div>' : ''}</div></div></div>`;
    view.onclick = async (ev) => {
      const b = ev.target.closest('[data-rv]'); if (!b) return;
      const comentario = view.querySelector('#rv_c').value.trim();
      if (b.dataset.rv !== 'aprobado' && !comentario) { toast('Escribe al club qué debe corregir o por qué no se aprueba', false); view.querySelector('#rv_c').focus(); return; }
      b.disabled = true;
      try { await api(`/api/distrito/envios/${id}/revisar`, { method: 'POST', body: { estado: b.dataset.rv, comentario } }); toast({ aprobado: 'Aprobado', devuelto: 'Devuelto al club', rechazado: 'Marcado como no aprobado' }[b.dataset.rv]); verEnvio(id); }
      catch (err) { toast(err.message, false); b.disabled = false; }
    };
  }




  /* ---------- Feria de proyectos: los proyectos aprobados en grande, para presentarlos como diapositivas o como documento ---------- */
  const lst = (v) => { if (Array.isArray(v)) return v; try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
  const imgF = (k) => `/api/formatos/imagen?k=${encodeURIComponent(k)}`;
  const fotosDe = (x) => x.secciones.filter((q) => q.tipo === 'imagenes').flatMap((q) => lst(x.respuestas[q.id]));
  let feria = [], feriaF = '';
  // Correos: plantillas del distrito para los avisos que reciben los socios de sus clubes
  async function pintarCorreos() {
    const d = await api('/api/distrito/correos');
    const porCat = Object.entries(d.categorias).map(([k, c]) => [k, c, d.plantillas.filter((p) => p.categoria === k)]).filter(([, , l]) => l.length);
    view.innerHTML = `${ayudaEl('correos')}${me.correos ? '' : '<div class="alert alert-warning small"><i class="bi bi-pause-circle me-1"></i>Los correos están <b>apagados por ahora</b>: puedes dejar listas las plantillas, pero no se envían. Mientras tanto las invitaciones van por WhatsApp.</div>'}<div class="dw-card mb-3 d-flex align-items-center gap-3 flex-wrap"><i class="bi bi-envelope-at fs-3" style="color:#17458F"></i><div class="flex-grow-1"><b>Remitente:</b> Nombre del club &lt;${esc(d.remitente)}&gt;<div class="small text-body-secondary">Solo a socios, honorarios, aspirantes y voluntarios activos con correo. Si responden, le llega a la presidencia del club. Cada correo trae el enlace para que el socio elija sus avisos o se dé de baja.</div></div></div>
      ${porCat.map(([k, c, l]) => `<div class="ro-h"><i class="bi bi-bell me-1"></i>${esc(c.nombre)} <span class="fw-normal" style="text-transform:none;letter-spacing:0">· ${esc(c.desc)}</span></div>
        <div class="d-grid gap-2 mb-3">${l.map((p) => `<div class="dw-card p-3 d-flex gap-3 align-items-start flex-wrap ${p.activa ? '' : 'opacity-50'}"><div class="flex-grow-1" style="min-width:220px"><b>${esc(p.nombre)}</b>${p.editada ? ' <span class="badge text-bg-info">Editada</span>' : ''}${p.activa ? '' : ' <span class="badge text-bg-secondary">Apagada</span>'}
          <div class="small mt-1"><span class="text-body-secondary">Asunto:</span> ${esc(p.asunto)}</div><div class="small text-body-secondary text-truncate" style="max-width:520px">${esc(p.cuerpo.replace(/\s+/g, ' '))}</div></div>
          <div class="d-flex gap-1"><button class="btn btn-sm btn-light" data-cver="${p.clave}"><i class="bi bi-eye"></i> Ver</button><button class="btn btn-sm btn-light" data-ced="${p.clave}"><i class="bi bi-pencil"></i> Editar</button></div></div>`).join('')}</div>`).join('')}`;
    const vista = async (p, cambios = {}) => {
      const v = await api('/api/distrito/correos/vista', { method: 'POST', body: { clave: p.clave, ...cambios } });
      const { el } = modal(`<div class="modal-header"><div><h2 class="modal-title h6 mb-0">${esc(v.asunto)}</h2><div class="small text-body-secondary">De: ${esc(v.remitente)}</div></div><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div><div class="modal-body p-0"><iframe title="Vista del correo" style="width:100%;height:560px;border:0" sandbox></iframe></div>`, { size: 'lg' });
      el.querySelector('iframe').srcdoc = v.html;
    };
    const editarC = (p) => {
      const base = d.base[p.clave];
      const { el, m } = modal(`<form><div class="modal-header"><h2 class="modal-title h5">${esc(p.nombre)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
        <div class="modal-body d-grid gap-2"><div class="small text-body-secondary">Puedes usar: ${base.vars.map((x) => `<code>{{${x}}}</code>`).join(' ')}. El botón lleva a la página que corresponde en la app.</div>
          <label class="small fw-semibold">Asunto<input class="form-control" name="asunto" maxlength="200" value="${esc(p.asunto)}"></label>
          <label class="small fw-semibold">Texto<textarea class="form-control" name="cuerpo" rows="9" maxlength="4000">${esc(p.cuerpo)}</textarea></label>
          <label class="small fw-semibold">Texto del botón<input class="form-control" name="boton" maxlength="40" value="${esc(p.boton || '')}"></label>
          <label class="form-check form-switch"><input class="form-check-input" type="checkbox" name="activa" ${p.activa ? 'checked' : ''}> <span class="form-check-label">Se envía (si la apagas, ningún club manda este correo)</span></label></div>
        <div class="modal-footer">${p.editada ? '<button type="button" class="btn btn-outline-secondary me-auto" data-base>Volver a la predeterminada</button>' : ''}<button type="button" class="btn btn-light" data-prev><i class="bi bi-eye me-1"></i>Vista previa</button><button class="btn btn-primary">Guardar</button></div></form>`, { size: 'lg' });
      const f = el.querySelector('form'), val = () => ({ asunto: f.asunto.value, cuerpo: f.cuerpo.value, boton: f.boton.value, activa: f.activa.checked });
      el.querySelector('[data-prev]').onclick = () => vista(p, val()).catch((x) => toast(x.message, false));
      el.querySelector('[data-base]')?.addEventListener('click', async () => { try { await api(`/api/distrito/correos/${p.clave}`, { method: 'DELETE' }); m.hide(); toast('Volvió a la predeterminada'); pintarCorreos(); } catch (x) { toast(x.message, false); } });
      f.onsubmit = async (e) => { e.preventDefault(); try { await api(`/api/distrito/correos/${p.clave}`, { method: 'PUT', body: val() }); m.hide(); toast('Plantilla guardada'); pintarCorreos(); } catch (x) { toast(x.message, false); } };
    };
    view.onclick = (e) => {
      const v = e.target.closest('[data-cver]'); if (v) return vista(d.plantillas.find((x) => x.clave === v.dataset.cver)).catch((x) => toast(x.message, false));
      const ed = e.target.closest('[data-ced]'); if (ed) return editarC(d.plantillas.find((x) => x.clave === ed.dataset.ced));
    };
  }

  async function pintarFeria() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    feria = (await api('/api/distrito/feria')).rows;
    const areas = [...new Set(feria.map((x) => x.clases?.['Área de interés']).filter(Boolean))];
    const lista = feria.filter((x) => !feriaF || x.clases?.['Área de interés'] === feriaF);
    view.innerHTML = `<div class="ro-feria-h"><div><div class="small text-uppercase fw-semibold opacity-75">${esc(nombreD)}</div><h2 class="mb-1">Feria de proyectos</h2><div class="opacity-75">${feria.length} ${feria.length === 1 ? 'proyecto aprobado' : 'proyectos aprobados'} de ${new Set(feria.map((x) => x.club_id)).size} clubes</div></div><i class="bi bi-easel2"></i></div>
      ${areas.length > 1 ? `<div class="d-flex flex-wrap gap-2 mb-3">${[['', 'Todas las áreas'], ...areas.map((a) => [a, a])].map(([v, l]) => `<button type="button" class="btn btn-sm rounded-pill ${v === feriaF ? 'btn-primary' : 'btn-outline-secondary'}" data-farea="${esc(v)}">${esc(l)}</button>`).join('')}</div>` : ''}
      ${lista.length ? `<div class="ro-feria">${lista.map((x) => { const f = fotosDe(x)[0];
        return `<article class="ro-fcard"><div class="ro-fcard__img" style="${f ? `background-image:url('${imgF(f.k)}')` : ''}">${f ? '' : '<i class="bi bi-globe-americas"></i>'}<img class="ro-fcard__logo" src="/api/distrito/clubes/${encodeURIComponent(x.club_id)}/logo" alt="" loading="lazy"></div>
          <div class="p-3 d-flex flex-column gap-2 flex-grow-1"><div class="small fw-semibold" style="color:var(--dw-p)">${esc(x.club)}</div><h3 class="h5 mb-0">${esc(x.titulo)}</h3>
            <div class="d-flex flex-wrap gap-1">${Object.values(x.clases || {}).map((v) => `<span class="badge rounded-pill text-bg-light border">${esc(v)}</span>`).join('')}</div>
            <div class="d-flex gap-2 mt-auto pt-2"><button class="btn btn-primary flex-grow-1" data-fpres="${x.id}"><i class="bi bi-play-fill me-1"></i>Presentar</button><button class="btn btn-outline-primary" data-fdoc="${x.id}"><i class="bi bi-file-earmark-text me-1"></i>Documento</button></div></div></article>`; }).join('')}</div>`
        : `<div class="dw-card">${window.App.empty('bi-easel2', 'Aún no hay proyectos aprobados. Cuando apruebes los que presentan los clubes (pestaña «De los clubes»), aparecen aquí para la feria.')}</div>`}`;
    view.onclick = (e) => {
      const a = e.target.closest('[data-farea]'); if (a) { feriaF = a.dataset.farea; return pintarFeria(); }
      const p = e.target.closest('[data-fpres]'); if (p) return presentar(feria.find((x) => String(x.id) === p.dataset.fpres), 'pres');
      const d = e.target.closest('[data-fdoc]'); if (d) return presentar(feria.find((x) => String(x.id) === d.dataset.fdoc), 'doc');
    };
  }
  // Diapositivas a partir del formato: portada, una por sección (las largas se parten), tablas y fotos aparte, y cierre
  function diapositivas(x, e) {
    const val = (q, v) => (q.tipo === 'dinero' ? C.money(Number(v) || 0) : q.tipo === 'fecha' ? F.fechaLarga(v) : q.tipo === 'si_no' ? (v === 'si' ? 'Sí' : 'No') : q.tipo === 'numero' ? C.num(Number(v) || 0) : v);
    const out = [`<div class="ro-sl ro-sl--port"><div class="ro-sl__logos">${e.logo ? `<img src="${esc(e.logo)}" alt="">` : ''}<img src="/api/distrito/clubes/${encodeURIComponent(x.club_id)}/logo" alt=""></div>
      <div class="ro-sl__k">${esc(x.club)} · Feria de proyectos</div><h1>${esc(x.titulo)}</h1><div class="d-flex flex-wrap gap-2 justify-content-center">${Object.values(x.clases || {}).map((v) => `<span class="ro-sl__chip">${esc(v)}</span>`).join('')}</div></div>`];
    let grupo = { t: x.formato_nombre || 'El proyecto', items: [] };
    const cerrar = () => {
      const cortas = grupo.items.filter((i) => i.k === 'c'), largas = grupo.items.filter((i) => i.k === 'l');
      for (let j = 0; j < cortas.length; j += 6) out.push(`<div class="ro-sl"><div class="ro-sl__k">${esc(grupo.t)}</div><div class="ro-sl__datos">${cortas.slice(j, j + 6).map((i) => `<div><small>${esc(i.q)}</small><b>${esc(i.v)}</b></div>`).join('')}</div></div>`);
      largas.forEach((i) => out.push(`<div class="ro-sl"><div class="ro-sl__k">${esc(grupo.t)}</div><h2>${esc(i.q)}</h2><div class="ro-sl__txt">${esc(i.v).replace(/\n/g, '<br>')}</div></div>`));
      grupo.items.filter((i) => i.k === 't').forEach((i) => out.push(`<div class="ro-sl"><div class="ro-sl__k">${esc(grupo.t)}</div><h2>${esc(i.q)}</h2><table class="ro-sl__tb"><thead><tr>${i.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${i.v.map((f) => `<tr>${i.cols.map((_, j) => `<td>${esc(f[j] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`));
      grupo.items.filter((i) => i.k === 'i').forEach((i) => i.v.forEach((f) => out.push(`<div class="ro-sl ro-sl--foto"><img src="${imgF(f.k)}" alt="${esc(f.t || '')}"><div class="ro-sl__pie"><b>${esc(i.q)}</b>${f.t ? ` · ${esc(f.t)}` : ''}</div></div>`)));
    };
    for (const q of x.secciones) {
      if (q.tipo === 'seccion') { cerrar(); grupo = { t: q.titulo, items: [] }; continue; }
      if (q.tipo === 'nota') continue;
      const v = x.respuestas[q.id]; if (v == null || v === '') continue;
      if (q.tipo === 'tabla') { const f = lst(v); if (f.length) grupo.items.push({ k: 't', q: q.titulo, cols: q.columnas || [], v: f }); }
      else if (q.tipo === 'imagenes') { const f = lst(v); if (f.length) grupo.items.push({ k: 'i', q: q.titulo, v: f }); }
      else { const t = String(val(q, v)); grupo.items.push({ k: q.tipo === 'parrafo' || t.length > 90 ? 'l' : 'c', q: q.titulo, v: t }); }
    }
    cerrar();
    out.push(`<div class="ro-sl ro-sl--port"><img class="ro-sl__fin" src="/api/distrito/clubes/${encodeURIComponent(x.club_id)}/logo" alt=""><h1>¡Gracias!</h1><div class="ro-sl__k">${esc(x.club)} · ${esc(x.titulo)}</div></div>`);
    return out;
  }
  // Pantalla completa: diapositivas (flechas, clic o deslizar) o el documento formal; se cambia entre los dos sin salir
  async function presentar(x, modo) {
    if (!x) return;
    F.css();
    const e = await F.encabezado(), slides = diapositivas(x, e);
    let i = 0;
    const ov = document.createElement('div'); ov.className = 'ro-pres'; ov.tabIndex = 0; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', `Presentación: ${x.titulo}`);
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    const pintarP = () => {
      ov.innerHTML = modo === 'pres'
        ? `<div class="ro-pres__s" data-zona>${slides[i]}</div><div class="ro-pres__prog"><span style="width:${((i + 1) / slides.length) * 100}%"></span></div>`
        : `<div class="ro-pres__doc"><div class="fmt-fondo">${F.hoja(e, { ...x, estado: 'aprobado' }, 'ver')}</div></div>`;
      ov.insertAdjacentHTML('beforeend', `<div class="ro-pres__bar">${modo === 'pres' ? `<button data-pv aria-label="Anterior" ${i ? '' : 'disabled'}><i class="bi bi-chevron-left"></i></button><span>${i + 1} / ${slides.length}</span><button data-pn aria-label="Siguiente" ${i < slides.length - 1 ? '' : 'disabled'}><i class="bi bi-chevron-right"></i></button><span class="sep"></span>` : ''}
        <button data-pm title="${modo === 'pres' ? 'Ver el documento' : 'Ver como presentación'}">${modo === 'pres' ? '<i class="bi bi-file-earmark-text"></i> Documento' : '<i class="bi bi-easel2"></i> Presentación'}</button>
        <button data-pf title="Pantalla completa" aria-label="Pantalla completa"><i class="bi bi-arrows-fullscreen"></i></button><button data-px title="Salir (Esc)" aria-label="Salir"><i class="bi bi-x-lg"></i></button></div>`);
    };
    const ir = (n) => { if (modo !== 'pres') return; const j = Math.max(0, Math.min(slides.length - 1, i + n)); if (j !== i) { i = j; pintarP(); } };
    const salir = () => { document.removeEventListener('keydown', tecla); if (document.fullscreenElement) document.exitFullscreen?.(); ov.remove(); document.body.style.overflow = ''; };
    const tecla = (ev) => {
      if (ev.key === 'Escape' && !document.fullscreenElement) return salir();
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(ev.key)) { ev.preventDefault(); ir(1); }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(ev.key)) { ev.preventDefault(); ir(-1); }
      else if (ev.key === 'f' || ev.key === 'F') ov.requestFullscreen?.();
    };
    document.addEventListener('keydown', tecla);
    ov.onclick = (ev) => {
      const b = ev.target.closest('button');
      if (b?.dataset.px != null) return salir();
      if (b?.dataset.pf != null) return document.fullscreenElement ? document.exitFullscreen() : ov.requestFullscreen?.();
      if (b?.dataset.pm != null) { modo = modo === 'pres' ? 'doc' : 'pres'; return pintarP(); }
      if (b?.dataset.pv != null) return ir(-1);
      if (b?.dataset.pn != null) return ir(1);
      if (modo === 'pres' && ev.target.closest('[data-zona]')) ir(ev.clientX > window.innerWidth / 3 ? 1 : -1);
    };
    let x0 = null;
    ov.addEventListener('touchstart', (ev) => { x0 = ev.touches[0].clientX; }, { passive: true });
    ov.addEventListener('touchend', (ev) => { if (x0 == null) return; const dx = ev.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) ir(dx < 0 ? 1 : -1); x0 = null; });
    pintarP(); ov.focus();
    ov.requestFullscreen?.().catch(() => {});
  }

  /* ---------- Proyectos del distrito: el distrito los crea y los clubes se unen ---------- */
  const DP_EST = { convocatoria: ['soon', 'Abierto a clubes'], en_curso: ['ok', 'En curso'], finalizado: ['free', 'Finalizado'], cancelado: ['bad', 'Cancelado'] };
  let dps = [];
  async function pintarDP() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const d = await api('/api/distrito/proyectos'); dps = d.rows;
    view.innerHTML = dps.length ? `<div class="ro-dclubs">${dps.map((p) => `<div class="dw-card ro-dpcard" ${M ? `data-dp="${p.id}" role="button" tabindex="0"` : ''}>
        <div class="d-flex align-items-start gap-2"><span class="ro-cobro__i"><i class="bi bi-star-fill"></i></span><div class="flex-grow-1 min-w-0"><b class="d-block">${esc(p.nombre)}</b><span class="small text-body-secondary">${[p.area, p.lugar, p.fecha_inicio ? `${C.day(p.fecha_inicio)}${p.fecha_fin ? ` → ${C.day(p.fecha_fin)}` : ''}` : ''].filter(Boolean).map(esc).join(' · ')}</span></div>${C.chip(...DP_EST[p.estado])}</div>
        ${p.descripcion ? `<p class="small mt-2 mb-1">${esc(p.descripcion)}</p>` : ''}
        ${p.aporte_sugerido ? `<div class="small text-body-secondary"><i class="bi bi-hand-thumbs-up me-1"></i>Se pide a cada club: ${esc(p.aporte_sugerido)}</div>` : ''}
        <div class="small fw-semibold mt-2">${p.clubes.length} de ${d.total_clubes} clubes unidos${p.meta_beneficiados ? ` · meta ${C.num(p.meta_beneficiados)} beneficiados` : ''}${p.presupuesto ? ` · ${C.money(p.presupuesto)}` : ''}</div>${C.meter(p.clubes.length, d.total_clubes || 1)}
        ${p.clubes.length ? `<div class="d-flex flex-wrap gap-1 mt-2">${p.clubes.map((x) => `<span class="badge text-bg-light border" title="${esc([x.aporte, x.responsable].filter(Boolean).join(' · '))}">${esc(x.club)}</span>`).join('')}</div>` : '<div class="small text-body-secondary mt-1">Aún no se une ningún club.</div>'}</div>`).join('')}</div>`
      : `<div class="dw-card">${window.App.empty('bi-star', 'Crea un proyecto del distrito: los clubes lo ven en su Impacto y se unen con su aporte.')}</div>`;
    view.onclick = (e) => { const c = e.target.closest('[data-dp]'); if (c) editarDP(dps.find((x) => String(x.id) === c.dataset.dp)); };
  }
  async function editarDP(p) {
    const out = await C.form({ title: p ? 'Editar proyecto del distrito' : 'Nuevo proyecto del distrito', fields: [
      { k: 'nombre', label: 'Nombre del proyecto', type: 'text', required: true, full: true },
      { k: 'descripcion', label: 'De qué se trata', type: 'long' },
      { k: 'objetivo', label: 'Objetivo', type: 'long' },
      { k: 'area', label: 'Área de interés', type: 'select', options: [['', '—'], ...['Paz y prevención de conflictos', 'Prevención y tratamiento de enfermedades', 'Agua, saneamiento e higiene', 'Salud materno-infantil', 'Educación básica y alfabetización', 'Desarrollo económico de la comunidad', 'Medio ambiente'].map((x) => [x, x])] },
      { k: 'lugar', label: 'Lugar', type: 'text' },
      { k: 'fecha_inicio', label: 'Inicio', type: 'date' }, { k: 'fecha_fin', label: 'Fin', type: 'date' },
      { k: 'estado', label: 'Estado', type: 'select', options: Object.entries(DP_EST).map(([k, [, l]]) => [k, l]) },
      { k: 'meta_beneficiados', label: 'Meta de beneficiados', type: 'int' }, { k: 'presupuesto', label: 'Presupuesto', type: 'money' },
      { k: 'aporte_sugerido', label: 'Qué se le pide a cada club', type: 'long', placeholder: 'Ej.: 5 socios voluntarios el día del evento y $200.000 para materiales' }],
      values: p || { estado: 'convocatoria' }, okText: p ? 'Guardar' : 'Crear',
      onDelete: p ? async () => { try { await api(`/api/distrito/proyectos/${p.id}`, { method: 'DELETE' }); toast('Borrado'); pintarDP(); } catch (x) { toast(x.message, false); } } : undefined });
    if (!out) return;
    try { if (p) await api(`/api/distrito/proyectos/${p.id}`, { method: 'PATCH', body: out }); else await api('/api/distrito/proyectos', { method: 'POST', body: out }); toast('Guardado: ya lo ven los clubes'); if (tab === 'dproyectos') pintarDP(); } catch (x) { toast(x.message, false); }
  }
  /* ---------- Proyección del año rotario (julio a junio): ingresos, gastos y proyectos del distrito + proyectos de los clubes ---------- */
  let proy = null;
  const mesN = (m) => `${corto(m)} ${m.slice(0, 4)}`;
  async function pintarProyeccion() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const d = proy = await api(`/api/distrito/proyeccion?anio=${anio}`);
    const sum = (a) => a.reduce((x, i) => x + (i.monto || 0), 0);
    const ing = d.items.filter((x) => x.tipo === 'ingreso'), egr = d.items.filter((x) => x.tipo === 'egreso'), pro = d.items.filter((x) => x.tipo === 'proyecto');
    const tI = sum(ing), tE = sum(egr) + sum(pro);
    const fila = (x) => `<button type="button" class="ro-pitem" ${M ? `data-pi="${x.id}"` : 'disabled'}><span class="flex-grow-1 min-w-0"><b class="d-block text-truncate">${esc(x.concepto)}</b><span class="small text-body-secondary">${[x.categoria, x.mes ? mesN(x.mes) : 'Todo el año', x.responsable].filter(Boolean).map(esc).join(' · ')}</span></span><b class="${x.tipo === 'ingreso' ? 'text-success' : ''}">${C.money(x.monto)}</b></button>`;
    const bloque = (tt, rows, tot, vacio, ic) => `<div class="dw-card mb-3"><div class="d-flex align-items-baseline mb-2"><b><i class="bi ${ic} me-1"></i>${tt}</b><span class="ms-auto fw-semibold">${C.money(tot)}</span></div>${rows.length ? rows.map(fila).join('') : `<p class="small text-body-secondary mb-0">${vacio}</p>`}</div>`;
    const mes = d.meses.map((m) => ({ m, i: sum(ing.filter((x) => x.mes === m)), e: sum([...egr, ...pro].filter((x) => x.mes === m)) }));
    const pCard = (p, club) => `<div class="ro-pitem"><span class="flex-grow-1 min-w-0"><b class="d-block text-truncate">${esc(p.nombre)}</b><span class="small text-body-secondary">${[club, p.fecha_inicio ? C.day(p.fecha_inicio) : 'Sin fecha', (p.estado || '').replace('_', ' '), p.con_clubes ? `${p.clubes} clubes unidos` : ''].filter(Boolean).map(esc).join(' · ')}</span></span>${p.presupuesto ? `<span class="small fw-semibold">${C.money(p.presupuesto)}</span>` : ''}</div>`;
    const nDist = pro.length + d.proyectos_distrito.length;
    view.innerHTML = `<div class="d-flex align-items-center gap-2 flex-wrap mb-3"><div><b class="fs-5">Proyección ${esc(d.nombre)}</b><div class="small text-body-secondary">Año rotario: julio ${d.anio} a junio ${d.anio + 1}</div></div>${selAnio()}</div>
      <div class="dw-grid dw-grid--kpi mb-3" data-k></div>
      <div class="dw-card mb-3 ro-pdist"><div class="d-flex align-items-baseline mb-2"><b class="fs-6"><i class="bi bi-star-fill me-1"></i>Proyectos y eventos del distrito</b><span class="ms-auto small">${nDist}</span></div>
        ${nDist ? [...pro.map(fila), ...d.proyectos_distrito.map((p) => pCard(p))].join('') : `<p class="small mb-0">Aún no hay proyectos del distrito en ${esc(d.nombre)}.${M ? ' Usa «Agregar ítem» → «Proyecto o evento del distrito» (conferencia, capacitación, proyecto distrital…).' : ''}</p>`}</div>
      <div class="dw-card mb-3"><div class="small fw-semibold mb-2">Mes a mes</div><div class="ro-pmes">${mes.map((x) => `<div><small>${mesN(x.m)}</small>${x.i ? `<span class="text-success">+${C.money(x.i)}</span>` : ''}${x.e ? `<span>−${C.money(x.e)}</span>` : ''}${!x.i && !x.e ? '<span class="text-body-secondary">—</span>' : ''}</div>`).join('')}</div></div>
      <div class="row g-3"><div class="col-lg-6">${bloque('Ingresos previstos', ing, tI, 'Lo que espera recibir el distrito: cuota distrital, bonos, patrocinios…', 'bi-arrow-down-circle')}${bloque('Gastos previstos', egr, sum(egr), 'Lo que va a gastar el distrito: papelería, premios, viajes…', 'bi-arrow-up-circle')}</div>
        <div class="col-lg-6"><div class="dw-card mb-3"><div class="d-flex align-items-baseline mb-2"><b><i class="bi bi-diagram-3 me-1"></i>Proyectos de los clubes</b><span class="ms-auto small text-body-secondary">${d.proyectos_clubes.length}</span></div>${d.proyectos_clubes.map((p) => pCard(p, p.club)).join('') || '<p class="small text-body-secondary mb-0">Ningún club tiene proyectos en este año rotario.</p>'}</div></div></div>`;
    C.kpis(view.querySelector('[data-k]'), [['Ingresos previstos', C.money(tI), `${ing.length} ítems`, 'bi-arrow-down-circle'], ['Gastos previstos', C.money(tE), `${egr.length + pro.length} ítems`, 'bi-arrow-up-circle'],
      ['Balance', C.money(tI - tE), tI >= tE ? 'Alcanza' : 'Falta plata', 'bi-calculator'], ['Proyectos del año', C.num(nDist + d.proyectos_clubes.length), `${nDist} del distrito · ${d.proyectos_clubes.length} de clubes`, 'bi-globe-americas']]);
    view.querySelectorAll('[data-pi]').forEach((b) => (b.onclick = () => editarItem(d.items.find((x) => String(x.id) === b.dataset.pi))));
  }
  async function editarItem(x) {
    if (!proy) proy = await api(`/api/distrito/proyeccion?anio=${anio}`);
    const out = await C.form({ title: x ? 'Editar ítem' : `Agregar a la proyección ${proy.nombre}`, fields: [
      { k: 'tipo', label: 'Tipo', type: 'select', options: [['egreso', 'Gasto'], ['ingreso', 'Ingreso'], ['proyecto', 'Proyecto o evento del distrito']] },
      { k: 'concepto', label: 'Concepto', type: 'text', required: true },
      { k: 'categoria', label: 'Categoría', type: 'text', placeholder: 'Conferencia, capacitación, cuota distrital…' },
      { k: 'monto', label: 'Valor', type: 'money', required: true },
      { k: 'mes', label: 'Mes', type: 'select', options: [['', 'Todo el año'], ...proy.meses.map((m) => [m, mesN(m)])] },
      { k: 'responsable', label: 'Responsable', type: 'text' },
      { k: 'notas', label: 'Notas', type: 'long' }],
      values: x || { tipo: 'egreso', mes: '' }, okText: x ? 'Guardar' : 'Agregar',
      onDelete: x ? async () => { await api(`/api/distrito/proyeccion/${x.id}`, { method: 'DELETE' }); toast('Quitado'); pintarProyeccion(); } : undefined });
    if (!out) return;
    try { if (x) await api(`/api/distrito/proyeccion/${x.id}`, { method: 'PATCH', body: out }); else await api('/api/distrito/proyeccion', { method: 'POST', body: { ...out, anio: proy.anio } }); toast('Guardado'); if (tab === 'proyeccion') pintarProyeccion(); } catch (e) { toast(e.message, false); }
  }

  /* ---------- Pago a My Rotary: cada club paga en My Rotary y sube su comprobante; el distrito lo revisa ---------- */
  const MYR_EST = { pendiente: ['free', 'Sin comprobante'], enviado: ['soon', 'Por revisar'], aprobado: ['ok', 'Aprobado'], rechazado: ['bad', 'Rechazado'] };
  const valorMyR = (v, mon) => (v == null ? '' : mon === 'COP' ? C.money(v) : `US$ ${Number(v).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  let myr = [];
  async function pintarMyRotary() {
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    myr = (await api('/api/distrito/myrotary')).rows;
    const comp = (c) => `<div class="d-flex align-items-center gap-2 flex-wrap small py-1"><i class="bi bi-file-earmark-check"></i><span>${C.day(c.fecha)}${c.monto != null ? ` · ${esc(String(c.monto))}` : ''}${c.socios != null ? ` · ${c.socios} socios` : ''}</span>
        ${c.archivo ? `<a href="${c.archivo}" target="_blank" rel="noopener">Ver comprobante</a>` : ''}${C.chip(...MYR_EST[c.estado])}${c.nota ? `<span class="text-body-secondary">${esc(c.nota)}</span>` : ''}
        ${M && c.estado === 'enviado' ? `<span class="ms-auto d-flex gap-1"><button class="btn btn-sm btn-success py-0" data-myok="${c.id}">Aprobar</button><button class="btn btn-sm btn-outline-danger py-0" data-myno="${c.id}">Rechazar</button></span>` : ''}</div>`;
    view.innerHTML = `<p class="small text-body-secondary">Las cuotas de Rotary International se pagan en <b>My Rotary</b>. Crea aquí el pago; a cada club le llega en <b>Finanzas → Caja menor</b>, paga en My Rotary y <b>sube el comprobante</b>. Tú lo revisas y lo apruebas.</p>
      ${myr.length ? myr.map((q) => `<div class="dw-card mb-3">
        <div class="d-flex align-items-start gap-3 flex-wrap"><span class="ro-cobro__i"><i class="bi bi-globe2"></i></span>
          <div class="flex-grow-1 min-w-0"><b class="fs-6">${esc(q.nombre)}</b><div class="small text-body-secondary">${[q.periodo ? `Año rotario ${q.periodo}` : '', q.valor_socio != null ? `${valorMyR(q.valor_socio, q.moneda)} ${q.modo === 'total' ? 'total por club' : 'por socio'}` : '', q.vence ? `hasta ${C.day(q.vence)}` : ''].filter(Boolean).map(esc).join(' · ')}</div>${q.instrucciones ? `<div class="ro-nota mt-2"><i class="bi bi-info-circle"></i><span>${esc(q.instrucciones)}</span></div>` : ''}</div>
          <div class="text-end small"><div><b class="fs-5">${q.aprobados}</b>/${q.clubes.length} aprobados</div>${q.enviados ? `<div class="text-warning-emphasis">${q.enviados} por revisar</div>` : ''}</div>
          ${M ? `<div class="d-flex gap-1"><button class="btn btn-sm btn-light" data-myed="${q.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-light" data-mydel="${q.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button></div>` : ''}</div>
        <div class="mt-2">${C.meter(q.aprobados, q.clubes.length || 1)}</div>
        <div class="ro-vlist mt-3">${q.clubes.map((x) => `<div class="border rounded-3 p-2"><div class="d-flex align-items-center gap-2 flex-wrap"><b>${esc(x.club)}</b><span class="small text-body-secondary">${q.modo === 'total' ? '' : `${x.socios} socios · `}${x.esperado != null ? valorMyR(x.esperado, q.moneda) : ''}</span><span class="ms-auto">${C.chip(...MYR_EST[x.estado])}</span></div>
          ${x.comprobantes.map(comp).join('')}</div>`).join('') || '<div class="small text-body-secondary">Aún no hay clubes en el distrito.</div>'}</div></div>`).join('')
      : `<div class="dw-card">${window.App.empty('bi-globe2', 'Aún no hay pagos a My Rotary. Crea uno para que los clubes suban su comprobante.')}</div>`}`;
    view.querySelectorAll('[data-myed]').forEach((b) => (b.onclick = () => editarMyR(myr.find((q) => String(q.id) === b.dataset.myed))));
    view.querySelectorAll('[data-mydel]').forEach((b) => (b.onclick = async () => {
      if (!(await window.App.confirm({ title: '¿Borrar este pago a My Rotary?', text: 'Deja de aparecerles a los clubes.', ok: 'Borrar' }))) return;
      try { await api(`/api/distrito/myrotary/${b.dataset.mydel}`, { method: 'DELETE' }); toast('Borrado'); pintarMyRotary(); } catch (x) { toast(x.message, false); }
    }));
    const revisar = async (id, estado) => {
      let nota = '';
      if (estado === 'rechazado') { const out = await C.form({ title: 'Rechazar comprobante', fields: [{ k: 'nota', label: 'Motivo (lo ve el club)', type: 'long', required: true }], okText: 'Rechazar' }); if (!out) return; nota = out.nota; }
      try { await api(`/api/distrito/myrotary/comprobantes/${id}`, { method: 'PATCH', body: { estado, nota } }); toast(estado === 'aprobado' ? 'Aprobado' : 'Rechazado'); pintarMyRotary(); } catch (x) { toast(x.message, false); }
    };
    view.querySelectorAll('[data-myok]').forEach((b) => (b.onclick = () => revisar(b.dataset.myok, 'aprobado')));
    view.querySelectorAll('[data-myno]').forEach((b) => (b.onclick = () => revisar(b.dataset.myno, 'rechazado')));
  }
  async function editarMyR(q) {
    const ay = Number(String(t?.nombre_anio || '').slice(0, 4)) || new Date().getFullYear(), anios = [ay - 1, ay, ay + 1].map((y) => `${y}-${y + 1}`);
    const out = await C.form({ title: q ? 'Editar pago My Rotary' : 'Nuevo pago My Rotary', fields: [
      { k: 'periodo', label: 'Año rotario', type: 'select', options: anios.map((x) => [x, x]) },
      { k: 'modo', label: '¿Cómo es el valor?', type: 'select', options: [['por_socio', 'Valor por socio (se multiplica por los socios de cada club)'], ['total', 'Valor total (lo mismo para cada club)']], full: true },
      { k: 'valor_socio', label: 'Valor', type: 'usd', required: true },
      { k: 'moneda', label: 'Moneda', type: 'select', options: [['USD', 'Dólares (USD)'], ['COP', 'Pesos (COP)']] },
      { k: 'vence', label: 'Pagar hasta', type: 'date' },
      { k: 'instrucciones', label: 'Nota para los clubes: qué valores se pagan y cómo', type: 'long', placeholder: 'Ej.: Cuota semestral RI US$ 34 por socio + suscripción US$ 4. Se paga en my.rotary.org → Administración del club → Pagar factura.' }],
      values: q ? { ...q, periodo: q.periodo || anios[1] } : { periodo: anios[1], modo: 'por_socio', moneda: 'USD' }, okText: q ? 'Guardar' : 'Crear' });
    if (!out) return;
    const body = { ...out, nombre: `My Rotary ${out.periodo}` };
    try { if (q) await api(`/api/distrito/myrotary/${q.id}`, { method: 'PATCH', body }); else await api('/api/distrito/myrotary', { method: 'POST', body }); toast('Guardado'); pintarMyRotary(); } catch (e) { toast(e.message, false); }
  }

  // Qué es cada pestaña y para qué sirve (mensaje corto arriba de cada una)
  const AYUDA = {
    clubes: 'Todos los clubes del distrito con su avance: socios activados, cuotas al día, cuota distrital, asistencia y proyectos. Toca un club para ver su página.',
    anio: 'Cómo va el distrito en el año rotario (julio a junio), mes a mes.',
    proyeccion: 'Lo que el distrito planea para el año rotario: ingresos, gastos y proyectos o eventos propios, más los proyectos de todos los clubes. Sirve para saber si la plata alcanza.',
    metas: 'Las metas del año rotario y cuánto falta para cumplirlas, con los datos reales de los clubes.',
    cuotas: 'Cuota distrital y de representación: lo que cada club le paga al distrito. El club la ve en su Caja menor con las tres formas de pago y paga desde ahí.',
    bonos: 'Bonos, boletas o rifas del distrito repartidos entre los clubes: cuántos le tocan a cada club, cuántos vendió y cuánto pagó.',
    myrotary: 'Las cuotas de Rotary International se pagan en my.rotary.org. Aquí pides el pago del año rotario y cada club sube su comprobante para que lo revises.',
    equipo: 'El equipo distrital del año rotario. Cada persona es socia de un club del distrito; búscala por club, nombre, cédula o ID de My Rotary. Desde aquí se expiden sus certificados.',
    correos: 'Los correos que reciben los socios de todos los clubes del distrito. Salen de clubes@rotary.diwilo.com con el nombre de cada club, y solo con estas plantillas: los clubes no escriben texto libre. Cada socio decide qué avisos recibe. Cambia el texto, apaga una plantilla o vuelve a la predeterminada.',
    feria: 'La Feria de proyectos: aquí llegan los proyectos de los clubes que el distrito aprobó. Ábrelos en grande y preséntalos como diapositivas (pasan con las flechas) o como el documento completo.',
    dproyectos: 'Proyectos que organiza el distrito y a los que se unen los clubes. Cada club que se une lo recibe en su Impacto para manejar tareas, finanzas y beneficiarios.',
    impacto: 'Proyectos de los clubes: lo que cada club presenta al distrito con sus formatos. Revisa, aprueba o devuelve con comentarios.',
    impacto_viejo: 'Los proyectos que presentan los clubes al distrito con sus formatos: revisa, aprueba o devuelve con comentarios.',
    formatos: 'Los formatos que llenan los clubes para presentar proyectos al distrito: preguntas, tablas (cronograma, presupuesto) e imágenes. Usa «Vista previa» para ver cómo lo ve un club y «Diseño del documento» para el encabezado, pie, firmas y páginas.',
    cargos: 'Los cargos de la junta que usan todos los clubes del distrito.',
    orden: 'El orden del día de las reuniones ordinarias que usan los clubes.',
    juegos: 'Retos de juegos entre clubes y el ranking del distrito.',
  };
  const ayudaEl = document.createElement('div'); ayudaEl.className = 'ro-nota mb-3'; view.before(ayudaEl);
  function pintar() {
    ayudaEl.hidden = !AYUDA[tab]; ayudaEl.innerHTML = AYUDA[tab] ? `<i class="bi bi-info-circle"></i><span>${AYUDA[tab]}</span>` : '';
    const ACC = { clubes: ['Solicitar club nuevo', solicitarClub], formatos: ['Nuevo formato', () => editarFormato(null)], cuotas: ['Nueva cuota', () => editar(null)], bonos: ['Nuevo bono', () => editarBono(null)], metas: ['Editar metas', editarMetas], proyeccion: ['Agregar ítem', () => editarItem(null)], dproyectos: ['Nuevo proyecto del distrito', () => editarDP(null)], myrotary: ['Nuevo pago My Rotary', () => editarMyR(null)] };
    acciones.innerHTML = M && ACC[tab] ? `<button class="btn btn-primary" data-nueva><i class="bi ${tab === 'metas' ? 'bi-pencil' : 'bi-plus-lg'} me-1"></i>${ACC[tab][0]}</button>` : '';
    acciones.querySelector('[data-nueva]')?.addEventListener('click', () => ACC[tab][1]());
    view._fmtOff?.(); view.onclick = null; view.oninput = null; view.onchange = null; acciones.onclick = null;
    if (tab === 'formatos') return pintarFormatos();
    if (tab === 'impacto') return pintarImpacto();
    if (tab === 'equipo') return pintarEquipo();
    if (tab === 'orden') return pintarOrden();
    if (tab === 'juegos') return pintarJuegos();
    if (tab === 'cuotas') return pintarCuotas();
    if (tab === 'metas') return pintarMetas();
    if (tab === 'cargos') return pintarCargos();
    if (tab === 'bonos') return pintarBonos();
    if (tab === 'proyeccion') return pintarProyeccion();
    if (tab === 'dproyectos') return pintarDP();
    if (tab === 'feria') return pintarFeria();
    if (tab === 'correos') return pintarCorreos();
    if (tab === 'myrotary') return pintarMyRotary();
    return tab === 'anio' ? pintarAnio() : pintarClubes();
  }
  // El tablero abre con la foto semanal (ya guardada: no calcula nada). Las cifras de hoy (o de otro año) solo si se piden.
  let foto = null;
  async function cargar(vivo = false) {
    if (!vivo && (!anio || anio === foto?.anio)) { t = foto = foto || await api('/api/distrito/semanas?n=16'); }
    else t = await api(`/api/distrito/tablero${anio ? `?anio=${anio}` : ''}`);
    anio = t.anio; pintar();
  }
  const diaCorto = (iso) => `${+iso.slice(8, 10)} ${corto(iso).toLowerCase()}`;
  // Aviso arriba: de cuándo son las cifras y cómo pedir las de hoy
  const deCuando = () => (t.foto
    ? `<div class="ro-nota mb-3 align-items-center"><i class="bi bi-camera"></i><span class="flex-grow-1">Cifras de la semana del <b>${diaCorto(t.semana)}</b> (se guardan una vez por semana).</span><button type="button" class="btn btn-sm btn-light" data-vivo><i class="bi bi-arrow-clockwise me-1"></i>Ver cifras de hoy</button></div>`
    : foto && anio === foto.anio ? '<div class="ro-nota mb-3 align-items-center"><i class="bi bi-lightning-charge"></i><span class="flex-grow-1">Cifras de <b>hoy</b>, calculadas ahora.</span><button type="button" class="btn btn-sm btn-light" data-foto>Volver a la semana</button></div>' : '');

  document.head.insertAdjacentHTML('beforeend', `<style>.ro-cclub{padding:10px 12px;border:1px solid var(--bs-border-color);border-left:5px solid var(--c);border-radius:12px;background:var(--bs-body-bg)}
    .ro-cops{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}.ro-cops span{display:flex;flex-direction:column;padding:5px 8px;border-radius:10px;border:1px solid var(--bs-border-color);font-size:.78rem;opacity:.7}.ro-cops span.on{opacity:1;border:2px solid var(--oc);background:color-mix(in srgb,var(--oc) 10%,transparent)}.ro-cops b{font-variant-numeric:tabular-nums;font-size:.9rem}
    .ro-cdot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:middle;flex:none}
    .ro-segs{display:flex;gap:4px;margin-top:6px}.ro-segs span{flex:1;border-radius:6px;background:rgba(var(--dw-p-rgb),.08);padding:3px 6px;text-align:center;font-size:.7rem;border:1px solid var(--bs-border-color)}.ro-segs span.on{background:#17458f;color:#fff;border-color:#17458f}.ro-segs span.bad{background:rgba(220,53,69,.12);border-color:#dc3545;color:#b02a37}
    @media (max-width:480px){.ro-cops{grid-template-columns:1fr}}
    .ro-feria-h{display:flex;align-items:center;gap:16px;padding:22px 26px;border-radius:20px;margin-bottom:16px;color:#fff;background:linear-gradient(135deg,#9B0F5C,#5b1170 60%,#3E0B63)}.ro-feria-h h2{font-weight:800}.ro-feria-h>i{margin-left:auto;font-size:3rem;opacity:.35}
    .ro-feria{display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))}.ro-fcard{display:flex;flex-direction:column;border-radius:18px;overflow:hidden;border:1px solid var(--bs-border-color);background:var(--bs-body-bg);box-shadow:0 6px 20px rgba(0,0,0,.06)}
    .ro-fcard__img{position:relative;height:190px;background:linear-gradient(135deg,rgba(var(--dw-p-rgb),.85),#3E0B63) center/cover no-repeat;display:grid;place-items:center;color:rgba(255,255,255,.5);font-size:3.2rem}
    .ro-fcard__logo{position:absolute;left:12px;bottom:10px;height:40px;max-width:60%;object-fit:contain;background:rgba(255,255,255,.92);padding:4px 8px;border-radius:10px}
    .ro-pres{position:fixed;inset:0;z-index:2000;background:radial-gradient(circle at 80% 10%,rgba(247,168,27,.18),transparent 35%),linear-gradient(135deg,#7a0d4b,#3E0B63);color:#fff;display:flex;flex-direction:column;outline:none}
    .ro-pres__s{flex:1;display:flex;align-items:center;justify-content:center;padding:4vh 6vw 12vh;overflow:hidden;cursor:pointer}.ro-pres__doc{flex:1;overflow:auto;padding:3vh 2vw 12vh;background:#e9e7ee}
    .ro-pres__prog{position:absolute;left:0;right:0;top:0;height:4px;background:rgba(255,255,255,.15)}.ro-pres__prog span{display:block;height:100%;background:#F7A81B;transition:width .3s}
    .ro-pres__bar{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:99px;background:rgba(20,10,30,.75);backdrop-filter:blur(6px);font-size:.9rem}
    .ro-pres__bar button{border:0;background:none;color:#fff;padding:6px 10px;border-radius:99px}.ro-pres__bar button:hover:not([disabled]){background:rgba(255,255,255,.15)}.ro-pres__bar button[disabled]{opacity:.35}.ro-pres__bar .sep{width:1px;height:20px;background:rgba(255,255,255,.25);margin:0 4px}
    .ro-sl{width:min(1100px,100%);animation:roSl .35s ease}.ro-sl h1{font-size:clamp(2rem,5vw,4rem);font-weight:800;line-height:1.05;margin:12px 0 18px}.ro-sl h2{font-size:clamp(1.5rem,3.2vw,2.6rem);font-weight:800;margin:6px 0 16px}
    .ro-sl__k{text-transform:uppercase;letter-spacing:.08em;font-weight:700;font-size:clamp(.8rem,1.4vw,1rem);color:#F7A81B}
    .ro-sl--port{text-align:center}.ro-sl__logos{display:flex;gap:28px;justify-content:center;align-items:center;margin-bottom:18px}.ro-sl__logos img,.ro-sl__fin{height:clamp(50px,9vh,90px);max-width:40vw;object-fit:contain;background:#fff;border-radius:14px;padding:8px 14px}
    .ro-sl__chip{padding:6px 14px;border-radius:99px;background:rgba(255,255,255,.14);font-weight:600}
    .ro-sl__datos{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:14px}.ro-sl__datos>div{padding:16px 18px;border-radius:16px;background:rgba(255,255,255,.1)}.ro-sl__datos small{display:block;opacity:.75;font-size:clamp(.8rem,1.3vw,1rem)}.ro-sl__datos b{font-size:clamp(1.2rem,2.4vw,1.9rem)}
    .ro-sl__txt{font-size:clamp(1.05rem,2.1vw,1.6rem);line-height:1.45;max-height:62vh;overflow:auto}
    .ro-sl__tb{width:100%;border-collapse:collapse;font-size:clamp(.9rem,1.6vw,1.2rem)}.ro-sl__tb th{background:rgba(247,168,27,.9);color:#2b1036;padding:10px 12px;text-align:left}.ro-sl__tb td{padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.2)}
    .ro-sl--foto{text-align:center}.ro-sl--foto img{max-width:100%;max-height:72vh;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.4)}.ro-sl__pie{margin-top:12px;font-size:clamp(.95rem,1.7vw,1.3rem)}
    @keyframes roSl{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.ro-sl{animation:none}}
    .ro-dpcard[role=button]{cursor:pointer}.ro-dpcard[role=button]:hover{border-color:var(--dw-p)}.ro-oi-n{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--dw-p);color:#fff;font-weight:700;font-size:.8rem;flex:none}
    .ro-nota{display:flex;gap:8px;align-items:flex-start;padding:8px 12px;border-radius:12px;background:rgba(var(--dw-p-rgb),.06);font-size:.84rem}.ro-nota>i{color:var(--dw-p);margin-top:1px}
    .ro-bsoc{max-height:52vh;overflow:auto;display:grid;gap:4px}.ro-bsoc__i{display:flex;align-items:center;gap:10px;text-align:left;padding:8px;border:1px solid var(--bs-border-color);border-radius:12px;background:none;color:inherit}.ro-bsoc__i:hover{border-color:var(--dw-p);background:rgba(var(--dw-p-rgb),.05)}
    .ro-pitem{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:8px 4px;border:0;border-bottom:1px solid var(--bs-border-color);background:none;color:inherit}.ro-pitem:last-child{border-bottom:0}button.ro-pitem:not([disabled]):hover{background:rgba(var(--dw-p-rgb),.05)}
    .ro-pdist{border:2px solid var(--dw-p);background:rgba(var(--dw-p-rgb),.05)}.ro-pdist .fs-6 i{color:var(--dw-p)}
    .ro-pmes{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px}.ro-pmes>div{display:flex;flex-direction:column;padding:6px 8px;border-radius:10px;background:rgba(var(--dw-p-rgb),.04);font-size:.78rem;font-variant-numeric:tabular-nums}.ro-pmes small{font-weight:600;color:var(--bs-secondary-color)}
    .ro-dclubs{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
    .ro-dclub{text-align:left;padding:16px;border-radius:16px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit}.ro-dlogo{display:block;height:64px;max-width:100%;object-fit:contain;object-position:left center;margin:0 0 12px}[data-bs-theme=dark] .ro-dlogo{filter:brightness(1.35)}.ro-dclub:hover{border-color:var(--dw-p)}
    .ro-pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center}.ro-pstats span{display:flex;flex-direction:column;font-size:.72rem;color:var(--bs-secondary-color);background:rgba(var(--dw-p-rgb),.05);border-radius:10px;padding:6px 2px}.ro-pstats b{font-size:1.05rem;color:var(--bs-body-color)}</style>`);
  view.addEventListener('click', (e) => {
    const y = e.target.closest('[data-ay]'); if (y) { anio += Number(y.dataset.ay); return cargar(); }
    if (e.target.closest('[data-vivo]')) return cargar(true);
    if (e.target.closest('[data-foto]')) { anio = foto.anio; return cargar(); }
    const pg = e.target.closest('[data-prog]'); if (pg) { prog = pg.dataset.prog; pintarClubes(); return; }
    const k = e.target.closest('[data-club]'); if (k) detalle(k.dataset.club);
  });
  const hClub = /^#club=([\w-]+)$/.exec(location.hash);
  const ini = /^#(formato|envio)=(\w+)$/.exec(location.hash);   // enlace directo a una solicitud o a un formato
  if (!ini) { await cargar(); if (hClub && t.clubes.some((x) => x.id === hClub[1])) await detalle(hClub[1]); }
  else {
    t = foto = await api('/api/distrito/semanas?n=16'); anio = t.anio;
    if (ini[1] === 'envio') await verEnvio(Number(ini[2]));
    else if (M) { fmt = await api('/api/distrito/formatos'); await editarFormato(fmt.rows.find((x) => x.id === Number(ini[2])) || null); } else pintar();
  }
});
