// Notificaciones: se guardan por usuario (la campana las muestra de TODOS sus clubes) y, si activó el aviso en el
// celular o el computador, salen como notificación push (Web Push con VAPID + cifrado aes128gcm, RFC 8291/8292, sin librerías).
// Llaves: VAPID_PUBLIC (var, base64url del punto P-256 sin comprimir) y VAPID_PRIVATE (secreto, el «d» de la llave).
import { all } from './crud.js';

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (ch) => ch.charCodeAt(0));
const une = (...p) => { const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { out.set(x, i); i += x.length; } return out; };
const txt = (s) => new TextEncoder().encode(s);

export const pushActivo = (env) => !!(env.VAPID_PUBLIC && env.VAPID_PRIVATE);

async function firmaVapid(env, endpoint) {
  const pub = deB64u(env.VAPID_PUBLIC);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(txt(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(txt(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUB || 'https://rotary.diwilo.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, txt(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
}

const hkdf = async (salt, ikm, info, bytes) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
  await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8));

// Cifra el mensaje para una suscripción (aes128gcm, un solo registro)
export async function cifrar(sub, datos) {
  const ua = deB64u(sub.p256dh), auth = deB64u(sub.auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secreto = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(auth, secreto, une(txt('WebPush: info\0'), ua, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, txt('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, txt('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, une(txt(JSON.stringify(datos)), new Uint8Array([2]))));
  return une(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, cifrado);
}

/** Manda un push a una suscripción. Devuelve el código HTTP (404/410 = la suscripción ya no existe). */
export async function enviarPush(env, sub, datos) {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await firmaVapid(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
    body: await cifrar(sub, datos),
  });
  return res.status;
}

/**
 * Guarda una notificación para cada usuario y la empuja a sus dispositivos.
 * n: { tipo, titulo, cuerpo, url } (url = ruta /staff/… del negocio `businessId`). Nunca lanza.
 */
export async function notificarUsuarios(env, businessId, userIds, n) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return 0;
  const t = Date.now();
  const filas = await env.DB.batch(ids.map((u) => env.DB.prepare('INSERT INTO ro_notificaciones (user_id, business_id, tipo, titulo, cuerpo, url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id, user_id')
    .bind(u, businessId, n.tipo || null, String(n.titulo).slice(0, 160), n.cuerpo ? String(n.cuerpo).slice(0, 400) : null, n.url || null, t)));
  if (!pushActivo(env)) return ids.length;
  const nid = Object.fromEntries(filas.map((r) => r.results?.[0]).filter(Boolean).map((r) => [r.user_id, r.id]));
  const subs = await all(env, `SELECT id, user_id, endpoint, p256dh, auth FROM ro_push_subs WHERE user_id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const malas = [];
  await Promise.all(subs.map(async (s) => {
    try {
      const st = await enviarPush(env, s, { titulo: n.titulo, cuerpo: n.cuerpo || '', url: `/api/notificaciones/${nid[s.user_id]}/abrir`, tag: n.tipo || 'aviso' });
      if (st === 404 || st === 410) malas.push(s.id);
    } catch (e) { console.error('push', e?.message); }
  }));
  if (malas.length) await env.DB.prepare(`DELETE FROM ro_push_subs WHERE id IN (${malas.map(() => '?').join(',')})`).bind(...malas).run();
  return ids.length;
}

/** Socios del club → usuarios. destino: 'todos' | [ids de socio]. Solo los que tienen cuenta (user_id). */
export async function usuariosDeSocios(env, businessId, destino) {
  const rows = await all(env, `SELECT id, user_id FROM ro_socios WHERE business_id = ? AND user_id IS NOT NULL AND estado IN ('activo', 'aspirante')`, businessId);
  const ids = destino === 'todos' ? null : new Set(destino.map(Number));
  return rows.filter((s) => !ids || ids.has(s.id)).map((s) => s.user_id);
}

// En segundo plano: no demora la respuesta y nunca la rompe
export function enSegundoPlano(c, p) {
  const q = p.catch((e) => console.error('notificar', e?.message));
  if (c.ctx?.waitUntil) c.ctx.waitUntil(q); else return q;
}
