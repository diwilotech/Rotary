// Tableros de los juegos del club. Cada uno recibe la vista del servidor (v) y el contexto (k) y devuelve HTML.
// Las jugadas van en botones con data-act (tipo) y data-d (datos en JSON); lo local (qué dado o carta elegiste) con data-sel.
(function () {
  const { esc } = window.App;
  const D = (o) => esc(JSON.stringify(o));
  const btn = (act, d, html, cls = 'btn-primary', extra = '') => `<button type="button" class="btn ${cls}" data-act="${act}" data-d="${D(d || {})}" ${extra}>${html}</button>`;
  const quien = (k, id) => k.nombre(id);
  const avatar = (k, id, s = 34) => window.RO.avatar({ nombre: k.nombreCompleto(id), foto: k.foto(id) }, s);
  const solo = (k, html) => (k.anfitrion ? html : '<div class="small text-body-secondary">Espera a quien creó la sala…</div>');
  const grilla = (items) => `<div class="jg-gr">${items.join('')}</div>`;
  const reloj = (dl) => (dl ? `<span class="badge text-bg-light border jg-reloj" data-deadline="${dl}"></span>` : '');
  // Barra de jugadores abajo (juegos por turnos): cada quien con su foto, lo que tiene y, el de turno, resaltado con su reloj.
  // Lo que tenga data-k nuevo respecto a la vista anterior entra animado (lo hace la página: ficha a la mesa, carta, marca, balota).
  const barra = (k, turno, info, dl = null) => `<div class="jg-barra">${k.jugadores.filter((p) => k.juega(p.id)).map((p) => `<div class="jg-asiento ${turno === p.id ? 'turno' : ''} ${p.conectado === false ? 'off' : ''}" title="${p.conectado === false ? 'Sin conexión' : ''}">
      ${avatar(k, p.id, 38)}<b class="text-truncate mw-100">${esc(p.id === k.yo ? 'Tú' : quien(k, p.id))}</b><small>${info(p.id)}</small>${turno === p.id ? (dl ? reloj(dl) : '<small class="jg-le">Le toca</small>') : ''}${p.conectado === false ? '<i class="bi bi-wifi-off jg-off"></i>' : ''}</div>`).join('')}</div>`;

  const T = {};
  /* El Impostor */
  T.impostor = (v, k) => {
    if (v.fase === 'pistas') return `<div class="jg-carta ${v.soy_impostor ? 'jg-imp' : ''}"><div class="small">Ronda ${v.ronda} de ${v.rondas} · ${esc(v.categoria)}</div>
        ${v.soy_impostor ? '<div class="jg-big">🕵️ Eres el impostor</div><div>No sabes la palabra: escucha las pistas e improvisa.</div>' : `<div class="small">Tu palabra</div><div class="jg-big">${esc(v.palabra || '')}</div>`}</div>
      <p class="text-center">Por turnos, cada quien dice <b>en voz alta</b> una pista de una sola palabra. Empieza <b>${esc(quien(k, v.empieza))}</b>.</p>
      <div class="text-center">${solo(k, btn('a_votar', {}, '<i class="bi bi-hand-index me-1"></i>Pasar a votar'))}</div>`;
    if (v.fase === 'votacion') return `<h3 class="h6 text-center">¿Quién es el impostor?</h3>${grilla(k.jugadores.filter((p) => p.id !== k.yo && k.juega(p.id)).map((p) => `<button type="button" class="jg-persona ${v.mi_voto === p.id ? 'on' : ''}" data-act="votar" data-d="${D({ a: p.id })}">${avatar(k, p.id)}<span>${esc(quien(k, p.id))}</span>${v.votaron.includes(p.id) ? '<i class="bi bi-check2"></i>' : ''}</button>`))}
      <p class="small text-center text-body-secondary mt-2">${v.votaron.length} de ${k.njug} votaron</p>`;
    return `<div class="jg-carta"><div class="jg-big">${v.resultado.pillado ? '¡Lo descubrieron!' : '¡El impostor se salió con la suya!'}</div>
        <div>El impostor era <b>${esc(quien(k, v.impostor))}</b> · la palabra era <b>${esc(v.palabra)}</b></div></div>
      ${grilla(k.jugadores.filter((p) => k.juega(p.id)).map((p) => `<div class="jg-persona">${avatar(k, p.id)}<span>${esc(quien(k, p.id))}</span><b>${v.resultado.cuenta[p.id] || 0} votos</b></div>`))}
      <div class="text-center mt-3">${solo(k, btn('siguiente', {}, v.ronda >= v.rondas ? 'Ver resultado final' : 'Siguiente ronda'))}</div>`;
  };
  /* Trivia */
  T.trivia = (v, k) => {
    const L = ['A', 'B', 'C', 'D'], COL = ['#17458F', '#D41367', '#E08E0B', '#009739'];
    const ops = v.opciones.map((o, i) => {
      const est = v.fase === 'pregunta' ? (v.mi_resp === i ? 'on' : '') : i === v.correcta ? 'ok' : v.mi_resp === i ? 'mal' : 'off';
      return `<button type="button" class="jg-op ${est}" style="--c:${COL[i]}" ${v.fase === 'pregunta' && v.mi_resp === null ? `data-act="responder" data-d="${D({ o: i })}"` : 'disabled'}><b>${L[i]}</b><span>${esc(o)}</span></button>`;
    });
    return `<div class="small text-center text-body-secondary">Pregunta ${v.n} de ${v.total}</div><div class="jg-pregunta">${esc(v.pregunta)}</div><div class="jg-ops">${ops.join('')}</div>
      <div class="text-center mt-3">${v.fase === 'pregunta' ? `<div class="small text-body-secondary mb-2">${v.respondieron.length} de ${k.njug} respondieron</div>${solo(k, btn('revelar', {}, 'Revelar', 'btn-outline-primary'))}`
        : `<div class="mb-2">${v.primero ? `⚡ Primero en acertar: <b>${esc(quien(k, v.primero))}</b> (+15)` : 'Nadie acertó'}</div>${solo(k, btn('siguiente', {}, v.n >= v.total ? 'Ver resultado final' : 'Siguiente pregunta'))}`}</div>`;
  };
  /* ¿Quién es más probable? */
  T.probable = (v, k) => {
    const js = k.jugadores.filter((p) => k.juega(p.id));
    if (v.fase === 'votar') return `<div class="small text-center text-body-secondary">${v.n} de ${v.total}</div><div class="jg-pregunta">${esc(v.frase)}</div>
      ${grilla(js.map((p) => `<button type="button" class="jg-persona ${v.mi_voto === p.id ? 'on' : ''}" data-act="votar" data-d="${D({ a: p.id })}">${avatar(k, p.id)}<span>${esc(quien(k, p.id))}</span></button>`))}
      <div class="text-center mt-2 small text-body-secondary">${v.votaron.length} de ${k.njug} votaron</div><div class="text-center mt-2">${solo(k, btn('revelar', {}, 'Revelar votos', 'btn-outline-primary'))}</div>`;
    const c = {}; Object.values(v.votos).forEach((a) => { c[a] = (c[a] || 0) + 1; }); const max = Math.max(1, ...Object.values(c));
    return `<div class="jg-pregunta">${esc(v.frase)}</div>${js.sort((a, b) => (c[b.id] || 0) - (c[a.id] || 0)).map((p) => `<div class="d-flex align-items-center gap-2 mb-2">${avatar(k, p.id, 30)}<span style="min-width:90px">${esc(quien(k, p.id))}</span>
        <div class="progress flex-grow-1" style="height:14px"><div class="progress-bar" style="width:${((c[p.id] || 0) / max) * 100}%"></div></div><b>${c[p.id] || 0}</b></div>`).join('')}
      <div class="text-center mt-3">${solo(k, btn('siguiente', {}, v.n >= v.total ? 'Ver resultado final' : 'Siguiente frase'))}</div>`;
  };
  /* Triqui */
  T.tictactoe = (v, k) => {
    const mio = v.marcas[k.yo], miTurno = v.fase === 'jugando' && v.turno === k.yo;
    const casillas = v.tablero.map((x, i) => `<button type="button" class="jg-tq ${v.linea?.includes(i) ? 'gana' : ''} ${x === 'X' ? 'x' : x === 'O' ? 'o' : ''}" ${x ? `data-k="t${i}${x}"` : ''} ${!x && miTurno ? `data-act="marcar" data-d="${D({ c: i })}"` : 'disabled'}>${x || ''}</button>`).join('');
    const est = v.fase === 'jugando' ? (miTurno ? `Tu turno (${mio})` : `Turno de ${esc(quien(k, v.turno))}`) : v.fase === 'gano' ? `¡Ganó ${esc(quien(k, v.ganador_partida))}!` : 'Empate';
    return `<div class="text-center fw-semibold mb-2">${est}</div><div class="jg-triqui">${casillas}</div>
      ${v.fase !== 'jugando' && k.juega(k.yo) ? `<div class="d-flex gap-2 justify-content-center mt-3">${btn('revancha', {}, 'Revancha')}${btn('terminar', {}, 'Terminar', 'btn-outline-secondary')}</div>` : ''}
      ${barra(k, v.fase === 'jugando' ? v.turno : null, (id) => `<b class="jg-tq-m ${v.marcas[id] === 'X' ? 'x' : 'o'}">${v.marcas[id] || ''}</b>`)}`;
  };
  /* Dos verdades y una mentira */
  T.mentira = (v, k) => {
    const autor = quien(k, v.autor);
    if (v.fase === 'escribir') return v.autor === k.yo ? `<h3 class="h6">Te toca: escribe tres cosas tuyas</h3><p class="small text-body-secondary">Dos ciertas y una mentira. Marca cuál es la mentira.</p>
        <form data-actform="escribir">${[0, 1, 2].map((i) => `<div class="input-group mb-2"><div class="input-group-text"><input class="form-check-input mt-0" type="radio" name="falsa" value="${i}" ${i === 2 ? 'checked' : ''} aria-label="Esta es la mentira"></div><input class="form-control" name="f${i}" maxlength="160" required placeholder="Cosa ${i + 1}" data-keep="m${i}"></div>`).join('')}
        <div class="small text-body-secondary mb-2">El círculo marcado es la mentira.</div><button class="btn btn-primary w-100">Listo</button></form>`
      : `<div class="jg-carta"><div class="jg-big">✍️</div><div><b>${esc(autor)}</b> está escribiendo sus tres cosas…</div></div>`;
    const frases = v.frases.map((f, i) => {
      const est = v.fase === 'revelar' ? (i === v.falsa ? 'mal' : 'ok') : v.mi_voto === i ? 'on' : '';
      const cnt = v.fase === 'revelar' ? Object.values(v.votos).filter((x) => x === i).length : null;
      return `<button type="button" class="jg-op ${est}" style="--c:#17458F" ${v.fase === 'votar' && v.autor !== k.yo ? `data-act="votar" data-d="${D({ i })}"` : 'disabled'}><b>${i + 1}</b><span>${esc(f)}${cnt !== null ? ` · ${cnt} votos` : ''}${v.autor === k.yo && i === v.falsa && v.fase !== 'revelar' ? ' (tu mentira)' : ''}</span></button>`;
    });
    return `<div class="small text-center text-body-secondary">Turno ${v.n} de ${v.total}</div><div class="jg-pregunta">¿Cuál es la mentira de ${esc(autor)}?</div><div class="jg-ops jg-ops1">${frases.join('')}</div>
      <div class="text-center mt-3">${v.fase === 'votar' ? `<div class="small text-body-secondary mb-2">${v.votaron.length} de ${k.njug - 1} votaron</div>${solo(k, btn('revelar', {}, 'Revelar', 'btn-outline-primary'))}` : solo(k, btn('siguiente', {}, v.n >= v.total ? 'Ver resultado final' : 'Siguiente turno'))}</div>`;
  };
  /* Dominó */
  const PIPS = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const mitad = (n) => `<span class="jg-m">${[...Array(9)].map((_, i) => `<i class="${PIPS[n].includes(i) ? 'p' : ''}"></i>`).join('')}</span>`;
  const ficha = (f, extra = '', vertical = false) => `<span class="jg-ficha ${vertical ? 'v' : ''} ${extra}">${mitad(f[0])}<span class="jg-sep"></span>${mitad(f[1])}</span>`;
  T.domino = (v, k) => {
    const miTurno = v.fase === 'jugando' && v.turno === k.yo, sel = k.sel?.f;
    let accion = '';
    if (v.fase === 'jugando' && v.mi_mano) {
      const elegida = sel !== undefined ? v.mi_mano[sel] : null, p = v.puntas;
      const lados = elegida && p ? ['izq', 'der'].filter((l) => elegida.includes(l === 'izq' ? p[0] : p[1])) : [];
      accion = miTurno ? (elegida && lados.length > 1 ? `<div class="d-flex gap-2 justify-content-center">${btn('poner', { f: sel, lado: 'izq' }, '⬅ Izquierda')}${btn('poner', { f: sel, lado: 'der' }, 'Derecha ➡')}</div>`
        : !v.puedo ? (v.pozo ? btn('robar', {}, `Robar del pozo (${v.pozo})`, 'btn-warning') : btn('pasar', {}, 'Pasar', 'btn-secondary')) : '<div class="small text-body-secondary">Toca la ficha que vas a poner</div>') : `<div class="small">Turno de <b>${esc(quien(k, v.turno))}</b></div>`;
    }
    const mano = v.mi_mano ? `<div class="jg-mano">${v.mi_mano.map((f, i) => { const p = v.puntas, ok = !p || f.some((x) => x === p[0] || x === p[1]);
      return `<button type="button" class="jg-fb" ${miTurno && ok ? (p && f.includes(p[0]) && f.includes(p[1]) && p[0] !== p[1] ? `data-sel="${D({ f: i })}"` : `data-act="poner" data-d="${D({ f: i })}"`) : 'disabled'}>${ficha(f, `${sel === i ? 'sel' : ''} ${miTurno && ok ? 'ok' : ''}`, true)}</button>`; }).join('')}</div>` : '';
    const fin = v.resultado_mano ? `<div class="jg-carta"><div class="jg-big">${v.resultado_mano.tranque ? '¡Tranque!' : '¡Dominó!'}</div><div><b>${esc(quien(k, v.resultado_mano.ganador))}</b> gana la mano y suma ${v.resultado_mano.puntos}</div></div>
      ${v.fase === 'fin_mano' ? `<div class="text-center">${k.anfitrion || k.yo === v.resultado_mano.ganador ? btn('otra_mano', {}, 'Otra mano') : '<span class="small text-body-secondary">Espera la siguiente mano…</span>'}</div>` : ''}` : '';
    return `<div class="d-flex flex-wrap gap-1 mb-2 justify-content-center"><span class="jg-chip">Pozo ${v.pozo}</span><span class="jg-chip">Mano ${v.mano_n} · a ${v.meta}</span></div>
      <div class="jg-mesa">${v.mesa.length ? v.mesa.map((f) => `<span class="jg-k" data-k="d${v.mano_n}-${f[0]}${f[1]}">${ficha(f, '', f[0] === f[1])}</span>`).join('') : '<span class="text-body-secondary small">La mesa está vacía</span>'}</div>
      <div class="small text-center text-body-secondary my-2">${esc(v.ultimo || '')}</div>${fin}<div class="text-center my-2">${accion}</div>${mano}
      ${barra(k, v.fase === 'jugando' ? v.turno : null, (id) => `${v.cuantas[id] ?? 0} fichas`)}`;
  };
  /* Parqués colombiano: tablero en cruz (4) o estrella (6 u 8) de madera. Cada color tiene su brazo: carril del centro
     = su llegada al cielo, salida en el brazo, cárcel en la esquina (con el nombre de quien juega) y su triángulo en el cielo.
     17 casillas por color: 8 hacia afuera, la punta (seguro) y 8 hacia adentro. El tablero gira para que tu color quede
     abajo a la izquierda; abajo va la barra del jugador de turno con los dados grandes. Dados que ruedan y fichas que
     caminan casilla por casilla (lo de la vista anterior se recuerda en PQ). */
  const caraDado = (n, cls = '') => `<span class="jg-dado3 ${cls}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[n].includes(i) ? 'p' : ''}"></i>`).join('')}</span>`;
  const PQ = { fichas: {}, tiro: '' };
  T.parques = (v, k) => {
    const n = v.puestos, S = 400, C = S / 2, SEGc = v.SEG, L = v.L;
    const r0f = 1.5 / Math.tan(Math.PI / n), c = (S / 2 - 12) / (r0f + 9.2), r0 = r0f * c;
    const dueno = {}; for (const [id, p] of Object.entries(v.puesto)) dueno[p] = Number(id);
    const colorP = (p) => (dueno[p] !== undefined ? v.color[dueno[p]] : '#a8a29e');
    const yoJuego = v.puesto[k.yo] !== undefined;
    // giro: la cárcel de quien mira queda abajo a la izquierda
    const giro = yoJuego ? (3 * Math.PI) / 4 - ((2 * Math.PI * v.puesto[k.yo]) / n - Math.PI / 2 + Math.PI / n) : 0;
    const th = (A) => (2 * Math.PI * A) / n - Math.PI / 2 + giro;
    const pt = (A, x, y) => { const t = th(A); return [C + x * Math.cos(t) - y * Math.sin(t), C + x * Math.sin(t) + y * Math.cos(t)]; };
    const celda = (A, col, d) => pt(A, r0 + (d + 0.5) * c, col * c);
    // casilla de la pista (índice absoluto) → brazo, carril y distancia al centro
    const pista = (a) => { const q = Math.floor(a / SEGc), r = a % SEGc, A = r >= 4 ? (q + 1) % n : q, s = r >= 4 ? r - 4 : r + 13;
      return s < 8 ? [A, -1, s] : s === 8 ? [A, 0, 8] : [A, 1, 16 - s]; };
    const seg = new Set(v.seguros), salidas = new Set(Array.from({ length: n }, (_, p) => p * SEGc));
    const f2 = (x) => x.toFixed(1);
    const rect = (A, col, d, fill, extra = '') => { const [x, y] = celda(A, col, d); return `<rect x="${f2(x - c / 2 + 0.6)}" y="${f2(y - c / 2 + 0.6)}" width="${f2(c - 1.2)}" height="${f2(c - 1.2)}" rx="2" fill="${fill}" stroke="#3b2a1a" stroke-width=".8" transform="rotate(${f2((th(A) * 180) / Math.PI)} ${f2(x)} ${f2(y)})" ${extra}/>`; };
    let svg = `<defs><radialGradient id="pqf" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="pqm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a5a2b"/><stop offset=".5" stop-color="#6b4220"/><stop offset="1" stop-color="#8a5a2b"/></linearGradient></defs>
      <rect x="2" y="2" width="${S - 4}" height="${S - 4}" rx="18" fill="url(#pqm)"/><rect x="8" y="8" width="${S - 16}" height="${S - 16}" rx="14" fill="#1f5135"/>`;
    // cárceles en las esquinas, con la foto y el nombre de quien juega ese color
    const jr = Math.min(3.3 * c, (r0 + 5.6 * c) * Math.sin(Math.PI / n) - 1.75 * c), carcel = {};
    for (let p = 0; p < n; p++) {
      const t = th(p) + Math.PI / n, rr = r0 + 5.6 * c, x = C + rr * Math.cos(t), y = C + rr * Math.sin(t); carcel[p] = [x, y];
      const id = dueno[p], turno = id !== undefined && v.turno === id && v.fase !== 'fin';
      svg += `${turno ? `<rect x="${f2(x - jr - 4)}" y="${f2(y - jr - 4)}" width="${f2(2 * jr + 8)}" height="${f2(2 * jr + 8)}" rx="${f2(jr * 0.4)}" fill="none" stroke="#fde047" stroke-width="3" class="jg-pq-luz"/>` : ''}
        <rect x="${f2(x - jr)}" y="${f2(y - jr)}" width="${f2(2 * jr)}" height="${f2(2 * jr)}" rx="${f2(jr * 0.35)}" fill="${colorP(p)}" stroke="#fff" stroke-width="2" opacity="${id !== undefined ? 1 : 0.45}"/>
        <rect x="${f2(x - jr * 0.8)}" y="${f2(y + jr * 0.12)}" width="${f2(1.6 * jr)}" height="${f2(0.68 * jr)}" rx="${f2(jr * 0.2)}" fill="#000" opacity=".18"/>`;
      if (id !== undefined) {
        const ar = jr * 0.3, ay = y - jr * 0.52, foto = k.foto && k.foto(id), cie = v.fichas[id].filter((q) => q >= v.CIELO).length;
        svg += `<clipPath id="pqa${p}"><circle cx="${f2(x)}" cy="${f2(ay)}" r="${f2(ar)}"/></clipPath><circle cx="${f2(x)}" cy="${f2(ay)}" r="${f2(ar + 1.5)}" fill="#fff"/>
          ${foto ? `<image href="${esc(foto)}" x="${f2(x - ar)}" y="${f2(ay - ar)}" width="${f2(2 * ar)}" height="${f2(2 * ar)}" clip-path="url(#pqa${p})" preserveAspectRatio="xMidYMid slice"/>`
            : `<text x="${f2(x)}" y="${f2(ay + ar * 0.38)}" font-size="${f2(ar * 1.05)}" text-anchor="middle" font-weight="800" fill="${colorP(p)}">${esc((k.nombreCompleto(id) || quien(k, id) || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</text>`}
          <text x="${f2(x)}" y="${f2(y - jr * 0.02)}" font-size="${f2(Math.min(10, jr * 0.27))}" text-anchor="middle" fill="#fff" font-weight="800" stroke="rgba(0,0,0,.35)" stroke-width=".6" paint-order="stroke">${esc(id === k.yo ? 'Tú' : quien(k, id))}${cie ? ` 👑${cie}` : ''}</text>`;
      }
    }
    // brazos: pista (marfil), carril de llegada (del color), punta y salida
    for (let a = 0; a < L; a++) { const [A, col, d] = pista(a), p = Math.floor(a / SEGc);
      const sal = salidas.has(a), fill = sal ? colorP(p) : '#fbf3e1';
      svg += rect(A, col, d, fill);
      const [x, y] = celda(A, col, d);
      if (sal) svg += `<text x="${f2(x)}" y="${f2(y + 2.6)}" font-size="${f2(c * 0.42)}" text-anchor="middle" fill="#fff" font-weight="800">SAL</text>`;
      else if (seg.has(a)) svg += `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(c * 0.36)}" fill="none" stroke="${colorP((p + 1) % n)}" stroke-width="1.6"/><text x="${f2(x)}" y="${f2(y + c * 0.17)}" font-size="${f2(c * 0.46)}" text-anchor="middle" fill="${colorP((p + 1) % n)}">★</text>`; }
    for (let A = 0; A < n; A++) for (let d = 0; d < 8; d++) svg += rect(A, 0, d, colorP(A), `opacity="${d % 2 ? 0.78 : 0.95}"`);
    // cielo: un triángulo por color
    const R1 = Math.hypot(r0, 1.5 * c), vx = (t) => [C + R1 * Math.cos(t), C + R1 * Math.sin(t)];
    for (let A = 0; A < n; A++) { const [x1, y1] = vx(th(A) - Math.PI / n), [x2, y2] = vx(th(A) + Math.PI / n); svg += `<polygon points="${C},${C} ${f2(x1)},${f2(y1)} ${f2(x2)},${f2(y2)}" fill="${colorP(A)}" stroke="#fff" stroke-width="1.5"/>`; }
    svg += `<circle cx="${C}" cy="${C}" r="${f2(Math.min(r0 * 0.55, 1.4 * c))}" fill="#fff8e1" stroke="#F7A81B" stroke-width="2"/><text x="${C}" y="${C + 3}" font-size="${f2(Math.min(9, c * 0.55))}" text-anchor="middle" fill="#9a6a00" font-weight="800">CIELO</text>`;

    // dónde va una ficha (avance p del jugador id, ficha i)
    const lugar = (id, p, i) => { const P = v.puesto[id];
      if (p < 0) { const [x, y] = carcel[P]; return [x + (i - 1.5) * jr * 0.42, y + jr * 0.46]; }
      if (p >= v.CIELO) { const t = th(P), rr = r0 * 0.72 + (i % 2) * 0.4 * c; return [C + rr * Math.cos(t) + (i < 2 ? -1 : 1) * 0.3 * c * Math.sin(t), C + rr * Math.sin(t) - (i < 2 ? -1 : 1) * 0.3 * c * Math.cos(t)]; }
      if (p > v.SAL) return celda(P, 0, 8 - (p - v.SAL));
      return celda(...pista((P * SEGc + p) % L)); };
    const miTurno = v.turno === k.yo, op = v.opciones;
    // dado elegido: el que eligió o el primero que sirve
    let sel = k.sel;
    if (!sel && op) { const i = op.dados.findIndex((x) => x.length); sel = i >= 0 ? { dado: i } : op.premios.findIndex((x) => x.length) >= 0 ? { premio: op.premios.findIndex((x) => x.length) } : null; }
    const nSel = sel && op ? (sel.premio !== undefined ? v.premios[sel.premio] : v.pendientes[sel.dado]) : null;
    const movibles = !miTurno ? [] : v.fase === 'al_cielo' ? v.fichas[k.yo].map((p, i) => (p >= 0 && p < v.CIELO ? i : -1)).filter((i) => i >= 0) : sel && op ? (sel.premio !== undefined ? op.premios[sel.premio] : op.dados[sel.dado]) || [] : [];
    // vista previa: a dónde llega cada ficha que se puede mover
    if (nSel && v.fase === 'mover') for (const i of movibles) { const [x, y] = lugar(k.yo, v.fichas[k.yo][i] + nSel, 0); svg += `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(c * 0.42)}" fill="none" stroke="${v.color[k.yo]}" stroke-width="2" stroke-dasharray="3 2" class="jg-pq-dest"/>`; }
    const cuenta = {}, fichas = [];
    for (const [ids, fs] of Object.entries(v.fichas)) { const id = Number(ids);
      fs.forEach((p, i) => { const [x, y] = lugar(id, p, i), key = p < 0 || p >= v.CIELO ? `${id}:${p}:${i}` : `${Math.round(x)},${Math.round(y)}`; cuenta[key] = (cuenta[key] || 0) + 1; fichas.push({ id, i, p, x, y, n: cuenta[key] - 1 }); }); }
    const rf = c * 0.36, antes = PQ.fichas, ahora = {}, mismaPartida = PQ.L === L && PQ.giro === giro;
    for (const f of fichas) {
      const puede = f.id === k.yo && movibles.includes(f.i), o = f.n * rf * 0.55, x = f.x + o, y = f.y - o, kf = `${f.id}:${f.i}`;
      ahora[kf] = { p: f.p, x, y };
      // si la ficha cambió de lugar, camina desde donde estaba (por la pista, casilla por casilla)
      let anim = '';
      const a0 = mismaPartida && antes[kf];
      if (a0 && a0.p !== f.p) {
        let puntos = [[a0.x, a0.y]];
        if (a0.p >= 0 && f.p > a0.p && f.p - a0.p <= 40) for (let q = a0.p + 1; q < f.p; q++) puntos.push(lugar(f.id, q, f.i));
        puntos.push([x, y]);
        const d = puntos.map(([px, py], z) => `${z ? 'L' : 'M'}${f2(px - x)},${f2(py - y)}`).join(' ');
        anim = `<animateMotion dur="${Math.min(2.4, 0.13 * (puntos.length - 1) + 0.25).toFixed(2)}s" path="${d}" fill="freeze" calcMode="linear"/>`;
      }
      const d = v.fase === 'al_cielo' ? { act: 'al_cielo', d: { f: f.i } } : { act: 'mover', d: { ...(sel || {}), f: f.i } };
      svg += `<g ${puede ? `data-act="${d.act}" data-d="${D(d.d)}" class="jg-fpq on"` : ''}>${anim}${puede ? `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(rf + 4)}" fill="none" stroke="#fde047" stroke-width="3" class="jg-pq-luz"/>` : ''}
        <ellipse cx="${f2(x + 1)}" cy="${f2(y + rf * 0.75)}" rx="${f2(rf)}" ry="${f2(rf * 0.4)}" fill="#000" opacity=".3"/>
        <circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(rf)}" fill="${v.color[f.id]}" stroke="#fff" stroke-width="1.6"/><circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(rf)}" fill="url(#pqf)"/>
        <circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(rf * 0.45)}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1"/>${puede ? `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(rf + 7)}" fill="transparent"/>` : ''}</g>`;
    }
    PQ.fichas = ahora; PQ.L = L; PQ.giro = giro;

    // dados: ruedan cuando llega una tirada nueva; los usados se ven apagados
    const tiro = v.dados ? `${v.turno}|${v.dados}|${v.log}` : '', rueda = tiro && tiro !== PQ.tiro; PQ.tiro = tiro || PQ.tiro;
    const quedan = [...(v.pendientes || [])];
    const usado = (x) => { const j = quedan.indexOf(x); if (j >= 0) { quedan.splice(j, 1); return false; } return v.fase === 'mover'; };
    const mias = v.fichas[k.yo] || [], enJuego = mias.filter((p) => p >= 0 && p < v.CIELO).length;
    let aviso = '', dados = '';
    if (v.fase === 'fin') aviso = '¡Partida terminada!';
    else if (miTurno && v.fase === 'tirar') {
      aviso = enJuego ? (v.dados && v.dados[0] === v.dados[1] ? '¡Par! Vuelve a tirar' : 'Te toca: toca los dados') : `Saca <b>par</b> para salir de la cárcel${v.intentos ? ` · intento ${v.intentos + 1} de 3` : ' · 3 intentos'}`;
      dados = `<button type="button" class="jg-pq-tirar" data-act="tirar" data-d="${D({})}">${(v.dados || [5, 6]).map((x) => caraDado(x, `g ${rueda ? 'rueda' : ''}`)).join('')}<span>Tirar</span></button>`;
    } else if (miTurno && v.fase === 'mover') {
      aviso = movibles.length ? `Mueves <b>${nSel}</b>: toca una ficha que brilla` : 'Con ese dado no puedes: elige el otro';
      dados = v.dados.map((x) => { const u = usado(x), i = v.pendientes.indexOf(x), ok = !u && i >= 0 && op.dados[i]?.length;
        return u ? caraDado(x, 'g usado') : `<button type="button" class="jg-pq-dsel ${sel?.dado === i ? 'on' : ''}" data-sel="${D({ dado: i })}" ${ok ? '' : 'disabled'}>${caraDado(x, `g ${rueda ? 'rueda' : ''}`)}</button>`; }).join('')
        + v.premios.map((x, i) => `<button type="button" class="jg-pq-dsel premio ${sel?.premio === i ? 'on' : ''}" data-sel="${D({ premio: i })}" ${op.premios[i].length ? '' : 'disabled'}><b>+${x}</b></button>`).join('')
        + btn('pasar', {}, 'Paso', 'btn-sm btn-light ms-1');
    } else {
      if (miTurno && v.fase === 'al_cielo') aviso = '¡Tres pares! Toca la ficha que va directo al cielo 👑';
      else aviso = v.fase === 'al_cielo' ? 'Sacó tres pares: manda una ficha al cielo' : v.dados ? 'Moviendo…' : 'Va a tirar…';
      dados = v.dados ? v.dados.map((x) => caraDado(x, `g ${usado(x) ? 'usado' : ''} ${rueda ? 'rueda' : ''}`)).join('') : '';
    }
    const ct = v.color[v.turno] || '#57534e';
    const abajo = `<div class="jg-pq-abajo" style="--c:${ct}">
        <div class="jg-pq-quien">${avatar(k, v.turno, 44)}<div class="min-w-0"><div class="fw-bold text-truncate">${esc(v.turno === k.yo ? 'Tu turno' : quien(k, v.turno))}</div><div class="small jg-pq-aviso">${aviso}</div></div></div>
        <div class="jg-pq-dados">${dados}${reloj(v.deadline)}</div></div>`;
    const reglas = `<details class="jg-pq-reglas"><summary>¿Cómo se juega?</summary><ul>
      <li>Cada quien tiene 4 fichas en su <b>cárcel</b> (la esquina de su color, con su nombre). Para salir hay que sacar <b>par</b>: 1-1 o 6-6 sacan todas; otro par saca dos.</li>
      <li>Salen a la casilla <b>SAL</b> de su color y le dan la vuelta al tablero; al llegar a la punta de su brazo entran por el carril de su color hasta el <b>cielo</b>.</li>
      <li>Con cada dado mueves una ficha (puede ser la misma): toca el dado y luego la ficha que brilla. Al cielo se llega con el número exacto.</li>
      <li>Si caes donde hay una ficha de otro color, <b>la mandas a la cárcel</b> y ganas 20 casillas de premio. Coronar una ficha da 10.</li>
      <li>En las <b>★</b> y en las salidas nadie come. Dos fichas tuyas juntas hacen <b>barrera</b>: nadie pasa.</li>
      <li>Par = vuelves a tirar; tres pares seguidos mandan una ficha al cielo. Hay 20 segundos por jugada.</li></ul></details>`;
    return `<div class="jg-pq">
      <svg class="jg-parques" viewBox="0 0 ${S} ${S}">${svg}</svg>
      <div class="jg-pq-log">${esc(v.log || '')}</div>
      ${abajo}
      ${yoJuego ? '' : '<div class="text-center small mt-1 text-body-secondary">Viendo la partida</div>'}
      ${reglas}</div>`;
  };
  /* RotaCartas */
  const COLC = { azul: '#17458F', oro: '#E08E0B', arandano: '#D41367', celeste: '#0067C8' };
  const NOMC = { azul: 'Azul', oro: 'Oro', arandano: 'Arándano', celeste: 'Celeste' };
  const cara = (c, P) => (c.t === 'n' ? c.v : c.t === 'mas2' ? '+2' : c.t === 'salta' ? '⊘' : c.t === 'sentido' ? '⇄' : c.t === 'comodin' ? '★' : c.t === 'mas4' ? '+4' : c.t === 'ph' ? '🏅' : P[c.p][0]);
  const carta = (c, P, extra = '', grande = false) => `<span class="jg-rc ${grande ? 'g' : ''} ${c.c ? '' : 'w'} ${extra}" style="--c:${COLC[c.c] || '#111'}" title="${c.t === 'p' ? esc(`${P[c.p][1]}: ${P[c.p][2]}`) : c.t === 'ph' ? 'Paul Harris' : ''}"><b>${cara(c, P)}</b>${c.t === 'p' ? `<small>${esc(P[c.p][1])}</small>` : c.t === 'ph' ? '<small>Paul Harris</small>' : ''}</span>`;
  T.rotacartas = (v, k) => {
    const P = v.poderes, miTurno = v.fase === 'jugando' && v.turno === k.yo;
    const mano = v.mi_mano ? `<div class="jg-mano">${v.mi_mano.map((c) => `<button type="button" class="jg-fb" ${miTurno && (!v.robo || v.robo === c.id) ? `data-sel="${D({ carta: c.id })}"` : 'disabled'}>${carta(c, P, k.sel?.carta === c.id ? 'sel' : '')}</button>`).join('')}</div>` : '';
    let ctrl = '';
    if (miTurno) {
      const c = v.mi_mano.find((x) => x.id === k.sel?.carta);
      if (c) {
        const wild = ['comodin', 'mas4', 'ph'].includes(c.t), obj = c.t === 'p' && ['companerismo', 'donacion', 'interact'].includes(c.p);
        ctrl = `<form data-actform="jugar" class="jg-carta text-start"><input type="hidden" name="id" value="${c.id}">
          ${wild ? `<div class="mb-2"><b>Elige color</b><div class="d-flex gap-1 flex-wrap mt-1">${Object.keys(COLC).map((x, i) => `<label class="btn btn-sm" style="background:${COLC[x]};color:#fff"><input type="radio" name="color" value="${x}" ${i === 0 ? 'checked' : ''}> ${NOMC[x]}</label>`).join('')}</div></div>` : ''}
          ${obj ? `<div class="mb-2"><b>¿A quién?</b><select class="form-select form-select-sm mt-1" name="a">${k.jugadores.filter((p) => k.juega(p.id) && p.id !== k.yo).map((p) => `<option value="${p.id}">${esc(quien(k, p.id))}</option>`).join('')}</select></div>` : ''}
          ${c.t === 'ph' ? `<div class="mb-2"><b>Llévate hasta tres cartas más</b><div class="d-flex flex-wrap gap-1 mt-1">${v.mi_mano.filter((x) => x.id !== c.id).map((x) => `<label class="jg-lleva"><input type="checkbox" name="llevar" value="${x.id}">${carta(x, P)}</label>`).join('')}</div></div>` : ''}
          ${c.t === 'p' ? `<div class="small text-body-secondary mb-2">${esc(P[c.p][1])}: ${esc(P[c.p][2])}</div>` : ''}<button class="btn btn-primary w-100">Jugar esta carta</button></form>`;
      } else ctrl = `<div class="d-flex gap-2 justify-content-center">${v.robo ? btn('pasar', {}, 'Quedármela y pasar', 'btn-secondary') : btn('robar', {}, 'Robar', 'btn-warning')}</div><div class="small text-body-secondary mt-1">${v.robo ? 'La que robaste calza: tócala para jugarla' : 'Toca una carta que calce'}</div>`;
    } else if (v.fase === 'jugando') ctrl = `<div class="small">Turno de <b>${esc(quien(k, v.turno))}</b></div>`;
    const fin = v.resultado ? `<div class="jg-carta"><div class="jg-big">¡${esc(quien(k, v.resultado.ganador))} se salió!</div><div>Suma ${v.resultado.puntos} puntos (la partida es a ${v.meta})</div></div>
      ${v.fase === 'fin_ronda' ? `<div class="text-center">${k.anfitrion || k.yo === v.resultado.ganador ? btn('otra_ronda', {}, 'Otra ronda') : '<span class="small text-body-secondary">Espera la siguiente ronda…</span>'}</div>` : ''}` : '';
    return `<div class="d-flex flex-wrap gap-1 mb-2 justify-content-center"><span class="jg-chip">Mazo ${v.mazo}</span><span class="jg-chip">${v.dir === 1 ? '↻' : '↺'}</span></div>
      <div class="d-flex align-items-center justify-content-center gap-3 my-2"><span class="jg-k" data-k="c${v.top.id}">${carta(v.top, P, '', true)}</span><div class="small">Color<br><b style="color:${COLC[v.color]}">● ${NOMC[v.color]}</b></div></div>
      <div class="small text-center text-body-secondary">${esc(v.log || '')}</div>${fin}<div class="text-center my-2">${ctrl}</div>${mano}
      <details class="small mt-2"><summary>Poderes del club</summary>${Object.values(P).map(([e, n, t]) => `<div>${e} <b>${esc(n)}</b>: ${esc(t)}</div>`).join('')}<div>🏅 <b>Paul Harris</b> (legendaria): eliges color y te llevas hasta tres cartas más.</div></details>
      ${barra(k, v.fase === 'jugando' ? v.turno : null, (id) => `${v.cuantas[id] ?? 0} cartas${v.una.includes(id) ? ' <b class="text-danger">¡RotaCartas!</b>' : ''}`, v.fase === 'jugando' ? v.deadline : null)}`;
  };
  /* Bingo: cartón propio, última balota grande, historial y botones de Línea / Bingo */
  const LET = 'BINGO';
  const balota = (v, modo) => (modo === 'numeros' ? `${LET[Math.min(4, Math.floor((v - 1) / 15))]}-${v}` : v);
  T.bingo = (v, k) => {
    const salio = new Set(v.cantadas.map(String)), marcas = new Set(v.marcas);
    const ult = v.ultima != null ? balota(v.ultima, v.modo) : null;
    const cab = `<div class="jg-bola-w"><div class="jg-bola ${ult ? '' : 'vacia'}" ${ult ? `data-k="b${esc(String(v.ultima))}"` : ''}>${ult ? esc(String(ult)) : '?'}</div>
      <div class="small text-body-secondary">${v.cantadas.length} de ${v.total} · quedan ${v.quedan}</div>
      ${v.aviso ? `<div class="jg-aviso">${esc(v.aviso)}</div>` : v.linea ? `<div class="small mt-1">Línea: <b>${esc(quien(k, v.linea.id))}</b> · ahora va por el cartón lleno</div>` : '<div class="small mt-1">Primero: ¡Línea! (fila, columna o diagonal)</div>'}
      ${solo(k, btn('cantar', {}, `<i class="bi bi-megaphone me-1"></i>${v.cantadas.length ? 'Cantar la siguiente' : 'Cantar la primera'}`, 'btn-primary btn-lg mt-2', v.quedan ? '' : 'disabled'))}</div>`;
    const carton = v.carton ? `<div class="jg-carton ${v.modo}">${v.modo === 'numeros' ? [...LET].map((l) => `<div class="jg-cab">${l}</div>`).join('') : ''}
        ${v.carton.map((x, i) => { const libre = x === null, ok = libre || salio.has(String(x)), m = libre || marcas.has(i);
          return `<button type="button" class="jg-cas ${libre ? 'libre' : ''} ${m ? 'm' : ok ? 'sale' : ''}" ${!libre && ok ? `data-act="marcar" data-d="${D({ i })}"` : 'disabled'}>${libre ? '⭐' : esc(String(x))}</button>`; }).join('')}</div>
      <div class="d-flex gap-2 justify-content-center mt-3">${btn('linea', {}, '¡Línea!', `btn-lg ${v.tengo_linea && !v.linea ? 'btn-warning jg-brilla' : 'btn-outline-warning'}`, v.linea ? 'disabled' : '')}${btn('bingo', {}, '¡BINGO!', `btn-lg ${v.tengo_bingo ? 'btn-success jg-brilla' : 'btn-outline-success'}`)}</div>
      <div class="small text-body-secondary text-center mt-1">Las casillas que ya salieron se iluminan: tócalas para marcarlas.</div>` : '';
    const hist = v.cantadas.length > 1 ? `<details class="mt-3"><summary class="small">Todas las que han salido (${v.cantadas.length})</summary><div class="jg-hist">${[...v.cantadas].reverse().map((x) => `<span>${esc(String(balota(x, v.modo)))}</span>`).join('')}</div></details>` : '';
    return cab + carton + hist;
  };
  window.RoJuegos = T;
})();
