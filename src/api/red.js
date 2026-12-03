// Red de clubes (base, siempre activa): los clubes de un mismo distrito — los tres programas — se conocen y se escriben.
//   GET  /api/red/clubes                 directorio: logo, programa, presidencia, socios, proyectos
//   GET  /api/red/clubes/:id             perfil: datos, junta, cifras, proyectos, próximas obras y eventos (sin lo oculto;
//                                         el club propio ve todo con `oculto` para prender/apagar)
//   GET  /api/red/clubes/:id/logo        el logo de la app de ese club
//   PUT  /api/red/perfil                 (junta) { descripcion, fundado, lugar, reunion, instagram }
//   POST /api/red/ocultar                (junta) { tipo: proyecto|reunion, id, oculto }
//   GET  /api/red/actividad              próximas obras y eventos de todos + lo que han hecho (proyectos en curso y finalizados)
//   POST /api/red/unirme/:reunionId      (junta) pide unirse a la obra/evento de otro club: escribe en el chat club a club
//   GET  /api/red/chats                  conversaciones que puede ver: presidentes (presidencias) y club a club (juntas)
//   GET  /api/red/chats/:canal?desde=    mensajes (marca leído)   ·   POST /api/red/chats/:canal { texto }
// Canales: 'pres' = presidencias de los clubes del distrito + el negocio del distrito; 'cc:<A>:<B>' = juntas de A y B.
import { json, readJson, HttpError } from '../lib/http.js';
import { all, one, today } from '../lib/crud.js';
import { notificarUsuarios, enSegundoPlano } from '../lib/push.js';
import { socioDeSesion, distritoDe, conSigla, programa, cargosTexto, ordenSocio } from '../lib/rotaract.js';

const JUNTA = ['owner', 'admin'];
const ahora = () => Date.now();
const DEF = (env) => env.DISTRITO_DEFECTO || '4271';
// Clubes de la red: negocios activos con el mismo código de distrito, de cualquier programa, que no son distritos.
const CLUBES_SQL = `SELECT b.id, b.name, b.slug, COALESCE(k.programa, 'rotaract') programa, k.perfil, s.logo_key FROM businesses b
  LEFT JOIN ro_club_config k ON k.business_id = b.id LEFT JOIN business_settings s ON s.business_id = b.id
  WHERE b.status = 'active' AND b.archived_at IS NULL AND COALESCE(k.es_distrito, 0) = 0 AND COALESCE(k.distrito, ?) = ?`;
// Condición «business_id es un club de la red» (2 parámetros: defecto y código), sin listas de ids
const EN_RED = `business_id IN (SELECT b.id FROM businesses b LEFT JOIN ro_club_config k ON k.business_id = b.id
  WHERE b.status = 'active' AND b.archived_at IS NULL AND COALESCE(k.es_distrito, 0) = 0 AND COALESCE(k.distrito, ?) = ?)`;

async function red(c) {
  const d = await distritoDe(c.env, c.businessId);
  if (!d.codigo || d.codigo === '0') throw new HttpError(409, 'Tu club no está en un distrito: escribe el código en Socios → Certificados → Datos del club', 'SIN_DISTRITO');
  return d;
}
const perfilDe = (txt) => { try { const p = JSON.parse(txt || '{}'); return p && typeof p === 'object' ? p : {}; } catch (_) { return {}; } };
const clubPublico = (b) => ({ id: b.id, nombre: conSigla(b.name, b.programa), nombre_limpio: b.name, programa: programa(b.programa).nombre, sigla: programa(b.programa).sigla,
  logo: b.logo_key ? `/api/red/clubes/${b.id}/logo` : null, descripcion: perfilDe(b.perfil).descripcion || null });
