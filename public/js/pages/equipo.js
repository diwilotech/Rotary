// Equipo: quién entra a la app y con qué rol (Presidencia = propietario, Junta = administrador, Socio = personal) y qué módulos ve cada socio.
// Para enlazar a un socio con su ficha, lo normal es darle acceso desde Socios (botón «Dar acceso a la app»).
DW.ready.then(async (me) => {
  const { api, esc, toast, modal, confirm } = window.App;
  const view = document.querySelector('[data-view]'), acciones = document.querySelector('[data-acciones]');
  const ROL = { owner: 'Presidencia', admin: 'Junta', staff: 'Socio' };
  const M = me.canManage && !me.business.readOnly, DUENO = me.role === 'owner' && !me.business.readOnly;
  const club = me.business.etiqueta || me.business.name;
  if (window.RO) window.RO.correos = !!me.correos;
  let data = { users: [], catalogo: [] };

  // Enlace de acceso: invitación (aún sin contraseña) o restablecer contraseña (ya activa). Se copia o se manda por WhatsApp.
  const enlace = (url, mail, reset) => {
    const msg = reset ? `Hola, este es tu enlace para restablecer tu contraseña de ${me.business.name}: ${url}` : `Hola, te invito a la app de ${me.business.name}. Entra a este enlace y crea tu contraseña: ${url}`;
    const { el } = modal(`<div class="modal-header border-0 pb-0"><h2 class="modal-title h5">${reset ? 'Restablecer contraseña' : 'Enlace de invitación'}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body"><p class="small">Envíale este enlace a <b>${esc(mail || '')}</b> para que ${reset ? 'cree una contraseña nueva' : 'cree su contraseña'}:</p><div class="input-group"><input class="form-control" readonly value="${esc(url)}"><button class="btn btn-primary" data-c>Copiar</button></div>
      <a class="btn btn-success w-100 mt-2" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}"><i class="bi bi-whatsapp"></i> Enviar por WhatsApp</a>
      <p class="small text-body-secondary mt-2 mb-0">${reset ? 'Sirve una sola vez. Su contraseña actual sigue funcionando hasta que cree la nueva.' : 'Sirve una sola vez.'} Si generas otro enlace, este deja de servir.</p></div>`);
    el.querySelector('[data-c]').onclick = () => navigator.clipboard?.writeText(url).then(() => toast('Enlace copiado'));
  };
  const casillas = (sel) => data.catalogo.map((m) => `<label class="form-check"><input class="form-check-input" type="checkbox" value="${esc(m.id)}" ${(sel ? sel.includes(m.id) : m.defecto) ? 'checked' : ''}> ${esc(m.nombre)}</label>`).join('');
  const marcados = (el) => [...el.querySelectorAll('input[type=checkbox]:checked')].map((i) => i.value);

  async function invitar() {
    const { el, m } = modal(`<form><div class="modal-header border-0 pb-0"><h2 class="modal-title h5">Invitar a la app</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body d-grid gap-2"><input class="form-control" name="email" type="email" placeholder="Correo" required><input class="form-control" name="name" placeholder="Nombre">
        <select class="form-select" name="role"><option value="staff">Socio</option><option value="admin">Junta</option></select><div class="small text-body-secondary">Módulos que verá (solo para Socio):</div><div data-mods>${casillas(null)}</div><div class="small text-danger" data-err></div></div>
      <div class="modal-footer border-0 pt-0"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-primary">Invitar</button></div></form>`);
    el.querySelector('form').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target;
      try { const r = await api('/api/team', { method: 'POST', body: { email: f.email.value, name: f.name.value, role: f.role.value, modulos: marcados(el.querySelector('[data-mods]')) } }); m.hide(); if (r.invite_url) enlace(r.invite_url, f.email.value); else toast('Agregado. Ya tiene cuenta: entra con su contraseña o con Google.'); cargar(); }
      catch (x) { el.querySelector('[data-err]').textContent = x.message; }
    };
  }

  async function cargar() {
    data = await api('/api/team');
    const j = data.junta;
    view.innerHTML = `${j?.agregados ? `<div class="alert alert-success small">Se agregaron ${j.agregados} de la junta al equipo con acceso de Junta. Envíales su enlace para que creen la contraseña.</div>` : ''}
      ${j?.sin_correo?.length ? `<div class="alert alert-warning small"><i class="bi bi-envelope-exclamation me-1"></i>De la junta les falta correo para entrar: <b>${j.sin_correo.map(esc).join(', ')}</b>. Agrégalo en su ficha de Socios y entran solos al equipo.</div>` : ''}
      <p class="small text-body-secondary">Aquí están todos los que entran a la app: la junta y los socios con acceso. Con <i class="bi bi-key"></i> les mandas el enlace para restablecer la contraseña y con <i class="bi bi-link-45deg"></i> la invitación si aún no han entrado. La ficha de cada socio está en <a href="/staff/socios.html">Socios</a>.</p>
      <div class="dw-card p-0 p-md-2">${window.App.table([
      { label: 'Persona', main: true, html: (u) => `${esc(u.name || u.email)}<div class="small text-body-secondary fw-normal">${esc(u.email)}${u.status === 'invited' ? ' · invitación pendiente' : ''}</div>` },
      { label: 'Rol', html: (u) => (M && u.role !== 'owner' && u.id !== me.user.id ? `<select class="form-select form-select-sm w-auto" data-rol="${esc(u.id)}"><option value="staff" ${u.role === 'staff' ? 'selected' : ''}>Socio</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Junta</option></select>` : esc(ROL[u.role] || u.role)) },
      { label: 'Módulos', html: (u) => (u.role === 'staff' ? `<span class="small">${u.modulos.map((id) => esc(data.catalogo.find((m) => m.id === id)?.nombre || id)).join(', ') || '—'}</span>` : '<span class="small text-body-secondary">Todos</span>') },
      { label: '', cls: 'text-end text-nowrap', html: (u) => (M && u.role !== 'owner' ? `${DUENO ? `<button class="btn btn-sm btn-light" data-pres="${esc(u.id)}" title="Pasarle la presidencia"><i class="bi bi-person-up"></i></button> ` : ''}${u.role === 'staff' ? `<button class="btn btn-sm btn-light" data-mods="${esc(u.id)}" title="Módulos"><i class="bi bi-grid"></i></button> ` : ''}<button class="btn btn-sm btn-light" data-link="${esc(u.id)}" data-email="${esc(u.email)}" data-reset="${u.status === 'active' ? 1 : ''}" title="${u.status === 'active' ? 'Restablecer contraseña' : 'Reenviar invitación'}"><i class="bi ${u.status === 'active' ? 'bi-key' : 'bi-link-45deg'}"></i> <span class="d-none d-md-inline">${u.status === 'active' ? 'Restablecer' : 'Invitación'}</span></button> <button class="btn btn-sm btn-light text-danger" data-del="${esc(u.id)}" title="Quitar"><i class="bi bi-person-x"></i></button>` : '') },
    ], data.users)}</div>
      ${M && data.pendientes?.length ? `<div class="ro-h mt-4"><i class="bi bi-send me-1"></i>Enlaces enviados (${data.pendientes.length})</div>
        <p class="small text-body-secondary">Socios a los que ya se les mandó su enlace de ingreso y aún no entran. Puedes reenviarlo (el anterior deja de servir). Se envían desde <a href="/staff/socios.html">Socios</a> por WhatsApp o por correo.</p>
        <div class="dw-card p-0 p-md-2">${window.App.table([
        { label: 'Socio', main: true, html: (p) => `${esc(p.nombre)}<div class="small text-body-secondary fw-normal">${esc(p.telefono || 'sin celular')}</div>` },
        { label: 'Enviado', html: (p) => `<span class="small">${new Date(p.invita_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</span>` },
        { label: '', cls: 'text-end', html: (p) => `<button class="btn btn-sm btn-success" data-rewa="${p.id}"><i class="bi bi-send"></i> <span class="d-none d-md-inline">Reenviar</span></button>` },
      ], data.pendientes)}</div>` : ''}
      ${DUENO ? `<p class="small text-body-secondary mt-3"><i class="bi bi-arrow-left-right me-1"></i>¿Cambia la presidencia? Con <i class="bi bi-person-up"></i> le pasas la presidencia (propietario) a otra persona del equipo; tú quedas como Junta.</p>` : ''}`;
  }

  if (M) { acciones.innerHTML = '<button class="btn btn-primary"><i class="bi bi-person-plus me-1"></i>Invitar</button>'; acciones.firstElementChild.onclick = invitar; }
  view.addEventListener('change', async (e) => {
    const s = e.target.closest('[data-rol]'); if (!s) return;
    try { await api(`/api/team/${s.dataset.rol}`, { method: 'PATCH', body: { role: s.value } }); toast('Rol actualizado'); cargar(); } catch (x) { toast(x.message, false); }
  });
  view.addEventListener('click', async (e) => {
    const mo = e.target.closest('[data-mods]');
    if (mo) {
      const u = data.users.find((x) => x.id === mo.dataset.mods);
      const { el, m } = modal(`<div class="modal-header border-0 pb-0"><h2 class="modal-title h5">Módulos de ${esc(u.name || u.email)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div><div class="modal-body">${casillas(u.modulos)}</div>
        <div class="modal-footer border-0 pt-0"><button class="btn btn-primary" data-ok>Guardar</button></div>`);
      el.querySelector('[data-ok]').onclick = async () => { try { await api(`/api/team/${u.id}`, { method: 'PATCH', body: { modulos: marcados(el) } }); m.hide(); toast('Guardado'); cargar(); } catch (x) { toast(x.message, false); } };
      return;
    }
    const rw = e.target.closest('[data-rewa]');
    if (rw) return window.RO.invitar(data.pendientes.find((x) => String(x.id) === rw.dataset.rewa) || { id: rw.dataset.rewa }, club, cargar);
    const pr = e.target.closest('[data-pres]');
    if (pr) {
      const u = data.users.find((x) => x.id === pr.dataset.pres);
      if (!(await confirm({ title: `¿Pasarle la presidencia a ${u.name || u.email}?`, text: `Queda como propietario de ${club}: maneja todo, incluido el equipo y esta opción. Tú quedas como Junta (sigues viendo y editando todo, pero ya no puedes pasar la presidencia). Recuerda cambiar también el cargo en Socios si corresponde.`, ok: 'Pasar presidencia' }))) return;
      try { const r = await api(`/api/team/${u.id}/presidencia`, { method: 'POST', body: {} }); toast(r.activo ? 'Presidencia transferida' : 'Presidencia transferida. Aún no ha creado su contraseña: mándale su enlace.'); setTimeout(() => location.reload(), 900); } catch (x) { toast(x.message, false); }
      return;
    }
    const l = e.target.closest('[data-link]');
    if (l) { try { const r = await api(`/api/team/${l.dataset.link}/invite`, { method: 'POST' }); enlace(r.invite_url, l.dataset.email, !!l.dataset.reset); } catch (x) { toast(x.message, false); } return; }
    const d = e.target.closest('[data-del]');
    if (d && (await confirm({ title: '¿Quitarle el acceso?', text: 'Deja de entrar a la app. Su ficha de socio no se borra.', ok: 'Quitar' }))) {
      try { await api(`/api/team/${d.dataset.del}`, { method: 'DELETE' }); toast('Acceso quitado'); cargar(); } catch (x) { toast(x.message, false); }
    }
  });
  await cargar();
});
