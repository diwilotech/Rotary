// Si el ingreso se abre dentro del marco del panel (sesión vencida), sale al nivel de arriba.
if (window.top !== window.self) window.top.location.replace('/');
// Login en la raíz: correo + contraseña, link de invitación (#invite=<token>) y elección de negocio.
// Cloudflare Turnstile protege el ingreso y la invitación: el token se verifica en el Worker (Siteverify).
(function () {
  const { api, esc } = window.App;
  const $ = (id) => document.getElementById(id);
  // Muestra un paso y ajusta el título del recuadro (diseño común de ingreso de las apps de Diwilo).
  const TEXT = { login: ['Ingresa', 'Con tu correo y contraseña'], invite: ['Crea tu contraseña', ''], registro: ['Únete a tu club', ''], choose: ['¿A dónde entras?', 'Tu club o el distrito'] };
  const show = (id) => {
    ['login', 'invite', 'registro', 'choose'].forEach((x) => ($(x).hidden = x !== id));
    $('help').hidden = id !== 'login';
    $('title').textContent = TEXT[id][0];
    if (id !== 'invite' && id !== 'registro') $('sub').textContent = TEXT[id][1];
  };
  let cfg = { turnstileSiteKey: null };
  const widgets = {};

  // Turnstile: un widget por formulario; cada token sirve una vez, así que tras un error se reinicia.
  function loadTurnstile() {
    return new Promise((resolve) => {
      if (window.turnstile) return resolve();
      window.onTurnstileLoad = resolve;
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
      s.async = true;
      document.head.appendChild(s);
    });
  }
  async function mountTurnstile(formId) {
    if (!cfg.turnstileSiteKey || widgets[formId] !== undefined) return;
    await loadTurnstile();
    widgets[formId] = window.turnstile.render($(formId).querySelector('[data-turnstile]'), { sitekey: cfg.turnstileSiteKey, language: 'es', theme: 'light', size: 'flexible' });
  }
  const tsToken = (formId) => (widgets[formId] !== undefined ? window.turnstile.getResponse(widgets[formId]) : '');
  const tsReset = (formId) => { if (widgets[formId] !== undefined) window.turnstile.reset(widgets[formId]); };

  function afterLogin(data) {
    if (data.businesses.length === 1) return location.replace('/');
    if (!data.businesses.length) {
      show('login');
      $('login').querySelector('[data-err]').textContent = data.pendientes?.length ? `Tu solicitud a ${data.pendientes.join(', ')} está esperando que la junta la apruebe. Te llegará un aviso.` : 'Tu cuenta no tiene ningún negocio activo.';
      return;
    }
    $('choose').querySelector('[data-list]').innerHTML = data.businesses.map((b) =>
      `<button type="button" data-id="${esc(b.id)}"><i class="bi ${b.distrito ? 'bi-diagram-3' : 'bi-people'}"></i>${esc(b.etiqueta || b.name)}${b.distrito ? ' · Distrito' : ''}</button>`).join('');
    show('choose');
  }

  $('choose').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    await api('/api/auth/business', { method: 'POST', body: { businessId: b.dataset.id } });
    location.replace('/');
  });

  $('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('[data-err]'), btn = f.querySelector('button');
    err.textContent = '';
    if (!f.email.value || !f.password.value) { err.textContent = 'Escribe tu correo y tu contraseña'; return; }
    btn.disabled = true;
    try {
      afterLogin(await api('/api/auth/login', { method: 'POST', body: { email: f.email.value, password: f.password.value, turnstile: tsToken('login') } }));
    } catch (ex) {
      err.textContent = ex.message;
      tsReset('login');
    } finally {
      btn.disabled = false;
    }
  });

  async function startInvite(token) {
    const f = $('invite'), err = f.querySelector('[data-err]');
    show('invite');
    let info;
    try {
      info = await api(`/api/auth/invite?token=${encodeURIComponent(token)}`);
    } catch (ex) {
      show('login');
      mountTurnstile('login');
      $('login').querySelector('[data-err]').textContent = ex.message;
      history.replaceState(null, '', '/');
      return;
    }
    $('title').textContent = info.reset ? 'Crea una contraseña nueva' : 'Crea tu contraseña';
    $('sub').textContent = info.email;
    f.name.value = info.name && info.name !== info.email.split('@')[0] ? info.name : '';
    f.querySelector('[data-consent]').hidden = !info.needsConsent;
    mountTurnstile('invite');
    f.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (f.password.value.length < 8) { err.textContent = 'La contraseña debe tener al menos 8 caracteres'; return; }
      if (f.password.value !== f.confirm.value) { err.textContent = 'Las contraseñas no coinciden'; return; }
      if (info.needsConsent && (!f.consent.checked || !f.adult.checked)) { err.textContent = 'Para continuar, autoriza el tratamiento de tus datos y confirma que eres mayor de edad'; return; }
      try {
        const data = await api('/api/auth/invite', { method: 'POST', body: { token, password: f.password.value, name: f.name.value, consent: f.consent.checked, adult: f.adult.checked, turnstile: tsToken('invite') } });
        history.replaceState(null, '', '/');
        afterLogin(data);
      } catch (ex) {
        err.textContent = ex.message;
        tsReset('invite');
      }
    };
  }

  // Enlace de registro del club (o personal): tres pasos — 1 nombre (por partes, con estrella para el principal) · 2 datos · 3 cuenta
  // Registro eligiendo el club (sin enlace): /registrarme muestra la lista; /registrarme?club=<id> abre el formulario de ese club
  async function startElegir() {
    const f = $('registro'), err = f.querySelector('[data-err]');
    show('registro');
    $('title').textContent = 'Únete a tu club'; $('sub').textContent = 'Elige tu club y llena tus datos';
    f.querySelectorAll('.dl-pasos, [data-paso], [data-nav], [data-reg-google], [data-reg-o]').forEach((x) => { x.hidden = true; });
    const el = f.querySelector('[data-elegir]'); el.hidden = false;
    // Primero el país; luego buscar el club (cada resultado dice su distrito y su zona)
    const selP = el.querySelector('[name="pais"]'), q = el.querySelector('[name="buscar_club"]'), lista = el.querySelector('[data-clubes]');
    let clubes = [];
    try { clubes = (await api('/api/registro/clubes')).rows; } catch (ex) { err.textContent = ex.message; return; }
    const paises = [...new Set(clubes.map((k) => k.pais || 'Otro país'))].sort();
    selP.insertAdjacentHTML('beforeend', paises.map((p) => `<option>${esc(p)}</option>`).join(''));
    if (paises.length === 1) selP.value = paises[0];
    const sin = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const pintar = () => {
      const p = selP.value; q.hidden = !p;
      if (!p) { lista.innerHTML = ''; return; }
      const t = sin(q.value.trim());
      const l = clubes.filter((k) => (k.pais || 'Otro país') === p && (!t || sin(`${k.nombre} ${k.distrito || ''} ${k.programa_nombre}`).includes(t)));
      lista.innerHTML = l.length ? l.slice(0, 60).map((k) => `<button type="button" data-club="${esc(k.id)}"><b>${esc(k.nombre)}</b><small>${[k.programa_nombre, k.distrito ? `Distrito ${esc(k.distrito)}` : '', k.zona ? `Zona ${esc(k.zona)}` : '', esc(k.pais || '')].filter(Boolean).join(' · ')}</small></button>`).join('')
        : '<p class="dl-nota" style="margin:0">No encontramos ese club. Revisa el nombre o pide el enlace a la junta de tu club.</p>';
    };
    selP.onchange = () => { q.value = ''; pintar(); if (selP.value) q.focus(); };
    q.oninput = pintar;
    lista.onclick = (e) => { const b = e.target.closest('[data-club]'); if (b) location.href = `/registrarme?club=${encodeURIComponent(b.dataset.club)}`; };
    pintar();
  }

  async function startRegistro(token, club) {
    const f = $('registro'), err = f.querySelector('[data-err]');
    const base = token ? `/api/registro/${encodeURIComponent(token)}` : `/api/registro/club/${encodeURIComponent(club)}`;
    show('registro');
    let info;
    try { info = await api(base); } catch (ex) {
      show('login'); mountTurnstile('login'); $('login').querySelector('[data-err]').textContent = ex.message; return;
    }
    $('title').textContent = `Únete a ${info.club}`;
    $('sub').textContent = `Crea tu cuenta de socio · ${info.programa_nombre}`;
    f.querySelector('[data-yacuenta]').textContent = `¿Ya tienes cuenta en ${info.programa_nombre} (en otro club o en el distrito)? Usa tu correo y tu contraseña de siempre.`;
    const usual = { nombre: '1', apellido: '1' };
    if (info.personal) {   // enlace personal: ya viene su nombre, solo lo confirma
      $('title').textContent = `Hola, ${info.nombre.split(' ')[0]}`;
      $('sub').textContent = `Entra a ${info.club}: confirma tu nombre, tus datos y crea tu contraseña.`;
      for (const k of ['primer_nombre', 'segundo_nombre', 'primer_apellido', 'segundo_apellido']) f[k].value = info.partes?.[k] || '';
      f.documento.placeholder = info.con_documento ? 'Tu documento (el que tiene el club)' : 'Documento de identidad';
    }
    // Registro con Google: primero el botón; al volver de Google (#google=<pase>) llena nombre, correo y foto y no pide contraseña
    let google = null, mios = null, foto = 0;
    const gb = f.querySelector('[data-reg-google]'), go = f.querySelector('[data-reg-o]'), gm = f.querySelector('[data-reg-mano]');
    const g3 = f.querySelector('[data-reg-google3]'), o3 = f.querySelector('[data-reg-o3]');
    // Lo escrito a mano se guarda mientras va a Google y vuelve (para no perderlo)
    const CLAVE = `dw_reg_${token || club}`, CAMPOS = ['primer_nombre', 'segundo_nombre', 'primer_apellido', 'segundo_apellido', 'documento', 'fecha_nacimiento', 'telefono'];
    const guardarLoEscrito = () => { try { sessionStorage.setItem(CLAVE, JSON.stringify({ v: Object.fromEntries(CAMPOS.map((k) => [k, f[k].value])), usual, paso })); } catch (_) {} };
    let guardado = null; try { guardado = JSON.parse(sessionStorage.getItem(CLAVE) || 'null'); } catch (_) {}
    const pg = new URLSearchParams(location.hash.slice(1)).get('google');
    if (pg) {
      history.replaceState(null, '', location.pathname);
      try {
        const g = await api(`/api/registro/google/${encodeURIComponent(pg)}`); google = pg;
        const n = String(g.nombres || '').trim().split(/\s+/), a = String(g.apellidos || '').trim().split(/\s+/);
        if (!info.personal && !guardado?.v?.primer_nombre) { f.primer_nombre.value = n[0] || ''; f.segundo_nombre.value = n.slice(1).join(' '); f.primer_apellido.value = a[0] || ''; f.segundo_apellido.value = a.slice(1).join(' '); }
        f.email.value = g.email; f.email.readOnly = true;
        f.password.hidden = true; f.confirm.hidden = true; f.password.required = false; f.confirm.required = false;
        const box = f.querySelector('[data-reg-gdatos]'); box.hidden = false;
        box.querySelector('[data-reg-gnombre]').textContent = g.nombre || g.email; box.querySelector('[data-reg-gmail]').textContent = g.email;
        const im = box.querySelector('[data-reg-gfoto]'); if (g.foto) im.src = g.foto; else im.remove();
        f.querySelector('[data-yacuenta]').hidden = true;
        mios = g.mios || null;
      } catch (ex) { err.textContent = ex.message; }
    }
    // Lo que ya había escrito a mano antes de ir a Google
    if (guardado?.v) { for (const k of CAMPOS) if (guardado.v[k] && !(info.personal && k.includes('nombre') || info.personal && k.includes('apellido'))) f[k].value = guardado.v[k]; Object.assign(usual, guardado.usual || {}); }
    // Ya tiene cuenta: sus datos llenan el formulario y no se le pide nada más (si le falta algo obligatorio, lo completa)
    if (mios) {
      for (const k of CAMPOS) if (mios[k] && !(info.personal && (k.includes('nombre') || k.includes('apellido')))) f[k].value = mios[k];
      if (!info.personal) Object.assign(usual, mios.usual || {});
    }
    const todo = !!mios && f.primer_nombre.value.trim().length >= 2 && f.primer_apellido.value.trim().length >= 2 && f.documento.value.replace(/\D/g, '').length >= 5 && !!f.fecha_nacimiento.value;
    const urlGoogle = cfg?.google ? `${cfg.google}&registro=${encodeURIComponent(token || club)}` : null;
    // Sin Google todavía: primero elige «Continuar con Google» o «Llenar a mano»; en el paso de la cuenta vuelve a ofrecer Google
    const eligiendo = !google && !!urlGoogle;
    if (eligiendo) {
      gb.href = urlGoogle; gb.hidden = false; go.hidden = false; gm.hidden = false;
      g3.href = urlGoogle; g3.hidden = false; o3.hidden = false;
      gb.onclick = guardarLoEscrito; g3.onclick = guardarLoEscrito;
    }
    if (club) { f.querySelector('[data-yacuenta]').hidden = true; $('sub').textContent = [info.programa_nombre, info.distrito ? `Distrito ${info.distrito}` : '', info.zona ? `Zona ${info.zona}` : '', 'la junta aprobará tu solicitud'].filter(Boolean).join(' · '); }
    if (info.menores) f.querySelector('[data-adulto]').textContent = 'Soy mayor de edad o tengo la autorización de mi madre, padre o acudiente.';
    f.fecha_nacimiento.max = new Date().toISOString().slice(0, 10);

    const pintarStars = () => {
      f.querySelectorAll('[data-star]').forEach((b) => { const on = usual[b.dataset.star] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      const n = usual.nombre === '2' && f.segundo_nombre.value.trim() ? f.segundo_nombre.value : f.primer_nombre.value;
      const ap = usual.apellido === '2' && f.segundo_apellido.value.trim() ? f.segundo_apellido.value : f.primer_apellido.value;
      f.querySelector('[data-asi]').textContent = n.trim() && ap.trim() ? `Te verán como: ${n.trim()} ${ap.trim()}` : '';
    };
    f.querySelectorAll('[data-star]').forEach((b) => { b.onclick = () => {
      if (b.dataset.v === '2' && !f[b.dataset.star === 'nombre' ? 'segundo_nombre' : 'segundo_apellido'].value.trim()) { err.textContent = `Escribe primero tu segundo ${b.dataset.star}`; return; }
      err.textContent = ''; usual[b.dataset.star] = b.dataset.v; pintarStars(); }; });
    f.querySelectorAll('[data-paso="1"] input').forEach((i) => i.addEventListener('input', () => {
      if (!f.segundo_nombre.value.trim()) usual.nombre = '1'; if (!f.segundo_apellido.value.trim()) usual.apellido = '1'; pintarStars(); }));
    pintarStars();

    // Pasos: no se avanza sin lo obligatorio del paso actual
    let paso = 1, traslado, ficha;
    const valida = (n) => {
      if (n === 1) { if (f.primer_nombre.value.trim().length < 2) return 'Escribe tu primer nombre'; if (f.primer_apellido.value.trim().length < 2) return 'Escribe tu primer apellido'; }
      if (n === 2) { if (f.documento.value.replace(/\D/g, '').length < 5) return 'Escribe tu número de documento de identidad';
        const d = f.fecha_nacimiento.value; if (!d || d > f.fecha_nacimiento.max || d < '1920-01-01') return 'Escribe tu fecha de nacimiento'; }
      if (n === 3) { if (!f.email.value.includes('@')) return 'Escribe tu correo'; if (!google && f.password.value.length < 8) return 'La contraseña debe tener al menos 8 caracteres';
        if (!google && f.password.value !== f.confirm.value) return 'Las contraseñas no coinciden'; if (!f.consent.checked || !f.adult.checked) return 'Para continuar, marca las dos autorizaciones'; }
      return '';
    };
    const ir = (n) => {
      if (todo) n = 3;   // quien ya tiene cuenta no pasa por los pasos
      paso = n; err.textContent = '';
      f.querySelectorAll('[data-paso]').forEach((x) => { x.hidden = x.dataset.paso !== String(n); });
      f.querySelectorAll('[data-ir]').forEach((b) => { const k = Number(b.dataset.ir); b.className = k === n ? 'on' : k < n ? 'ok' : ''; b.setAttribute('aria-selected', k === n); });
      f.querySelector('[data-atras]').hidden = n === 1;
      f.querySelector('[data-sig]').textContent = n === 3 ? 'Crear mi cuenta' : 'Siguiente';
      if (n === 3) mountTurnstile('registro');
      if (todo) {   // sin formulario: solo la foto y el botón (el paso 3 queda por la verificación contra robots)
        f.querySelector('.dl-pasos').hidden = true; f.querySelector('[data-atras]').hidden = true;
        f.querySelectorAll('[data-paso="3"] > :not(.dl-ts)').forEach((x) => { x.style.display = 'none'; });
        f.querySelector('[data-sig]').textContent = info.personal ? 'Entrar al club' : 'Pedir entrar al club';
        return;
      }
      f.querySelector(`[data-paso="${n}"] input`)?.focus();
    };
    f.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => { const n = Number(b.dataset.ir);
      for (let k = 1; k < n; k++) { const m = valida(k); if (m) { ir(k); err.textContent = m; return; } } ir(n); }; });
    f.querySelector('[data-atras]').onclick = () => ir(paso - 1);

    const enviar = async () => {
      const btn = f.querySelector('[data-sig]'); btn.disabled = true;
      try {
        const r = await api(base, { method: 'POST', body: {
          primer_nombre: f.primer_nombre.value, segundo_nombre: f.segundo_nombre.value, primer_apellido: f.primer_apellido.value, segundo_apellido: f.segundo_apellido.value,
          nombre_usual: usual.nombre, apellido_usual: usual.apellido, email: f.email.value, telefono: f.telefono.value, documento: f.documento.value,
          fecha_nacimiento: f.fecha_nacimiento.value, password: google ? '' : f.password.value, google: google || undefined, foto: mios && mios.fotos.length ? foto : undefined, ficha, consent: true, adult: true, traslado, turnstile: tsToken('registro') } });
        try { sessionStorage.removeItem(CLAVE); } catch (_) {}
        if (r.pendiente) {   // sin enlace personal: la junta aprueba
          f.querySelectorAll('.dl-pasos, [data-paso], [data-nav], [data-traslado], [data-coincide], [data-reg-google], [data-reg-o], [data-reg-gdatos], [data-mios]').forEach((x) => { x.hidden = true; });
          $('title').textContent = '¡Solicitud enviada!';
          $('sub').textContent = '';
          f.querySelector('[data-enviado-t]').textContent = `La junta de ${r.club} revisará tu solicitud. Cuando la apruebe te llegará un aviso; después entra con tu correo y tu contraseña${google ? ' o con Google' : ''}.`;
          f.querySelector('[data-enviado]').hidden = false;
          return;
        }
        location.replace('/');
      } catch (ex) {
        tsReset('registro');
        if (ex.code === 'COINCIDE') {   // ya hay una ficha parecida en el club: ¿es esa persona?
          const box = f.querySelector('[data-coincide]');
          box.querySelector('[data-coincide-t]').textContent = ex.message;
          box.querySelector('[data-coincide-l]').innerHTML = (ex.data?.fichas || []).map((x) => `<button type="button" class="dl-btn" data-fic="${Number(x.id)}">Sí, soy ${esc(x.nombre)}</button>`).join('');
          box.hidden = false; f.querySelector('[data-nav]').hidden = true; f.querySelector('.dl-pasos').hidden = true;
          f.querySelectorAll('[data-paso]').forEach((x) => { x.hidden = true; });
          return;
        }
        if (ex.code === 'TRASLADO') {   // ya es socio de otro club: ¿se pasa o queda en los dos?
          f.querySelector('[data-traslado-t]').textContent = ex.message;
          f.querySelector('[data-traslado]').hidden = false; f.querySelector('[data-nav]').hidden = true; f.querySelector('.dl-pasos').hidden = true;
          f.querySelectorAll('[data-paso]').forEach((x) => { x.hidden = true; });
          return;
        }
        if (traslado) {   // falló ya decidido el traslado: vuelve al paso 3 con el error
          traslado = undefined; f.querySelector('[data-traslado]').hidden = true; f.querySelector('[data-nav]').hidden = false; f.querySelector('.dl-pasos').hidden = false;
          f.querySelectorAll('[data-paso="3"] > *').forEach((x) => { x.style.display = ''; }); ir(3);
        }
        if (ex.code === 'DOC') ir(2);
        err.textContent = ex.message;
      } finally { btn.disabled = false; }
    };
    f.querySelector('[data-coincide]').onclick = async (e) => {
      const b = e.target.closest('[data-fic]'); if (!b) return;
      ficha = Number(b.dataset.fic); f.querySelectorAll('[data-fic]').forEach((x) => { x.disabled = true; });
      f.querySelector('[data-coincide]').hidden = true;
      f.querySelector('[data-paso="3"]').hidden = false; f.querySelectorAll('[data-paso="3"] > :not(.dl-ts)').forEach((x) => { x.style.display = 'none'; });
      for (let i = 0; i < 40 && !tsToken('registro') && widgets.registro !== undefined; i++) await new Promise((r) => setTimeout(r, 250));
      await enviar();
      f.querySelectorAll('[data-fic]').forEach((x) => { x.disabled = false; });
      if (!f.querySelector('[data-enviado]').hidden || !f.querySelector('[data-traslado]').hidden) return;
      f.querySelector('[data-nav]').hidden = false; f.querySelector('.dl-pasos').hidden = false; f.querySelectorAll('[data-paso="3"] > *').forEach((x) => { x.style.display = ''; }); ir(3);
    };
    f.querySelectorAll('[data-tras]').forEach((b) => { b.onclick = async () => {
      traslado = b.dataset.tras; f.querySelectorAll('[data-tras]').forEach((x) => { x.disabled = true; });
      // El token de Turnstile se gasta en cada intento: espera uno nuevo (el widget queda en el paso 3, oculto)
      f.querySelector('[data-paso="3"]').hidden = false; f.querySelectorAll('[data-paso="3"] > :not(.dl-ts)').forEach((x) => { x.style.display = 'none'; });
      for (let i = 0; i < 40 && !tsToken('registro') && widgets.registro !== undefined; i++) await new Promise((r) => setTimeout(r, 250));
      await enviar();
      f.querySelectorAll('[data-tras]').forEach((x) => { x.disabled = false; });
    }; });
    f.onsubmit = async (e) => {
      e.preventDefault();
      const m = valida(paso); if (m) { err.textContent = m; return; }
      if (paso < 3) return ir(paso + 1);
      await enviar();
    };
    const enEleccion = (on) => {
      f.querySelectorAll('.dl-pasos, [data-nav]').forEach((x) => { x.hidden = on; });
      if (on) f.querySelectorAll('[data-paso]').forEach((x) => { x.hidden = true; });
      [gb, go, gm].forEach((x) => { x.hidden = !on; });
    };
    gm.onclick = () => { enEleccion(false); ir(1); };
    if (todo) {
      f.consent.checked = true; f.adult.checked = true;   // ya los aceptó al crear su cuenta
      $('sub').textContent = info.personal ? `Entra a ${info.club}` : 'La junta aprobará tu solicitud';
      const caja = f.querySelector('[data-mios-fotos]');
      caja.innerHTML = mios.fotos.map((u, i) => `<button type="button" data-foto="${i}" aria-label="Foto ${i + 1}" style="padding:3px;border-radius:50%;border:3px solid transparent;background:none;cursor:pointer"><img src="${esc(u)}" alt="" width="72" height="72" style="display:block;border-radius:50%;object-fit:cover"></button>`).join('');
      const marcar = () => caja.querySelectorAll('[data-foto]').forEach((b) => { const on = Number(b.dataset.foto) === foto; b.style.borderColor = on ? '#2563eb' : 'transparent'; b.setAttribute('aria-pressed', on); });
      caja.onclick = (e) => { const b = e.target.closest('[data-foto]'); if (b) { foto = Number(b.dataset.foto); marcar(); } };
      marcar();
      f.querySelector('[data-mios-t]').hidden = mios.fotos.length < 2;
      f.querySelector('[data-mios]').hidden = false;
      ir(3);
    }
    if (eligiendo && !guardado) enEleccion(true);
    else { [gb, go, gm].forEach((x) => { x.hidden = true; }); ir(guardado?.paso ? Math.min(3, guardado.paso) : 1); }
  }

  $('invite').onsubmit = (e) => e.preventDefault(); // nunca se envía solo
  $('registro').onsubmit = (e) => e.preventDefault();
  const route = () => {
    const h = new URLSearchParams(location.hash.slice(1)), token = h.get('invite'), reg = /^\/unirse\/([0-9a-f]{36})$/.exec(location.pathname)?.[1];
    if (reg) startRegistro(reg);
    else if (location.pathname === '/registrarme') { const cl = new URLSearchParams(location.search).get('club'); if (cl) startRegistro(null, cl); else startElegir(); }
    else if (token) startInvite(token);
    else {
      show('login'); mountTurnstile('login');
      if (h.has('ingreso')) {
        const e = $('login').querySelector('[data-err]'), estado = h.get('ingreso'), club = h.get('club');
        if (estado === 'elige') {
          history.replaceState(null, '', location.pathname);
          api('/api/auth/me').then(afterLogin).catch((ex) => {
            const err = $('login').querySelector('[data-err]');
            if (err) err.textContent = ex.message;
          });
          return;
        }
        if (e) e.textContent = estado === 'pendiente'
          ? `Tu solicitud${club ? ` a ${club}` : ''} está esperando que la junta la apruebe. Te llegará un aviso.`
          : estado === 'vencido' ? 'El ingreso con Google venció. Intenta otra vez.'
            : 'No se pudo completar el ingreso con Google. Intenta de nuevo o entra con tu correo y contraseña.';
        history.replaceState(null, '', location.pathname);
      }
    }
  };
  addEventListener('hashchange', route);
  api('/api/config').then((c) => {
    cfg = c;
    document.querySelector('[data-app]').textContent = c.app;
    const g = document.querySelector('[data-google]'); if (g && c.google) { g.href = c.google; g.hidden = false; }
    document.title = `Ingresar · ${c.app}`;
  }).catch(() => {}).finally(route);
})();