async function clubDeRed(c, d, id) {
  const b = await one(c.env, `${CLUBES_SQL} AND b.id = ?`, DEF(c.env), d.codigo, id);
  if (!b) throw new HttpError(404, 'Ese club no está en tu distrito');
  return b;
}
const ocultosDe = async (env, bid) => new Set((await all(env, 'SELECT tipo, ref_id FROM ro_red_ocultos WHERE business_id = ?', bid)).map((o) => `${o.tipo}:${o.ref_id}`));
// Foto de un proyecto solo si es un enlace público (las subidas al club se sirven solo dentro del club)
const fotoPublica = (u) => (u && /^https:\/\//.test(u) ? u : null);

// ---- chat ----
const canalCC = (a, b) => `cc:${[a, b].sort().join(':')}`;
async function canalOk(c, d, canal) {
  if (canal === 'pres') {
    if (c.role !== 'owner') throw new HttpError(403, 'El canal de presidentes es solo para las presidencias');
    return { canal, tipo: 'pres', nombre: `Presidentes · Distrito ${d.codigo}` };
  }
  const m = /^cc:([\w-]+):([\w-]+)$/.exec(canal || '');
  if (!m || ![m[1], m[2]].includes(c.businessId) || m[1] === m[2]) throw new HttpError(404, 'Conversación no encontrada');
  if (!JUNTA.includes(c.role)) throw new HttpError(403, 'Las conversaciones entre clubes son de la junta');
  const otro = await clubDeRed(c, d, m[1] === c.businessId ? m[2] : m[1]);
  return { canal, tipo: 'club', otro, nombre: conSigla(otro.name, otro.programa) };
}
// Quién recibe el aviso de un mensaje: presidencias de la red + dueños del negocio del distrito; o las juntas de los dos clubes
async function destinatarios(env, d, ch) {
  if (ch.tipo === 'pres') return all(env, `SELECT m.user_id, m.business_id FROM memberships m WHERE m.role = 'owner' AND (m.${EN_RED}
    OR m.business_id IN (SELECT business_id FROM ro_club_config WHERE es_distrito = 1 AND COALESCE(distrito, ?) = ?))`, DEF(env), d.codigo, DEF(env), d.codigo);
  const [, a, b] = ch.canal.split(':');
  return all(env, "SELECT user_id, business_id FROM memberships WHERE role IN ('owner', 'admin') AND business_id IN (?, ?)", a, b);
}
async function escribir(c, d, ch, texto) {
  texto = String(texto || '').trim().slice(0, 2000);
  if (!texto) throw new HttpError(400, 'Escribe un mensaje');
  const s = await socioDeSesion(c), club = await one(c.env, `${CLUBES_SQL} AND b.id = ?`, DEF(c.env), d.codigo, c.businessId);
  const autor = s?.nombre || c.session.name || c.session.email || 'Alguien', cargo = s && ordenSocio(s) < 99 ? cargosTexto(s) : (c.role === 'owner' ? 'Presidencia' : 'Junta');
  const r = await c.env.DB.prepare('INSERT INTO ro_red_mensajes (canal, codigo, business_id, user_id, autor, cargo, texto, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(ch.canal, d.codigo, c.businessId, c.session.user_id, autor, cargo, texto, ahora()).run();
  const id = r.meta.last_row_id;
  await marcarLeido(c, d, ch.canal, id);
  // Aviso en la campana a los demás (cada uno en SU club); no se repite si ya tiene uno sin leer de esta conversación
  const nombreClub = club ? conSigla(club.name, club.programa) : `Distrito ${d.codigo}`;
  enSegundoPlano(c, (async () => {
    const url = `/staff/red.html#chat=${encodeURIComponent(ch.canal)}`;
    const pend = new Set((await all(c.env, 'SELECT user_id FROM ro_notificaciones WHERE url = ? AND leida_at IS NULL AND created_at > ?', url, ahora() - 6 * 3600e3)).map((x) => x.user_id));
    const porClub = {};
    for (const x of await destinatarios(c.env, d, ch)) if (x.user_id !== c.session.user_id && !pend.has(x.user_id)) (porClub[x.business_id] ||= new Set()).add(x.user_id);
    await Promise.all(Object.entries(porClub).map(([biz, us]) => notificarUsuarios(c.env, biz, [...us], {
      tipo: 'red', titulo: ch.tipo === 'pres' ? `💬 Presidentes: ${autor.split(' ')[0]} (${nombreClub})` : `💬 ${nombreClub} les escribió`,
      cuerpo: texto.slice(0, 140), url })));
  })());
  return id;
}
async function marcarLeido(c, d, canal, id) {
  await c.env.DB.prepare('INSERT INTO ro_red_leidos (user_id, canal, codigo, ultimo_id) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, canal, codigo) DO UPDATE SET ultimo_id = MAX(ultimo_id, excluded.ultimo_id)')
    .bind(c.session.user_id, canal, d.codigo, id).run();
}

export function routes(r) {
  r.get('/api/red/clubes', 'tenant:red', async (c) => {
    const d = await red(c);
    const [clubes, socios, proys, pres] = await Promise.all([
      all(c.env, `${CLUBES_SQL} ORDER BY b.name`, DEF(c.env), d.codigo),
      all(c.env, `SELECT business_id, COUNT(*) n FROM ro_socios WHERE estado = 'activo' AND ${EN_RED} GROUP BY business_id`, DEF(c.env), d.codigo),
      all(c.env, `SELECT business_id, COUNT(*) n, SUM(estado = 'en_curso') curso FROM ro_proyectos WHERE estado IN ('en_curso', 'finalizado', 'planeacion') AND ${EN_RED}
        AND NOT EXISTS (SELECT 1 FROM ro_red_ocultos o WHERE o.business_id = ro_proyectos.business_id AND o.tipo = 'proyecto' AND o.ref_id = ro_proyectos.id) GROUP BY business_id`, DEF(c.env), d.codigo),
      all(c.env, `SELECT business_id, nombre, cargo, cargo2 FROM ro_socios WHERE estado = 'activo' AND (cargo LIKE 'President%del club' OR cargo2 LIKE 'President%del club') AND ${EN_RED}`, DEF(c.env), d.codigo),
    ]);
    const por = (l, id) => l.find((x) => x.business_id === id);
    return json({ distrito: d.codigo, mio: c.businessId, junta: JUNTA.includes(c.role), presidencia: c.role === 'owner',
      rows: clubes.map((b) => ({ ...clubPublico(b), socios: por(socios, b.id)?.n || 0, proyectos: por(proys, b.id)?.n || 0, en_curso: por(proys, b.id)?.curso || 0,
        presidencia: por(pres, b.id)?.nombre || null, mio: b.id === c.businessId })) });
  });

  r.get('/api/red/clubes/:id/logo', 'tenant:red', async (c) => {
    const d = await red(c), b = await clubDeRed(c, d, c.params.id);
    const obj = b.logo_key && c.env.FILES ? await c.env.FILES.get(b.logo_key) : null;
    if (!obj) throw new HttpError(404, 'Sin logo');
    return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'image/png', 'cache-control': 'private, max-age=3600' } });
  });

  r.get('/api/red/clubes/:id', 'tenant:red', async (c) => {
    const d = await red(c), b = await clubDeRed(c, d, c.params.id), mio = b.id === c.businessId, hoy = today();
    const [junta, cifras, proyectos, agenda, ocultos] = await Promise.all([
      all(c.env, "SELECT nombre, cargo, cargo2 FROM ro_socios WHERE business_id = ? AND estado = 'activo' AND ((cargo IS NOT NULL AND cargo NOT IN ('', 'Socio', 'Socia')) OR cargo2 IS NOT NULL)", b.id),
      one(c.env, "SELECT (SELECT COUNT(*) FROM ro_socios WHERE business_id = ?1 AND estado = 'activo') socios, (SELECT COUNT(*) FROM ro_proyectos WHERE business_id = ?1 AND estado = 'finalizado') finalizados, (SELECT COUNT(*) FROM ro_reuniones WHERE business_id = ?1 AND tipo = 'obra' AND estado = 'realizada') obras", b.id),
      all(c.env, `SELECT p.id, p.nombre, p.objetivo, p.descripcion, p.estado, p.fecha_inicio, p.fecha_fin, p.beneficiados, p.horas_servicio, p.foto_url, COALESCE(m.nombre, p.comunidad) comunidad
        FROM ro_proyectos p LEFT JOIN ro_comunidades m ON m.id = p.comunidad_id AND m.business_id = p.business_id
        WHERE p.business_id = ? AND p.estado IN ('planeacion', 'en_curso', 'finalizado') ORDER BY CASE p.estado WHEN 'en_curso' THEN 0 WHEN 'planeacion' THEN 1 ELSE 2 END, COALESCE(p.fecha_fin, p.fecha_inicio) DESC LIMIT 60`, b.id),
      all(c.env, `SELECT r.id, r.tipo, r.titulo, r.fecha, r.hora_ini, r.lugar, r.modalidad, p.nombre proyecto FROM ro_reuniones r LEFT JOIN ro_proyectos p ON p.id = r.proyecto_id AND p.business_id = r.business_id
        WHERE r.business_id = ? AND r.tipo IN ('obra', 'evento') AND r.estado <> 'cancelada' AND r.fecha >= ? ORDER BY r.fecha LIMIT 30`, b.id, hoy),
      ocultosDe(c.env, b.id),
    ]);
    const oc = (t, x) => ocultos.has(`${t}:${x.id}`);
    // totales de impacto solo con lo que se muestra
    const vis = proyectos.filter((p) => mio || !oc('proyecto', p));
    return json({ club: { ...clubPublico(b), perfil: perfilDe(b.perfil), mio },
      junta: junta.sort((x, y) => ordenSocio(x) - ordenSocio(y)).map((s) => ({ nombre: s.nombre, cargo: cargosTexto(s) })),
      cifras: { ...cifras, beneficiados: vis.filter((p) => !oc('proyecto', p)).reduce((t, p) => t + (p.beneficiados || 0), 0), horas: vis.filter((p) => !oc('proyecto', p)).reduce((t, p) => t + (p.horas_servicio || 0), 0) },
      proyectos: vis.map(({ foto_url: f, descripcion, ...p }) => ({ ...p, objetivo: p.objetivo || descripcion, foto: fotoPublica(f), ...(mio ? { oculto: oc('proyecto', p) } : {}) })),
      agenda: agenda.filter((x) => mio || !oc('reunion', x)).map((x) => ({ ...x, ...(mio ? { oculto: oc('reunion', x) } : {}) })),
      puede_escribir: !mio && JUNTA.includes(c.role), canal: mio ? null : canalCC(c.businessId, b.id) });
  });

  r.put('/api/red/perfil', 'manager:red', async (c) => {
    const b = await readJson(c.req), t = (v, n) => (v == null || v === '' ? null : String(v).trim().slice(0, n));
    const p = { descripcion: t(b.descripcion, 1200), fundado: t(b.fundado, 10), lugar: t(b.lugar, 160), reunion: t(b.reunion, 160), instagram: t(b.instagram, 80)?.replace(/^@/, '') || null };
    await c.env.DB.prepare('INSERT INTO ro_club_config (business_id, perfil, updated_at) VALUES (?, ?, ?) ON CONFLICT(business_id) DO UPDATE SET perfil = excluded.perfil, updated_at = excluded.updated_at')
      .bind(c.businessId, JSON.stringify(p), ahora()).run();
    return json({ ok: true, perfil: p });
  });

  r.post('/api/red/ocultar', 'manager:red', async (c) => {
    const b = await readJson(c.req), tipo = b.tipo === 'reunion' ? 'reunion' : b.tipo === 'proyecto' ? 'proyecto' : null, id = Number(b.id) || 0;
    if (!tipo || !id) throw new HttpError(400, 'Elige qué ocultar');
    const tabla = tipo === 'proyecto' ? 'ro_proyectos' : 'ro_reuniones';
    if (!await one(c.env, `SELECT 1 FROM ${tabla} WHERE id = ? AND business_id = ?`, id, c.businessId)) throw new HttpError(404, 'No encontrado');
    if (b.oculto) await c.env.DB.prepare('INSERT OR IGNORE INTO ro_red_ocultos (business_id, tipo, ref_id, created_at) VALUES (?, ?, ?, ?)').bind(c.businessId, tipo, id, ahora()).run();
    else await c.env.DB.prepare('DELETE FROM ro_red_ocultos WHERE business_id = ? AND tipo = ? AND ref_id = ?').bind(c.businessId, tipo, id).run();
    return json({ ok: true, oculto: !!b.oculto });
  });

  r.get('/api/red/actividad', 'tenant:red', async (c) => {
    const d = await red(c), hoy = today(), en45 = new Date(Date.parse(hoy) + 45 * 864e5).toISOString().slice(0, 10), hace120 = new Date(Date.parse(hoy) - 120 * 864e5).toISOString().slice(0, 10);
    const NO_OC = (t, al) => `NOT EXISTS (SELECT 1 FROM ro_red_ocultos o WHERE o.business_id = ${al}.business_id AND o.tipo = '${t}' AND o.ref_id = ${al}.id)`;
    const [clubes, proximas, hechos] = await Promise.all([
      all(c.env, CLUBES_SQL, DEF(c.env), d.codigo),
      all(c.env, `SELECT r.id, r.business_id, r.tipo, r.titulo, r.fecha, r.hora_ini, r.lugar, p.nombre proyecto FROM ro_reuniones r LEFT JOIN ro_proyectos p ON p.id = r.proyecto_id AND p.business_id = r.business_id
        WHERE r.tipo IN ('obra', 'evento') AND r.estado <> 'cancelada' AND r.fecha BETWEEN ? AND ? AND r.${EN_RED} AND ${NO_OC('reunion', 'r')} ORDER BY r.fecha, r.hora_ini LIMIT 60`, hoy, en45, DEF(c.env), d.codigo),
      all(c.env, `SELECT p.id, p.business_id, p.nombre, p.objetivo, p.estado, p.fecha_inicio, p.fecha_fin, p.beneficiados, p.horas_servicio, p.foto_url FROM ro_proyectos p
        WHERE ((p.estado = 'finalizado' AND COALESCE(p.fecha_fin, '') >= ?) OR (p.estado = 'en_curso')) AND p.${EN_RED} AND ${NO_OC('proyecto', 'p')}
        ORDER BY CASE p.estado WHEN 'finalizado' THEN p.fecha_fin ELSE p.fecha_inicio END DESC LIMIT 60`, hace120, DEF(c.env), d.codigo),
    ]);
    const club = Object.fromEntries(clubes.map((b) => [b.id, clubPublico(b)]));
    return json({ junta: JUNTA.includes(c.role), mio: c.businessId,
      proximas: proximas.map((x) => ({ ...x, club: club[x.business_id] })),
      hechos: hechos.map(({ foto_url: f, ...x }) => ({ ...x, foto: fotoPublica(f), club: club[x.business_id] })) });
  });

  r.post('/api/red/unirme/:id', 'manager:red', async (c) => {
    const d = await red(c);
    const x = await one(c.env, `SELECT r.id, r.business_id, r.titulo, r.fecha, r.hora_ini, r.tipo FROM ro_reuniones r WHERE r.id = ? AND r.tipo IN ('obra', 'evento') AND r.${EN_RED}`, Number(c.params.id) || 0, DEF(c.env), d.codigo);
    if (!x) throw new HttpError(404, 'Actividad no encontrada');
    if (x.business_id === c.businessId) throw new HttpError(400, 'Es una actividad de tu club');
    const b = await readJson(c.req).catch(() => ({})), cuantos = Math.max(0, Math.min(200, Number(b.socios) || 0));
    const canal = canalCC(c.businessId, x.business_id), ch = await canalOk(c, d, canal);
    const txt = `🙋 Queremos unirnos a «${x.titulo}» del ${x.fecha}${x.hora_ini ? ` a las ${x.hora_ini}` : ''}${cuantos ? ` con ${cuantos} socio${cuantos === 1 ? '' : 's'}` : ''}.${b.nota ? ` ${String(b.nota).slice(0, 500)}` : ''}`;
    await escribir(c, d, ch, txt);
    return json({ ok: true, canal });
  });

  r.get('/api/red/chats', 'tenant:red', async (c) => {
    const d = await red(c), yo = c.session.user_id, out = [];
    const ultimo = (canal) => one(c.env, 'SELECT id, autor, texto, created_at, business_id FROM ro_red_mensajes WHERE canal = ? AND codigo = ? ORDER BY id DESC LIMIT 1', canal, d.codigo);
    const noLeidos = async (canal) => (await one(c.env, `SELECT COUNT(*) n FROM ro_red_mensajes WHERE canal = ? AND codigo = ? AND user_id <> ? AND id > COALESCE((SELECT ultimo_id FROM ro_red_leidos WHERE user_id = ? AND canal = ? AND codigo = ?), 0)`, canal, d.codigo, yo, yo, canal, d.codigo))?.n || 0;
    if (c.role === 'owner') out.push({ canal: 'pres', tipo: 'pres', nombre: `Presidentes · Distrito ${d.codigo}`, ultimo: await ultimo('pres'), no_leidos: await noLeidos('pres') });
    if (JUNTA.includes(c.role)) {
      const clubes = Object.fromEntries((await all(c.env, CLUBES_SQL, DEF(c.env), d.codigo)).map((b) => [b.id, b]));
      const canales = await all(c.env, "SELECT canal, MAX(id) m FROM ro_red_mensajes WHERE codigo = ? AND canal LIKE 'cc:%' AND (canal LIKE ? OR canal LIKE ?) GROUP BY canal ORDER BY m DESC LIMIT 100", d.codigo, `cc:${c.businessId}:%`, `cc:%:${c.businessId}`);
      for (const x of canales) {
        const [, a, b] = x.canal.split(':'), otro = clubes[a === c.businessId ? b : a];
        if (!otro) continue;
        out.push({ canal: x.canal, tipo: 'club', nombre: conSigla(otro.name, otro.programa), club: clubPublico(otro), ultimo: await ultimo(x.canal), no_leidos: await noLeidos(x.canal) });
      }
    }
    return json({ rows: out, presidencia: c.role === 'owner', junta: JUNTA.includes(c.role), mio: c.businessId });
  });

  r.get('/api/red/chats/:canal', 'tenant:red', async (c) => {
    const d = await red(c), ch = await canalOk(c, d, decodeURIComponent(c.params.canal)), desde = Number(c.url.searchParams.get('desde')) || 0;
    const rows = desde
      ? await all(c.env, 'SELECT * FROM ro_red_mensajes WHERE canal = ? AND codigo = ? AND id > ? ORDER BY id LIMIT 200', ch.canal, d.codigo, desde)
      : (await all(c.env, 'SELECT * FROM ro_red_mensajes WHERE canal = ? AND codigo = ? ORDER BY id DESC LIMIT 150', ch.canal, d.codigo)).reverse();
    const ids = [...new Set(rows.map((m) => m.business_id))];
    const clubes = ids.length ? Object.fromEntries((await all(c.env, `${CLUBES_SQL} AND b.id IN (${ids.slice(0, 90).map(() => '?').join(',')})`, DEF(c.env), d.codigo, ...ids.slice(0, 90))).map((b) => [b.id, conSigla(b.name, b.programa)])) : {};
    if (rows.length) await marcarLeido(c, d, ch.canal, rows.at(-1).id);
    return json({ canal: ch.canal, nombre: ch.nombre, tipo: ch.tipo, club: ch.otro ? clubPublico(ch.otro) : null,
      rows: rows.map((m) => ({ id: m.id, autor: m.autor, cargo: m.cargo, texto: m.texto, created_at: m.created_at, club: clubes[m.business_id] || 'Distrito', mio: m.user_id === c.session.user_id, mi_club: m.business_id === c.businessId })) });
  });

  r.post('/api/red/chats/:canal', 'tenant:red', async (c) => {
    const d = await red(c), ch = await canalOk(c, d, decodeURIComponent(c.params.canal));
    const id = await escribir(c, d, ch, (await readJson(c.req)).texto);
    return json({ ok: true, id });
  });
}
