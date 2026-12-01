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
  const r1 = await P(`/api/registro/${token}`, { method: 'POST', body: { nombre: 'Pedro Nuevo', email: mail, telefono: '3001112233', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  const meP = await P('/api/me');
  const fichaP = (await K.app('/api/socios/socios')).data.rows?.find((s) => s.email === mail);
  check('Registro: un socio nuevo crea su cuenta, entra a su club como Socio y queda aspirante', r1.status === 200 && meP.data.business?.id === K.id && meP.data.role === 'staff' && fichaP?.estado === 'aspirante', JSON.stringify(r1.data));

  // Socio que ya estaba en la lista: se enlaza a su ficha (no se duplica)
  const L = client();
  const r2 = await L(`/api/registro/${token}`, { method: 'POST', body: { nombre: 'Laura', email: lmail, password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  const lauras = (await K.app('/api/socios/socios')).data.rows.filter((s) => (s.email || '').toLowerCase() === lmail);
  check('Registro: si su correo ya estaba en la lista, se enlaza a su ficha', r2.status === 200 && lauras.length === 1 && lauras[0].id === ya.data.id && !!lauras[0].user_id, JSON.stringify(lauras));

  // Cuenta que ya existe: debe usar su contraseña
  check('Registro: con una cuenta que ya existe, la contraseña equivocada no entra', (await client()(`/api/registro/${token}`, { method: 'POST', body: { nombre: 'Pedro Nuevo', email: mail, password: 'otra-clave-123', consent: true, adult: true, turnstile: TS_TOKEN } })).status >= 400);
  check('Registro: sin autorizar datos no se crea la cuenta (400)', (await client()(`/api/registro/${token}`, { method: 'POST', body: { nombre: 'Sin Permiso', email: `x${Date.now()}@ejemplo.com`, password: 'clave-segura-9', turnstile: TS_TOKEN } })).status === 400);

  // Equipo: solo la junta; los socios con acceso se cuentan aparte
  const eq = (await K.app('/api/team')).data;
  check('Equipo: los socios registrados salen en Equipo marcados como socio (para mandarles enlace)', eq.users.some((u) => u.email === mail && u.socio) && eq.socios_con_acceso >= 2, JSON.stringify(eq.users.map((u) => u.email)));
  check('Registro: un socio no puede crear el enlace (403)', (await P('/api/socios/registro', { method: 'POST' })).status === 403);

  // Cambiar el enlace invalida el anterior; apagarlo también
  const g2 = await K.app('/api/socios/registro', { method: 'POST' });
  check('Registro: un enlace nuevo deja sin efecto el anterior', (await client()(`/api/registro/${token}`)).status === 404 && g2.status === 200);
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
  const mal = await MC(`/api/registro/${tk}`, { method: 'POST', body: { nombre: 'Marta Sin Acceso', email: mmail, documento: '999999', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  check('Invitación WhatsApp: con otra cédula no entra (400)', mal.status === 400 && mal.data.code === 'DOC', JSON.stringify(mal.data));
  const bien = await MC(`/api/registro/${tk}`, { method: 'POST', body: { nombre: 'Marta Sin Acceso', email: mmail, documento: '1020304050', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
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
}
