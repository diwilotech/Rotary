import { execSync } from 'node:child_process';
// Enlace de registro de socios: la junta lo crea, cada socio crea su cuenta solo y en Equipo queda solo la junta.
export default async function ({ check, client, newBusiness, TS_TOKEN, APP }) {
  const K = await newBusiness('Club Registro', { login: true }), lmail = `laura${Date.now()}@ejemplo.com`;
  const ya = await K.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Laura Ya Estaba', email: lmail } });
  const g = await K.app('/api/socios/registro', { method: 'POST' });
  const token = /\/unirse\/([0-9a-f]{36})$/.exec(g.data.url || '')?.[1];
  check('Registro: la junta crea el enlace (/unirse/…) y queda activo', g.status === 200 && !!token && (await K.app('/api/socios/registro')).data.activo === true, JSON.stringify(g.data));
  const pag = await fetch(`${APP}/unirse/${token}`);
  check('Registro: la dirección del enlace abre la página de ingreso', pag.status === 200 && (await pag.text()).includes('id="registro"'));
  check('Registro: datos del club para la página', (await client()(`/api/registro/${token}`)).data.club?.includes('Club Registro'));

  // Socio nuevo: queda como aspirante con acceso de Socio y entra directo a su club
  const P = client(), mail = `nuevo${Date.now()}@ejemplo.com`;
  const r1 = await P(`/api/registro/${token}`, { method: 'POST', body: { primer_nombre: 'Pedro', segundo_nombre: 'Pablo', primer_apellido: 'Nuevo', segundo_apellido: 'Ruiz', nombre_usual: 2, apellido_usual: 1, email: mail, telefono: '3001112233', documento: '1111222333', fecha_nacimiento: '1998-02-03', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  // Sin enlace personal la solicitud queda pendiente: la junta recibe el aviso y la aprueba; luego entra con su contraseña
  const solP = (await K.app('/api/socios/solicitudes')).data.rows?.find((x) => x.email === mail);
  const apP = await K.app(`/api/socios/solicitudes/${solP?.id}/aprobar`, { method: 'POST', body: {} });
  check('Registro: sin enlace personal queda pendiente, la junta recibe el aviso y la aprueba', r1.data.pendiente === true && solP?.nuevo === true
    && (await K.app('/api/notificaciones')).data.rows.some((n) => n.tipo === 'registro') && apP.status === 200, JSON.stringify([r1.data, solP]));
  execSync(`npx wrangler d1 execute control-de-rotaract-db --local --persist-to .wrangler/state --command "DELETE FROM auth_throttle"`, { stdio: 'ignore' });   // las pruebas comparten IP: sin bloqueos viejos
  await P('/api/auth/login', { method: 'POST', body: { email: mail, password: 'clave-segura-9', turnstile: TS_TOKEN } });
  const meP = await P('/api/me');
  const fichaP = (await K.app('/api/socios/socios')).data.rows?.find((s) => s.email === mail);
  check('Registro: guarda el nombre por partes, el principal y pide completar el perfil', fichaP?.nombre === 'Pedro Pablo Nuevo Ruiz' && fichaP?.nombre_usual === 'Pablo' && fichaP?.apellido_usual === 'Nuevo' && meP.data.user?.perfil_pendiente === true, JSON.stringify(fichaP));
  const mp = await P('/api/socios/mi-perfil', { method: 'PUT', body: { profesion: 'Ingeniero', instagram: '@pedro' } });
  check('Registro: al completar el perfil ya no lo vuelve a pedir', mp.status === 200 && (await P('/api/me')).data.user.perfil_pendiente === false && (await P('/api/socios/mi-perfil')).data.instagram === 'pedro');
  check('Registro: sin documento o sin fecha de nacimiento no se crea la cuenta (400)',
    (await client()(`/api/registro/${token}`, { method: 'POST', body: { primer_nombre: 'Sin', primer_apellido: 'Doc', email: `sd${Date.now()}@ejemplo.com`, fecha_nacimiento: '1999-01-01', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } })).status === 400
    && (await client()(`/api/registro/${token}`, { method: 'POST', body: { primer_nombre: 'Sin', primer_apellido: 'Fecha', email: `sf${Date.now()}@ejemplo.com`, documento: '123456', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } })).status === 400);
  check('Registro: un socio nuevo crea su cuenta, entra a su club como Socio y queda aspirante', r1.status === 200 && meP.data.business?.id === K.id && meP.data.role === 'staff' && fichaP?.estado === 'aspirante', JSON.stringify(r1.data));

  // Socio que ya estaba en la lista: se enlaza a su ficha (no se duplica)
  const L = client();
  const r2 = await L(`/api/registro/${token}`, { method: 'POST', body: { primer_nombre: 'Laura', primer_apellido: 'Ya', segundo_apellido: 'Estaba', email: lmail, documento: '44556677', fecha_nacimiento: '2000-05-06', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  const lauras = (await K.app('/api/socios/socios')).data.rows.filter((s) => (s.email || '').toLowerCase() === lmail);
  const solL = (await K.app('/api/socios/solicitudes')).data.rows?.find((x) => x.email === lmail);
  await K.app(`/api/socios/solicitudes/${solL?.id}/aprobar`, { method: 'POST', body: {} });
  check('Registro: si su correo ya estaba en la lista, se enlaza a su ficha', r2.status === 200 && lauras.length === 1 && lauras[0].id === ya.data.id && !!lauras[0].user_id, JSON.stringify(lauras));

  // Ficha sin acceso con la misma cédula pero otro correo: pregunta «¿Eres…?» y se enlaza a esa ficha
  const fichaVieja = await K.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Mario Ficha Vieja', documento: '777888999' } });
  const cuerpoM = { primer_nombre: 'Mario', primer_apellido: 'Ficha', email: `mario${Date.now()}@ejemplo.com`, documento: '777.888.999', fecha_nacimiento: '1995-03-03', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN };
  const m1 = await client()(`/api/registro/${token}`, { method: 'POST', body: cuerpoM });
  const m2 = await client()(`/api/registro/${token}`, { method: 'POST', body: { ...cuerpoM, ficha: fichaVieja.data.id } });
  const solM = (await K.app('/api/socios/solicitudes')).data.rows?.find((x) => x.id === fichaVieja.data.id);
  check('Registro: si coincide con una ficha sin acceso (cédula) pregunta «¿Eres…?» y la solicitud queda en esa ficha', m1.status === 409 && m1.data.code === 'COINCIDE' && m1.data.fichas?.some((f) => f.id === fichaVieja.data.id)
    && m2.status === 200 && m2.data.pendiente && solM && solM.nuevo === false && solM.coincidio === 'cédula', JSON.stringify([m1.data, m2.data, solM]));
  const rz = await K.app(`/api/socios/solicitudes/${fichaVieja.data.id}/rechazar`, { method: 'POST', body: { motivo: 'Prueba' } });
  const viejaDespues = (await K.app('/api/socios/socios')).data.rows.find((x) => x.id === fichaVieja.data.id);
  check('Registro: al rechazar, la ficha que ya existía queda como estaba (sin acceso)', rz.status === 200 && viejaDespues && !viejaDespues.user_id && !viejaDespues.aprobacion, JSON.stringify(viejaDespues));

  // Registrarse eligiendo el club (sin enlace)
  const clubes = (await client()('/api/registro/clubes')).data.rows || [];
  const C1 = await client()(`/api/registro/club/${K.id}`, { method: 'POST', body: { primer_nombre: 'Elena', primer_apellido: 'Elige', email: `elena${Date.now()}@ejemplo.com`, documento: '55443322', fecha_nacimiento: '1997-07-07', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  check('Registro: también se puede elegir el club de la lista (con país, distrito y zona); queda pendiente de la junta', clubes.some((k) => k.id === K.id && k.nombre.includes('Club Registro') && k.pais === 'Colombia' && k.distrito === '4271' && k.zona === '25A') && C1.status === 200 && C1.data.pendiente === true, JSON.stringify([C1.status, C1.data]));

  // Cuenta que ya existe: debe usar su contraseña
  check('Registro: con una cuenta que ya existe, la contraseña equivocada no entra', (await client()(`/api/registro/${token}`, { method: 'POST', body: { nombre: 'Pedro Nuevo', email: mail, password: 'otra-clave-123', consent: true, adult: true, turnstile: TS_TOKEN } })).status >= 400);
  check('Registro: sin autorizar datos no se crea la cuenta (400)', (await client()(`/api/registro/${token}`, { method: 'POST', body: { nombre: 'Sin Permiso', email: `x${Date.now()}@ejemplo.com`, password: 'clave-segura-9', turnstile: TS_TOKEN } })).status === 400);

  // Equipo: solo la junta; los socios con acceso se cuentan aparte
  const eq = (await K.app('/api/team')).data;
  check('Equipo: los socios registrados salen en Equipo marcados como socio (para mandarles enlace)', eq.users.some((u) => u.email === mail && u.socio) && eq.socios_con_acceso >= 2, JSON.stringify(eq.users.map((u) => u.email)));
  check('Registro: un socio no puede crear el enlace (403)', (await P('/api/socios/registro', { method: 'POST' })).status === 403);

  // Cambiar el enlace invalida el anterior; apagarlo también
  const gm = await K.app('/api/socios/registro', { method: 'POST' });
  check('Registro: es uno por club y queda guardado (se vuelve a ver el mismo)', gm.data.url === g.data.url && (await K.app('/api/socios/registro')).data.url === g.data.url, JSON.stringify(gm.data));
  const g2 = await K.app('/api/socios/registro', { method: 'POST', body: { cambiar: true } });
  check('Registro: cambiarlo deja sin efecto el anterior', (await client()(`/api/registro/${token}`)).status === 404 && g2.status === 200 && g2.data.url !== g.data.url);
  await K.app('/api/socios/registro', { method: 'DELETE' });
  const t2 = /\/unirse\/([0-9a-f]{36})$/.exec(g2.data.url)[1];
  check('Registro: apagado, el enlace ya no sirve', (await client()(`/api/registro/${t2}`)).status === 404 && (await K.app('/api/socios/registro')).data.activo === false);

  // Enlace PERSONAL por WhatsApp para un socio sin acceso: solo correo, confirmar nombre, cédula y contraseña → queda en SU ficha
  const mt = await K.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Marta Sin Acceso', documento: '1.020.304.050', telefono: '3015556677' } });
  const inv = await K.app(`/api/socios/socios/${mt.data.id}/invitacion`, { method: 'POST', body: {} });
  const tk = /\/unirse\/([0-9a-f]{36})$/.exec(inv.data.url || '')?.[1];
  const gi = await client()(`/api/registro/${tk}`);
  check('Invitación WhatsApp: la junta crea el enlace personal con nombre y celular', inv.status === 200 && !!tk && inv.data.telefono === '3015556677', JSON.stringify(inv.data));
  check('Invitación WhatsApp: la página sabe que es personal y trae su nombre', gi.status === 200 && gi.data.personal === true && gi.data.nombre === 'Marta Sin Acceso' && gi.data.con_documento === true, JSON.stringify(gi.data));
  const eqp = (await K.app('/api/team')).data;
  check('Equipo: muestra los enlaces enviados que aún no entran', eqp.pendientes?.some((x) => x.id === mt.data.id), JSON.stringify(eqp.pendientes));
  check('Socios: el hash del enlace nunca sale en la lista', !(await K.app('/api/socios/socios')).data.rows.some((x) => 'invita_hash' in x));
  const mmail = `marta${Date.now()}@ejemplo.com`, MC = client();
  const mal = await MC(`/api/registro/${tk}`, { method: 'POST', body: { nombre: 'Marta Sin Acceso', email: mmail, documento: '999999', fecha_nacimiento: '1997-07-07', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  check('Invitación WhatsApp: con otra cédula no entra (400)', mal.status === 400 && mal.data.code === 'DOC', JSON.stringify(mal.data));
  const bien = await MC(`/api/registro/${tk}`, { method: 'POST', body: { nombre: 'Marta Sin Acceso', email: mmail, documento: '1020304050', fecha_nacimiento: '1997-07-07', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  const fm = (await K.app('/api/socios/socios')).data.rows.filter((x) => x.nombre === 'Marta Sin Acceso');
  check('Invitación WhatsApp: entra, queda en SU ficha con su correo y sin duplicarse', bien.status === 200 && fm.length === 1 && !!fm[0].user_id && fm[0].email === mmail && (await MC('/api/me')).data.business?.id === K.id, JSON.stringify(fm));
  check('Invitación WhatsApp: el enlace sirve una sola vez', (await client()(`/api/registro/${tk}`)).status === 404);
  check('Invitación WhatsApp: a quien ya tiene acceso no se le crea (409)', (await K.app(`/api/socios/socios/${mt.data.id}/invitacion`, { method: 'POST', body: {} })).status === 409);

  // Pasar la presidencia: solo el propietario; el otro queda propietario y él Junta
  const yo = (await K.app('/api/me')).data.user.id, pid = meP.data.user.id;
  check('Presidencia: un socio no puede pasarla (403)', (await P(`/api/team/${yo}/presidencia`, { method: 'POST', body: {} })).status === 403);
  const tp = await K.app(`/api/team/${pid}/presidencia`, { method: 'POST', body: {} });
  const roles = Object.fromEntries((await K.app('/api/team')).data.users.map((u) => [u.id, u.role]));
  check('Presidencia: el propietario se la pasa a otro socio y queda como Junta', tp.status === 200 && roles[pid] === 'owner' && roles[yo] === 'admin', JSON.stringify({ tp: tp.data, roles }));
  check('Presidencia: quien la entregó ya no puede pasarla otra vez (403)', (await K.app(`/api/team/${pid}/presidencia`, { method: 'POST', body: {} })).status === 403);

  // Traslado: ya es socio de otro club y se registra con el enlace de un club nuevo
  const K2 = await newBusiness('Club Destino', { login: true });
  const t3 = /\/unirse\/([0-9a-f]{36})$/.exec((await K2.app('/api/socios/registro', { method: 'POST' })).data.url)[1];
  const LB = { primer_nombre: 'Laura', primer_apellido: 'Ya', segundo_apellido: 'Estaba', email: lmail, documento: '44556677', fecha_nacimiento: '2000-05-06', password: 'clave-segura-9', consent: true, adult: true };
  const IP = { 'cf-connecting-ip': `10.77.${Date.now() % 250}.9` };   // otra IP: las pruebas de bloqueo de antes dejan la local en pausa
  const L2 = client();
  const q = await L2(`/api/registro/${t3}`, { method: 'POST', body: { ...LB, turnstile: TS_TOKEN }, headers: IP });
  check('Traslado: si ya es socio de otro club, primero pregunta (409 TRASLADO)', q.status === 409 && q.data.code === 'TRASLADO' && q.data.error.includes('Club Registro'), JSON.stringify(q.data));
  const si = await L2(`/api/registro/${t3}`, { method: 'POST', body: { ...LB, traslado: 'si', turnstile: TS_TOKEN }, headers: IP });
  // Sin enlace personal: el traslado se hace cuando la junta del club nuevo aprueba la solicitud
  const solT = (await K2.app('/api/socios/solicitudes')).data.rows?.find((x) => (x.email || '').toLowerCase() === lmail);
  check('Traslado: la solicitud llega a la junta marcada como traslado', si.data.pendiente === true && solT?.traslado === 'si', JSON.stringify([si.data, solT]));
  await K2.app(`/api/socios/solicitudes/${solT?.id}/aprobar`, { method: 'POST', body: {} });
  execSync(`npx wrangler d1 execute control-de-rotaract-db --local --persist-to .wrangler/state --command \"DELETE FROM auth_throttle\"`, { stdio: 'ignore' });
  await L2('/api/auth/login', { method: 'POST', body: { email: lmail, password: 'clave-segura-9', turnstile: TS_TOKEN }, headers: IP });
  await L2('/api/auth/business', { method: 'POST', body: { businessId: K2.id } });
  const vieja = (await K.app('/api/socios/socios')).data.rows.find((x) => x.id === ya.data.id);
  const nueva = (await K2.app('/api/socios/socios')).data.rows.find((x) => (x.email || '').toLowerCase() === lmail);
  const meL = (await L2('/api/me')).data;
  check('Traslado: queda en el club nuevo, su ficha anterior inactiva y ya no entra al club viejo', si.status === 200 && vieja?.estado === 'inactivo' && /trasladó/.test(vieja?.notas || '') && !!nueva && meL.business?.id === K2.id && !meL.businesses.some((b) => b.id === K.id), JSON.stringify({ si: si.data, vieja, b: meL.businesses }));
  const pr = await client()(`/api/registro/${t3}`, { method: 'POST', body: { primer_nombre: 'Pedro', primer_apellido: 'Nuevo', email: mail, documento: '1111222333', fecha_nacimiento: '1998-02-03', password: 'clave-segura-9', consent: true, adult: true, traslado: 'si', turnstile: TS_TOKEN }, headers: IP });
  check('Traslado: la presidencia de un club no se puede trasladar sola (409)', pr.status === 409 && pr.data.code === 'TRASLADO_OWNER', JSON.stringify(pr.data));
}
