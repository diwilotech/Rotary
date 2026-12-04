// Ingreso con Google vía Diwilo (src/api/ingreso-externo.js): pase de un solo uso, por correo verificado o por cuenta asociada.
export default async function ({ check, diwilo, client, newBusiness, TS_TOKEN }) {
  const K = await newBusiness('Club Ingreso', { login: true });
  const sub = `g-${Date.now()}`;
  const cfg = (await K.app('/api/config')).data;
  check('Ingreso: la pantalla de ingreso trae el enlace «Continuar con Google» de Diwilo', /\/ingreso\/google\?app=rotaract$/.test(cfg.google || ''), cfg.google);

  // Por correo verificado
  const p1 = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub, email: K.mail, email_verificado: true });
  const nav = client();
  const e1 = await nav(`/api/auth/externo?t=${p1.data.token}`);
  const me = await nav('/api/auth/me');
  const otra = await client()(`/api/auth/externo?t=${p1.data.token}`);
  check('Ingreso: Diwilo pide el pase y la persona entra con su correo de Google (una sola vez)', p1.status === 200 && e1.status === 302 && me.status === 200 && me.data.user.email === K.mail
    && otra.status === 302 && (otra.headers.get('location') || '').includes('#ingreso=vencido'), JSON.stringify([p1, e1.status, me.status]));
  const K2 = await newBusiness('Club Ingreso Dos', { login: true });
  const agregado = await K2.app('/api/team', { method: 'POST', body: { email: K.mail, role: 'staff' } });
  const pMultiple = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub, email: K.mail, email_verificado: true });
  const navMultiple = client();
  const entradaMultiple = await navMultiple(`/api/auth/externo?t=${pMultiple.data?.token}`);
  const estadoMultiple = new URLSearchParams(new URL(entradaMultiple.headers.get('location')).hash.slice(1));
  const cuentaMultiple = await navMultiple('/api/auth/me');
  check('Ingreso: Google abre el selector si la cuenta pertenece a varios clubes', agregado.status === 201 && estadoMultiple.get('ingreso') === 'elige'
    && cuentaMultiple.status === 200 && cuentaMultiple.data.businesses.length === 2, JSON.stringify([entradaMultiple.headers.get('location'), cuentaMultiple.data.businesses.length]));
  const sinVerificar = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: `${sub}-x`, email: K.mail, email_verificado: false });
  const nadie = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: `${sub}-y`, email: `nadie${Date.now()}@ejemplo.com`, email_verificado: true });
  check('Ingreso: correo sin verificar o sin cuenta en la app no entra (404)', sinVerificar.status === 404 && nadie.status === 404);
  check('Ingreso: la ruta de Diwilo no se puede llamar desde internet', (await nav('/api/platform/ingreso-externo', { method: 'POST', body: { proveedor: 'google', sub, email: K.mail, email_verificado: true } })).status !== 200);

  // Asociar otra cuenta de Google (otro correo)
  const as = await K.app('/api/auth/externo/asociar', { method: 'POST', body: { proveedor: 'google' } });
  const pase = new URL(as.data.url).searchParams.get('asociar');
  const subOtro = `${sub}-otro`;
  const p2 = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: subOtro, email: 'personal@gmail.com', email_verificado: true, asociar: pase });
  const repetido = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: subOtro, email: 'personal@gmail.com', email_verificado: true, asociar: pase });
  const p3 = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: subOtro, email: 'personal@gmail.com', email_verificado: true });
  const nav2 = client(); await nav2(`/api/auth/externo?t=${p3.data.token}`);
  const cuentas = (await K.app('/api/auth/externo/cuentas')).data.rows;
  check('Ingreso: asociar un Google con otro correo y luego entrar con él; el pase de asociar sirve una vez', as.status === 200 && /\/ingreso\/google\?app=rotaract&asociar=[a-f0-9]+$/.test(as.data.url) && p2.status === 200 && repetido.status === 400
    && (await nav2('/api/auth/me')).data.user?.email === K.mail && cuentas.some((c) => c.email === 'personal@gmail.com'), JSON.stringify([p2.status, repetido.status, cuentas]));
  await K.app('/api/auth/externo/cuentas/google', { method: 'DELETE' });
  check('Ingreso: al quitar Google, esa cuenta ya no entra', (await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: subOtro, email: 'personal@gmail.com', email_verificado: true })).status === 404);

  // Foto de Google cuando la ficha no tiene
  await K.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Dueño Ingreso', email: K.mail } });
  const FOTO = 'https://lh3.googleusercontent.com/a/foto-prueba=s96-c';
  await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: `${sub}-f`, email: K.mail, email_verificado: true, foto: FOTO });
  const fichaK = (await K.app('/api/socios/socios')).data.rows.find((x) => x.email === K.mail);
  check('Ingreso: si la ficha no tiene foto, queda la de Google', !!fichaK?.foto, JSON.stringify(fichaK));

  // Registro con Google desde el enlace del club: llena el formulario, no pide contraseña, asocia Google y pone la foto
  const reg = await K.app('/api/socios/registro', { method: 'POST' });
  const rtok = /\/unirse\/([0-9a-f]{36})$/.exec(reg.data.url || '')?.[1];
  const gmail = `nuevo${Date.now()}@gmail.com`, gsub = `${sub}-reg`;
  const pr = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: gsub, email: gmail, email_verificado: true, nombre: 'Lucía María Gómez Ruiz', nombre_dado: 'Lucía María', apellido: 'Gómez Ruiz', foto: FOTO, registro: rtok });
  const gpase = /#google=([a-f0-9]+)$/.exec(pr.data.path || '')?.[1];
  const gd = await client()(`/api/registro/google/${gpase}`);
  check('Registro con Google: vuelve al formulario con nombre, correo y foto de Google', pr.status === 200 && pr.data.path.startsWith(`/unirse/${rtok}#google=`) && gd.data.email === gmail && gd.data.nombres === 'Lucía María' && gd.data.foto === FOTO, JSON.stringify([pr, gd.data]));
  const L = client();
  const rr = await L(`/api/registro/${rtok}`, { method: 'POST', body: { primer_nombre: 'Lucía', segundo_nombre: 'María', primer_apellido: 'Gómez', segundo_apellido: 'Ruiz', nombre_usual: 1, apellido_usual: 1,
    email: 'otro@ejemplo.com', documento: '99887766', fecha_nacimiento: '1999-05-05', password: '', google: gpase, consent: true, adult: true, turnstile: TS_TOKEN } });
  const lucia = (await K.app('/api/socios/solicitudes')).data.rows.find((x) => x.email === gmail);
  const pPendiente = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: gsub, email: gmail, email_verificado: true });
  const entradaPendiente = await client()(`/api/auth/externo?t=${pPendiente.data?.token}`);
  const estadoPendiente = new URLSearchParams(new URL(entradaPendiente.headers.get('location')).hash.slice(1));
  check('Registro con Google: si la solicitud sigue pendiente, explica que la junta debe aprobarla', rr.data.pendiente && entradaPendiente.status === 302
    && estadoPendiente.get('ingreso') === 'pendiente' && estadoPendiente.get('club') === 'Club Ingreso'
    && !entradaPendiente.headers.has('set-cookie'), JSON.stringify([rr.data, entradaPendiente.headers.get('location')]));
  await K.app(`/api/socios/solicitudes/${lucia?.id}/aprobar`, { method: 'POST', body: {} });
  const pL = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub: gsub, email: gmail, email_verificado: true });
  await L(`/api/auth/externo?t=${pL.data?.token}`);
  check('Registro con Google: crea la cuenta sin contraseña con el correo de Google, foto de Google, y luego entra con Google', rr.status === 200 && rr.data.pendiente && (await L('/api/auth/me')).data.user?.email === gmail
    && lucia?.foto && pL.status === 200 && (await L(`/api/registro/google/${gpase}`)).status === 404, JSON.stringify([rr.status, rr.data, lucia, pL.status]));
}
