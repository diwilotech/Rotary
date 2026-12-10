// Lo que necesita el shell común (public/js/shell.js) para pintar la app: usuario, negocio, rol,
// módulos visibles (activos + permitidos para el rol), tema y estado de la suscripción.
import { json } from '../lib/http.js';
import { db } from '../lib/db.js';
import { userBusinesses, isExpired } from '../lib/auth.js';
import { APP, visibleModules } from '../lib/modules.js';
import { distritoDe, socioDeSesion, etiquetas, conSigla } from '../lib/rotaract.js';
import { completarFicha } from '../lib/personas.js';

export const TEMAS = ['azul', 'indigo', 'violeta', 'rosa', 'rojo', 'naranja', 'verde', 'turquesa', 'grafito', 'rotaract', 'rotary'];

export async function businessSettings(env, businessId) {
  const s = await db(env).first('SELECT tema, modo, logo_key, updated_at FROM business_settings WHERE business_id = ?', businessId);
  return { tema: TEMAS.includes(s?.tema) ? s.tema : APP.tema, modo: s?.modo === 'dark' ? 'dark' : 'light', logo: s?.logo_key ? `/api/settings/logo?v=${encodeURIComponent(s.updated_at)}` : null };
}

export function routes(r) {
  r.get('/api/me', 'tenant', async (c) => {
    const s = c.session;
    const mods = await visibleModules(c.env, c.businessId, c.role, c.modulos);
    // El nombre que se muestra (saludo del Inicio, menú) es el de la ficha de socio, no el usuario de la cuenta (p. ej. «yomar006»)
    const socio = await socioDeSesion(c).catch(() => null);
    if (socio) await completarFicha(c, socio).catch((e) => console.error('persona', e.message));
    const dist = await distritoDe(c.env, c.businessId), bizs = await userBusinesses(c.env, s.user_id), et = await etiquetas(c.env, bizs);
    return json({
      app: APP,
      user: { id: s.user_id, email: s.email, name: socio?.nombre || s.name, usuario: s.name, perfil_pendiente: !!socio?.perfil_pendiente,
        foto: socio && (socio.foto_key || socio.foto_url) ? `/api/socios/foto/${socio.id}?v=${socio.updated_at || ''}` : null },   // foto de su ficha (o la de Google) en la barra
      business: { id: c.businessId, name: s.business_name, etiqueta: conSigla(s.business_name, dist.programa), slug: s.business_slug, paidUntil: s.paid_until, readOnly: isExpired(s.paid_until) },
      role: c.role,
      correos: c.env.CORREOS_ACTIVOS === '1',   // correos del club (clubes@rotary.diwilo.com) prendidos
      distrito: dist,   // { codigo, es_distrito }: el perfil del distrito ve /staff/distrito.html
      settings: await businessSettings(c.env, c.businessId),
      modules: mods.map((m) => ({ id: m.id, nombre: m.nombre, icono: m.icono, ruta: m.menu?.ruta, oculto: !!m.menu?.oculto, tipo: m.tipo, orden: m.menu?.orden ?? 99, widgets: m.widgets || [], configurar: m.permisos?.configurar || 'admin' })),
      businesses: bizs.map((b) => ({ id: b.id, name: b.name, ...et[b.id] })),
    });
  });
}
