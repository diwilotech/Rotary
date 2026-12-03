// Juegos del club: la sala de juegos (catálogo, código para unirse, salas abiertas, ranking del año) y cada partida.
// En vivo: la partida abre un WebSocket con la sala y, cuando alguien juega, el servidor avisa y el celular pide su vista (y por si
// acaso consulta cada 20 s). Sin WebSocket consulta cada 1,5 s. Solo se redibuja si cambió; los tableros están en /js/juegos/tableros.js.
// Conexión: si falla la red se muestra «Reconectando…» y se reintenta cada vez más espaciado; al volver a la pestaña consulta
// de una vez; la sala queda guardada en el celular y al abrir Juegos vuelve sola. Entrar por enlace: /staff/juegos.html?codigo=ABCD.
// Contenido de cada juego (preguntas, palabras, frases, casillas): /js/juegos/contenido.js. Retos y ranking del distrito.
DW.ready.then(async (me) => {
  if (!me.pageAllowed) return;
  const { api, esc, toast, modal } = window.App;
  const view = document.querySelector('[data-view]'), acciones = document.querySelector('[data-acciones]'), h1 = document.querySelector('[data-h1]');
  let catalogo = [], sala = null, timer = null, sel = null, desfase = 0, ocupado = false, fallos = 0, espera = 0;
  const C = window.App.Crud, LS = `ro_jg_sala_${me.business.id}`;
  const recordar = (id) => { try { id ? localStorage.setItem(LS, String(id)) : localStorage.removeItem(LS); } catch (_) {} };
  const recordada = () => { try { return Number(localStorage.getItem(LS)) || null; } catch (_) { return null; } };
  const deCat = (id) => catalogo.find((g) => g.id === id) || { nombre: id, emoji: '🎮' };

  document.head.insertAdjacentHTML('beforeend', `<style>
    .jg-cat{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))}
    .jg-g{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:16px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg)}.jg-g .e{font-size:2rem;line-height:1}
    .jg-codigo{font:800 2.2rem/1 ui-monospace,monospace;letter-spacing:.3em;color:var(--dw-p)}
    .jg-carta{background:linear-gradient(160deg,rgba(var(--dw-p-rgb),.1),var(--bs-body-bg));border:1px solid var(--bs-border-color);border-radius:18px;padding:18px;text-align:center;margin-bottom:12px}
    .jg-carta.jg-imp{background:linear-gradient(160deg,#1d2433,#3b1a2a);color:#fff}.jg-big{font-size:1.7rem;font-weight:800;margin:6px 0}
    .jg-gr{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}
    .jg-persona{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px;border-radius:14px;border:2px solid var(--bs-border-color);background:var(--bs-body-bg);color:inherit}.jg-persona.on{border-color:var(--dw-p);background:rgba(var(--dw-p-rgb),.08)}
    .jg-pregunta{font-size:1.25rem;font-weight:700;text-align:center;margin:8px 0 14px}
    .jg-ops{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}.jg-ops1{grid-template-columns:1fr}
    .jg-op{display:flex;gap:10px;align-items:center;text-align:left;padding:12px 14px;border-radius:14px;border:0;color:#fff;background:var(--c);font-weight:600}.jg-op b{background:rgba(255,255,255,.25);border-radius:8px;padding:2px 8px}
    .jg-op.on{outline:3px solid #111;outline-offset:2px}.jg-op.ok{background:#16a34a}.jg-op.mal{background:#dc2626}.jg-op.off{opacity:.45}.jg-op:disabled{cursor:default}
    .jg-triqui{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-width:300px;margin:0 auto}.jg-tq{aspect-ratio:1;border-radius:14px;border:2px solid var(--bs-border-color);background:var(--bs-body-bg);font-size:2.6rem;font-weight:800}
    .jg-tq.x{color:#17458F}.jg-tq.o{color:#D41367}.jg-tq.gana{background:#fef3c7}
    .jg-chip{display:inline-flex;align-items:center;gap:4px;font-size:.78rem;padding:3px 10px;border-radius:999px;border:1px solid var(--bs-border-color);background:var(--bs-body-bg)}.jg-chip.on{border-color:var(--dw-p);background:rgba(var(--dw-p-rgb),.1);font-weight:700}
    .jg-mesa{display:flex;flex-wrap:wrap;gap:3px;justify-content:center;align-items:center;min-height:64px;padding:10px;border-radius:14px;background:#14532d}
    .jg-ficha{display:inline-flex;align-items:center;background:#fff;border-radius:6px;border:1px solid #222;padding:2px}.jg-ficha.v{flex-direction:column}.jg-sep{background:#999;align-self:stretch;width:1px}.jg-ficha.v .jg-sep{height:1px;width:auto}
    .jg-m{display:grid;grid-template-columns:repeat(3,6px);gap:1px;padding:2px}.jg-m i{width:6px;height:6px;border-radius:50%}.jg-m i.p{background:#111}
    .jg-ficha.sel{outline:3px solid var(--dw-p)}.jg-ficha.ok{box-shadow:0 0 0 2px #16a34a}
    .jg-mano{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:10px;border-radius:14px;background:rgba(var(--dw-p-rgb),.05)}.jg-fb{border:0;background:none;padding:0}.jg-fb:disabled{opacity:.45}
    .jg-parques{display:block;width:100%;max-width:520px;margin:0 auto;filter:drop-shadow(0 6px 14px rgba(0,0,0,.25))}.jg-fpq{cursor:pointer}.jg-dados{font-size:2rem;line-height:1}.jg-dado{margin:0 2px}
    .jg-pq{max-width:540px;margin:0 auto}
    .jg-pq-abajo{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;padding:10px 12px;border-radius:16px;background:linear-gradient(135deg,var(--c),color-mix(in srgb,var(--c) 70%,#000));color:#fff;box-shadow:0 6px 16px color-mix(in srgb,var(--c) 45%,transparent);border-bottom:5px solid color-mix(in srgb,var(--c) 60%,#000)}
    .jg-pq-quien{display:flex;align-items:center;gap:10px;min-width:0;flex:1}.jg-pq-quien .ro-av{border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.15)}.jg-pq-aviso{opacity:.95;line-height:1.25}
    .jg-pq-dados{display:flex;align-items:center;gap:6px;flex-shrink:0}.jg-pq-dados .jg-reloj{background:rgba(255,255,255,.9)!important}
    .jg-dado3{display:inline-grid;grid-template-columns:repeat(3,1fr);gap:2px;width:30px;height:30px;padding:4px;border-radius:7px;background:#fff;box-shadow:inset 0 -2px 0 #d6d3d1,0 1px 3px rgba(0,0,0,.4)}.jg-dado3 i{border-radius:50%}.jg-dado3 i.p{background:#1c1917}
    .jg-dado3.g{width:54px;height:54px;padding:8px;gap:4px;border-radius:12px;background:linear-gradient(145deg,#fff,#e7e5e4);box-shadow:inset 0 -4px 0 #d6d3d1,0 4px 10px rgba(0,0,0,.35)}.jg-dado3.g i.p{background:radial-gradient(circle at 35% 35%,#57534e,#0c0a09)}
    .jg-dado3.usado{opacity:.35;filter:grayscale(1)}.jg-dado3.rueda{animation:jgroll .7s cubic-bezier(.2,.8,.3,1.2)}.jg-dado3.rueda+.jg-dado3.rueda,.jg-pq-dsel+.jg-pq-dsel .rueda{animation-delay:.08s}
    @keyframes jgroll{0%{transform:translateY(-30px) rotate(-320deg) scale(.5);opacity:.3}60%{transform:translateY(4px) rotate(20deg) scale(1.1);opacity:1}100%{transform:none}}
    .jg-pq-tirar{display:flex;align-items:center;gap:6px;border:0;background:none;padding:4px;border-radius:14px;color:#fff;font-weight:800;font-size:.85rem;flex-direction:row}.jg-pq-tirar span{display:block;padding:6px 10px;border-radius:999px;background:#fde047;color:#78350f;box-shadow:0 3px 0 #ca8a04}
    .jg-pq-tirar .jg-dado3{animation:jgsalta 1.2s ease-in-out infinite}.jg-pq-tirar .jg-dado3+.jg-dado3{animation-delay:.15s}@keyframes jgsalta{50%{transform:translateY(-5px) rotate(-6deg)}}
    .jg-pq-dsel{border:0;background:none;padding:3px;border-radius:15px}.jg-pq-dsel.on{background:#fde047;box-shadow:0 0 0 3px #fff}.jg-pq-dsel:disabled{opacity:.4}.jg-pq-dsel.premio b{display:inline-flex;align-items:center;justify-content:center;width:54px;height:54px;border-radius:12px;background:#fef3c7;color:#b45309;font-size:1.2rem}
    .jg-pq-luz{animation:jgpq 1s ease-in-out infinite}.jg-pq-dest{animation:jgpq 1.4s ease-in-out infinite}@keyframes jgpq{50%{opacity:.25}}
    .jg-pq-log{text-align:center;font-size:.85rem;margin-top:6px;font-weight:600}.jg-pq-reglas{margin-top:10px;font-size:.85rem}.jg-pq-reglas summary{cursor:pointer;font-weight:600;text-align:center}.jg-pq-reglas ul{margin:8px 0 0;padding-left:18px}
    @media (max-width:420px){.jg-dado3.g{width:46px;height:46px;padding:7px}.jg-pq-abajo{padding:8px}}
    .jg-rc{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;width:52px;height:76px;border-radius:9px;background:var(--c);color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25);font-weight:800;font-size:1.3rem;line-height:1}
    .jg-rc.w{background:linear-gradient(135deg,#17458F,#D41367,#E08E0B,#0067C8)}.jg-rc small{font-size:.5rem;font-weight:600;margin-top:4px;text-align:center}.jg-rc.g{width:78px;height:112px;font-size:2rem}.jg-rc.sel{transform:translateY(-8px);outline:3px solid #111}
    .jg-lleva{display:inline-flex;flex-direction:column;align-items:center;font-size:.7rem}.jg-lleva .jg-rc{width:40px;height:58px;font-size:1rem}
    .jg-net{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:1080;background:#b45309;color:#fff;border-radius:999px;padding:6px 14px;font-size:.85rem;box-shadow:0 4px 14px rgba(0,0,0,.25)}
    .jg-jug span.off{opacity:.45;filter:grayscale(1)}
    .jg-reto-rk{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}
    .jg-reto{display:flex;gap:10px;align-items:center;padding:12px;border-radius:14px;border:1px solid var(--bs-border-color);background:linear-gradient(135deg,rgba(var(--dw-p-rgb),.1),var(--bs-body-bg))}
    .jg-rk-mio{background:rgba(var(--dw-p-rgb),.1);border-radius:8px}
    .jg-bola-w{text-align:center;margin-bottom:12px}.jg-bola{display:inline-grid;place-items:center;min-width:96px;height:96px;padding:0 12px;border-radius:999px;background:radial-gradient(circle at 30% 30%,#fff,#f3c64b 45%,#c2840c);color:#1b1b1b;font-weight:800;font-size:1.6rem;box-shadow:0 8px 20px rgba(0,0,0,.25)}.jg-bola.vacia{background:var(--bs-secondary-bg);color:var(--bs-secondary-color)}
    .jg-aviso{display:inline-block;margin-top:6px;padding:4px 12px;border-radius:999px;background:rgba(var(--dw-p-rgb),.12);font-weight:600}
    .jg-carton{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;max-width:420px;margin:0 auto}.jg-cab{text-align:center;font-weight:800;color:var(--dw-p);font-size:1.2rem}
    .jg-cas{aspect-ratio:1;border-radius:10px;border:2px solid var(--bs-border-color);background:var(--bs-body-bg);font-weight:700;font-size:1.15rem;color:var(--bs-body-color);padding:2px;line-height:1.1;overflow:hidden}
    .jg-carton.palabras .jg-cas{font-size:.68rem;font-weight:600;overflow-wrap:anywhere}
    .jg-cas.sale{border-color:var(--dw-p);background:rgba(var(--dw-p-rgb),.12)}.jg-cas.m{background:var(--dw-p);border-color:var(--dw-p);color:#fff}.jg-cas.libre{background:#f3c64b;border-color:#f3c64b;font-size:1.3rem}.jg-cas:disabled{cursor:default}
    .jg-hist{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.jg-hist span{font-size:.75rem;padding:2px 8px;border-radius:999px;background:var(--bs-secondary-bg)}
    @keyframes jgb{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}.jg-brilla{animation:jgb 1s infinite}
    .jg-barra{display:flex;gap:8px;overflow-x:auto;padding:12px 2px 2px;margin-top:12px;border-top:1px dashed var(--bs-border-color)}
    .jg-asiento{position:relative;flex:1 0 82px;max-width:140px;display:flex;flex-direction:column;align-items:center;gap:1px;padding:8px 6px;border-radius:14px;background:var(--bs-tertiary-bg);font-size:.8rem;transition:transform .3s,box-shadow .3s,background .3s}
    .jg-asiento.turno{background:rgba(var(--dw-p-rgb),.12);box-shadow:0 0 0 2px var(--dw-p),0 6px 14px rgba(var(--dw-p-rgb),.25);transform:translateY(-4px)}.jg-asiento.off{opacity:.55}
    .jg-asiento .jg-le{color:var(--dw-p);font-weight:700}.jg-off{position:absolute;top:4px;right:6px;font-size:.75rem}.jg-tq-m{font-size:1.1rem}.jg-tq-m.x{color:#17458F}.jg-tq-m.o{color:#D41367}
    .jg-k{display:inline-flex}.jg-nuevo{animation:jgnuevo .5s cubic-bezier(.2,.9,.3,1.25)}.jg-tq.jg-nuevo{animation:jgpop .35s cubic-bezier(.2,.9,.3,1.4)}.jg-bola.jg-nuevo{animation:jgrueda .8s cubic-bezier(.2,.8,.3,1.1)}
    @keyframes jgnuevo{from{transform:translateY(60px) scale(.6) rotate(-8deg);opacity:0}to{transform:none;opacity:1}}@keyframes jgpop{from{transform:scale(.2);opacity:0}}
    @keyframes jgrueda{from{transform:translateX(-140px) rotate(-540deg);opacity:0}}@media (prefers-reduced-motion:reduce){.jg-nuevo{animation:none}}
    .jg-jug{display:flex;flex-wrap:wrap;gap:6px}.jg-jug span{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border-radius:999px;background:rgba(var(--dw-p-rgb),.07);font-size:.85rem}
  </style>`);
  // Vuelve a dibujar sin perder lo que se está escribiendo en un formulario (Dos verdades y una mentira)
  function pintarSinPerder(html) {
    const keep = {}; view.querySelectorAll('[data-keep]').forEach((i) => { keep[i.dataset.keep] = i.value; });
    const foco = document.activeElement?.dataset?.keep;
    view.innerHTML = html;
    view.querySelectorAll('[data-keep]').forEach((i) => { if (keep[i.dataset.keep] !== undefined) i.value = keep[i.dataset.keep]; if (i.dataset.keep === foco) i.focus(); });
  }

  /* ---------- Sala de juegos ---------- */
  async function lobby() {
    clearInterval(timer); cortarVivo(); sala = null; sel = null; red(true); history.replaceState(null, '', location.pathname); h1.textContent = 'Juegos';
    acciones.innerHTML = '';
    view.innerHTML = '<div class="dw-card text-body-secondary">Cargando…</div>';
    const [cat, salas, rk, retos, rkc] = await Promise.all([api('/api/juegos/catalogo'), api('/api/juegos/salas'), api('/api/juegos/ranking').catch(() => ({ rows: [] })),
      api('/api/juegos/retos').catch(() => ({ rows: [] })), api('/api/juegos/ranking-clubes').catch(() => ({ rows: [] }))]);
    catalogo = cat.rows;
    // Volver sola a la partida si la app se cerró o se cayó la conexión con la partida en juego
    if (salas.mia && recordada() === salas.mia.id && salas.mia.estado === 'jugando') return abrir(salas.mia.id);
    view.innerHTML = `<div class="dw-card mb-3 d-flex flex-wrap align-items-center gap-2"><i class="bi bi-controller fs-3" style="color:var(--dw-p)"></i><div class="flex-grow-1"><b>¿Te pasaron un código?</b><div class="small text-body-secondary">Escríbelo para entrar a la sala.</div></div>
        <form class="d-flex gap-2" data-unirse><input class="form-control text-uppercase" name="codigo" maxlength="4" placeholder="ABCD" style="width:110px;letter-spacing:.2em;font-weight:700" required><button class="btn btn-primary">Entrar</button></form></div>
      ${salas.abiertas.length ? `<div class="ro-h mt-0">Salas abiertas</div><div class="d-flex flex-wrap gap-2 mb-3">${salas.abiertas.map((s) => `<button type="button" class="btn btn-outline-primary" data-entrar="${esc(s.codigo)}">${deCat(s.juego).emoji} ${esc(deCat(s.juego).nombre)} · <b>${esc(s.codigo)}</b> · ${s.jugadores} ${s.estado === 'espera' ? '(esperando)' : '(jugando)'}</button>`).join('')}</div>` : ''}
      ${(salas.invitaciones || []).map((i) => `<div class="alert alert-success d-flex align-items-center gap-2 flex-wrap"><span class="fs-4">${deCat(i.juego).emoji}</span><span class="flex-grow-1"><b>${esc(i.invita ? i.invita.split(' ')[0] : 'Alguien')}</b> te invitó a jugar <b>${esc(deCat(i.juego).nombre)}</b>${i.club ? ` · ${esc(i.club)}` : ''} (sala ${esc(i.codigo)}).</span><button class="btn btn-success btn-sm" data-entrar="${esc(i.codigo)}">Entrar</button></div>`).join('')}
      ${salas.mia ? `<div class="alert alert-primary d-flex align-items-center gap-2 flex-wrap"><i class="bi bi-arrow-repeat fs-5"></i><span class="flex-grow-1">Tienes una partida ${salas.mia.estado === 'jugando' ? 'en juego' : 'esperando'}: <b>${deCat(salas.mia.juego).emoji} ${esc(deCat(salas.mia.juego).nombre)}</b> (sala ${esc(salas.mia.codigo)}).</span><button class="btn btn-primary btn-sm" data-volvera="${salas.mia.id}">Volver a la partida</button></div>` : ''}
      ${retos.rows.length ? `<div class="ro-h mt-0">Retos del distrito ${esc(retos.distrito || '')}</div><div class="d-grid gap-2 mb-3">${retos.rows.map((r) => `<div class="jg-reto flex-column align-items-stretch">
          <div class="d-flex gap-2 align-items-center"><span class="fs-2">${deCat(r.juego).emoji}</span>
          <div class="flex-grow-1 min-w-0"><b>${esc(r.nombre)}</b><div class="small text-body-secondary">${esc(deCat(r.juego).nombre)} · ${C.day(r.desde)} → ${C.day(r.hasta)} · gana ${r.gana === 'promedio' ? 'el mejor promedio por socio' : 'el club con más puntos'}</div>
            ${r.premio ? `<div class="small mt-1"><b>🏆 Premio:</b> ${esc(r.premio)}</div>` : ''}${r.descripcion ? `<div class="small text-body-secondary">${esc(r.descripcion)}</div>` : ''}</div>
          ${r.abierto ? `<button class="btn btn-primary btn-sm" data-crear="${r.juego}" data-reto="${r.id}"><i class="bi bi-trophy me-1"></i>Jugar por mi club</button>` : `<span class="badge text-bg-light border">${r.desde > C.todayCo() ? 'Pronto' : 'Cerrado'}</span>`}</div>
          ${r.total_clubes ? `<div class="jg-reto-rk mt-2"><div><div class="small fw-semibold mb-1">${r.mio ? `Tu club va <b>#${r.mio.puesto}</b> de ${r.total_clubes} · ${r.gana === 'promedio' ? `${r.mio.promedio} por socio` : `${r.mio.puntos} pts`}` : 'Tu club aún no suma: ¡arma una sala con tus socios!'}</div>
              ${r.clubes.map((k) => `<div class="d-flex gap-2 small py-1 border-bottom ${k.id === retos.mio || (r.mio && k.id === r.mio.id) ? 'jg-rk-mio fw-semibold' : ''}"><b style="width:22px">${['🥇', '🥈', '🥉'][k.puesto - 1] || k.puesto}</b><span class="flex-grow-1 text-truncate">${esc(k.club)}</span><b>${r.gana === 'promedio' ? k.promedio : `${k.puntos} pts`}</b></div>`).join('')}</div>
            ${r.jugadores.length ? `<div><div class="small fw-semibold mb-1">Mejores jugadores</div>${r.jugadores.map((j) => `<div class="d-flex gap-2 small py-1 border-bottom ${j.mio ? 'fw-semibold' : ''}"><b style="width:22px">${['🥇', '🥈', '🥉'][j.puesto - 1] || j.puesto}</b><span class="flex-grow-1 text-truncate">${esc(j.nombre)} <span class="text-body-secondary fw-normal">· ${esc(j.club)}</span></span><b>${j.puntos}</b></div>`).join('')}</div>` : ''}</div>` : ''}</div>`).join('')}</div>` : ''}
      <div class="ro-h mt-0">Elige un juego</div>
      <div class="jg-cat mb-4">${catalogo.map((g) => `<div class="jg-g"><span class="e">${g.emoji}</span><b>${esc(g.nombre)}</b><span class="small text-body-secondary flex-grow-1">${esc(g.resumen)}</span>
        <span class="small"><i class="bi bi-people me-1"></i>${g.min === g.max ? g.min : `${g.min} a ${g.max}`} · <i class="bi bi-clock me-1"></i>${esc(g.duracion)}</span>
        <div class="d-flex gap-2 flex-wrap"><button class="btn btn-primary btn-sm flex-grow-1" data-crear="${g.id}">Crear sala</button><button class="btn btn-light btn-sm" data-como="${g.id}">Cómo se juega</button>${g.contenido ? `<button class="btn btn-outline-primary btn-sm w-100" data-banco="${g.id}"><i class="bi bi-plus-circle me-1"></i>${esc(g.contenido.nombre)}: añadir${me.role === 'owner' ? ' y gestionar' : ''}</button>` : ''}</div></div>`).join('')}</div>
      ${rkc.rows.length ? `<div class="dw-card mb-3"><div class="ro-h mt-0"><i class="bi bi-trophy me-1"></i>Ranking entre clubes · retos del distrito ${esc(rkc.nombre || '')}</div>
          ${rkc.rows.slice(0, 10).map((r) => `<div class="d-flex align-items-center gap-2 py-1 px-1 border-bottom small ${r.id === rkc.mio ? 'jg-rk-mio fw-semibold' : ''}"><b style="width:22px">${['🥇', '🥈', '🥉'][r.puesto - 1] || r.puesto}</b><span class="flex-grow-1">${esc(r.club)}${r.id === rkc.mio ? ' (tu club)' : ''}</span><span class="text-body-secondary">${r.partidas} partidas · ${r.socios} socios</span><b>${r.puntos} pts</b></div>`).join('')}
          ${rkc.rows.some((r) => r.id === rkc.mio) ? '' : '<div class="small text-body-secondary mt-1">Tu club aún no suma puntos: juega un reto del distrito.</div>'}</div>` : ''}
      <div class="row g-3"><div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Ranking del año rotario ${esc(rk.nombre || '')}</div>
          ${rk.rows.length ? rk.rows.slice(0, 10).map((r, i) => `<div class="d-flex align-items-center gap-2 py-1 border-bottom small"><b style="width:22px">${['🥇', '🥈', '🥉'][i] || i + 1}</b><span class="flex-grow-1">${esc(r.nombre)}</span><span>${r.ganadas} ganadas · ${r.partidas} partidas</span></div>`).join('') : '<p class="small text-body-secondary mb-0">Aún no hay partidas este año.</p>'}</div></div>
        <div class="col-lg-6"><div class="dw-card h-100"><div class="ro-h mt-0">Últimas partidas</div>
          ${salas.recientes.length ? salas.recientes.map((s) => `<div class="small py-1 border-bottom">${deCat(s.juego).emoji} ${esc(deCat(s.juego).nombre)}${s.ganador ? ` · ganó <b>${esc(s.ganador)}</b>` : ''}</div>`).join('') : '<p class="small text-body-secondary mb-0">Nada todavía.</p>'}</div></div></div>`;
  }

  /* ---------- Preguntas, palabras, frases o casillas de un juego (en la página, no en una ventana) ---------- */
  // Desde la tarjeta del juego vuelve a la sala de juegos; desde la sala de espera vuelve a esa sala.
  function banco(juego, desdeSala = null) {
    clearInterval(timer); cortarVivo(); red(true);
    const g = deCat(juego);
    h1.textContent = `${g.emoji} ${g.nombre}`; acciones.innerHTML = '';
    history.replaceState(null, '', `#banco=${juego}`);
    window.RoContenido.montar(view, { base: '/api/juegos/contenido', juego, titulo: '', volver: () => (desdeSala ? abrir(desdeSala) : lobby()) });
    window.scrollTo({ top: 0 });
  }

  /* ---------- Una partida ---------- */
  const ctx = (s) => {
    const J = s.jugadores, por = Object.fromEntries(J.map((p) => [p.id, p]));
    return { yo: s.yo, anfitrion: s.sala.anfitrion_id === s.yo, jugadores: J, sel, njug: J.filter((p) => p.rol === 'jugador').length,
      nombre: (id) => (por[id]?.nombre || 'Alguien').split(' ')[0], nombreCompleto: (id) => por[id]?.nombre || '', foto: (id) => por[id]?.foto || null, juega: (id) => por[id]?.rol === 'jugador' };
  };
  function pintarSala() {
    const s = sala, g = deCat(s.sala.juego), k = ctx(s), anf = k.anfitrion;
    h1.textContent = `${g.emoji} ${g.nombre}${s.sala.reto ? ` · ${s.sala.reto.nombre}` : ''}`;
    recordar(s.sala.estado === 'terminada' ? null : s.sala.id);
    acciones.innerHTML = `<button class="btn btn-light" data-volver><i class="bi bi-arrow-left me-1"></i>Juegos</button>${anf && s.sala.estado !== 'terminada' ? '<button class="btn btn-outline-danger" data-cerrar>Cerrar sala</button>' : ''}`;
    const puntos = (id) => s.puntos?.[id] ?? 0;
    const jug = `<div class="jg-jug">${s.jugadores.map((p) => `<span class="${p.conectado === false ? 'off' : ''}" title="${p.conectado === false ? 'Sin conexión' : ''}">${p.conectado === false ? '<i class="bi bi-wifi-off"></i>' : ''}${window.RO.avatar({ nombre: p.nombre, foto: p.foto }, 26)}${esc(p.nombre.split(' ')[0])}${p.club ? ` <small class="text-body-secondary">(${esc(p.club)})</small>` : ''}${p.id === s.sala.anfitrion_id ? ' 👑' : ''}${p.rol === 'espectador' ? ' 👀' : ''}${s.juego ? ` · <b>${puntos(p.id)}</b>` : ''}</span>`).join('')}</div>`;
    let cuerpo;
    if (s.sala.estado === 'espera') {
      const n = k.njug, ok = n >= g.min && n <= g.max;
      cuerpo = `<div class="jg-carta"><div class="small">Código de la sala</div><div class="jg-codigo my-2">${esc(s.sala.codigo)}</div><div class="small text-body-secondary">Compártelo: los demás entran desde Juegos con este código.</div>
          <div class="d-flex flex-wrap gap-2 justify-content-center mt-2"><button class="btn btn-sm btn-primary" data-invitar><i class="bi bi-person-plus me-1"></i>Invitar (también de otros clubes)</button><button class="btn btn-sm btn-light" data-copiar><i class="bi bi-clipboard me-1"></i>Copiar invitación</button></div>
          ${s.sala.club ? `<div class="small mt-2"><i class="bi bi-arrow-left-right me-1"></i>Juegas como invitado en la sala de <b>${esc(s.sala.club)}</b></div>` : ''}</div>
        <div class="dw-card mb-3"><div class="ro-h mt-0">En la sala (${n} de ${g.min === g.max ? g.min : `${g.min} a ${g.max}`})</div>${jug}</div>
        <div class="text-center mb-3">${anf ? `<button class="btn btn-primary btn-lg" data-iniciar ${ok ? '' : 'disabled'}><i class="bi bi-play-fill me-1"></i>Empezar</button>${ok ? '' : `<div class="small text-body-secondary mt-1">Se necesitan ${g.min === g.max ? g.min : `de ${g.min} a ${g.max}`} jugadores</div>`}` : '<div class="text-body-secondary">Esperando a que empiece quien creó la sala…</div>'}</div>
        ${s.sala.juego === 'bingo' ? `<div class="text-center small mb-2">Modo: <b>${s.sala.opciones?.modo === 'palabras' ? 'Bingo rotario (palabras)' : 'Números del 1 al 75'}</b></div>` : ''}${s.sala.reto ? `<div class="alert alert-warning small py-2 text-center"><i class="bi bi-trophy me-1"></i>Partida del reto del distrito «${esc(s.sala.reto.nombre)}»: los puntos suman al ranking entre clubes.</div>` : ''}
        ${g.contenido && !s.sala.reto ? `<div class="text-center mb-3"><button class="btn btn-outline-primary btn-sm" data-banco="${s.sala.juego}"><i class="bi bi-plus-circle me-1"></i>Añadir ${esc(g.contenido.nombre.toLowerCase())} antes de empezar</button></div>` : ''}
        <details class="dw-card small"><summary class="fw-semibold">Cómo se juega</summary><p class="mb-0 mt-2">${esc(g.como || '')}</p></details>`;
    } else if (s.fin || s.sala.estado === 'terminada') {
      const orden = [...s.jugadores].filter((p) => p.rol === 'jugador').sort((a, b) => puntos(b.id) - puntos(a.id));
      cuerpo = `<div class="jg-carta"><div class="jg-big">🏆</div><div class="fs-5 fw-bold">${esc(s.fin?.texto || 'La sala se cerró')}</div></div>
        <div class="dw-card mb-3">${orden.map((p, i) => `<div class="d-flex align-items-center gap-2 py-1 border-bottom"><b style="width:24px">${['🥇', '🥈', '🥉'][i] || i + 1}</b>${window.RO.avatar({ nombre: p.nombre, foto: p.foto }, 28)}<span class="flex-grow-1">${esc(p.nombre)}</span><b>${puntos(p.id)}</b></div>`).join('')}</div>
        <div class="d-flex gap-2 justify-content-center"><button class="btn btn-primary" data-crear="${s.sala.juego}">Jugar otra vez</button><button class="btn btn-light" data-volver>Volver a Juegos</button></div>`;
    } else {
      const R = window.RoJuegos[s.sala.juego];
      cuerpo = `${MESA.has(s.sala.juego) ? '' : `<div class="dw-card mb-2">${jug}</div>`}${k.juega(k.yo) ? '' : '<div class="alert alert-info small py-2">Estás viendo la partida.</div>'}<div class="dw-card">${R ? R(s.juego, k) : 'Juego no disponible'}</div>`;
    }
    pintarSinPerder(cuerpo);
    animar(s);
    relojes();
  }
  // Lo nuevo desde la vista anterior (data-k) entra animado; al llegarte el turno el celular vibra.
  const MESA = new Set(['parques', 'domino', 'rotacartas', 'tictactoe']);   // traen su barra de jugadores abajo
  let vistos = null, vistosSala = null, miTurnoAntes = false;
  function animar(s) {
    if (vistosSala !== s.sala.id) { vistos = null; vistosSala = s.sala.id; }
    const ahora = new Set();
    view.querySelectorAll('[data-k]').forEach((el) => { ahora.add(el.dataset.k); if (vistos && !vistos.has(el.dataset.k)) el.classList.add('jg-nuevo'); });
    vistos = ahora;
    const miTurno = s.sala.estado === 'jugando' && s.juego?.turno === s.yo;
    if (miTurno && !miTurnoAntes) navigator.vibrate?.(80);
    miTurnoAntes = miTurno;
  }
  let vencio = 0;   // al acabarse el tiempo del turno se consulta una vez: el servidor aplica lo que toca y avisa a todos
  function relojes() {
    view.querySelectorAll('[data-deadline]').forEach((el) => { const dl = Number(el.dataset.deadline), s = Math.max(0, Math.ceil((dl - (Date.now() + desfase)) / 1000)); el.textContent = `⏱ ${s} s`; el.classList.toggle('text-danger', s <= 5);
      if (dl < Date.now() + desfase - 700 && vencio !== dl) { vencio = dl; consultar(true); } });
  }
  async function abrir(id, datos = null) {
    clearInterval(timer); cortarVivo(); sel = null;
    try { sala = datos || (await api(`/api/juegos/salas/${id}`)); } catch (x) { toast(x.message, false); return lobby(); }
    desfase = (sala.ahora || Date.now()) - Date.now();
    history.replaceState(null, '', `#sala=${sala.sala.id}`); pintarSala();
    let tic = 0; fallos = 0; espera = 0; vivo(sala.sala.id);
    // el reloj, cada 0,5 s; la consulta, cada 1,5 s sin WebSocket o cada 20 s con él (latido y por si se perdió un aviso)
    timer = setInterval(() => { relojes(); if (ocupado || ++tic % (ws?.readyState === 1 ? 40 : 3) !== 0) return; if (espera > 0) { espera--; return; } consultar(); }, 500);
  }
  // WebSocket de la sala: solo trae «hubo cambio». Si se cae, se reintenta (2 s → 4 → … hasta 30 s) y mientras tanto se consulta cada 1,5 s.
  let ws = null, wsSala = null, wsFallos = 0, wsReintento = null, wsPing = null;
  function vivo(id) {
    if (!('WebSocket' in window) || (ws && wsSala === id && ws.readyState <= 1)) return;
    cortarVivo(); wsSala = id;
    const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/juegos/salas/${id}/vivo`); ws = s;
    s.onopen = () => { wsFallos = 0; wsPing = setInterval(() => { try { s.send('ping'); } catch (_) {} }, 25000); consultar(); };
    s.onmessage = (e) => { if (e.data === 'pong') return; try { const m = JSON.parse(e.data); if (m.v && sala && m.v === sala.v) return; } catch (_) {} consultar(true); };
    s.onclose = () => {
      clearInterval(wsPing); if (ws !== s) return; ws = null;
      if (sala && sala.sala.id === id && sala.sala.estado !== 'terminada') wsReintento = setTimeout(() => vivo(id), Math.min(30000, 2000 * 2 ** wsFallos++));
    };
  }
  function cortarVivo() { clearTimeout(wsReintento); clearInterval(wsPing); const s = ws; ws = null; wsSala = null; try { s?.close(1000); } catch (_) {} }
  // Consulta la sala. Sin red: «Reconectando…» y reintentos cada vez más espaciados (1,5 s → 3 → 6 → hasta 12 s)
  let consultando = false, otraVez = false;
  async function consultar(aviso = false) {
    if (!sala) return;
    if (consultando) { if (aviso) otraVez = true; return; }   // llegó un aviso a mitad de una consulta: se repite al terminar
    consultando = true; otraVez = false;
    try {
      const r = await api(`/api/juegos/salas/${sala.sala.id}?v=${sala.v}`); desfase = (r.ahora || Date.now()) - Date.now();
      fallos = 0; red(true);
      if (r.jugadores) { const cambioFase = r.juego?.fase !== sala.juego?.fase || r.juego?.turno !== sala.juego?.turno; sala = r; if (cambioFase) sel = null; pintarSala(); }
    } catch (x) {
      if (x.status === 404) { recordar(null); toast('La sala ya no existe', false); return lobby(); }
      fallos++; espera = Math.min(7, 2 ** Math.min(fallos, 3) - 1); red(false);
    } finally { consultando = false; if (otraVez) consultar(); }
  }
  function red(ok) {
    let b = document.querySelector('.jg-net');
    if (ok) { b?.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'jg-net'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Reconectando…';
  }
  async function jugar(tipo, datos) {
    ocupado = true;
    try { const r = await api(`/api/juegos/salas/${sala.sala.id}/accion`, { method: 'POST', body: { tipo, datos } }); sala = r; sel = null; pintarSala(); }
    catch (x) { toast(x.status ? x.message : 'Sin conexión: tu jugada no se envió, intenta de nuevo', false); if (!x.status) red(false); } finally { ocupado = false; }
  }
  async function crear(juego, reto_id = null) {
    const body = { juego, reto_id };
    if (juego === 'bingo') {
      const out = await C.form({ title: '🎱 Nueva sala de Bingo', fields: [{ k: 'modo', label: '¿Con qué se juega?', type: 'select', options: [['numeros', 'Números del 1 al 75 (clásico)'], ['palabras', 'Bingo rotario (palabras del club)']], hint: 'El Bingo rotario usa las casillas del club, del distrito y de la app (al menos 24).' }], values: { modo: 'numeros' }, okText: 'Crear sala' });
      if (!out) return; body.modo = out.modo;
    }
    try { const r = await api('/api/juegos/salas', { method: 'POST', body }); abrir(r.sala.id, r); } catch (x) { toast(x.message, false); }
  }
  async function unirse(codigo) { try { const r = await api('/api/juegos/unirse', { method: 'POST', body: { codigo } }); abrir(r.sala.id, r); } catch (x) { toast(x.message, false); if (!sala) lobby(); } }

  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act],[data-sel],[data-crear],[data-como],[data-entrar],[data-volver],[data-iniciar],[data-cerrar],[data-copiar],[data-banco],[data-volvera]');
    if (!t || !(view.contains(t) || acciones.contains(t))) return;
    if (t.dataset.act) return jugar(t.dataset.act, JSON.parse(t.dataset.d || '{}'));
    if (t.dataset.sel) { const s = JSON.parse(t.dataset.sel); sel = JSON.stringify(sel) === JSON.stringify(s) ? null : s; return pintarSala(); }
    if (t.dataset.crear) return crear(t.dataset.crear, t.dataset.reto ? Number(t.dataset.reto) : null);
    if (t.dataset.banco) return banco(t.dataset.banco, sala ? sala.sala.id : null);
    if (t.dataset.volvera) return abrir(Number(t.dataset.volvera));
    if (t.dataset.entrar) return unirse(t.dataset.entrar);
    if (t.dataset.como) { const g = deCat(t.dataset.como); modal(`<div class="modal-header"><h2 class="modal-title h5">${g.emoji} ${esc(g.nombre)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div><div class="modal-body"><p>${esc(g.como)}</p><div class="small text-body-secondary">${g.min === g.max ? g.min : `De ${g.min} a ${g.max}`} jugadores · ${esc(g.duracion)}${g.espectadores ? ' · se puede ver como espectador' : ''}</div></div>`); return; }
    if (t.matches('[data-volver]')) { recordar(null); if (sala && sala.sala.estado === 'espera') await api(`/api/juegos/salas/${sala.sala.id}/salir`, { method: 'POST', body: {} }).catch(() => {}); return lobby(); }
    if (t.matches('[data-iniciar]')) { try { const r = await api(`/api/juegos/salas/${sala.sala.id}/iniciar`, { method: 'POST', body: {} }); abrir(r.sala.id, r); } catch (x) { toast(x.message, false); } return; }
    if (t.matches('[data-cerrar]')) { if (!(await window.App.confirm({ title: '¿Cerrar la sala?', text: 'La partida termina para todos.', ok: 'Cerrar' }))) return; await api(`/api/juegos/salas/${sala.sala.id}/cerrar`, { method: 'POST', body: {} }).catch(() => {}); return lobby(); }
    if (t.matches('[data-invitar]')) return invitar();
    if (t.matches('[data-copiar]')) { const txt = `Te invito a jugar ${deCat(sala.sala.juego).nombre} en ${me.business.name}. Entra aquí: ${location.origin}/staff/juegos.html?codigo=${sala.sala.codigo} (o en Juegos con el código ${sala.sala.codigo})`; navigator.clipboard?.writeText(txt).then(() => toast('Invitación copiada')).catch(() => prompt('Copia:', txt)); }
  });
  // Invitar: socios con cuenta del club de la sala y de los clubes del distrito; a cada uno le llega una notificación
  async function invitar() {
    let d; try { d = await api(`/api/juegos/salas/${sala.sala.id}/invitables`); } catch (x) { return toast(x.message, false); }
    const grupos = {}; for (const p of d.rows) (grupos[p.club] ||= []).push(p);
    const item = (p) => `<label class="d-flex align-items-center gap-2 py-1" data-n="${esc((p.nombre + ' ' + p.club).toLowerCase())}"><input type="checkbox" class="form-check-input m-0" value="${p.id}" ${p.adentro ? 'disabled checked' : ''}><span class="flex-grow-1">${esc(p.nombre)}</span>${p.adentro ? '<span class="badge text-bg-light">En la sala</span>' : p.invitado ? '<span class="badge text-bg-success">Invitado</span>' : ''}</label>`;
    const { el: root, m } = modal(`<div class="modal-header"><h2 class="modal-title h5"><i class="bi bi-person-plus me-2"></i>Invitar a la sala ${esc(sala.sala.codigo)}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
      <div class="modal-body"><input class="form-control mb-2" placeholder="Buscar por nombre o club" data-buscar>
        <div style="max-height:55vh;overflow:auto">${Object.entries(grupos).map(([club, l]) => `<details class="mb-2" ${l[0].mio ? 'open' : ''} data-g><summary class="fw-semibold small">${esc(club)} (${l.length})</summary>${l.map(item).join('')}</details>`).join('') || '<div class="text-body-secondary small">No hay socios con cuenta para invitar.</div>'}</div>
        <div class="small text-body-secondary mt-2">Les llega una notificación; al tocarla entran a esta sala desde su club.</div></div>
      <div class="modal-footer"><button class="btn btn-primary" data-enviar><i class="bi bi-send me-1"></i>Invitar</button></div>`);
    root.querySelector('[data-buscar]')?.addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); root.querySelectorAll('label[data-n]').forEach((l) => (l.hidden = q && !l.dataset.n.includes(q))); if (q) root.querySelectorAll('[data-g]').forEach((g) => (g.open = true)); });
    root.querySelector('[data-enviar]')?.addEventListener('click', async () => {
      const socios = [...root.querySelectorAll('input[type=checkbox]:checked:not(:disabled)')].map((i) => Number(i.value));
      if (!socios.length) return toast('Elige a quién invitar', false);
      try { const r = await api(`/api/juegos/salas/${sala.sala.id}/invitar`, { method: 'POST', body: { socios } }); toast(`Invitación enviada a ${r.invitados}`); m.hide(); } catch (x) { toast(x.message, false); }
    });
  }

  view.addEventListener('submit', (e) => {
    const f = e.target; e.preventDefault();
    if (f.matches('[data-unirse]')) return unirse(f.codigo.value.trim());
    if (f.dataset.actform === 'escribir') return jugar('escribir', { frases: [f.f0.value, f.f1.value, f.f2.value], falsa: Number(new FormData(f).get('falsa')) });
    if (f.dataset.actform === 'jugar') { const d = new FormData(f); return jugar('jugar', { id: Number(d.get('id')), color: d.get('color') || undefined, a: d.get('a') ? Number(d.get('a')) : undefined, llevar: d.getAll('llevar').map(Number).slice(0, 3) }); }
  });

  // Al volver a la app o a la pestaña: consultar de una vez (el celular pausa los relojes en segundo plano)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && sala) { espera = 0; consultar(); } });
  window.addEventListener('online', () => { if (sala) { espera = 0; consultar(); } });
  const bq = /^#banco=([a-z]+)$/.exec(location.hash);
  if (bq) { catalogo = (await api('/api/juegos/catalogo')).rows; return banco(bq[1]); }
  const ini = /^#sala=(\d+)$/.exec(location.hash), cod = new URLSearchParams(location.search).get('codigo');
  if (cod) { history.replaceState(null, '', location.pathname); return unirse(cod.trim().toUpperCase().slice(0, 4)); }
  if (ini) return abrir(Number(ini[1]));
  await lobby().catch((x) => { view.innerHTML = `<div class="dw-card">${esc(x.message)}</div>`; });
});
