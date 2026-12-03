// Juegos en vivo: un Durable Object por sala que solo AVISA. Las reglas, el estado y lo secreto de cada quien siguen en D1
// y en los motores (src/lib/juegos/*); el objeto solo guarda los celulares conectados (WebSocket con hibernación: mientras
// nadie juega no gasta) y, cuando hay jugada, les manda { v } para que cada uno pida su propia vista.
//   Celular → GET /api/juegos/salas/:id/vivo (WebSocket) · servidor → avisar(env, salaId, v) tras cada cambio de la sala.
// «ping» lo contesta Cloudflare sin despertar el objeto (mantiene viva la conexión en redes que cortan lo inactivo).
import { DurableObject } from 'cloudflare:workers';

export class SalaVivo extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    if (req.headers.get('upgrade') === 'websocket') {
      const { 0: cliente, 1: servidor } = new WebSocketPair();
      this.ctx.acceptWebSocket(servidor);
      return new Response(null, { status: 101, webSocket: cliente });
    }
    if (req.method === 'POST') {   // aviso desde el Worker: { v }
      const msg = JSON.stringify(await req.json().catch(() => ({})));
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch (_) { /* ya cerrado */ } }
      return new Response(null, { status: 204 });
    }
    return new Response('No', { status: 405 });
  }

  webSocketMessage() { /* el celular no manda jugadas por aquí: van por /accion, que valida y guarda */ }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'adiós'); } catch (_) { /* ya cerrado */ } }
  webSocketError() {}
}

const stub = (env, salaId) => env.SALAS.get(env.SALAS.idFromName(String(salaId)));

// Avisa a los celulares de la sala que hubo un cambio. Nunca rompe la jugada: si el aviso falla, el celular igual
// consulta solo cada 20 s (y al instante si está sin WebSocket).
export function avisar(c, salaId, v = null) {
  if (!c.env.SALAS) return;
  const p = stub(c.env, salaId).fetch('https://sala/avisar', { method: 'POST', body: JSON.stringify({ v }) }).catch((e) => console.error('avisar sala', e?.message));
  if (c.ctx?.waitUntil) c.ctx.waitUntil(p);
}

// Abre el WebSocket del celular con su sala (la ruta ya validó la sesión, el módulo y que la sala sea suya)
export function conectar(env, salaId, req) { return stub(env, salaId).fetch(req); }
