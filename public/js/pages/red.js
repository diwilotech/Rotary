// Red de clubes: los clubes del distrito (Rotary, Rotaract e Interact) se conocen y se escriben.
// Pestañas (en el hash): #clubes · #club=<id> (perfil) · #actividad · #chats · #chat=<canal> · #perfil (el de mi club, la junta lo edita).
DW.ready.then(async (me) => {
  const { api, esc, toast } = window.App;
  const C = window.App.Crud, RO = window.RO;
  const view = document.querySelector('[data-view]');
  const JUNTA = ['owner', 'admin'].includes(me.role), PRES = me.role === 'owner', W = !me.business.readOnly;
  const EST = { en_curso: ['En curso', '#0d6efd'], planeacion: ['En planeación', '#b45309'], finalizado: ['Finalizado', '#15803d'] };
  const dia = (f) => (f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
  const hora = (t) => new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const logo = (cl, s = 44) => (cl?.logo ? `<img src="${esc(cl.logo)}" alt="" class="rd-logo" style="width:${s}px;height:${s}px">` : `<span class="rd-logo rd-ini" style="width:${s}px;height:${s}px;font-size:${s * 0.36}px">${esc(cl?.sigla || '')}</span>`);
  let poll = null;

  document.head.insertAdjacentHTML('beforeend', `<style>
    .rd-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}.rd-tabs a{padding:6px 14px;border-radius:999px;background:var(--bs-tertiary-bg);color:inherit;text-decoration:none;font-weight:600;font-size:.9rem;display:inline-flex;gap:6px;align-items:center}.rd-tabs a.on{background:var(--dw-p);color:#fff}
    .rd-tabs .badge{font-size:.7rem}
    .rd-logo{border-radius:14px;object-fit:contain;background:#fff;border:1px solid var(--bs-border-color);flex-shrink:0}.rd-ini{display:inline-flex;align-items:center;justify-content:center;font-weight:800;color:var(--dw-p);background:rgba(var(--dw-p-rgb),.08)}
    .rd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
    .rd-club{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:16px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit;text-decoration:none;transition:transform .15s,box-shadow .15s}.rd-club:hover{transform:translateY(-2px);box-shadow:0 6px 18px rgba(0,0,0,.08)}
    .rd-club .n{font-weight:700;line-height:1.2}.rd-club .d{font-size:.82rem;color:var(--bs-secondary-color);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .rd-cifras{display:flex;gap:6px;flex-wrap:wrap}.rd-cifras span{font-size:.75rem;padding:2px 8px;border-radius:999px;background:var(--bs-tertiary-bg)}
    .rd-hero{display:flex;gap:16px;align-items:center;padding:18px;border-radius:18px;background:linear-gradient(135deg,rgba(var(--dw-p-rgb),.14),var(--bs-body-bg));border:1px solid var(--bs-border-color);margin-bottom:14px;flex-wrap:wrap}
    .rd-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:14px}.rd-kpis div{padding:10px;border-radius:14px;border:1px solid var(--bs-border-color);text-align:center}.rd-kpis b{display:block;font-size:1.4rem;color:var(--dw-p)}.rd-kpis small{color:var(--bs-secondary-color)}
    .rd-proy{border:1px solid var(--bs-border-color);border-radius:14px;overflow:hidden;background:var(--bs-body-bg);display:flex;flex-direction:column}.rd-proy img{width:100%;height:130px;object-fit:cover}.rd-proy .b{padding:12px;display:flex;flex-direction:column;gap:6px;flex:1}
    .rd-proy.oc{opacity:.5}.rd-est{font-size:.72rem;font-weight:700;padding:2px 8px;border-radius:999px;color:#fff;align-self:flex-start}
    .rd-ag{display:flex;gap:12px;align-items:center;padding:10px 12px;border-radius:14px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg)}.rd-ag.oc{opacity:.5}
    .rd-fecha{width:52px;flex-shrink:0;text-align:center;border-radius:12px;background:rgba(var(--dw-p-rgb),.1);padding:6px 0;line-height:1.1}.rd-fecha b{display:block;font-size:1.3rem;color:var(--dw-p)}.rd-fecha small{font-size:.68rem;text-transform:uppercase}
    .rd-chat{display:grid;grid-template-columns:280px 1fr;gap:12px;min-height:60vh}@media(max-width:768px){.rd-chat{grid-template-columns:1fr}.rd-chat.abierto .rd-lista{display:none}.rd-chat:not(.abierto) .rd-conv{display:none}}
    .rd-lista{display:flex;flex-direction:column;gap:6px}.rd-item{display:flex;gap:10px;align-items:center;padding:10px;border-radius:14px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit;text-decoration:none}.rd-item.on{border-color:var(--dw-p);background:rgba(var(--dw-p-rgb),.07)}
    .rd-item .u{font-size:.78rem;color:var(--bs-secondary-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .rd-conv{display:flex;flex-direction:column;border:1px solid var(--bs-border-color);border-radius:16px;overflow:hidden;background:var(--bs-body-bg);height:70vh}
    .rd-cab{display:flex;gap:10px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--bs-border-color)}
    .rd-msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:rgba(var(--dw-p-rgb),.03)}
    .rd-m{max-width:80%;padding:8px 12px;border-radius:14px;background:var(--bs-body-bg);border:1px solid var(--bs-border-color);align-self:flex-start;white-space:pre-wrap;word-break:break-word}.rd-m.yo{align-self:flex-end;background:var(--dw-p);color:#fff;border-color:transparent}
    .rd-m .q{font-size:.72rem;font-weight:700;opacity:.8;margin-bottom:2px}.rd-m .h{font-size:.66rem;opacity:.65;text-align:right;margin-top:2px}
    .rd-escribir{display:flex;gap:8px;padding:10px;border-top:1px solid var(--bs-border-color)}.rd-escribir textarea{resize:none}
  </style>`);

  const tabs = (on, nChats = 0) => `<nav class="rd-tabs">
    <a href="#clubes" class="${on === 'clubes' ? 'on' : ''}"><i class="bi bi-grid"></i>Clubes</a>
    <a href="#actividad" class="${on === 'actividad' ? 'on' : ''}"><i class="bi bi-lightning-charge"></i>Actividad</a>
    ${JUNTA ? `<a href="#chats" class="${on === 'chats' ? 'on' : ''}"><i class="bi bi-chat-dots"></i>Chats${nChats ? ` <span class="badge text-bg-danger">${nChats}</span>` : ''}</a>` : ''}
    ${me.distrito?.es_distrito ? '' : `<a href="#perfil" class="${on === 'perfil' ? 'on' : ''}"><i class="bi bi-person-vcard"></i>Perfil de mi club</a>`}</nav>`;
  const error = (x) => { view.innerHTML = `<div class="dw-card">${window.App.empty('bi-diagram-3', esc(x.message))}</div>`; };

  // ---------- Clubes ----------
  async function clubes() {
    const d = await api('/api/red/clubes');
    view.innerHTML = tabs('clubes') + `<p class="text-body-secondary small mb-3">Los ${d.rows.length} clubes del Distrito ${esc(d.distrito)} (Rotary, Rotaract e Interact). Toca uno para ver su perfil, sus proyectos y sus próximas obras.</p>
      <input class="form-control mb-3" placeholder="Buscar club…" data-q style="max-width:320px">
      <div class="rd-grid" data-g>${d.rows.map((x) => `<a class="rd-club" href="#club=${x.id}" data-n="${esc(x.nombre.toLowerCase())}">
        <div class="d-flex gap-2 align-items-center">${logo(x)}<div class="min-w-0"><div class="n">${esc(x.nombre)}${x.mio ? ' <span class="badge text-bg-light border">Tu club</span>' : ''}</div><div class="small text-body-secondary">${esc(x.programa)}${x.presidencia ? ` · ${esc(x.presidencia.split(' ').slice(0, 2).join(' '))}` : ''}</div></div></div>
        ${x.descripcion ? `<div class="d">${esc(x.descripcion)}</div>` : ''}
        <div class="rd-cifras"><span>👥 ${x.socios} socios</span><span>🌎 ${x.proyectos} proyectos</span>${x.en_curso ? `<span>🔨 ${x.en_curso} en curso</span>` : ''}</div></a>`).join('')}</div>`;
    view.querySelector('[data-q]').oninput = (e) => { const q = e.target.value.toLowerCase().trim(); view.querySelectorAll('[data-g]>a').forEach((a) => { a.hidden = q && !a.dataset.n.includes(q); }); };
  }

  // ---------- Perfil de un club ----------
  const tarjetaProyecto = (p, mio) => `<div class="rd-proy ${p.oculto ? 'oc' : ''}">${p.foto ? `<img src="${esc(p.foto)}" alt="" loading="lazy">` : ''}<div class="b">
      <span class="rd-est" style="background:${(EST[p.estado] || [])[1] || '#666'}">${esc((EST[p.estado] || [p.estado])[0])}</span>
      <div class="fw-bold">${esc(p.nombre)}</div>${p.objetivo ? `<div class="small text-body-secondary">${esc(p.objetivo)}</div>` : ''}
      <div class="rd-cifras mt-auto">${p.comunidad ? `<span>📍 ${esc(p.comunidad)}</span>` : ''}${p.beneficiados ? `<span>🤝 ${p.beneficiados} beneficiados</span>` : ''}${p.horas_servicio ? `<span>⏱️ ${p.horas_servicio} h</span>` : ''}${p.fecha_inicio ? `<span>📅 ${esc(C.day(p.fecha_inicio))}</span>` : ''}</div>
      ${mio && JUNTA && W ? `<div class="form-check form-switch small mt-1"><input class="form-check-input" type="checkbox" data-oc="proyecto:${p.id}" ${p.oculto ? '' : 'checked'}><label class="form-check-label">Mostrar a otros clubes</label></div>` : ''}</div></div>`;
  const filaAgenda = (x, mio, club) => { const f = new Date(`${x.fecha}T12:00:00`);
    return `<div class="rd-ag ${x.oculto ? 'oc' : ''}"><div class="rd-fecha"><b>${f.getDate()}</b><small>${f.toLocaleDateString('es-CO', { month: 'short' })}</small></div>
      <div class="flex-grow-1 min-w-0"><div class="fw-semibold">${x.tipo === 'obra' ? '🔨' : '🎉'} ${esc(x.titulo)}</div><div class="small text-body-secondary">${esc(dia(x.fecha))}${x.hora_ini ? ` · ${esc(x.hora_ini)}` : ''}${x.lugar ? ` · ${esc(x.lugar)}` : ''}${x.proyecto ? ` · ${esc(x.proyecto)}` : ''}</div>
      ${club ? `<a href="#club=${club.id}" class="small fw-semibold text-decoration-none">${esc(club.nombre)}</a>` : ''}</div>
      ${mio && JUNTA && W ? `<div class="form-check form-switch small" title="Mostrar a otros clubes"><input class="form-check-input" type="checkbox" data-oc="reunion:${x.id}" ${x.oculto ? '' : 'checked'}></div>` : ''}
      ${!mio && JUNTA && W ? `<button class="btn btn-sm btn-outline-primary text-nowrap" data-unir="${x.id}" data-t="${esc(x.titulo)}"><i class="bi bi-hand-thumbs-up me-1"></i>Unirnos</button>` : ''}</div>`; };

  async function perfil(id) {
    const d = await api(`/api/red/clubes/${id}`), cl = d.club, p = cl.perfil || {}, mio = cl.mio;
    view.innerHTML = tabs(mio ? 'perfil' : 'clubes') + `${mio ? '' : '<a href="#clubes" class="small text-decoration-none"><i class="bi bi-arrow-left"></i> Todos los clubes</a>'}
      <div class="rd-hero mt-2">${logo(cl, 84)}<div class="flex-grow-1 min-w-0"><div class="small text-body-secondary">${esc(cl.programa)}</div><h2 class="h4 mb-1">${esc(cl.nombre)}</h2>
        ${p.descripcion ? `<div class="mb-1">${esc(p.descripcion)}</div>` : mio ? '<div class="text-body-secondary small">Aún no has escrito la descripción del club.</div>' : ''}
        <div class="rd-cifras">${p.fundado ? `<span>🎂 Fundado en ${esc(p.fundado)}</span>` : ''}${p.lugar ? `<span>📍 ${esc(p.lugar)}</span>` : ''}${p.reunion ? `<span>🗓️ ${esc(p.reunion)}</span>` : ''}${p.instagram ? `<span><a href="https://instagram.com/${esc(p.instagram)}" target="_blank" rel="noopener">@${esc(p.instagram)}</a></span>` : ''}</div></div>
        <div class="d-flex flex-column gap-2">${d.puede_escribir ? `<a class="btn btn-primary" href="#chat=${encodeURIComponent(d.canal)}"><i class="bi bi-chat-dots me-1"></i>Escribirle al club</a>` : ''}${mio && JUNTA && W ? '<button class="btn btn-outline-primary" data-editar><i class="bi bi-pencil me-1"></i>Editar perfil</button>' : ''}</div></div>
      ${mio ? '<div class="alert alert-light border small">Así ven tu club los demás clubes del distrito. Todo se muestra por defecto: apaga «Mostrar a otros clubes» en lo que no quieras compartir.</div>' : ''}
      <div class="rd-kpis"><div><b>${d.cifras.socios}</b><small>socios activos</small></div><div><b>${d.cifras.finalizados}</b><small>proyectos terminados</small></div><div><b>${d.cifras.obras}</b><small>obras realizadas</small></div><div><b>${d.cifras.beneficiados}</b><small>beneficiados</small></div><div><b>${d.cifras.horas}</b><small>horas de servicio</small></div></div>
      <div class="row g-3"><div class="col-lg-8"><h3 class="h6 fw-bold">Proyectos</h3>${d.proyectos.length ? `<div class="rd-grid">${d.proyectos.map((x) => tarjetaProyecto(x, mio)).join('')}</div>` : '<div class="text-body-secondary small">Sin proyectos para mostrar.</div>'}</div>
      <div class="col-lg-4"><h3 class="h6 fw-bold">Próximas obras y eventos</h3><div class="d-flex flex-column gap-2 mb-3">${d.agenda.length ? d.agenda.map((x) => filaAgenda(x, mio)).join('') : '<div class="text-body-secondary small">Nada programado.</div>'}</div>
        <h3 class="h6 fw-bold">Junta directiva</h3><div class="dw-card p-2">${d.junta.map((s) => `<div class="d-flex gap-2 align-items-center p-1">${RO.avatar({ nombre: s.nombre }, 30)}<div class="min-w-0"><div class="small fw-semibold text-truncate">${esc(s.nombre)}</div><div class="small text-body-secondary text-truncate">${esc(s.cargo)}</div></div></div>`).join('') || '<div class="small text-body-secondary">Sin junta registrada.</div>'}</div></div></div>`;
    view.querySelector('[data-editar]')?.addEventListener('click', async () => {
      const out = await C.form({ title: 'Perfil del club', fields: [{ k: 'descripcion', label: 'Quiénes somos', type: 'long', hint: 'Lo que hace el club, a qué se dedica, qué lo hace especial' },
        { k: 'fundado', label: 'Año de fundación', type: 'text' }, { k: 'lugar', label: 'Ciudad o sede', type: 'text' }, { k: 'reunion', label: 'Cuándo se reúnen', type: 'text', hint: 'ej. Sábados 3:00 p.m.' }, { k: 'instagram', label: 'Instagram', type: 'text', hint: 'usuario, sin @' }], values: p });
      if (!out) return;
      try { await api('/api/red/perfil', { method: 'PUT', body: out }); toast('Perfil guardado'); perfil(id); } catch (x) { toast(x.message, false); }
    });
  }

  // ---------- Actividad ----------
  async function actividad() {
    const d = await api('/api/red/actividad');
    view.innerHTML = tabs('actividad') + `<div class="row g-3"><div class="col-lg-5"><h3 class="h6 fw-bold">Próximas obras y eventos <span class="text-body-secondary fw-normal small">(45 días)</span></h3>
      <div class="d-flex flex-column gap-2">${d.proximas.length ? d.proximas.map((x) => filaAgenda(x, x.business_id === d.mio, x.club)).join('') : '<div class="text-body-secondary small">Ningún club tiene obras o eventos próximos.</div>'}</div></div>
      <div class="col-lg-7"><h3 class="h6 fw-bold">Lo que están haciendo los clubes</h3>${d.hechos.length ? `<div class="rd-grid">${d.hechos.map((p) => `<div class="rd-proy">${p.foto ? `<img src="${esc(p.foto)}" alt="" loading="lazy">` : ''}<div class="b">
        <a href="#club=${p.club?.id}" class="d-flex gap-2 align-items-center text-decoration-none small fw-semibold">${logo(p.club, 26)}${esc(p.club?.nombre || '')}</a>
        <span class="rd-est" style="background:${EST[p.estado][1]}">${p.estado === 'finalizado' ? `Terminó ${esc(C.day(p.fecha_fin))}` : 'En curso'}</span><div class="fw-bold">${esc(p.nombre)}</div>
        ${p.objetivo ? `<div class="small text-body-secondary">${esc(p.objetivo)}</div>` : ''}<div class="rd-cifras mt-auto">${p.beneficiados ? `<span>🤝 ${p.beneficiados}</span>` : ''}${p.horas_servicio ? `<span>⏱️ ${p.horas_servicio} h</span>` : ''}</div></div></div>`).join('')}</div>` : '<div class="text-body-secondary small">Aún no hay proyectos para mostrar.</div>'}</div></div>`;
  }

  // ---------- Chats ----------
  async function chats(canal) {
    const d = await api('/api/red/chats');
    const nNo = d.rows.reduce((t, x) => t + (x.no_leidos || 0), 0);
    const item = (x) => `<a class="rd-item ${x.canal === canal ? 'on' : ''}" href="#chat=${encodeURIComponent(x.canal)}">${x.tipo === 'pres' ? '<span class="rd-logo rd-ini" style="width:42px;height:42px"><i class="bi bi-award-fill"></i></span>' : logo(x.club, 42)}
      <div class="flex-grow-1 min-w-0"><div class="fw-semibold text-truncate">${esc(x.nombre)}</div><div class="u">${x.ultimo ? `${esc(x.ultimo.autor.split(' ')[0])}: ${esc(x.ultimo.texto)}` : 'Sin mensajes todavía'}</div></div>${x.no_leidos ? `<span class="badge rounded-pill text-bg-danger">${x.no_leidos}</span>` : ''}</a>`;
    view.innerHTML = tabs('chats', nNo) + `<div class="rd-chat ${canal ? 'abierto' : ''}"><div class="rd-lista">${d.rows.map(item).join('')}
      <div class="small text-body-secondary mt-2">${d.presidencia ? 'El canal de presidentes lo ven las presidencias de todos los clubes del distrito y el distrito. ' : ''}Para hablar con otro club, entra a su perfil en <a href="#clubes">Clubes</a> y toca «Escribirle al club»: lo ven las juntas de los dos clubes.</div></div>
      <div class="rd-conv" data-conv>${canal ? '<div class="p-4 text-body-secondary">Cargando…</div>' : `<div class="m-auto text-center text-body-secondary p-4"><i class="bi bi-chat-heart fs-1 d-block mb-2"></i>Elige una conversación</div>`}</div></div>`;
    if (canal) await conversacion(canal);
  }
  async function conversacion(canal) {
    const box = view.querySelector('[data-conv]');
    let d; try { d = await api(`/api/red/chats/${encodeURIComponent(canal)}`); } catch (x) { box.innerHTML = `<div class="p-4">${esc(x.message)}</div>`; return; }
    let ultimo = d.rows.at(-1)?.id || 0;
    const msg = (m) => `<div class="rd-m ${m.mio ? 'yo' : ''}">${m.mio ? '' : `<div class="q">${esc(m.autor)} · ${esc(m.club)}${m.cargo ? ` · ${esc(m.cargo)}` : ''}</div>`}${esc(m.texto)}<div class="h">${esc(hora(m.created_at))}</div></div>`;
    box.innerHTML = `<div class="rd-cab"><a href="#chats" class="btn btn-sm btn-light d-md-none"><i class="bi bi-arrow-left"></i></a>${d.tipo === 'pres' ? '<span class="rd-logo rd-ini" style="width:38px;height:38px"><i class="bi bi-award-fill"></i></span>' : logo(d.club, 38)}
        <div class="min-w-0 flex-grow-1"><div class="fw-bold text-truncate">${esc(d.nombre)}</div><div class="small text-body-secondary">${d.tipo === 'pres' ? 'Presidencias de los clubes y el distrito' : 'Las juntas de los dos clubes'}</div></div>${d.club ? `<a class="btn btn-sm btn-light" href="#club=${d.club.id}">Ver perfil</a>` : ''}</div>
      <div class="rd-msgs" data-msgs>${d.rows.length ? d.rows.map(msg).join('') : '<div class="m-auto text-body-secondary small">Escribe el primer mensaje 👋</div>'}</div>
      ${W ? '<form class="rd-escribir" data-f><textarea class="form-control" rows="1" maxlength="2000" placeholder="Escribe un mensaje…" data-t></textarea><button class="btn btn-primary"><i class="bi bi-send-fill"></i></button></form>' : ''}`;
    const lista = box.querySelector('[data-msgs]'), abajo = () => { lista.scrollTop = lista.scrollHeight; };
    abajo();
    const traer = async () => {
      try { const r = await api(`/api/red/chats/${encodeURIComponent(canal)}?desde=${ultimo}`); if (r.rows.length) { if (!ultimo) lista.innerHTML = ''; lista.insertAdjacentHTML('beforeend', r.rows.map(msg).join('')); ultimo = r.rows.at(-1).id; abajo(); } } catch (_) { /* reintenta en la próxima */ }
    };
    clearInterval(poll); poll = setInterval(() => { if (!document.hidden) traer(); }, 4000);
    const f = box.querySelector('[data-f]'), t = box.querySelector('[data-t]');
    if (f) {
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
      t.focus();
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); const texto = t.value.trim(); if (!texto) return;
        t.value = ''; try { await api(`/api/red/chats/${encodeURIComponent(canal)}`, { method: 'POST', body: { texto } }); await traer(); } catch (x) { t.value = texto; toast(x.message, false); }
      });
    }
  }

  // ---------- acciones comunes ----------
  view.addEventListener('change', async (e) => {
    const s = e.target.closest('[data-oc]'); if (!s) return;
    const [tipo, id] = s.dataset.oc.split(':');
    try { await api('/api/red/ocultar', { method: 'POST', body: { tipo, id: Number(id), oculto: !s.checked } }); s.closest('.rd-proy,.rd-ag')?.classList.toggle('oc', !s.checked); toast(s.checked ? 'Visible para los otros clubes' : 'Oculto para los otros clubes'); }
    catch (x) { s.checked = !s.checked; toast(x.message, false); }
  });
  view.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unir]'); if (!b) return;
    const out = await C.form({ title: `Unirnos a «${b.dataset.t}»`, fields: [{ k: 'socios', label: '¿Con cuántos socios irían?', type: 'number' }, { k: 'nota', label: 'Mensaje para el club', type: 'long', hint: 'ej. llevamos herramientas / ¿qué necesitan?' }], okText: 'Enviar' });
    if (!out) return;
    try { const r = await api(`/api/red/unirme/${b.dataset.unir}`, { method: 'POST', body: out }); toast('Le escribimos al club'); location.hash = `chat=${encodeURIComponent(r.canal)}`; } catch (x) { toast(x.message, false); }
  });

  async function ruta() {
    clearInterval(poll);
    const h = decodeURIComponent(location.hash.slice(1));
    try {
      if (h.startsWith('club=')) await perfil(h.slice(5));
      else if (h === 'perfil') await perfil(me.business.id);
      else if (h === 'actividad') await actividad();
      else if (h === 'chats' && JUNTA) await chats(null);
      else if (h.startsWith('chat=') && JUNTA) await chats(h.slice(5));
      else await clubes();
    } catch (x) { error(x); }
  }
  window.addEventListener('hashchange', ruta);
  ruta();
});
