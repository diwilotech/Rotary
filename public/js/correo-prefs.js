// Página pública /correo/<token>: el socio elige qué avisos del club le llegan por correo (sin entrar a la app).
(() => {
  const $ = (s) => document.querySelector(s);
  const token = /^\/correo\/([0-9a-f]{32})$/.exec(location.pathname)?.[1];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const api = async (m, body) => {
    const r = await fetch(`/api/correo/prefs/${token}`, { method: m, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo cargar');
    return d;
  };
  const pintar = (cats) => {
    $('[data-l]').innerHTML = cats.map((x) => `<label class="dw-card p-3 d-flex align-items-start gap-3" style="cursor:${x.fija ? 'default' : 'pointer'}">
      <input class="form-check-input mt-1" type="checkbox" data-k="${esc(x.k)}" ${x.on ? 'checked' : ''} ${x.fija ? 'disabled' : ''} style="width:1.3em;height:1.3em">
      <span><b>${esc(x.nombre)}</b><br><span class="small text-body-secondary">${esc(x.desc)}</span></span></label>`).join('');
  };
  const leer = () => Object.fromEntries([...document.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.checked]));
  const guardar = async (on, msg) => {
    try { const d = await api('PUT', { on }); pintar(d.categorias); $('[data-ok]').textContent = msg; $('[data-ok]').className = 'small mt-3 text-success'; }
    catch (e) { $('[data-ok]').textContent = e.message; $('[data-ok]').className = 'small mt-3 text-danger'; }
  };
  if (!token) { $('[data-s]').textContent = 'Este enlace no es válido.'; return; }
  api('GET').then((d) => {
    $('[data-t]').textContent = `Avisos de ${d.club}`;
    $('[data-s]').textContent = `Hola, ${d.nombre.split(' ')[0]}. Marca los correos que quieres recibir del club.`;
    pintar(d.categorias); $('[data-b]').hidden = false;
    $('[data-guardar]').onclick = () => guardar(leer(), 'Listo, guardamos tus preferencias.');
    $('[data-todo]').onclick = () => guardar(Object.fromEntries(d.categorias.map((x) => [x.k, false])), 'Listo: ya no te llegarán avisos del club (solo invitaciones a la app).');
  }).catch((e) => { $('[data-s]').textContent = e.message; });
})();
