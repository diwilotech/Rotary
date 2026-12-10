// Invitación desde un enlace compartido (el correo no está comprobado) e ingreso con Google desde ella.
export default async function ({ check, newBusiness, diwilo }) {
  const A = await newBusiness('Club Invita Uno', { login: true });
  const B = await newBusiness('Club Invita Dos');
  const owner = (email, publico) => diwilo('POST', `/businesses/${B.id}/users`, { email, role: 'owner', publico });
  const ajena = await owner(A.mail, true);
  check('Invitación: con el correo de una cuenta existente no se entrega enlace de contraseña', ajena.status === 201 && ajena.data.invite_path === null, JSON.stringify(ajena.data));
  check('Invitación: Diwilo (administrador) sí puede generar el enlace', !!(await owner(A.mail, false)).data.invite_path);
  const mail = `invitada-${Date.now()}@example.com`;
  check('Invitación: un correo nuevo recibe su enlace', !!(await owner(mail, true)).data.invite_path);
  const g = { proveedor: 'google', sub: `inv-${Date.now()}`, email: mail, email_verificado: true };
  const sin = await diwilo('POST', '/ingreso-externo', g);
  const con = await diwilo('POST', '/ingreso-externo', { ...g, consent: true });
  check('Invitación: con Google entra de una vez solo si autorizó los datos', sin.status === 409 && con.status === 200 && !!con.data.token, JSON.stringify([sin, con]));
}
