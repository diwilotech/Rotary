// Socios: arriba la Junta (con su cargo, en el orden oficial) y abajo los demás socios sin cargo. Ficha de cada socio con
// botón «Activar» (genera el certificado de activación para descargar). Certificados propios, plantillas, cartas y documentos oficiales.
DW.ready.then(async (me) => {
  if (!me.pageAllowed) return;
  const { api, esc, toast, modal, confirm } = window.App;
  const C = window.App.Crud;
  const view = document.querySelector('[data-view]'), acciones = document.querySelector('[data-acciones]');
  const RO_ = window.RO, M = me.canManage, RO_APP = me.business.readOnly;
  RO_.correos = !!me.correos;   // correos del club prendidos (si no, solo WhatsApp)
  // Cargos de la junta: la lista la define el distrito; la presidencia solo los asigna
  const CARG = await api('/api/socios/cargos').catch(() => ({ items: [], descripciones: {} })), CARGOS = CARG.items, DESC_CARGO = CARG.descripciones || {};
  let tab = location.hash === '#certificados' || location.hash === '#activacion' ? 'certificados' : 'socios', filtro = '', rows = [], chip = 'todos';
  let vista = (() => { try { return localStorage.getItem('ro_socios_vista') || 'tarjetas'; } catch (_) { return 'tarjetas'; } })();
  RO_.nav(tab, (k) => { tab = k; pintar(); });

  if (M && !RO_APP) acciones.innerHTML = (me.correos ? '<button class="btn btn-light" data-correos title="Correos enviados"><i class="bi bi-envelope-check"></i><span class="d-none d-lg-inline ms-1">Correos</span></button>' : '') + '<button class="btn btn-light" data-registro><i class="bi bi-link-45deg me-1"></i>Enlace de registro</button><button class="btn btn-primary" data-nuevo><i class="bi bi-person-plus me-1"></i>Nuevo socio</button>';
  acciones.querySelector('[data-nuevo]')?.addEventListener('click', () => editar(null));
  acciones.querySelector('[data-registro]')?.addEventListener('click', () => enlaceRegistro());
  acciones.querySelector('[data-correos]')?.addEventListener('click', () => historialCorreos());
  // Correos que el club ha enviado (desde clubes@rotary.diwilo.com) y cupo del día
  async function historialCorreos() {
    let d; try { d = await api('/api/correos/historial'); } catch (x) { toast(x.message, false); return; }
    const EST = { enviado: ['Enviado', '#198754'], fallo: ['Falló', '#dc3545'], sin_servicio: ['Sin servicio', '#6c757d'], omitido: ['Omitido', '#d97706'] };
    window.App.modal(`<div class="modal-header"><h2 class="modal-title h5"><i class="bi bi-envelope-check me-1"></i>Correos del club</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body"><p class="small text-body-secondary">Salen de <b>${esc(d.remitente)}</b> con el nombre del club, solo con las plantillas del distrito y solo a socios y voluntarios con correo. Cada socio elige qué avisos recibe. Hoy: <b>${d.hoy}</b> de ${d.limite} al día.${d.activo ? '' : ' <span class="text-warning-emphasis">El envío aún no está activo en este servidor.</span>'}</p>
      ${d.rows.length ? `<div class="table-responsive"><table class="table table-sm align-middle small mb-0"><thead><tr><th>Fecha</th><th>Socio</th><th>Correo</th><th>Estado</th></tr></thead><tbody>${d.rows.map((x) => { const [l, col] = EST[x.estado] || [x.estado, '#6c757d'];
        return `<tr><td class="text-nowrap">${new Date(x.created_at).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td><td>${esc(x.nombre || x.email)}</td><td>${esc(x.plantilla_nombre)}</td><td><span class="badge" style="background:${col}" title="${esc(x.error || '')}">${l}</span></td></tr>`; }).join('')}</tbody></table></div>`
        : '<p class="text-body-secondary small mb-0">Aún no se han enviado correos.</p>'}</div>`, { size: 'lg' });
  }

  // Enlace de registro: UNO por club y queda guardado (se ve siempre). Cada socio crea su cuenta solo (rol Socio). Cambiarlo invalida el anterior.
  async function enlaceRegistro() {
    const { el } = window.App.modal('<div class="modal-body p-4 text-body-secondary">Cargando…</div>');
    const dibujar = async (st) => {
      const u = st.url, msg = u ? `¡Hola! Regístrate en la app del club ${me.business.etiqueta || me.business.name} con este enlace: ${u}` : '';
      el.querySelector('.modal-content').innerHTML = `<div class="modal-header"><h2 class="modal-title h5"><i class="bi bi-link-45deg me-1"></i>Enlace de registro del club</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
        <div class="modal-body"><p class="small text-body-secondary">Es el mismo enlace para todo el club y queda guardado aquí. Cada socio escribe su nombre, documento, fecha de nacimiento y crea su contraseña. Si su correo ya está en la lista, queda en su ficha; si no, entra como <b>aspirante</b>. Si ya es socio de otro club, puede pasarse a este.</p>
          ${u ? `<div class="input-group mb-2"><input class="form-control" readonly value="${esc(u)}" data-url><button class="btn btn-primary" data-copiar><i class="bi bi-clipboard me-1"></i>Copiar</button></div>
            <a class="btn btn-success w-100" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener"><i class="bi bi-whatsapp me-1"></i>Enviar por WhatsApp</a>
            <p class="small text-body-secondary mt-2 mb-0">Activo desde el ${new Date(st.desde).toLocaleDateString('es-CO')}.</p>`
          : st.activo ? '<p class="mb-0"><i class="bi bi-info-circle me-1"></i>El club tiene un enlace antiguo que no quedó guardado. Crea el enlace fijo para verlo siempre aquí (el antiguo deja de servir).</p>'
          : '<p class="mb-0"><i class="bi bi-slash-circle me-1"></i>El club no tiene enlace de registro.</p>'}</div>
        <div class="modal-footer">${st.activo ? '<button class="btn btn-outline-danger me-auto" data-apagar>Apagar</button>' : ''}
          ${u ? '<button class="btn btn-light" data-cambiar><i class="bi bi-arrow-repeat me-1"></i>Cambiar enlace</button>' : '<button class="btn btn-primary" data-crear>Crear enlace</button>'}</div>`;
      el.querySelector('[data-copiar]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(u); toast('Enlace copiado'); } catch (_) { el.querySelector('[data-url]').select(); } });
      const crear = async (cambiar) => { try { dibujar(await window.App.api('/api/socios/registro', { method: 'POST', body: { cambiar } })); } catch (x) { toast(x.message, false); } };
      el.querySelector('[data-crear]')?.addEventListener('click', () => crear(true));
      el.querySelector('[data-cambiar]')?.addEventListener('click', async () => {
        if (await window.App.confirm({ title: '¿Cambiar el enlace del club?', text: 'El enlace actual deja de servir: quien lo tenga tendrá que pedir el nuevo.', ok: 'Cambiar' })) crear(true); });
      el.querySelector('[data-apagar]')?.addEventListener('click', async () => {
        if (!(await window.App.confirm({ title: '¿Apagar el enlace?', text: 'Nadie más podrá registrarse con él.', ok: 'Apagar' }))) return;
        try { await window.App.api('/api/socios/registro', { method: 'DELETE' }); toast('Enlace apagado'); dibujar({ activo: false }); } catch (x) { toast(x.message, false); } });
    };
    try { dibujar(await window.App.api('/api/socios/registro')); } catch (x) { el.querySelector('.modal-body').textContent = x.message; }
  }

  const campos = (s) => [{ k: 'nombre', label: 'Nombre completo', type: 'text', required: true, full: true },
    { k: 'cargo', label: 'Cargo en la junta (lista del distrito)', type: 'select', options: [['', 'Sin cargo (socio)'], ...[...new Set([...CARGOS, ...(s?.cargo ? [s.cargo] : [])])].map((x) => [x, x])] },
    { k: 'cargo2', label: 'Segundo cargo (si tiene dos)', type: 'select', options: [['', 'Ninguno'], ...[...new Set([...CARGOS, ...(s?.cargo2 ? [s.cargo2] : [])])].map((x) => [x, x])] },
    { k: 'tipo_membresia', label: 'Tipo de membresía', type: 'select', options: Object.entries(RO_.TIPO) }, { k: 'estado', label: 'Estado', type: 'select', options: Object.entries(RO_.ESTADO).map(([k, [, l]]) => [k, l]) },
    { k: 'email', label: 'Correo', type: 'email' }, { k: 'telefono', label: 'Celular', type: 'text' }, { k: 'documento', label: 'Documento', type: 'text' }, { k: 'fecha_nacimiento', label: 'Fecha de nacimiento', type: 'date' },
    { k: 'fecha_ingreso', label: '1 · Ingreso al club', type: 'date' }, { k: 'activado_at', label: '2 · Activación en el club', type: 'date', hint: 'con certificado' },
    { k: 'myrotary_at', label: '3 · Activación en My Rotary', type: 'date' }, { k: 'myrotary_id', label: 'ID de My Rotary', type: 'text', hint: 'su código de socio' }, { k: 'myrotary_url', label: 'Link del socio en My Rotary', type: 'text', hint: 'https://my.rotary.org/…/profile/…' }, { k: 'profesion', label: 'Profesión', type: 'text' }, { k: 'instagram', label: 'Instagram', type: 'text' },
    { k: 'paga_cuota', label: 'Cuotas', type: 'bool', check: 'Paga cuota mensual', default: true }, { k: 'notas', label: 'Notas', type: 'long' }];

  async function editar(s) {
    const out = await C.form({ title: s ? `Editar a ${s.nombre}` : 'Nuevo socio', fields: campos(s), values: s ? { ...s } : { estado: 'activo', tipo_membresia: 'socio', paga_cuota: 1 },
      onDelete: s ? () => api(`/api/socios/socios/${s.id}`, { method: 'DELETE' }) : null });
    if (out === 'deleted') { toast('Socio borrado'); return cargar(); }
    if (!out) return;
    try { await api(s ? `/api/socios/socios/${s.id}` : '/api/socios/socios', { method: s ? 'PATCH' : 'POST', body: out }); toast(s ? 'Guardado' : 'Socio creado'); cargar(); } catch (x) { toast(x.message, false); }
  }

  const certificado = (s) => { location.href = `/api/socios/socios/${s.id}/certificado`; };
  // Activar en el club: pide la fecha (por defecto hoy) y genera el certificado. My Rotary se registra aparte en la ficha.
  async function activar(s) {
    const out = await C.form({ title: `Activar a ${s.nombre} en el club`, fields: [{ k: 'fecha', label: 'Fecha de activación en el club', type: 'date', required: true, hint: 'queda en su certificado' }],
      values: { fecha: C.todayCo() }, okText: 'Activar' });
    if (!out) return false;
    try { await api(`/api/socios/socios/${s.id}/activar`, { method: 'POST', body: out }); toast('Activado en el club: ya tiene su certificado'); await cargar(); return true; } catch (x) { toast(x.message, false); return false; }
  }
  const mrUrl = (s) => (/^https:\/\//i.test(s.myrotary_url || '') ? s.myrotary_url : '#');
  // Las 3 fechas de cada socio
  const fechas = (s) => `<div class="ro-3f">
      <div class="${s.fecha_ingreso ? 'on' : ''}"><i class="bi bi-door-open"></i><span>Ingreso al club</span><b>${s.fecha_ingreso ? C.day(s.fecha_ingreso) : '—'}</b></div>
      <div class="${s.activado_at ? 'on' : ''}"><i class="bi bi-patch-check"></i><span>Activación en el club</span><b>${s.activado_at ? C.day(s.activado_at) : 'Sin activar'}</b></div>
      <div class="${s.myrotary_at || s.myrotary_id || s.myrotary_url ? 'on' : ''}"><i class="bi bi-globe2"></i><span>My Rotary</span><b>${s.myrotary_at ? C.day(s.myrotary_at) : s.myrotary_id || s.myrotary_url ? 'Sin fecha' : 'No está'}</b>${s.myrotary_id ? `<small>ID ${esc(s.myrotary_id)}</small>` : ''}${s.myrotary_url ? `<small><a href="${esc(mrUrl(s))}" target="_blank" rel="noopener">Ver perfil</a></small>` : ''}</div></div>`;

  // Ciclo del socio: lo que le falta para quedar completo (ingreso → activación con certificado → My Rotary, acceso y firma si es junta)
  function pasos(s, R) {
    if (!['activo', 'aspirante'].includes(s.estado) || ['socio_externo', 'voluntario_invitado'].includes(s.tipo_membresia) && !s.junta) return '';
    const p = [];
    if (!s.fecha_ingreso) p.push(['bi-door-open', 'Registrar la fecha de ingreso al club', M ? `data-editar="${s.id}"` : '']);
    if (s.estado === 'aspirante' || s.tipo_membresia === 'aspirante') p.push(['bi-hourglass-split', 'Aspirante: cuando cumpla el proceso, cámbialo a socio y actívalo', M ? `data-editar="${s.id}"` : '']);
    else if (!s.activado) p.push(['bi-patch-check', 'Activarlo en el club (genera su certificado)', M ? `data-activar="${s.id}"` : '']);
    if (!s.myrotary_id && !s.myrotary_at && !s.myrotary_url && s.estado === 'activo') p.push(['bi-globe2', 'Registrarlo en My Rotary', M ? `data-mr="${s.id}"` : '']);
    if (!s.email) p.push(['bi-envelope', 'Falta su correo (sin él no puede entrar a la app)', M ? `data-editar="${s.id}"` : '']);
    else if (!(R && R.acceso)) p.push(['bi-key', 'Darle acceso a la app', '']);
    if (s.junta && !s.tiene_firma) p.push(['bi-pen', 'Falta su firma para los certificados', '']);
    if (!p.length) return '<div class="alert alert-success py-2 small d-flex align-items-center gap-2"><i class="bi bi-check-circle-fill"></i>Ficha completa: no le falta ningún paso.</div>';
    return `<div class="dw-card p-2 mb-3" style="border-left:4px solid var(--bs-warning)"><div class="small fw-semibold mb-1">Le falta (${p.length})</div>
      ${p.map(([i, t, a]) => `<div class="d-flex align-items-center gap-2 small py-1"><i class="bi ${i} text-warning"></i><span class="flex-grow-1">${t}</span>${a && !RO_APP ? `<button type="button" class="btn btn-sm btn-light py-0" ${a}>Hacerlo</button>` : ''}</div>`).join('')}</div>`;
  }

  async function ficha(s0) {
    const { el, m } = modal('<div class="modal-body p-4 text-center text-body-secondary">Cargando…</div>', { size: 'modal-lg' });
    let d; try { d = await api(`/api/socios/socios/${s0.id}/ficha`); } catch (x) { el.querySelector('.modal-body').textContent = x.message; return; }
    const s = d.socio, cu = d.cuota, mio = s.user_id && s.user_id === me.user.id, R0 = rows.find((x) => x.id === s0.id) || s0;
    const linea = (i, t) => (t ? `<div class="d-flex gap-2 small"><i class="bi ${i} text-body-secondary"></i><span>${t}</span></div>` : '');
    el.querySelector('.modal-content').innerHTML = `<div class="modal-header border-0 pb-0"><button type="button" class="btn-close ms-auto" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body pt-0">
        <div class="d-flex gap-3 align-items-center mb-3">${RO_.avatar(s, 84)}<div class="min-w-0"><h2 class="h4 mb-1">${esc(s.nombre)}</h2>
          ${s.junta ? [s.cargo, s.cargo2].filter(Boolean).map((cg) => `<div class="fw-semibold" style="color:var(--dw-p)">${esc(cg)}</div>${DESC_CARGO[cg] ? `<div class="small text-body-secondary">${esc(DESC_CARGO[cg])}</div>` : ''}`).join('') : ''}
          <div class="d-flex flex-wrap gap-1 mt-1">${C.chip(...(RO_.ESTADO[s.estado] || RO_.ESTADO.activo))} <span class="badge rounded-pill text-bg-light">${esc(RO_.TIPO[s.tipo_membresia] || s.tipo_membresia)}</span>
          ${s.activado ? '<span class="badge rounded-pill text-bg-success"><i class="bi bi-patch-check me-1"></i>Activo en el club</span>' : '<span class="badge rounded-pill text-bg-warning">Sin activar</span>'} ${s.myrotary_id || s.myrotary_at || s.myrotary_url ? '<span class="badge rounded-pill text-bg-info"><i class="bi bi-globe2 me-1"></i>En My Rotary</span>' : '<span class="badge rounded-pill text-bg-light border">Sin My Rotary</span>'}</div></div></div>
        ${fechas(s)}
        ${s.documento || s.myrotary_id || s.myrotary_url ? `<div class="d-flex flex-wrap gap-3 small mb-2">${s.documento ? `<span><i class="bi bi-person-vcard me-1 text-body-secondary"></i>Cédula <b>${esc(s.documento)}</b></span>` : ''}${s.myrotary_id ? `<span><i class="bi bi-globe2 me-1 text-body-secondary"></i>ID My Rotary <b>${esc(s.myrotary_id)}</b></span>` : ''}${s.myrotary_url ? `<a href="${esc(mrUrl(s))}" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right me-1"></i>Perfil en My Rotary</a>` : ''}</div>` : ''}
        ${pasos(s, R0)}
        <div class="row g-2 mb-3">
          <div class="col-4"><div class="dw-card p-2 text-center"><div class="fs-4 fw-bold">${d.asistencia.pct ?? '—'}${d.asistencia.pct != null ? '%' : ''}</div><div class="small text-body-secondary">Asistencia (${d.asistencia.presente}/${d.asistencia.total})</div></div></div>
          <div class="col-4"><div class="dw-card p-2 text-center"><div class="fs-4 fw-bold">${d.tareas.filter((t) => t.estado !== 'hecha').length}</div><div class="small text-body-secondary">Tareas abiertas</div></div></div>
          <div class="col-4"><div class="dw-card p-2 text-center"><div class="fs-4 fw-bold ${cu?.saldo ? 'text-danger' : ''}">${cu ? (cu.saldo ? C.money(cu.saldo) : 'Al día') : '—'}</div><div class="small text-body-secondary">Cuotas</div></div></div>
        </div>
        <div class="dw-card p-2 mb-3 d-flex align-items-center gap-2 flex-wrap"><span class="small text-body-secondary">Acceso a la app</span>${accesoBadge(R0)}
          ${M && !RO_APP && R0.acceso && R0.acceso.rol !== 'owner' && s.user_id !== me.user.id ? `<select class="form-select form-select-sm ms-auto" style="width:auto" data-rol aria-label="Tipo de acceso"><option value="admin" ${R0.acceso.rol === 'admin' ? 'selected' : ''}>Junta: ve y edita todo</option><option value="staff" ${R0.acceso.rol === 'staff' ? 'selected' : ''}>Socio: lo del club y lo suyo</option></select>
            ${R0.acceso.estado === 'invitado' ? '<button class="btn btn-sm btn-light" data-reinv><i class="bi bi-link-45deg"></i> Enlace</button>' : '<button class="btn btn-sm btn-light" data-reinv data-reset="1"><i class="bi bi-key"></i> Restablecer contraseña</button>'}` : ''}
          ${M && !RO_APP && !R0.acceso ? `<span class="ms-auto d-flex gap-1"><button class="btn btn-sm btn-success" data-wa-f><i class="bi bi-whatsapp me-1"></i>${s.invita_at ? 'Reenviar' : 'Invitar'}</button>${me.correos ? '<button class="btn btn-sm btn-primary" data-mail-f><i class="bi bi-envelope-at me-1"></i>Por correo</button>' : ''}</span>${s.invita_at ? `<span class="small text-body-secondary w-100">Enlace enviado el ${C.day(new Date(s.invita_at).toISOString().slice(0, 10))}, aún no entra.</span>` : ''}` : ''}</div>
        ${s.telefono || s.email ? `<div class="ro-contacto mb-2">${s.telefono && RO_.telWA(s.telefono) ? `<a href="https://wa.me/${RO_.telWA(s.telefono)}" target="_blank" rel="noopener" style="--c:#25D366"><i class="bi bi-whatsapp"></i>WhatsApp</a>` : ''}${s.telefono ? `<a href="tel:${esc(String(s.telefono).replace(/[^\d+]/g, ''))}" style="--c:#0d6efd"><i class="bi bi-telephone"></i>${esc(s.telefono)}</a>` : ''}${s.email ? `<a href="mailto:${esc(s.email)}" style="--c:#17458F"><i class="bi bi-envelope"></i>${esc(s.email)}</a>` : ''}</div>` : ''}
        ${mio && me.correos ? '<div data-avisos-w class="dw-card p-2 mb-3"><div class="small fw-semibold mb-1"><i class="bi bi-bell me-1"></i>Mis avisos por correo</div><div data-avisos><span class="small text-body-secondary">Cargando…</span></div></div>' : ''}
        <div class="d-grid gap-1 mb-3">${linea('bi-briefcase', esc(s.profesion || ''))}${linea('bi-instagram', esc(s.instagram || ''))}</div>
        <div class="ro-h mt-0">Cargos y certificados</div><div class="small text-body-secondary mb-1">Su activación y los cargos de junta y reconocimientos que ha tenido en el club, cada uno con su certificado.</div>
        <div class="d-grid gap-1 mb-3">${s.activado ? `<a class="ro-certl" href="/api/socios/socios/${s.id}/certificado"><i class="bi bi-patch-check"></i><span class="flex-grow-1">Activación en el club</span><span class="small text-body-secondary">${C.day(s.activado_at)}</span></a>` : ''}
          ${(d.certificados || []).map((k) => `<a class="ro-certl" href="/api/socios/certificados/${k.id}"><i class="bi ${k.tipo === 'junta' ? 'bi-person-badge' : 'bi-award'}"></i><span class="flex-grow-1">${esc(k.tipo === 'junta' ? `${k.cargo || 'Junta'}${k.anio ? ` ${k.anio}-${k.anio + 1}` : ''}` : k.titulo || 'Reconocimiento')}</span><span class="small text-body-secondary">${C.day(k.fecha)}</span></a>`).join('')}
          ${!s.activado && !(d.certificados || []).length ? '<span class="small text-body-secondary">Aún no tiene certificados.</span>' : ''}</div>
        <div class="ro-h mt-0">Documentos oficiales del socio</div><div class="d-grid gap-1 mb-3">${(d.documentos || []).map((k) => {
          const estado = { solicitado: 'Solicitud pendiente', emitido: 'Expedida', rechazado: 'No aprobada', recibido: 'Recibida' }[k.estado] || k.estado;
          const href = k.estado === 'recibido' ? `/api/socios/documentos/${k.id}/archivo` : k.estado === 'emitido' ? `/api/socios/documentos/${k.id}` : '';
          return href ? `<a class="ro-certl" href="${href}"><i class="bi ${k.estado === 'recibido' ? 'bi-paperclip' : 'bi-file-earmark-text'}"></i><span class="flex-grow-1">${esc(k.titulo)}</span><span class="small text-body-secondary">${estado} · ${C.day(k.fecha)}</span></a>`
            : `<div class="ro-certl"><i class="bi bi-hourglass-split"></i><span class="flex-grow-1">${esc(k.titulo)}</span><span class="small text-body-secondary">${estado}</span></div>`;
        }).join('') || '<span class="small text-body-secondary">Aún no tiene documentos adicionales.</span>'}</div>
        ${d.tareas.length ? `<div class="ro-h mt-0">Tareas</div><ul class="list-unstyled small mb-0">${d.tareas.slice(0, 8).map((t) => `<li class="d-flex gap-2 py-1 border-bottom"><i class="bi ${t.estado === 'hecha' ? 'bi-check-circle-fill text-success' : 'bi-circle'}"></i><span class="flex-grow-1">${esc(t.titulo)}</span><span class="text-body-secondary">${t.fecha_limite ? C.day(t.fecha_limite) : ''}</span></li>`).join('')}</ul>` : ''}
      </div>
      <div class="modal-footer border-0 flex-wrap gap-2 justify-content-start">
        ${s.activado ? (M || mio ? '<button class="btn btn-outline-primary" data-cert><i class="bi bi-download me-1"></i>Descargar activación</button>' : '') : M && !RO_APP ? '<button class="btn btn-primary" data-act><i class="bi bi-patch-check me-1"></i>Activar</button>' : ''}
        ${M && !RO_APP ? `<button class="btn btn-light" data-edit><i class="bi bi-pencil me-1"></i>Editar</button><button class="btn btn-light" data-foto><i class="bi bi-camera me-1"></i>Foto</button>${s.junta ? `<button class="btn btn-light" data-firma><i class="bi bi-pen me-1"></i>${R0.tiene_firma ? 'Cambiar firma' : 'Firma'}</button>` : ''}${s.user_id ? '' : '<button class="btn btn-light" data-acceso><i class="bi bi-key me-1"></i>Dar acceso a la app</button>'}` : ''}
      </div>`;
    const on = (sel, f) => el.querySelector(sel)?.addEventListener('click', f);
    on('[data-wa-f]', () => RO_.invitar(s, club, cargar, 'whatsapp'));
    on('[data-mail-f]', () => RO_.invitar(s, club, cargar, 'correo'));
    // Mis avisos por correo (solo en mi propia ficha)
    const av = el.querySelector('[data-avisos]');
    if (av) api('/api/socios/mis-correos').then((d) => {
      const pintarAv = (cats) => { av.innerHTML = cats.map((x) => `<label class="form-check form-switch mb-1"><input class="form-check-input" type="checkbox" data-av="${esc(x.k)}" ${x.on ? 'checked' : ''} ${x.fija ? 'disabled' : ''}><span class="form-check-label small"><b>${esc(x.nombre)}</b> · <span class="text-body-secondary">${esc(x.desc)}</span></span></label>`).join('')
        + `<div class="small text-body-secondary mt-1">${d.email ? `Llegan a <b>${esc(d.email)}</b> desde ${esc(d.remitente)}.` : 'Tu ficha no tiene correo: pídele a la junta que lo agregue.'}</div>`; };
      pintarAv(d.categorias);
      av.addEventListener('change', async () => {
        const on = Object.fromEntries([...av.querySelectorAll('[data-av]')].map((i) => [i.dataset.av, i.checked]));
        try { const r = await api('/api/socios/mis-correos', { method: 'PUT', body: { on } }); pintarAv(r.categorias); toast('Avisos actualizados'); } catch (x) { toast(x.message, false); }
      });
    }).catch(() => { av.closest('[data-avisos-w]')?.remove(); });
    on('[data-cert]', () => certificado(s));
    on('[data-firma]', async () => { m.hide(); if (await RO_.firmar(`/api/socios/socios/${s.id}/firma`, { titulo: `Firma de ${s.nombre}`, actual: R0.tiene_firma ? `/api/socios/firma/${s.id}?v=${Date.now()}` : null })) cargar(); });
    on('[data-act]', async () => { if (await activar(s)) { m.hide(); ficha(s); } });
    // Botones «Hacerlo» de los pasos pendientes
    el.querySelectorAll('[data-activar]').forEach((b) => b.addEventListener('click', async () => { if (await activar(s)) { m.hide(); ficha(s); } }));
    el.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => { m.hide(); editar(rows.find((x) => x.id === s.id) || s); }));
    el.querySelectorAll('[data-mr]').forEach((b) => b.addEventListener('click', async () => { m.hide(); await myRotary(rows.find((x) => x.id === s.id) || s); }));
    on('[data-edit]', () => { m.hide(); editar(rows.find((x) => x.id === s.id) || s); });
    on('[data-foto]', async () => { const f = await RO_.elegirArchivo('image/*'); if (!f) return; try { await RO_.subir(`/api/socios/socios/${s.id}/foto`, f); toast('Foto actualizada'); m.hide(); await cargar(); ficha(s); } catch (x) { toast(x.message, false); } });
    el.querySelector('[data-rol]')?.addEventListener('change', async (e) => {
      try { await api(`/api/team/${s.user_id}`, { method: 'PATCH', body: { role: e.target.value } }); toast(`Ahora tiene acceso de ${ROL[e.target.value][0]}`); await cargar(); } catch (x) { toast(x.message, false); }
    });
    on('[data-reinv]', async () => { try { const r = await api(`/api/team/${s.user_id}/invite`, { method: 'POST', body: {} }); const rs = !!el.querySelector('[data-reinv]')?.dataset.reset; await navigator.clipboard?.writeText(r.invite_url); toast(rs ? 'Enlace para restablecer la contraseña copiado: envíaselo' : 'Enlace de invitación copiado'); } catch (x) { toast(x.message, false); } });
    on('[data-acceso]', async () => {
      try {
        const r = await api(`/api/socios/socios/${s.id}/acceso`, { method: 'POST', body: {} });
        if (!r.invite_url) { toast('Listo. Ya tiene cuenta: entra con su contraseña o con Google.'); el.querySelector('[data-acceso]').remove(); return; }
        el.querySelector('.modal-footer').insertAdjacentHTML('beforeend', `<div class="w-100 small">Envíale este enlace para que cree su contraseña:<div class="input-group mt-1"><input class="form-control form-control-sm" readonly value="${esc(r.invite_url)}"><button class="btn btn-sm btn-primary" data-copiar>Copiar</button></div></div>`);
        el.querySelector('[data-copiar]').onclick = () => navigator.clipboard?.writeText(r.invite_url).then(() => toast('Enlace copiado'));
        el.querySelector('[data-acceso]').remove();
      } catch (x) { toast(x.message, false); }
    });
  }

  // Sin acceso: botoncito verde de WhatsApp en la tarjeta para mandarle su enlace personal de ingreso
  const club = me.business.etiqueta || me.business.name;
  const invitable = (s) => M && !RO_APP && !s.acceso && ['activo', 'aspirante'].includes(s.estado);
  const conWA = (s, html) => (invitable(s)
    ? `<div class="ro-wa-w">${html}<button type="button" class="ro-wa" data-wa="${s.id}" title="${s.invita_at ? 'Reenviar' : 'Enviar'} su enlace de ingreso" aria-label="Enviar a ${esc(s.nombre)} su enlace de ingreso">${s.activado && s.estado === 'activo' ? '<i class="bi bi-patch-check-fill ok" title="Activado"></i>' : ''}<i class="bi bi-chat-dots-fill"></i></button></div>` : html);
  // Nombre en tarjetas y tabla: el principal que eligió (nombre + apellido). Con «Nombres completos»: nombres arriba y apellidos abajo, más pequeño.
  // Si la ficha no tiene los nombres por partes (se creó con el nombre en un solo campo), se ve el nombre completo.
  let completos = (() => { try { return localStorage.getItem('ro_socios_completos') === '1'; } catch (_) { return false; } })();
  const nombreVer = (s, cls = '') => {
    if (!s.primer_nombre || !s.primer_apellido) return `<b class="${cls}">${esc(s.nombre)}</b>`;
    if (!completos) return `<b class="${cls}" title="${esc(s.nombre)}">${esc(`${s.nombre_usual || s.primer_nombre} ${s.apellido_usual || s.primer_apellido}`)}</b>`;
    return `<span class="${cls}"><b class="d-block text-truncate">${esc([s.primer_nombre, s.segundo_nombre].filter(Boolean).join(' '))}</b><small class="d-block text-truncate text-body-secondary">${esc([s.primer_apellido, s.segundo_apellido].filter(Boolean).join(' '))}</small></span>`;
  };
  const tarjetaJunta = (s) => conWA(s, `<button type="button" class="ro-jcard" data-id="${s.id}">${RO_.avatar(s, 76)}${nombreVer(s)}<span class="cargo" title="${esc([s.cargo, s.cargo2].filter(Boolean).map((cg) => DESC_CARGO[cg] || cg).join('\n'))}">${esc(s.cargos || s.cargo)}</span>${accesoBadge(s)}${s.activado ? '' : '<span class="badge rounded-pill text-bg-warning">Sin activar</span>'}</button>`);
  const tarjetaSocio = (s) => conWA(s, `<button type="button" class="ro-scard" data-id="${s.id}">${RO_.avatar(s, 44)}<span class="flex-grow-1 min-w-0">${nombreVer(s, 'd-block text-truncate')}<span class="d-flex align-items-center flex-wrap gap-2 mt-1"><span class="small text-body-secondary">${esc(RO_.TIPO[s.tipo_membresia] || '')}</span>${accesoBadge(s)}</span></span>${s.estado !== 'activo' ? C.chip(...(RO_.ESTADO[s.estado] || RO_.ESTADO.activo)) : s.activado && !invitable(s) ? '<i class="bi bi-patch-check-fill text-success" title="Activado"></i>' : ''}</button>`);

  // Acceso a la app: Presidencia (owner) · Junta (admin, ve y edita todo) · Socio (staff, ve lo del club y lo suyo) · invitado · sin acceso
  const ROL = { owner: ['Acceso completo', 'bi-shield-fill-check', '#7c3aed'], admin: ['Junta', 'bi-shield-check', '#0284c7'], staff: ['Socio', 'bi-person-badge', '#16a34a'] };
  const accesoBadge = (s) => { if (!s.acceso) return '<span class="ro-acc" style="--c:#94a3b8"><i class="bi bi-slash-circle"></i>Sin acceso</span>';
    const [l, i, c] = ROL[s.acceso.rol] || ROL.staff; return `<span class="ro-acc" style="--c:${c}"><i class="bi ${i}"></i>${l}${s.acceso.estado === 'invitado' ? ' · invitado' : ''}</span>`; };
  // [tipo, título, nota, ícono]. La junta (con cargo) va aparte, arriba.
  const GRUPOS = [['socio', 'Socios', 'miembros del club', 'bi-person-check'], ['honorario', 'Honorarios', '', 'bi-star'], ['aspirante', 'Aspirantes', 'en proceso de ingreso', 'bi-hourglass-split'],
    ['socio_externo', 'Socios externos', 'entran a la app, pero no son socios del club', 'bi-box-arrow-in-right'], ['voluntario_invitado', 'Voluntarios invitados', 'apoyan sin ser socios', 'bi-hand-thumbs-up']];
  // Filtros rápidos con conteo. Externos y voluntarios van plegados (no son socios del club) salvo que se filtre por ellos o se busque.
  const grupo = (s) => (s.estado === 'aspirante' ? 'aspirante' : s.tipo_membresia || 'socio');
  const vivo = (s) => ['activo', 'aspirante'].includes(s.estado);
  const miembro = (s) => s.junta || ['socio', 'honorario'].includes(grupo(s));
  const CHIPS = [['todos', 'Todos', (s) => vivo(s)], ['junta', 'Junta', (s) => vivo(s) && s.junta], ['socios', 'Socios', (s) => vivo(s) && !s.junta && ['socio', 'honorario'].includes(grupo(s))],
    ['aspirantes', 'Aspirantes', (s) => vivo(s) && !s.junta && grupo(s) === 'aspirante'], ['externos', 'Externos', (s) => vivo(s) && !s.junta && grupo(s) === 'socio_externo'],
    ['voluntarios', 'Voluntarios', (s) => vivo(s) && !s.junta && grupo(s) === 'voluntario_invitado'], ['sin_activar', 'Sin activar', (s) => s.estado === 'activo' && miembro(s) && !s.activado],
    ['sin_acceso', 'Sin acceso', (s) => vivo(s) && miembro(s) && !s.acceso], ['inactivos', 'Inactivos', (s) => !vivo(s)]];
  const PLEGADOS = new Set(['socio_externo', 'voluntario_invitado']);
  function pintarSocios() {
    const q = filtro.toLowerCase(), f0 = rows.filter((s) => !q || `${s.nombre} ${s.cargo || ''} ${s.cargo2 || ''} ${s.profesion || ''}`.toLowerCase().includes(q));
    const regla = (CHIPS.find((c) => c[0] === chip) || CHIPS[0])[2];
    view.querySelector('[data-chips]').innerHTML = CHIPS.map(([k, l, fn]) => { const n = f0.filter(fn).length; return n || k === chip || k === 'todos'
      ? `<button type="button" class="btn btn-sm rounded-pill ${k === chip ? 'btn-primary' : 'btn-light'}" data-chip="${k}">${l} <span class="badge rounded-pill ${k === chip ? 'text-bg-light' : 'text-bg-secondary'}">${n}</span></button>` : ''; }).join('')
      + `<button type="button" class="btn btn-sm ${completos ? 'btn-primary' : 'btn-light'} ms-auto" data-completos aria-pressed="${completos}" title="Ver todos los nombres y apellidos"><i class="bi bi-person-lines-fill"></i><span class="d-none d-sm-inline ms-1">Nombres completos</span></button>`
      + `<div class="btn-group btn-group-sm" role="group" aria-label="Vista"><button type="button" class="btn ${vista === 'tarjetas' ? 'btn-primary' : 'btn-light'}" data-vista="tarjetas" title="Tarjetas"><i class="bi bi-grid-3x2-gap"></i></button><button type="button" class="btn ${vista === 'tabla' ? 'btn-primary' : 'btn-light'}" data-vista="tabla" title="Tabla"><i class="bi bi-table"></i></button></div>`;
    const f = chip === 'todos' ? f0 : f0.filter(regla);
    const L = view.querySelector('[data-lista]');
    if (!rows.length) { L.innerHTML = window.App.empty('bi-people', 'Aún no hay socios. Crea la junta y los socios del club.'); return; }
    if (!f.length) { L.innerHTML = window.App.empty('bi-search', 'Nadie con ese filtro.'); return; }
    if (vista === 'tabla') {
      const orden = [...f].sort((a, b) => (a.junta ? a.orden_cargo : 99) - (b.junta ? b.orden_cargo : 99) || a.nombre.localeCompare(b.nombre));
      L.innerHTML = `<div class="dw-card p-0 table-responsive"><table class="table dw-table align-middle mb-0"><thead><tr><th>Nombre</th><th>Cargo / tipo</th><th>Estado</th><th>Ingreso</th><th>Activación</th><th>My Rotary</th><th>Acceso</th></tr></thead><tbody>
        ${orden.map((s) => `<tr data-id="${s.id}" style="cursor:pointer"><td><div class="d-flex align-items-center gap-2">${RO_.avatar(s, 30)}${nombreVer(s)}</div></td>
          <td>${s.junta ? esc(s.cargos || s.cargo) : esc(RO_.TIPO[s.tipo_membresia] || '')}</td><td>${C.chip(...(RO_.ESTADO[s.estado] || RO_.ESTADO.activo))}</td>
          <td data-order="${esc(s.fecha_ingreso || '')}">${s.fecha_ingreso ? C.day(s.fecha_ingreso) : '—'}</td><td data-order="${esc(s.activado_at || '')}">${s.activado ? C.day(s.activado_at) : miembro(s) ? '<span class="badge text-bg-warning">Sin activar</span>' : '—'}</td>
          <td>${s.myrotary_id ? esc(s.myrotary_id) : '—'}</td><td>${accesoBadge(s)}</td></tr>`).join('')}</tbody></table></div>`;
      return;
    }
    const vivos = f.filter(vivo);
    const junta = vivos.filter((s) => s.junta).sort((a, b) => a.orden_cargo - b.orden_cargo || a.nombre.localeCompare(b.nombre));
    const demas = vivos.filter((s) => !s.junta).sort((a, b) => a.nombre.localeCompare(b.nombre));
    const otros = f.filter((s) => !vivo(s));
    // Después de la junta, un grupo por tipo: los socios del club primero y los externos e invitados al final (plegados)
    const bloques = GRUPOS.map(([k, titulo, nota, ic]) => [k, titulo, nota, ic, demas.filter((s) => grupo(s) === k)]).filter(([, , , , l]) => l.length);
    const abierto = (k) => !PLEGADOS.has(k) || q || chip !== 'todos';
    const cab = (t, nota, ic, n) => `<i class="bi ${ic} me-1"></i>${t} (${n})${nota ? ` <span class="fw-normal" style="text-transform:none;letter-spacing:0">· ${nota}</span>` : ''}`;
    L.innerHTML = (junta.length ? `<div class="ro-h mt-0"><i class="bi bi-award me-1"></i>Junta directiva (${junta.length})</div><div class="ro-junta">${junta.map(tarjetaJunta).join('')}</div>` : '')
      + bloques.map(([k, t, nota, ic, l]) => `<details class="ro-grupo" ${abierto(k) ? 'open' : ''}><summary class="ro-h">${cab(t, nota, ic, l.length)}</summary><div class="ro-socios">${l.map(tarjetaSocio).join('')}</div></details>`).join('')
      + (otros.length ? `<details class="mt-3" ${chip === 'inactivos' ? 'open' : ''}><summary class="ro-h d-inline-block">Inactivos y retirados (${otros.length})</summary><div class="ro-socios mt-2">${otros.map(tarjetaSocio).join('')}</div></details>` : '');
  }

  async function myRotary(s) {
    const out = await C.form({ title: `My Rotary · ${s.nombre}`, fields: [{ k: 'myrotary_id', label: 'ID de My Rotary', type: 'text' }, { k: 'myrotary_url', label: 'Link del socio en My Rotary', type: 'text' }, { k: 'myrotary_at', label: 'Fecha de activación en My Rotary', type: 'date' }],
      values: { myrotary_id: s.myrotary_id || '', myrotary_url: s.myrotary_url || '', myrotary_at: s.myrotary_at || '' }, okText: 'Guardar' });
    if (!out) return;
    try { await api(`/api/socios/socios/${s.id}`, { method: 'PATCH', body: { myrotary_id: out.myrotary_id || null, myrotary_url: out.myrotary_url || null, myrotary_at: out.myrotary_at || null } }); toast('My Rotary actualizado'); await cargar(); } catch (x) { toast(x.message, false); }
  }

  /* ---------- Certificados: activación (de cada socio), junta del año y reconocimientos ---------- */
  const RECONOC = ['Socio del año', 'Compromiso con el servicio', 'Liderazgo', 'Mejor proyecto del año', 'Compañerismo', 'Mérito rotario'];
  const PLANTILLAS_BASE = [
    { nombre: 'Activación (modelo actual)', titulo: 'Certificado de activación', texto: 'Por haber ingresado a {club} y cumplido con todo lo necesario para ser socio del club, comprometido con el servicio, el compañerismo y el liderazgo que promueve Rotary International.' },
    { nombre: 'Servicio en junta (modelo actual)', titulo: 'Certificado de servicio', texto: 'Por haber servido como {cargo} de {club} durante el año rotario {anio}, con compromiso, liderazgo y espíritu de servicio.' },
    { nombre: 'Reconocimiento (modelo actual)', titulo: 'Reconocimiento al servicio', texto: 'Por su compromiso con el servicio y su aporte a {club}.' },
  ];
  const TIPOS_DOCUMENTO = { activacion: 'Constancia de activación', patrocinio: 'Solicitud de patrocinio o presentación', agradecimiento: 'Carta de agradecimiento',
    recomendacion: 'Carta de recomendación', renuncia_cargo: 'Renuncia al cargo', renuncia_club: 'Renuncia al club', recibida_otro_club: 'Carta recibida de otro club', otro: 'Solicitud de carta' };
  let filtroCert = (() => { try { return localStorage.getItem('ro_certificados_filtro') || ''; } catch (_) { return ''; } })();

  async function administrarPlantillas() {
    const { el } = modal('<div class="modal-body p-4 text-body-secondary">Cargando plantillas…</div>', { size: 'modal-lg' });
    const camposPlantilla = (p) => [{ k: 'nombre', label: 'Nombre para identificarla', type: 'text', required: true },
      { k: 'titulo', label: 'Título que saldrá en el certificado', type: 'text', required: true },
      { k: 'texto', label: 'Texto del certificado', type: 'long', required: true, full: true, hint: 'Puedes usar {socio}, {club}, {cargo}, {anio} y {fecha}.' }];
    const guardarPlantilla = async (p, duplicar = false) => {
      const out = await C.form({ title: p ? (duplicar ? 'Duplicar plantilla' : 'Editar plantilla') : 'Nueva plantilla', fields: camposPlantilla(p),
        values: p ? { ...p, nombre: duplicar ? `Copia de ${p.nombre}` : p.nombre } : {}, okText: 'Guardar plantilla' });
      if (!out) return;
      try {
        await api(p && !duplicar ? `/api/socios/certificados/plantillas/${p.id}` : '/api/socios/certificados/plantillas', { method: p && !duplicar ? 'PATCH' : 'POST', body: out });
        toast(duplicar || !p ? 'Plantilla creada sin cambiar las anteriores' : 'Plantilla guardada');
        await pintar();
      } catch (x) { toast(x.message, false); }
    };
    const pintar = async () => {
      let propias;
      try { propias = (await api('/api/socios/certificados/plantillas')).rows; }
      catch (x) { el.querySelector('.modal-content').innerHTML = `<div class="modal-body">${esc(x.message)}</div>`; return; }
      el.querySelector('.modal-content').innerHTML = `<div class="modal-header"><h2 class="modal-title h5">Plantillas de certificados</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
        <div class="modal-body"><p class="small text-body-secondary">Los modelos actuales no se reemplazan. Duplica uno para crear tu versión. Variables: {socio}, {club}, {cargo}, {anio}, {fecha}.</p>
        <div class="d-grid gap-2">${PLANTILLAS_BASE.map((p, i) => `<div class="d-flex align-items-center gap-2 border rounded-3 p-2"><span class="flex-grow-1"><b>${esc(p.nombre)}</b><span class="small text-body-secondary d-block">Modelo integrado; no se puede borrar</span></span><button class="btn btn-sm btn-outline-primary" data-dup-base="${i}">Duplicar</button></div>`).join('')}
        ${propias.map((p) => `<div class="d-flex align-items-center gap-2 border rounded-3 p-2"><span class="flex-grow-1"><b>${esc(p.nombre)}</b><span class="small text-body-secondary d-block">${esc(p.titulo)}</span></span><button class="btn btn-sm btn-light" data-edit-tpl="${p.id}" aria-label="Editar"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-light text-danger" data-delete-tpl="${p.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button></div>`).join('') || '<div class="small text-body-secondary">Aún no has creado plantillas propias.</div>'}</div>
        <button class="btn btn-primary mt-3" data-new-tpl><i class="bi bi-plus-lg me-1"></i>Nueva plantilla</button></div>`;
      el.onclick = async (e) => {
        if (e.target.closest('[data-new-tpl]')) return guardarPlantilla(null);
        const dup = e.target.closest('[data-dup-base]'); if (dup) return guardarPlantilla(PLANTILLAS_BASE[+dup.dataset.dupBase], true);
        const edit = e.target.closest('[data-edit-tpl]'); if (edit) return guardarPlantilla(propias.find((p) => String(p.id) === edit.dataset.editTpl));
        const del = e.target.closest('[data-delete-tpl]');
        if (del && await confirm({ title: '¿Borrar esta plantilla?', text: 'Los certificados ya expedidos no cambiarán.', ok: 'Borrar' })) {
          try { await api(`/api/socios/certificados/plantillas/${del.dataset.deleteTpl}`, { method: 'DELETE' }); toast('Plantilla borrada'); await pintar(); } catch (x) { toast(x.message, false); }
        }
      };
    };
    await pintar();
  }

  async function expedirPlantilla() {
    let plantillas;
    try { plantillas = (await api('/api/socios/certificados/plantillas')).rows; } catch (x) { return toast(x.message, false); }
    if (!plantillas.length) return toast('Primero duplica o crea una plantilla', false);
    const elegibles = rows.filter((s) => ['activo', 'aspirante'].includes(s.estado));
    if (!elegibles.length) return toast('No hay socios activos o aspirantes para expedir un certificado', false);
    const out = await C.form({ title: 'Expedir certificado desde plantilla', fields: [
      { k: 'socio_id', label: 'Socio', type: 'select', required: true, options: elegibles.map((s) => [s.id, s.nombre]) },
      { k: 'plantilla_id', label: 'Plantilla', type: 'select', required: true, options: plantillas.map((p) => [p.id, p.nombre]) },
      { k: 'fecha', label: 'Fecha de expedición', type: 'date', required: true },
    ], values: { fecha: C.todayCo() }, okText: 'Expedir' });
    if (!out) return;
    try {
      const r = await api('/api/socios/certificados', { method: 'POST', body: { ...out, tipo: 'plantilla' } });
      location.href = `/api/socios/certificados/${r.id}`;
    } catch (x) { toast(x.message, false); }
  }

  async function pintarCertificados() {
    const el = view.querySelector('[data-lista]'); el.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    let ks = [], documentos = [];
    try { [ks, documentos] = await Promise.all([api('/api/socios/certificados').then((x) => x.rows), api('/api/socios/documentos').then((x) => x.rows)]); }
    catch (x) { el.innerHTML = `<div class="dw-card">${esc(x.message)}</div>`; return; }
    const hoy = C.todayCo(), anioR = +hoy.slice(5, 7) >= 7 ? +hoy.slice(0, 4) : +hoy.slice(0, 4) - 1;
    // Las activaciones viven en cada socio: se suman a la lista para ver todos los certificados juntos
    const acts = rows.filter((s) => s.activado).map((s) => ({ act: true, id: s.id, socio_id: s.id, socio: s.nombre, tipo: 'activacion', fecha: s.activado_at, clase: 'cert' }));
    const propios = rows.find((s) => s.user_id === me.user.id);
    if (!propios || !['mios', 'todos'].includes(filtroCert)) filtroCert = propios ? 'mios' : 'todos';
    const opciones = propios ? `<option value="mios" ${filtroCert === 'mios' ? 'selected' : ''}>Solo los míos · todos los años</option>` : '';
    const todos = [...acts, ...ks.map((k) => ({ ...k, clase: 'cert' })), ...documentos.map((k) => ({ ...k, clase: 'doc' }))]
      .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || a.socio.localeCompare(b.socio));
    const lista = filtroCert === 'mios' && propios ? todos.filter((k) => k.socio_id === propios.id) : todos;
    const porActivar = rows.filter((s) => !s.activado && ['activo', 'aspirante'].includes(s.estado) && (s.junta || ['socio', 'honorario', 'aspirante'].includes(s.tipo_membresia)));
    const tipoTxt = (k) => k.clase === 'doc' ? `${TIPOS_DOCUMENTO[k.tipo] || 'Documento'} · ${k.titulo}` :
      (k.tipo === 'activacion' ? 'Certificado de activación' : k.tipo === 'junta' ? `Junta ${k.anio}-${k.anio + 1}${k.cargo ? ` · ${k.cargo}` : ''}` : `${k.tipo === 'plantilla' ? 'Certificado' : 'Reconocimiento'} · ${k.titulo}`);
    const PUEDE = M && !RO_APP;
    el.innerHTML = `<div class="d-flex flex-wrap gap-2 mb-3 ro-acc">
        ${PUEDE ? `<button class="btn btn-light" data-plantillas><i class="bi bi-files me-1"></i>Plantillas</button><button class="btn btn-outline-primary" data-expedir-plantilla><i class="bi bi-award me-1"></i>Expedir desde plantilla</button>` : ''}
        ${PUEDE ? `<button class="btn btn-primary" data-cact><i class="bi bi-patch-check me-1"></i>Nueva activación</button>` : ''}
        <a class="btn btn-outline-primary" href="/api/socios/club/certificado"><i class="bi bi-building-check me-1"></i>Certificado del club</a>
        ${PUEDE ? `<button class="btn btn-light" data-cclub><i class="bi bi-pencil me-1"></i>Datos del club</button>
        <button class="btn btn-outline-primary" data-cjunta><i class="bi bi-people-fill me-1"></i>Expedir a la junta ${anioR}-${anioR + 1}</button>
        <button class="btn btn-outline-primary" data-creco><i class="bi bi-award-fill me-1"></i>Nuevo reconocimiento</button>` : ''}</div>
        <label class="d-flex align-items-center gap-2 ms-auto small">Mostrar
          <select class="form-select form-select-sm w-auto" data-filtro-cert>${opciones}${PUEDE ? '<option value="todos">Todos los socios</option>' : ''}</select></label>
      ${lista.length ? window.App.table([{ label: 'Socio', main: true, html: (k) => esc(k.socio) }, { label: 'Certificado / documento', html: (k) => `<i class="bi ${k.clase === 'doc' ? 'bi-file-earmark-text text-info' : k.tipo === 'activacion' ? 'bi-patch-check text-success' : k.tipo === 'junta' ? 'bi-people-fill text-primary' : 'bi-award-fill text-warning'} me-1"></i>${esc(tipoTxt(k))}${k.clase === 'doc' ? ` <span class="badge ${k.estado === 'emitido' || k.estado === 'recibido' ? 'text-bg-success' : k.estado === 'rechazado' ? 'text-bg-danger' : 'text-bg-warning'}">${k.estado === 'solicitado' ? 'En revisión' : k.estado === 'recibido' ? 'Recibida' : k.estado === 'emitido' ? 'Expedida' : 'No aprobada'}</span>` : ''}` }, { label: 'Fecha', html: (k) => C.day(k.fecha) },
        { label: '', cls: 'text-end text-nowrap', html: (k) => k.clase === 'doc'
          ? k.estado === 'recibido' ? `<a class="btn btn-sm btn-outline-primary" href="/api/socios/documentos/${k.id}/archivo"><i class="bi bi-paperclip me-1"></i>Abrir</a>`
            : k.estado === 'emitido' ? `<a class="btn btn-sm btn-outline-primary" href="/api/socios/documentos/${k.id}"><i class="bi bi-download me-1"></i>Ver / PDF</a>`
              : PUEDE ? `<button class="btn btn-sm btn-primary" data-doc-emit="${k.id}">Revisar</button> <button class="btn btn-sm btn-light text-danger" data-doc-rechazar="${k.id}">Rechazar</button>` : '—'
          : k.act ? `<a class="btn btn-sm btn-outline-primary" href="/api/socios/socios/${k.id}/certificado"><i class="bi bi-download me-1"></i>Ver</a>`
            : `<a class="btn btn-sm btn-outline-primary" href="/api/socios/certificados/${k.id}"><i class="bi bi-download me-1"></i>Ver</a>${PUEDE ? ` <button class="btn btn-sm btn-light" data-cborrar="${k.id}" aria-label="Borrar"><i class="bi bi-trash"></i></button>` : ''}` }], lista)
        : window.App.empty('bi-award', filtroCert === 'mios' ? 'No tienes certificados o documentos recientes. El filtro conserva también tus anteriores.' : 'Aún no hay certificados ni documentos.')}`;
    el.querySelector('[data-filtro-cert]')?.addEventListener('change', (e) => { filtroCert = e.target.value; try { localStorage.setItem('ro_certificados_filtro', filtroCert); } catch (_) {} pintarCertificados(); });
    el.onclick = async (e) => {
      if (e.target.closest('[data-plantillas]')) return administrarPlantillas();
      if (e.target.closest('[data-expedir-plantilla]')) return expedirPlantilla();
      if (e.target.closest('[data-cact]')) {
        if (!porActivar.length) return toast('Todos los socios del club ya están activados');
        const out = await C.form({ title: 'Nueva activación', fields: [{ k: 'socio_id', label: 'Socio', type: 'select', required: true, options: porActivar.map((s) => [s.id, s.nombre]) }], okText: 'Seguir' });
        if (out) await activar(porActivar.find((s) => String(s.id) === String(out.socio_id)));   // activar recarga y repinta la lista
        return;
      }
      if (e.target.closest('[data-cclub]')) {
        const actual = await api('/api/socios/club').catch(() => ({}));
        const out = await C.form({ title: 'Datos del club', fields: [{ k: 'programa', label: 'Programa', type: 'select', options: [['rotary', 'Rotary'], ['rotaract', 'Rotaract'], ['interact', 'Interact']] }, { k: 'numero', label: 'ID del club en Rotary', type: 'text', placeholder: '12237' }, { k: 'fundado', label: 'Fecha de fundación', type: 'date' },
          { k: 'pais', label: 'País', type: 'text' }, { k: 'distrito', label: 'Distrito', type: 'text', placeholder: '4271' }, { k: 'zona', label: 'Zona', type: 'text', placeholder: '25' },
          { k: 'patrocinador', label: 'Club rotario patrocinador', type: 'text', full: true, placeholder: 'Club Rotario de Medellín' }, { k: 'presidente_patrocinador', label: 'Presidencia del club patrocinador', type: 'text', full: true }], values: actual, okText: 'Guardar' });
        if (!out) return;
        try { await api('/api/socios/club', { method: 'PUT', body: out }); toast('Datos del club guardados'); location.href = '/api/socios/club/certificado'; } catch (x) { toast(x.message, false); }
        return;
      }
      if (e.target.closest('[data-cjunta]')) {
        const out = await C.form({ title: 'Certificados de la junta', fields: [{ k: 'anio', label: 'Año rotario', type: 'select', options: [anioR, anioR - 1, anioR - 2].map((a) => [a, `${a}-${a + 1}`]) }, { k: 'fecha', label: 'Fecha de expedición', type: 'date', required: true }],
          values: { anio: anioR, fecha: hoy }, okText: 'Expedir' });
        if (!out) return;
        try { const r = await api('/api/socios/certificados/junta', { method: 'POST', body: out }); toast(r.creados ? `Listo: ${r.creados} certificados de la junta` : 'La junta ya tenía su certificado de ese año'); pintarCertificados(); } catch (x) { toast(x.message, false); }
        return;
      }
      if (e.target.closest('[data-creco]')) {
        const out = await C.form({ title: 'Nuevo reconocimiento', fields: [{ k: 'socio_id', label: 'Socio', type: 'select', required: true, options: rows.filter((s) => ['activo', 'aspirante'].includes(s.estado)).map((s) => [s.id, s.nombre]) },
          { k: 'titulo', label: 'Reconocimiento', type: 'select', options: RECONOC.map((t) => [t, t]) }, { k: 'texto', label: 'Por qué se reconoce', type: 'long', placeholder: 'por su liderazgo en la jornada de servicio…' }, { k: 'fecha', label: 'Fecha', type: 'date', required: true }],
          values: { fecha: hoy, titulo: RECONOC[0] }, okText: 'Expedir' });
        if (!out) return;
        try { const r = await api('/api/socios/certificados', { method: 'POST', body: { ...out, tipo: 'reconocimiento' } }); toast('Reconocimiento expedido'); location.href = `/api/socios/certificados/${r.id}`; } catch (x) { toast(x.message, false); }
        return;
      }
      const docEmitir = e.target.closest('[data-doc-emit]');
      if (docEmitir) {
        const d = documentos.find((x) => String(x.id) === docEmitir.dataset.docEmit);
        const out = await C.form({ title: `Expedir ${d.titulo}`, fields: [
          { k: 'titulo', label: 'Título de la carta', type: 'text', required: true },
          { k: 'texto', label: 'Texto de la carta', type: 'long', required: true, full: true },
          { k: 'fecha', label: 'Fecha de expedición', type: 'date', required: true },
        ], values: { titulo: d.titulo, texto: d.texto || '', fecha: hoy }, okText: 'Expedir y guardar en la ficha' });
        if (!out) return;
        try { await api(`/api/socios/documentos/${d.id}`, { method: 'PATCH', body: { ...out, estado: 'emitido' } }); toast('Carta expedida y archivada en la ficha'); pintarCertificados(); } catch (x) { toast(x.message, false); }
        return;
      }
      const docRechazar = e.target.closest('[data-doc-rechazar]');
      if (docRechazar) {
        const d = documentos.find((x) => String(x.id) === docRechazar.dataset.docRechazar);
        if (!await confirm({ title: '¿Rechazar esta solicitud?', text: 'El socio verá el estado en su ficha.', ok: 'Rechazar' })) return;
        try { await api(`/api/socios/documentos/${d.id}`, { method: 'PATCH', body: { estado: 'rechazado' } }); toast('Solicitud rechazada'); pintarCertificados(); } catch (x) { toast(x.message, false); }
        return;
      }
      const b = e.target.closest('[data-cborrar]');
      if (b && (await confirm({ title: '¿Borrar este certificado?', ok: 'Borrar' }))) { try { await api(`/api/socios/certificados/${b.dataset.cborrar}`, { method: 'DELETE' }); pintarCertificados(); } catch (x) { toast(x.message, false); } }
    };
  }

  function pintar() {
    document.querySelector('[data-h1]').textContent = tab === 'certificados' ? 'Certificados' : 'Socios';
    if (tab === 'certificados') acciones.style.setProperty('display', 'none', 'important'); else acciones.style.removeProperty('display');   // Nuevo socio / Enlace de registro solo en Socios
    view.querySelector('[data-buscar]').hidden = tab !== 'socios';
    view.querySelector('[data-chips]').hidden = tab !== 'socios';
    (tab === 'certificados' ? pintarCertificados : pintarSocios)();
  }

  async function cargar() {
    rows = (await RO_.socios(true)).filter((x) => x.aprobacion !== 'pendiente');   // las solicitudes van aparte, arriba
    pintar();
    if (M) solicitudes();
  }

  // Solicitudes de ingreso (registro sin enlace personal): la junta aprueba o rechaza
  async function solicitudes() {
    const box = view.querySelector('[data-solicitudes]'); if (!box) return;
    let d; try { d = await api('/api/socios/solicitudes'); } catch (_) { box.innerHTML = ''; return; }
    if (!d.rows.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="dw-card mb-3 border-warning" id="solicitudes"><div class="ro-h mt-0"><i class="bi bi-person-raised-hand me-1"></i>Solicitudes para entrar al club (${d.rows.length})</div>
      ${d.rows.map((x) => `<div class="d-flex flex-wrap align-items-center gap-2 py-2 border-top">${RO_.avatar({ nombre: x.nombre, foto: x.foto }, 40)}
        <div class="flex-grow-1 min-w-0"><b>${esc(x.nombre)}</b><div class="small text-body-secondary">${[x.email, x.telefono, x.documento ? `CC ${esc(x.documento)}` : ''].filter(Boolean).map(esc).join(' · ')}</div>
          <div class="small">${x.nuevo ? '<span class="badge text-bg-light">Persona nueva</span>' : `<span class="badge text-bg-info">Ya tenía ficha${x.coincidio ? ` (coincide por ${esc(x.coincidio)})` : ''}</span>`}${x.traslado === 'si' ? ' <span class="badge text-bg-warning">Pide trasladarse desde otro club</span>' : ''}</div></div>
        ${RO_APP ? '' : `<button class="btn btn-sm btn-success" data-aprobar="${x.id}"><i class="bi bi-check-lg me-1"></i>Aprobar</button><button class="btn btn-sm btn-outline-danger" data-rechazar="${x.id}">Rechazar</button>`}</div>`).join('')}</div>`;
    if (location.hash === '#solicitudes') box.scrollIntoView({ behavior: 'smooth' });
  }

  view.innerHTML = `<style>.ro-grupo>summary{list-style:none;cursor:pointer}.ro-grupo>summary::-webkit-details-marker{display:none}.ro-grupo>summary::before{content:"\\F285";font-family:bootstrap-icons;display:inline-block;margin-right:6px;transition:transform .15s}.ro-grupo[open]>summary::before{transform:rotate(90deg)}</style>
    <div data-solicitudes></div><div class="mb-2" data-buscar><input class="form-control" placeholder="Buscar socio, cargo o profesión…" style="max-width:340px" aria-label="Buscar socio"></div>
    <div class="d-flex flex-wrap gap-1 align-items-center mb-3" data-chips></div><div data-lista></div>`;
  view.querySelector('[data-buscar] input').addEventListener('input', (e) => { filtro = e.target.value.trim(); pintarSocios(); });
  view.addEventListener('click', async (e) => {
    const ap = e.target.closest('[data-aprobar]');
    if (ap) { ap.disabled = true; try { await api(`/api/socios/solicitudes/${ap.dataset.aprobar}/aprobar`, { method: 'POST', body: {} }); toast('Aprobado: ya puede entrar al club'); await cargar(); } catch (x) { ap.disabled = false; toast(x.message, false); } return; }
    const rz = e.target.closest('[data-rechazar]');
    if (rz) {
      const out = await C.form({ title: 'Rechazar la solicitud', fields: [{ k: 'motivo', label: 'Motivo (le llega a la persona)', type: 'long' }], okText: 'Rechazar' });
      if (!out) return;
      try { await api(`/api/socios/solicitudes/${rz.dataset.rechazar}/rechazar`, { method: 'POST', body: { motivo: out.motivo || '' } }); toast('Solicitud rechazada'); await cargar(); } catch (x) { toast(x.message, false); }
      return;
    }
    const ch = e.target.closest('[data-chip]'); if (ch) { chip = ch.dataset.chip; return pintarSocios(); }
    if (e.target.closest('[data-completos]')) { completos = !completos; try { localStorage.setItem('ro_socios_completos', completos ? '1' : '0'); } catch (_) {} return pintarSocios(); }
    const vi = e.target.closest('[data-vista]'); if (vi) { vista = vi.dataset.vista; try { localStorage.setItem('ro_socios_vista', vista); } catch (_) {} return pintarSocios(); }
    const c = e.target.closest('[data-cert]'); if (c) return certificado({ id: c.dataset.cert });
    const a = e.target.closest('[data-activar]'); if (a) return activar(rows.find((s) => String(s.id) === a.dataset.activar));
    const mr = e.target.closest('[data-mr]'); if (mr) return myRotary(rows.find((s) => String(s.id) === mr.dataset.mr));
    const wa = e.target.closest('[data-wa],[data-mail]');
    if (wa) { const id = wa.dataset.wa || wa.dataset.mail; return RO_.invitar(rows.find((x) => String(x.id) === id) || { id }, club, cargar, wa.dataset.mail ? 'correo' : 'whatsapp'); }
    const t = e.target.closest('[data-id]'); if (t) ficha(rows.find((s) => String(s.id) === t.dataset.id));
  });
  await cargar();
});
