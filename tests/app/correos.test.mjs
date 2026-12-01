// Correos del club (clubes@rotary.diwilo.com): solo plantillas del distrito, solo a socios y voluntarios, y cada socio elige sus avisos.
import { execSync } from 'node:child_process';
const sql = (q) => execSync(`npx wrangler d1 execute control-de-rotaract-db --local --persist-to .wrangler/state --command "${q}"`, { stdio: 'ignore' });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function ({ check, newBusiness, client, TS_TOKEN }) {
  const K = await newBusiness('Club Correos', { login: true }), D = await newBusiness('Distrito Correos', { login: true });
  sql(`INSERT OR REPLACE INTO ro_club_config (business_id, distrito, es_distrito) VALUES ('${D.id}', '7377', 1), ('${K.id}', '7377', 0)`);
  const t = Date.now(), manana = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const anaMail = `ana${t}@ejemplo.com`, extMail = `ext${t}@ejemplo.com`;
  const ana = { ...(await K.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Ana Correo', email: anaMail, documento: '55667788' } })).data, email: anaMail };
  const ext = { ...(await K.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Externo Sin Correo', email: extMail, tipo_membresia: 'socio_externo' } })).data, email: extMail };
  check('Correos: el token de avisos nunca sale en la lista de socios', !(await K.app('/api/socios/socios')).data.rows.some((x) => 'correo_token' in x));

  // Reunión nueva → convocatoria a socios (no a externos)
  await K.app('/api/reuniones/reuniones', { method: 'POST', body: { titulo: 'Reunión de prueba correo', fecha: manana, hora_ini: '19:00', lugar: 'Sede' } });
  let h; for (let i = 0; i < 10; i++) { await espera(300); h = (await K.app('/api/correos/historial')).data; if (h.rows?.some((x) => x.plantilla === 'reunion_nueva')) break; }
  const conv = h.rows.filter((x) => x.plantilla === 'reunion_nueva');
  check('Correos: al crear una reunión se convoca a los socios por correo', conv.some((x) => x.email === ana.email) && ['enviado', 'sin_servicio'].includes(conv[0]?.estado), JSON.stringify(h));
  check('Correos: a los socios externos no les llega', !h.rows.some((x) => x.email === ext.email));
  check('Correos: el historial muestra remitente y cupo', h.remitente === 'clubes@rotary.diwilo.com' && h.limite > 0);

  // Invitación por correo + el socio entra y apaga los avisos de reuniones
  const inv = await K.app(`/api/socios/socios/${ana.id}/invitacion`, { method: 'POST', body: { canal: 'correo' } });
  check('Correos: la invitación de ingreso se manda por correo', inv.status === 200 && (inv.data.correo?.enviados === 1 || inv.data.correo?.sin_servicio === 1), JSON.stringify(inv.data));
  const tk = /\/unirse\/([0-9a-f]{36})$/.exec(inv.data.url || '')?.[1], A = client();
  await A(`/api/registro/${tk}`, { method: 'POST', body: { nombre: 'Ana Correo', email: ana.email, documento: '55667788', fecha_nacimiento: '1999-04-10', password: 'clave-segura-9', consent: true, adult: true, turnstile: TS_TOKEN } });
  const mis = await A('/api/socios/mis-correos');
  check('Correos: el socio ve sus avisos (la cuenta siempre llega)', mis.status === 200 && mis.data.categorias.find((x) => x.k === 'cuenta')?.fija && mis.data.categorias.every((x) => x.on), JSON.stringify(mis.data));
  const off = await A('/api/socios/mis-correos', { method: 'PUT', body: { on: { reuniones: false, cuenta: false } } });
  check('Correos: el socio apaga reuniones; la cuenta no se puede apagar', off.data.categorias.find((x) => x.k === 'reuniones')?.on === false && off.data.categorias.find((x) => x.k === 'cuenta')?.on === true);
  const antes = (await K.app('/api/correos/historial')).data.rows.filter((x) => x.email === ana.email && x.plantilla === 'reunion_nueva').length;
  await K.app('/api/reuniones/reuniones', { method: 'POST', body: { titulo: 'Otra reunión', fecha: manana } });
  await espera(1500);
  const despues = (await K.app('/api/correos/historial')).data.rows.filter((x) => x.email === ana.email && x.plantilla === 'reunion_nueva').length;
  check('Correos: con reuniones apagadas ya no le llega la convocatoria', antes === despues, JSON.stringify({ antes, despues }));
  check('Correos: un enlace de avisos inválido no sirve (404)', (await client()('/api/correo/prefs/00000000000000000000000000000000')).status === 404);

  // Recordatorio de cuotas: responde aunque nadie deba
  const rc = await K.app('/api/correos/cuotas', { method: 'POST', body: {} });
  check('Correos: recordatorio de cuotas responde con el conteo', rc.status === 200 && typeof rc.data.con_saldo === 'number', JSON.stringify(rc.data));

  // Plantillas del distrito
  check('Correos: un club no edita las plantillas (403)', (await K.app('/api/distrito/correos')).status === 403);
  const pl = (await D.app('/api/distrito/correos')).data;
  check('Correos: el distrito ve las plantillas predeterminadas', pl.plantillas?.length >= 7 && pl.plantillas.some((x) => x.clave === 'cuota_recordatorio'), JSON.stringify(pl).slice(0, 300));
  const ed = await D.app('/api/distrito/correos/reunion_nueva', { method: 'PUT', body: { asunto: '{{club}} te convoca: {{reunion}}', cuerpo: 'Hola {{nombre}}, nos vemos el {{fecha}}.', boton: 'Confirmar' } });
  const vs = await D.app('/api/distrito/correos/vista', { method: 'POST', body: { clave: 'reunion_nueva' } });
  check('Correos: el distrito edita una plantilla y ve la vista previa', ed.status === 200 && ed.data.editada && vs.data.html?.includes('Laura') && vs.data.remitente.includes('clubes@rotary.diwilo.com'), JSON.stringify(vs.data).slice(0, 200));
  const rb = await D.app('/api/distrito/correos/reunion_nueva', { method: 'DELETE' });
  check('Correos: volver a la predeterminada', rb.data?.editada === false);
}
