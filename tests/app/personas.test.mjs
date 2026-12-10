// Datos de la persona una sola vez en todos sus clubes (src/lib/personas.js).
export default async function ({ check, newBusiness }) {
  const png = (txt) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new TextEncoder().encode(txt)]);
  const subir = (app, ruta, txt) => app(ruta, { method: 'POST', body: png(txt), headers: { 'content-type': 'image/png' } });
  const A = await newBusiness('Club Persona Uno', { login: true });
  const B = await newBusiness('Club Persona Dos', { login: true });
  await A.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Persona Unica', email: A.mail, telefono: '3001112233', documento: '123456' } });
  await B.app('/api/socios/socios', { method: 'POST', body: { nombre: 'Persona Unica', email: A.mail } });
  await B.app('/api/team', { method: 'POST', body: { email: A.mail, role: 'staff' } });
  const ficha = async (club) => (await club.app('/api/socios/socios')).data.rows?.find((x) => x.nombre === 'Persona Unica') || {};
  const ir = (id) => A.app('/api/auth/business', { method: 'POST', body: { businessId: id } });
  const ver = async () => { const me = await A.app('/api/me'); return me.data.user?.foto ? (await A.app(me.data.user.foto)).data.text || '' : ''; };

  await A.app('/api/me');
  const s1 = await subir(A.app, '/api/lotuyo/foto', 'foto-uno');
  check('Persona: antes de entrar, el otro club no ve sus datos', !(await ficha(B)).telefono);
  await ir(B.id);
  const heredada = await ver(), enB = await ficha(B);
  check('Persona: al entrar a otro club aparece con su foto y sus datos', s1.status === 200 && heredada.includes('foto-uno') && enB.telefono === '3001112233' && enB.documento === '123456', JSON.stringify([s1.data, heredada, enB.telefono, enB.documento]));
  const p = await A.app('/api/lotuyo/carnet', { method: 'PATCH', body: { telefono: '3009998877' } });
  const s2 = await subir(A.app, '/api/lotuyo/foto', 'foto-dos');
  check('Persona: lo que cambia de sí misma queda en todos sus clubes', p.status === 200 && s2.status === 200 && (await ficha(A)).telefono === '3009998877' && (await ver()).includes('foto-dos'), JSON.stringify([p.data, s2.data, (await ficha(A)).telefono]));
  await ir(A.id);
  const enA = await ver();
  check('Persona: la foto nueva se ve en el primer club', enA.includes('foto-dos'), enA);
  const s3 = await subir(B.app, `/api/socios/socios/${enB.id}/foto`, 'foto-ajena');
  check('Persona: si la cambia la directiva, solo cambia en ese club', s3.status === 200 && (await ver()).includes('foto-dos'), JSON.stringify([s3.status, s3.data]));
}
