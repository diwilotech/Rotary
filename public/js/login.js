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
    widgets[formId] = window.turnstile.render($(formId).querySelector('[data-turnstile]'), { sitekey: cfg.turnstileSiteKey, language: 'es', theme: 'light' });
  }
  const tsToken = (formId) => (widgets[formId] !== undefined ? window.turnstile.getResponse(widgets[formId]) : '');
  const tsReset = (formId) => { if (widgets[formId] !== undefined) window.turnstile.reset(widgets[formId]); };

  function afterLogin(data) {
    if (data.businesses.length === 1) return location.replace('/');
    if (!data.businesses.length) {
      show('login');
      $('login').querySelector('[data-err]').textContent = 'Tu cuenta no tiene ningún negocio activo.';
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

  // Enlace de registro del club: el socio crea su cuenta y entra directo a su club
  async function startRegistro(token) {
    const f = $('registro'), err = f.querySelector('[data-err]');
    show('registro');
    let info;
    try { info = await api(`/api/registro/${encodeURIComponent(token)}`); } catch (ex) {
      show('login'); mountTurnstile('login'); $('login').querySelector('[data-err]').textContent = ex.message; return;
    }
    $('title').textContent = `Únete a ${info.club}`;
    $('sub').textContent = `Crea tu cuenta de socio · ${info.programa_nombre}`;
    // Enlace personal (lo manda la junta por WhatsApp): ya viene su nombre; solo correo, confirmar nombre, cédula y contraseña
    if (info.personal) {
      $('title').textContent = `Hola, ${info.nombre.split(' ')[0]}`;
      $('sub').textContent = `Entra a ${info.club}: confirma tu nombre, escribe tu correo y tu cédula, y crea tu contraseña.`;
      f.nombre.value = info.nombre;
      f.nombre.insertAdjacentHTML('beforebegin', '<label class="small text-body-secondary" style="margin:0 0 -6px">¿Este es tu nombre completo? Corrígelo si hace falta</label>');
      for (const el of [f.telefono, f.fecha_nacimiento, f.fecha_nacimiento.previousElementSibling]) el.style.display = "none";
      f.documento.placeholder = info.con_documento ? 'Tu cédula (la que tiene el club)' : 'Tu número de cédula';
      f.documento.required = true;
    }
    if (info.menores) f.querySelector('[data-adulto]').textContent = 'Soy mayor de edad o tengo la autorización de mi madre, padre o acudiente.';
    mountTurnstile('registro');
    f.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (f.nombre.value.trim().length < 3) { err.textContent = 'Escribe tu nombre completo'; return; }
      if (!f.email.value.includes('@')) { err.textContent = 'Escribe tu correo'; return; }
      if (info.personal && f.documento.value.replace(/\D/g, '').length < 5) { err.textContent = 'Escribe tu número de cédula'; return; }
      if (f.password.value.length < 8) { err.textContent = 'La contraseña debe tener al menos 8 caracteres'; return; }
      if (f.password.value !== f.confirm.value) { err.textContent = 'Las contraseñas no coinciden'; return; }
      if (!f.consent.checked || !f.adult.checked) { err.textContent = 'Para continuar, marca las dos autorizaciones'; return; }
      try {
        await api(`/api/registro/${encodeURIComponent(token)}`, { method: 'POST', body: { nombre: f.nombre.value, email: f.email.value, telefono: f.telefono.value, documento: f.documento.value,
          fecha_nacimiento: f.fecha_nacimiento.value, password: f.password.value, consent: true, adult: true, turnstile: tsToken('registro') } });
        location.replace('/');
      } catch (ex) { err.textContent = ex.message; tsReset('registro'); }
    };
  }

  $('invite').onsubmit = (e) => e.preventDefault(); // nunca se envía solo
  $('registro').onsubmit = (e) => e.preventDefault();
  const route = () => {
    const h = new URLSearchParams(location.hash.slice(1)), token = h.get('invite'), reg = /^\/unirse\/([0-9a-f]{36})$/.exec(location.pathname)?.[1];
    if (reg) startRegistro(reg);
    else if (token) startInvite(token);
    else { show('login'); mountTurnstile('login'); }
  };
  addEventListener('hashchange', route);
  api('/api/config').then((c) => {
    cfg = c;
    document.querySelector('[data-app]').textContent = c.app;
    document.title = `Ingresar · ${c.app}`;
  }).catch(() => {}).finally(route);
})();
