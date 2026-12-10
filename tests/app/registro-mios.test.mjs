import { TS_TOKEN } from '../../scripts/test-helpers.mjs';
// Registro en otro club con Google de quien ya tiene cuenta: no llena nada y queda con una sola foto.
export default async function ({ check, newBusiness, client, diwilo }) {
  const png = (txt) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new TextEncoder().encode(txt)]);
  const A = await newBusiness('Club Mios Uno', { login: true });
  const B = await newBusiness('Club Mios Dos', { login: true });
  await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Persona Google Prueba', email: A.mail, documento: '99887766', fecha_nacimiento: '1998-05-04', telefono: '3001234567' } });
  await A.app('/api/me');
  await A.app('/api/lotuyo/foto', { method: 'POST', body: png('foto-propia'), headers: { 'content-type': 'image/png' } });
  const link = (await B.app('/api/socios/registro', { method: 'POST', body: {} })).data.url;
  const sub = `mios-${Date.now()}`, deGoogle = 'https://lh3.googleusercontent.com/a/foto-google';
  const p = await diwilo('POST', '/ingreso-externo', { proveedor: 'google', sub, email: A.mail, email_verificado: true, foto: deGoogle, registro: link.split('/').pop() });
  const pase = /#google=([a-f0-9]+)/.exec(p.data.path || '')?.[1];
  const nav = client();
  const g = (await nav(`/api/registro/google/${pase}`)).data, m = g.mios || {};
  check('Registro propio: con Google llegan sus datos y sus fotos', m.documento === '99887766' && m.fecha_nacimiento === '1998-05-04' && m.primer_nombre === 'Persona' && m.fotos?.length === 2, JSON.stringify(g));
  const img = await nav(m.fotos?.[0] || '/nada');
  check('Registro propio: puede ver su foto subida con el pase', img.status === 200 && String(img.data.text || '').includes('foto-propia'), JSON.stringify([img.status]));
  check('Registro propio: sin un pase válido no hay foto', (await client()(`/api/registro/google/${'0'.repeat(48)}/foto/0`)).status === 404);
  const r = await nav(`/api/registro/${link.split('/').pop()}`, { method: 'POST', body: { primer_nombre: m.primer_nombre, primer_apellido: m.primer_apellido, documento: m.documento, fecha_nacimiento: m.fecha_nacimiento, telefono: m.telefono, google: pase, foto: 1, traslado: 'no', consent: true, adult: true, turnstile: TS_TOKEN } });
  check('Registro propio: queda la solicitud en el otro club sin contraseña ni más datos', r.status === 200 && r.data.pendiente === true, JSON.stringify([r.status, r.data]));
  const me = (await A.app('/api/me')).data;
  const foto = await A.app(me.user?.foto || '/nada', { redirect: 'manual' });
  check('Registro propio: la foto escogida queda y la otra se borra', foto.status === 302 && (await nav(m.fotos[0])).status === 404, JSON.stringify([me.user?.foto, foto.status]));
}
