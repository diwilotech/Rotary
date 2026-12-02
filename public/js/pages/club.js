// Piezas comunes de las pantallas de CD Rotaract (RO): navegación del Club, avatar, listas, subir archivos y etiquetas.
(function () {
  const { api, esc } = window.App;
  const cache = {};
  // [id, etiqueta, enlace, ícono, módulo que debe estar activo]
  const GRUPOS = [
    [['socios', 'Socios', '/staff/socios.html', 'bi-people', 'socios'], ['certificados', 'Certificados', '/staff/socios.html#certificados', 'bi-award', 'socios'],
      ['reuniones', 'Reuniones', '/staff/reuniones.html', 'bi-calendar-event', 'reuniones'], ['tareas', 'Tareas', '/staff/tareas.html', 'bi-kanban', 'tareas']],
    [['proyectos', 'Proyectos', '/staff/impacto.html', 'bi-globe-americas', 'impacto'], ['alianzas', 'Alianzas', '/staff/impacto.html#alianzas', 'bi-people', 'impacto'],
      ['comunidades', 'Comunidades', '/staff/impacto.html#comunidades', 'bi-house-heart', 'impacto'], ['distrito', 'Al distrito', '/staff/impacto.html#distrito', 'bi-send-check', 'impacto']],
    [['menor', 'Caja menor', '/staff/cajas.html#menor', 'bi-cup-hot', 'cajas'], ['mayor', 'Caja mayor', '/staff/cajas.html#mayor', 'bi-bricks', 'cajas'],
      ['cajita', 'Cajita de macería', '/staff/cajas.html#cajita', 'bi-coin', 'cajas'],
      ['cuotas', 'Cuotas', '/staff/cuotas.html', 'bi-wallet2', 'cuotas']],
  ];
  const RO = {
    // Botones de sección arriba de cada módulo (solo los activos para el negocio y el rol).
    // `onTab(id)`: si el botón es de la misma página, cambia de pestaña sin recargar (y deja el #hash).
    nav(activo, onTab) {
      const me = window.DW?.me;
      if (!me) return;
      const tiene = (id) => me.modules.some((m) => m.id === id);
      const grupo = GRUPOS.find((g) => g.some((i) => i[0] === activo)) || [];
      return RO.pills(grupo.filter((i) => tiene(i[4])), activo, onTab);
    },
    // items: [id, etiqueta, href, ícono]. Un href «#x» o de la misma página llama a onTab en vez de navegar.
    pills(items, activo, onTab) {
      const main = document.querySelector('main.dw-main');
      if (!main || items.length < 2) return;
      const nav = document.createElement('nav');
      nav.className = 'ro-club'; nav.setAttribute('aria-label', 'Secciones');
      nav.innerHTML = items.map(([id, l, href, ic]) => `<a href="${href}" class="${id === activo ? 'on' : ''}" data-club="${id}"><i class="bi ${ic}"></i>${l}</a>`).join('');
      nav.addEventListener('click', (e) => {
        const a = e.target.closest('a[data-club]'); if (!a || !onTab) return;
        const u = new URL(a.href, location.href); if (u.pathname.replace(/\.html$/, '') !== location.pathname.replace(/\.html$/, '')) return;
        e.preventDefault(); history.replaceState(null, '', u.hash || location.pathname);
        nav.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x === a)); onTab(a.dataset.club);
      });
      main.prepend(nav);
      return nav;
    },
    initials: (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join(''),
    avatar(s, size = 44) {
      const st = `width:${size}px;height:${size}px;font-size:${Math.round(size / 2.6)}px`;
      return s?.foto ? `<img class="ro-av" style="${st}" src="${esc(s.foto)}" alt="" loading="lazy" data-ini="${esc(RO.initials(s.nombre))}" onerror="var e=document.createElement('span');e.className='ro-av';e.style.cssText=this.style.cssText;e.textContent=this.dataset.ini;this.replaceWith(e)">`
        : `<span class="ro-av" style="${st}">${esc(RO.initials(s?.nombre))}</span>`;
    },
    async socios(force) {
      if (!cache.socios || force) cache.socios = api('/api/socios/socios?limit=1000').then((d) => d.rows).catch(() => []);
      return cache.socios;
    },
    async proyectos(force) {
      if (!cache.proy || force) cache.proy = api('/api/impacto/proyectos?limit=1000').then((d) => d.rows).catch(() => []);
      return cache.proy;
    },
    opts: (rows, empty = '—', label = 'nombre') => [['', empty], ...rows.map((r) => [r.id, r[label]])],
    // Proyectos que se pueden elegir: solo los vivos (propuesta, planeación o en curso). Si el registro ya tenía uno cerrado, se conserva.
    VIVOS: ['propuesta', 'planeacion', 'en_curso'],
    optsProyectos: (rows, actual = null, empty = 'Ninguno') => [['', empty], ...rows.filter((p) => RO.VIVOS.includes(p.estado) || (actual && p.id === Number(actual))).map((p) => [p.id, p.nombre])],
    // Grupo de cada persona del club: socios (y la junta), aspirantes, honorarios, externos y voluntarios invitados
    // Los socios externos son de otros clubes: en las reuniones van como invitados externos, no en las listas de socios
    GRUPOS_SOCIO: [['socio', 'Socios del club'], ['aspirante', 'Aspirantes'], ['honorario', 'Socios honorarios'], ['voluntario_invitado', 'Voluntarios invitados']],
    // Opciones de socio por grupos (para <select>): socios del club, aspirantes y honorarios; sin externos, voluntarios ni inactivos
    optsSocios: (rows, empty = 'Sin responsable', actual = null) => [['', empty], ...RO.GRUPOS_SOCIO.filter(([k]) => k !== 'voluntario_invitado')
      .flatMap(([k, l]) => rows.filter((s) => (['activo', 'aspirante'].includes(s.estado) || s.id === Number(actual)) && RO.grupoSocio(s) === k).map((s) => [s.id, s.nombre, l]))],
    grupoSocio: (s) => (s.estado === 'aspirante' || s.tipo_membresia === 'aspirante' ? 'aspirante' : (s.cargo && !/^soci[oa]$/i.test(s.cargo)) ? 'socio' : (s.tipo_membresia || 'socio')),
    // Sube un archivo crudo (foto o PDF). Devuelve el JSON de la respuesta.
    async subir(url, file) {
      if (file.size > 5 * 1024 * 1024) throw new Error('El archivo pesa más de 5 MB');
      const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}nombre=${encodeURIComponent(file.name)}`, { method: 'POST', credentials: 'same-origin', headers: { 'x-app': '1', 'content-type': 'application/octet-stream' }, body: file });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
      return d;
    },
    // Firma para los certificados: se dibuja con el dedo o el mouse (o se sube una imagen). `url` recibe el PNG.
    firmar(url, { titulo = 'Tu firma', actual = null } = {}) {
      const { modal, toast } = window.App;
      return new Promise((listo) => {
        const { el, m } = modal(`<div class="modal-header"><h2 class="modal-title h5">${esc(titulo)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
          <div class="modal-body"><p class="small text-body-secondary mb-2">Firma dentro del recuadro. Sale en los certificados del club.</p>
            ${actual ? `<div class="small mb-1">Firma actual:</div><img src="${esc(actual)}" alt="" style="max-height:60px;max-width:100%" class="mb-2 d-block">` : ''}
            <canvas data-pad style="width:100%;height:180px;border:2px dashed var(--bs-border-color);border-radius:12px;touch-action:none;background:#fff;cursor:crosshair"></canvas></div>
          <div class="modal-footer flex-wrap"><button class="btn btn-light me-auto" data-limpiar><i class="bi bi-eraser me-1"></i>Borrar</button><button class="btn btn-outline-secondary" data-img><i class="bi bi-image me-1"></i>Subir imagen</button><button class="btn btn-primary" data-ok>Guardar firma</button></div>`);
        const cv = el.querySelector('[data-pad]'); let ctx, trazo = false, hay = false, ok = false;
        const prep = () => { const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1; cv.width = r.width * k; cv.height = r.height * k; ctx = cv.getContext('2d'); ctx.scale(k, k); ctx.lineWidth = 2.4; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f4d'; hay = false; };
        el.addEventListener('shown.bs.modal', prep, { once: true });
        const pt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
        cv.addEventListener('pointerdown', (e) => { trazo = true; cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pt(e)); });
        cv.addEventListener('pointermove', (e) => { if (!trazo) return; ctx.lineTo(...pt(e)); ctx.stroke(); hay = true; });
        ['pointerup', 'pointercancel'].forEach((v) => cv.addEventListener(v, () => { trazo = false; }));
        el.querySelector('[data-limpiar]').onclick = prep;
        const enviar = async (file) => { try { await RO.subir(url, file); ok = true; toast('Firma guardada'); m.hide(); } catch (x) { toast(x.message, false); } };
        el.querySelector('[data-img]').onclick = async () => { const f = await RO.elegirArchivo('image/png,image/jpeg,image/webp'); if (f) enviar(f); };
        el.querySelector('[data-ok]').onclick = () => {
          if (!hay) return toast('Dibuja tu firma primero', false);
          // recorta el espacio en blanco alrededor del trazo
          const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
          for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3]) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
          const out = document.createElement('canvas'), pad = 8; out.width = x1 - x0 + pad * 2; out.height = y1 - y0 + pad * 2;
          out.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
          out.toBlob((b) => enviar(new File([b], 'firma.png', { type: 'image/png' })), 'image/png');
        };
        el.addEventListener('hidden.bs.modal', () => listo(ok), { once: true });
      });
    },
    // Datos de pago que pone el distrito (QR, llave Bre-B, cuenta): tarjeta con botones de copiar. p = { qr, llave, banco, tipo_cuenta, numero, titular, documento, instrucciones }
    // Cuota distrital en tres líneas, con el valor al final: en cuotas (plan), pago completo con descuento (pronto pago) y sin descuento.
    // base = valor por socio (vista del distrito) o total del club (su app). sel = la opción que va usando el club. pagar(f) = botón opcional.
    filasPago(d, base, vence) {
      const C = window.App.Crud, plan = (d?.planes || [])[0], pr = (d?.pronto || [])[0], fijo = !!plan?.fechas, rd = fijo ? Math.round : (n) => Math.round(n / 100) * 100;
      const filas = [];
      if (plan) {
        const n = plan.cuotas, una = Math.round(base / n);
        const montos = Array.from({ length: n }, (_, i) => (fijo ? Math.round((i === n - 1 ? base - una * (n - 1) : una) * (1 - plan.pct / 100)) : rd(rd(base * (1 - plan.pct / 100)) / n)));
        filas.push({ k: 'cuotas', ic: 'bi-calendar3', t: `En ${n} cuotas`, no: d?.perdido ? `Ya no aplica: la cuota del ${C.day(d.perdido.fecha)} no se pagó a tiempo` : null, s: `${n} × ${C.money(montos[0])}${fijo ? ` · ${plan.fechas.map((f) => C.day(f)).join(', ')}` : ''}${plan.pct ? ` · ${plan.pct}% menos${fijo ? ' en cada una pagada a tiempo' : ''}` : ''}`, v: montos.reduce((a, b) => a + b, 0) });
      }
      if (pr) filas.push({ k: 'completo', ic: 'bi-lightning-charge', t: 'Pago completo', no: d?.hoy && pr.hasta < d.hoy && !d.pronto_ok ? `Ya no aplica: pasó el ${C.day(pr.hasta)}` : d?.perdido && pr.primera && !d.pronto_ok ? 'Ya no aplica: la 1ª cuota no se pagó a tiempo' : null, s: `Todo antes del ${C.day(pr.hasta)}${pr.primera ? ' (o al día en la 1ª cuota)' : ''} · ${pr.pct}% de descuento`, v: rd(base * (1 - pr.pct / 100)) });
      filas.push({ k: 'sin', ic: 'bi-receipt', t: 'Sin descuento', s: `Valor completo · vence ${C.day(vence)}`, v: base });
      return filas;
    },
    opcionesPago(d, base, vence, { sel = null, pagar = null } = {}) {
      const C = window.App.Crud, filas = this.filasPago(d, base, vence);
      // Si las otras ya no aplican, la que queda es la que toca
      const vivas = filas.filter((f) => !f.no); if (!sel && vivas.length === 1 && filas.length > 1) sel = vivas[0].k;
      return `<div class="ro-ops">${filas.map((f) => `<div class="ro-op ${sel === f.k ? 'on' : ''} ${f.no ? 'off' : ''}"><i class="bi ${f.ic}"></i><div class="ro-op__t"><b>${esc(f.t)}${sel === f.k ? ` <span class="badge text-bg-success">${vivas.length === 1 ? 'La que toca' : 'Elegida'}</span>` : ''}</b><small>${esc(f.s)}</small>${f.no ? `<small class="text-danger"><i class="bi bi-x-circle me-1"></i>${esc(f.no)}</small>` : ''}</div><b class="ro-op__v">${C.money(f.v)}</b>${pagar && !f.no ? pagar(f) : ''}</div>`).join('')}</div>`;
    },
    // Cuál de las tres opciones va usando un club, según su cobro (motivo del mejor valor que ya le aplica). Sin pagos: ninguna.
    opcionDe(x) { if (!x?.pagado) return null; return /^Pronto/.test(x.motivo || '') ? 'completo' : /cuota/i.test(x.motivo || '') ? 'cuotas' : 'sin'; },
    fichaPago(p, { qr = null, compacta = false } = {}) {
      if (!p) return '';
      const img = qr || p.qr, cp = (v, l) => `<div class="ro-pago__f"><small>${l}</small><span class="d-flex align-items-center gap-1"><b class="text-break">${esc(v)}</b><button type="button" class="btn btn-sm btn-link p-0 ms-auto" data-copiar="${esc(v)}" aria-label="Copiar ${l}"><i class="bi bi-copy"></i></button></span></div>`;
      const cuenta = [p.banco, p.tipo_cuenta].filter(Boolean).join(' · ');
      return `<div class="ro-pago ${compacta ? 'ro-pago--c' : ''}">${img ? `<a href="${esc(img)}" target="_blank" rel="noopener" class="ro-pago__qr" title="Abrir el QR"><img src="${esc(img)}" alt="QR de pago"></a>` : ''}
        <div class="ro-pago__d"><div class="ro-pago__t"><i class="bi bi-qr-code-scan me-1"></i>Cómo pagar</div>${p.llave ? cp(p.llave, 'Llave Bre-B') : ''}${p.numero ? cp(p.numero, cuenta ? `Cuenta ${cuenta}` : 'Número de cuenta') : cuenta ? `<div class="ro-pago__f"><small>Cuenta</small><b>${esc(cuenta)}</b></div>` : ''}
        ${p.titular ? `<div class="ro-pago__f"><small>Titular</small><b>${esc(p.titular)}${p.documento ? ` · ${esc(p.documento)}` : ''}</b></div>` : ''}${p.instrucciones ? `<div class="small text-body-secondary mt-1" style="white-space:pre-wrap">${esc(p.instrucciones)}</div>` : ''}</div></div>`;
    },
    elegirArchivo(accept = 'image/*,application/pdf') {
      return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => ok(i.files[0] || null); i.click(); });
    },
    TIPO: { socio: 'Socio', socio_externo: 'Socio externo', voluntario_invitado: 'Voluntario invitado', aspirante: 'Aspirante', honorario: 'Honorario' },
    ESTADO: { activo: ['ok', 'Activo'], aspirante: ['soon', 'Aspirante'], inactivo: ['free', 'Inactivo'], retirado: ['bad', 'Retirado'] },
    fechaLarga: (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : ''),
  };
  // Estilos propios (usan las variables del tema)
  const css = document.createElement('style');
  css.textContent = `
    .ro-club{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 0 14px;padding-bottom:2px}.ro-club::-webkit-scrollbar{display:none}
    .ro-club a{flex:none;display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;border:1px solid var(--bs-border-color);color:inherit;text-decoration:none;font-size:.9rem;font-weight:500}
    .ro-club a.on{background:var(--dw-p);border-color:var(--dw-p);color:#fff}
    .ro-av{display:inline-grid;place-items:center;flex:none;border-radius:50%;object-fit:cover;background:rgba(var(--dw-p-rgb),.14);color:var(--dw-p);font-weight:700}
    .ro-junta{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))}
    .ro-jcard{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:18px 12px;border-radius:16px;border:1px solid var(--bs-border-color);background:linear-gradient(170deg,rgba(var(--dw-p-rgb),.10),var(--bs-body-bg) 60%);cursor:pointer;color:inherit}
    .ro-jcard:hover{border-color:var(--dw-p)}.ro-jcard .cargo{font-size:.8rem;color:var(--dw-p);font-weight:600;line-height:1.25}
    .ro-socios{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
    .ro-scard{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg);cursor:pointer;color:inherit;text-align:left;width:100%}
    .ro-scard:hover{border-color:var(--dw-p)}
    .ro-certl{display:flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--bs-border-color);border-radius:10px;color:inherit;text-decoration:none;font-size:.86rem}.ro-certl:hover{border-color:var(--dw-p)}.ro-certl>i{color:var(--dw-p)}
    .ro-3f{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:12px}.ro-3f>div{display:flex;flex-direction:column;gap:1px;padding:8px;border-radius:12px;border:1px dashed var(--bs-border-color);font-size:.72rem;color:var(--bs-secondary-color);min-width:0}
    .ro-3f>div.on{border-style:solid;border-color:rgba(var(--dw-p-rgb),.4);background:rgba(var(--dw-p-rgb),.06)}.ro-3f i{font-size:1rem;color:var(--dw-p)}.ro-3f b{font-size:.85rem;color:var(--bs-body-color)}.ro-3f small{overflow-wrap:anywhere}
    .ro-cert{display:flex;flex-direction:column;gap:4px;border-top:4px solid var(--c)}.ro-cert>.bi{font-size:1.6rem;color:var(--c)}
    .ro-acc{display:inline-flex;align-items:center;gap:4px;font-size:.72rem;font-weight:600;color:var(--c);background:color-mix(in srgb,var(--c) 12%,transparent);border-radius:999px;padding:1px 8px;white-space:nowrap}
    .ro-h{font-size:.78rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--bs-secondary-color);margin:18px 0 10px}
  `;
  document.head.appendChild(css);
  // Copiar llave o cuenta (botones de RO.fichaPago)
  document.addEventListener('click', async (e) => { const b = e.target.closest('[data-copiar]'); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.copiar); window.App.toast('Copiado'); } catch (_) { window.App.toast(b.dataset.copiar); } });
  document.head.insertAdjacentHTML('beforeend', `<style>.ro-pago{display:flex;gap:14px;align-items:flex-start;padding:12px;border-radius:14px;border:1px dashed rgba(var(--dw-p-rgb),.45);background:rgba(var(--dw-p-rgb),.04)}
    .ro-pago__qr img{width:128px;height:128px;object-fit:contain;border-radius:10px;background:#fff;padding:4px;border:1px solid var(--bs-border-color)}.ro-pago--c .ro-pago__qr img{width:84px;height:84px}
    .ro-pago__d{flex:1;min-width:0;display:grid;gap:6px}.ro-pago__t{font-weight:700;font-size:.85rem;color:var(--dw-p)}.ro-pago__f small{display:block;font-size:.68rem;text-transform:uppercase;letter-spacing:.08em;color:var(--bs-secondary-color)}
    .ro-pago__f b{font-size:.92rem}
    .ro-cobro__i{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;font-size:1.35rem;background:rgba(var(--dw-p-rgb),.12);color:var(--dw-p);flex:none}
    .ro-cobro__v{font-size:1.35rem;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.1}
    .ro-dchip{display:inline-flex;gap:5px;align-items:center;font-size:.76rem;padding:3px 10px;border-radius:999px;background:rgba(25,135,84,.1);color:#157347;font-weight:600}
    .ro-oferta{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:10px;background:rgba(25,135,84,.1);color:#146c43;font-size:.86rem;margin-top:6px}.ro-oferta>i{font-size:1rem}
    .ro-oferta--b{background:rgba(var(--dw-p-rgb),.08);color:inherit}
    .ro-bonos{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.ro-bonos>span{display:flex;flex-direction:column;align-items:center;font-size:.7rem;color:var(--bs-secondary-color)}
    .ro-bonos>span b{font-size:1.05rem;color:var(--bs-body-color);font-variant-numeric:tabular-nums}.ro-bonos>span.t{padding:4px 10px;border-radius:10px;background:rgba(var(--dw-p-rgb),.1)}.ro-bonos>span.t b{color:var(--dw-p)}
    .ro-tcobro td,.ro-tcobro th{font-size:.84rem;font-variant-numeric:tabular-nums}
    .ro-vlist{display:grid;gap:8px}.ro-vclub{display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border-radius:12px;border:1px solid var(--bs-border-color);border-left:5px solid var(--c);background:var(--bs-body-bg)}
    .ro-vclub__m{flex:1;min-width:0;display:grid;gap:5px}.ro-vbar{height:9px;border-radius:99px;background:color-mix(in srgb,var(--c) 14%,transparent);overflow:hidden}.ro-vbar span{display:block;height:100%;border-radius:99px;background:var(--c)}
    .ro-tickets{display:inline-flex;gap:1px;color:#D41367;font-size:.95rem;flex-wrap:wrap}
    .ro-ops{display:grid;gap:8px}.ro-op{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;border:1px solid var(--bs-border-color)}.ro-op>i{font-size:1.15rem;color:var(--dw-p)}
    .ro-op__t{flex:1;min-width:0;display:flex;flex-direction:column}.ro-op__t small{font-size:.74rem;color:var(--bs-secondary-color)}.ro-op__v{font-size:1.1rem;font-variant-numeric:tabular-nums;white-space:nowrap}
    .ro-op.off{opacity:.55}.ro-op.off .ro-op__v{text-decoration:line-through}.ro-op.on{border-color:#198754;background:rgba(25,135,84,.07)}.ro-op.on>i{color:#198754}@media (max-width:480px){.ro-op{flex-wrap:wrap}.ro-op .btn{width:100%}}
    .ro-org{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.ro-org__p{padding:10px 12px;border-radius:12px;border:1px solid var(--bs-border-color);display:flex;flex-direction:column;gap:2px}
    .ro-org__p small{font-size:.74rem;color:var(--bs-secondary-color)}.ro-org__p b{font-size:1.1rem;font-variant-numeric:tabular-nums}.ro-org__p span{font-size:.72rem;font-weight:600}
    .ro-wa-w{position:relative;display:flex}.ro-wa-w>.ro-jcard,.ro-wa-w>.ro-scard{flex:1 1 auto;width:100%;min-width:0}.ro-wa-w>.ro-scard{padding-right:66px}.ro-wa{position:absolute;right:10px;top:50%;transform:translateY(-50%);height:30px;min-width:30px;padding:0 9px;border-radius:99px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg);color:#25D366;display:inline-flex;align-items:center;gap:5px;font-size:.95rem;z-index:1}.ro-wa .ok{color:#198754}.ro-wa:hover{border-color:#25D366;background:rgba(37,211,102,.08)}
    .ro-wa-w>.ro-jcard+.ro-wa{top:10px;right:10px;transform:none}
    .ro-canal{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ro-canal__b{display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 8px;border-radius:14px;border:2px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit;min-width:0}.ro-canal__b i{font-size:1.5rem;color:var(--c)}.ro-canal__b small{font-size:.72rem;color:var(--bs-secondary-color);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ro-canal__b.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 8%,transparent)}.ro-canal__b:disabled{opacity:.55;cursor:not-allowed}
    .ro-contacto{display:flex;flex-wrap:wrap;gap:6px}.ro-contacto a{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;border:1px solid var(--bs-border-color);color:inherit;text-decoration:none;font-size:.86rem}.ro-contacto a i{color:var(--c)}.ro-contacto a:hover{border-color:var(--c)}
    .ro-org__p.ok{border-color:#198754;background:rgba(25,135,84,.07)}.ro-org__p.ok span{color:#157347}.ro-org__p.plan{background:rgba(var(--dw-p-rgb),.05)}.ro-org__p.full span{color:var(--bs-secondary-color)}@media (max-width:480px){.ro-pago{flex-direction:column;align-items:stretch}.ro-pago__qr{align-self:center}}</style>`);
  // Enlace PERSONAL de ingreso para un socio sin acceso, por WhatsApp o por correo (clubes@rotary.diwilo.com, plantilla del distrito).
  // La persona solo escribe su correo, confirma su nombre, su cédula y crea su contraseña. Crear otro invalida el anterior.
  const telWA = (t) => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 10 && d[0] === '3') d = `57${d}`; return d.length >= 11 ? d : ''; };
  RO.telWA = telWA;
  RO.invitar = async (socio, club, alListo, canal = 'whatsapp') => {
    const { api, esc, toast, modal } = window.App;
    const { el, m } = modal(`<div class="modal-header border-0 pb-0"><h2 class="modal-title h5"><i class="bi bi-send me-1"></i>Invitar a la app${socio.nombre ? ` · ${esc(socio.nombre)}` : ''}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body"><p class="small text-body-secondary">Le llega un enlace solo para esta persona: entra, confirma su nombre y su cédula, escribe su correo y crea su contraseña. Queda enlazada a su ficha.</p>
        <div class="ro-canal" role="tablist">
          <button type="button" class="ro-canal__b" data-canal="whatsapp" style="--c:#25D366"><i class="bi bi-whatsapp"></i><b>WhatsApp</b><small>${socio.telefono ? esc(socio.telefono) : 'eliges el chat'}</small></button>
          <button type="button" class="ro-canal__b" data-canal="correo" style="--c:#17458F" ${RO.correos ? '' : 'disabled title="Muy pronto"'}><i class="bi bi-envelope-at"></i><b>Correo</b><small>${RO.correos ? (socio.email ? esc(socio.email) : 'escribe su correo') : 'Muy pronto'}</small></button>
        </div>
        <div data-paso class="mt-3"></div></div>`);
    const paso = el.querySelector('[data-paso]');
    const elegir = (k) => {
      el.querySelectorAll('[data-canal]').forEach((b) => b.classList.toggle('on', b.dataset.canal === k));
      if (k === 'correo') {
        paso.innerHTML = `<label class="form-label small mb-1">Su correo</label><input class="form-control" type="email" data-mail value="${esc(socio.email || '')}" placeholder="correo@ejemplo.com">
          <button class="btn btn-primary w-100 mt-2" data-ir><i class="bi bi-envelope-paper me-1"></i>Enviar invitación por correo</button>
          <p class="small text-body-secondary mt-2 mb-0">Sale de <b>clubes@rotary.diwilo.com</b> con el nombre del club y la plantilla del distrito. Si responde, le llega a la presidencia.</p>`;
        paso.querySelector('[data-ir]').onclick = async (e) => {
          const mail = paso.querySelector('[data-mail]').value.trim();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { toast('Escribe un correo válido', false); return; }
          e.target.disabled = true;
          try { const r = await api(`/api/socios/socios/${socio.id}/invitacion`, { method: 'POST', body: { canal: 'correo', email: mail } });
            m.hide(); toast(r.correo?.sin_servicio ? 'Enlace creado. El envío de correos aún no está activo en este servidor.' : `Invitación enviada a ${mail}`); alListo?.(); }
          catch (x) { toast(x.message, false); e.target.disabled = false; }
        };
      } else {
        paso.innerHTML = '<div class="text-center small text-body-secondary py-2">Creando el enlace…</div>';
        api(`/api/socios/socios/${socio.id}/invitacion`, { method: 'POST', body: {} }).then((r) => {
          const tel = telWA(r.telefono), nombre = (r.nombre || '').split(' ')[0];
          const msg = `Hola ${nombre} 👋 Te invito a la app de ${club}. Entra a este enlace, confirma tu nombre, escribe tu correo y tu cédula, y crea tu contraseña: ${r.url}`;
          paso.innerHTML = `<label class="form-label small mb-1">Mensaje (puedes ajustarlo)</label><textarea class="form-control" rows="5" data-msg>${esc(msg)}</textarea>
            <div class="d-flex gap-2 mt-2"><button class="btn btn-outline-secondary flex-fill" data-c><i class="bi bi-clipboard me-1"></i>Copiar texto</button>
              <a class="btn btn-success flex-fill" target="_blank" rel="noopener" data-w href="#"><i class="bi bi-whatsapp me-1"></i>${tel ? 'Enviar a su WhatsApp' : 'Enviar por WhatsApp'}</a></div>
            <p class="small text-body-secondary mt-2 mb-0">${tel ? `Se abre el chat de ${esc(r.telefono)}. ` : 'No tiene celular en su ficha: WhatsApp te deja elegir el chat. '}El enlace sirve una sola vez; si generas otro, este deja de servir.</p>`;
          const texto = () => paso.querySelector('[data-msg]').value;
          paso.querySelector('[data-c]').onclick = () => navigator.clipboard?.writeText(texto()).then(() => toast('Texto copiado'), () => toast('No se pudo copiar', false));
          paso.querySelector('[data-w]').onclick = (e) => { e.currentTarget.href = `https://wa.me/${tel}?text=${encodeURIComponent(texto())}`; };
          alListo?.();
        }).catch((x) => { paso.innerHTML = `<div class="alert alert-danger small mb-0">${esc(x.message)}</div>`; });
      }
    };
    el.querySelectorAll('[data-canal]').forEach((b) => { b.onclick = () => elegir(b.dataset.canal); });
    elegir(RO.correos ? canal : 'whatsapp');
  };
  RO.invitarWA = (socio, club, alListo) => RO.invitar(socio, club, alListo, 'whatsapp');
  window.RO = RO;
})();
