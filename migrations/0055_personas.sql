-- Datos de la persona: una fila por usuario, la misma en todos sus clubes. La foto se guarda una sola vez
-- (ficha y persona apuntan al mismo archivo). Las fichas de los clubes se completan al entrar (src/lib/personas.js).
CREATE TABLE IF NOT EXISTS ro_personas (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  foto_key TEXT,
  foto_url TEXT,
  telefono TEXT,
  documento TEXT,
  fecha_nacimiento TEXT,
  profesion TEXT,
  instagram TEXT,
  myrotary_id TEXT,
  updated_at INTEGER
);

-- Lo que cada persona ya tiene en sus fichas (de cada dato, el de la ficha más reciente). No cambia ninguna ficha.
INSERT OR IGNORE INTO ro_personas (user_id, foto_key, foto_url, telefono, documento, fecha_nacimiento, profesion, instagram, myrotary_id, updated_at)
SELECT u.id,
  (SELECT foto_key FROM ro_socios s WHERE s.user_id = u.id AND s.foto_key <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT foto_url FROM ro_socios s WHERE s.user_id = u.id AND s.foto_url <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT telefono FROM ro_socios s WHERE s.user_id = u.id AND s.telefono <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT documento FROM ro_socios s WHERE s.user_id = u.id AND s.documento <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT fecha_nacimiento FROM ro_socios s WHERE s.user_id = u.id AND s.fecha_nacimiento <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT profesion FROM ro_socios s WHERE s.user_id = u.id AND s.profesion <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT instagram FROM ro_socios s WHERE s.user_id = u.id AND s.instagram <> '' ORDER BY s.updated_at DESC LIMIT 1),
  (SELECT myrotary_id FROM ro_socios s WHERE s.user_id = u.id AND s.myrotary_id <> '' ORDER BY s.updated_at DESC LIMIT 1),
  unixepoch() * 1000
FROM users u WHERE EXISTS (SELECT 1 FROM ro_socios s WHERE s.user_id = u.id);
