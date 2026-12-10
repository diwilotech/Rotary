// Un club no puede ponerle contraseña a una cuenta que también está en otro club (lib/auth.js deOtroClub).
export default async function ({ check, newBusiness }) {
  const A = await newBusiness('Club Ajeno Uno', { login: true });
  const B = await newBusiness('Club Ajeno Dos', { login: true });
  const add = await B.app('/api/team', { method: 'POST', body: { email: A.mail, role: 'staff' } });
  check('Cuenta ajena: agregarla al equipo no da enlace de contraseña', add.status === 201 && add.data.invite_url === null, JSON.stringify([add.status, add.data]));
  const re = await B.app(`/api/team/${add.data.id}/invite`, { method: 'POST', body: {} });
  check('Cuenta ajena: tampoco se puede pedir después (409)', re.status === 409, JSON.stringify([re.status, re.data]));
  const nuevo = await B.app('/api/team', { method: 'POST', body: { email: `nueva-${Date.now()}@example.com`, role: 'staff' } });
  const otra = await B.app(`/api/team/${nuevo.data.id}/invite`, { method: 'POST', body: {} });
  check('Cuenta propia del club: el enlace sigue funcionando', !!nuevo.data.invite_url && !!otra.data.invite_url, JSON.stringify([nuevo.data, otra.data]));
}
