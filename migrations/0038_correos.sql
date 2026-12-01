-- Correos del club (clubes@rotary.diwilo.com): plantillas del distrito, preferencias de cada socio y registro de envíos.
CREATE TABLE IF NOT EXISTS ro_correo_plantillas (
  distrito TEXT NOT NULL,          -- clave del distrito (claveDistrito)
  clave TEXT NOT NULL,             -- invitacion, reunion_nueva, ...
  asunto TEXT NOT NULL,
  cuerpo TEXT NOT NULL,
  boton TEXT,
  activa INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (distrito, clave)
);
ALTER TABLE ro_socios ADD COLUMN correo_off TEXT;      -- categorías apagadas, separadas por coma
ALTER TABLE ro_socios ADD COLUMN correo_token TEXT;    -- enlace para cambiar sus avisos sin entrar (pie del correo)
CREATE UNIQUE INDEX IF NOT EXISTS ro_socios_correo_token ON ro_socios (correo_token) WHERE correo_token IS NOT NULL;
CREATE TABLE IF NOT EXISTS ro_correos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT NOT NULL,
  socio_id INTEGER,
  plantilla TEXT NOT NULL,
  email TEXT NOT NULL,
  estado TEXT NOT NULL,            -- enviado | fallo | sin_servicio | omitido
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ro_correos_negocio ON ro_correos (business_id, created_at);
