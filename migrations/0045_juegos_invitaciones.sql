-- Invitaciones a una sala de juego: a socios del mismo club o de otros clubes del distrito (mismo programa).
-- El invitado entra desde SU club (su sesión) a la sala de otro club; en ro_juego_jugadores queda con el business_id de la sala
-- y su socio_id (los ids de socio son únicos en toda la base).
CREATE TABLE IF NOT EXISTS ro_juego_invitaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sala_id INTEGER NOT NULL, business_id TEXT NOT NULL,
  socio_id INTEGER NOT NULL, socio_biz TEXT NOT NULL, invito_id INTEGER, created_at INTEGER NOT NULL,
  UNIQUE (sala_id, socio_id)
);
CREATE INDEX IF NOT EXISTS ro_juego_invitaciones_socio ON ro_juego_invitaciones (socio_id, created_at);
