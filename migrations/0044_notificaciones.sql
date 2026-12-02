-- Notificaciones por usuario (la campana muestra las de todos sus clubes) y dispositivos con aviso push activado.
CREATE TABLE IF NOT EXISTS ro_notificaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, business_id TEXT NOT NULL,
  tipo TEXT, titulo TEXT NOT NULL, cuerpo TEXT, url TEXT, leida_at INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ro_notificaciones_user ON ro_notificaciones (user_id, created_at);
CREATE TABLE IF NOT EXISTS ro_push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created_at INTEGER
);
CREATE INDEX IF NOT EXISTS ro_push_subs_user ON ro_push_subs (user_id);
