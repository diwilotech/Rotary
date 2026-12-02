-- Red de clubes: los clubes de un mismo distrito (los tres programas) ven el perfil de los demás, sus proyectos, obras y
-- eventos, y se escriben: canal de presidentes del distrito y conversación club a club (las juntas de los dos).
ALTER TABLE ro_club_config ADD COLUMN perfil TEXT;   -- JSON { descripcion, fundado, lugar, reunion, instagram }

-- Lo que el club NO quiere mostrar a los demás (por defecto se muestra todo): tipo proyecto | reunion
CREATE TABLE IF NOT EXISTS ro_red_ocultos (
  business_id TEXT NOT NULL, tipo TEXT NOT NULL, ref_id INTEGER NOT NULL, created_at INTEGER,
  PRIMARY KEY (business_id, tipo, ref_id)
);

-- Mensajes. canal = 'pres' (presidentes del distrito `codigo`) o 'cc:<club A>:<club B>' (ids ordenados).
CREATE TABLE IF NOT EXISTS ro_red_mensajes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, codigo TEXT NOT NULL,
  business_id TEXT NOT NULL, user_id TEXT NOT NULL, autor TEXT, cargo TEXT, texto TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ro_red_mensajes_canal ON ro_red_mensajes (canal, codigo, id);
CREATE INDEX IF NOT EXISTS ro_red_mensajes_biz ON ro_red_mensajes (business_id, id);

-- Hasta qué mensaje leyó cada persona en cada canal (para los no leídos)
CREATE TABLE IF NOT EXISTS ro_red_leidos (
  user_id TEXT NOT NULL, canal TEXT NOT NULL, codigo TEXT NOT NULL, ultimo_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, canal, codigo)
);
