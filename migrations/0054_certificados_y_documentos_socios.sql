-- Plantillas propias del club y archivo de documentos ligados a la ficha del socio.
ALTER TABLE ro_certificados ADD COLUMN plantilla_id INTEGER;

CREATE TABLE IF NOT EXISTS ro_certificado_plantillas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT NOT NULL,
  nombre TEXT NOT NULL,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  creado_por TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (business_id, nombre)
);
CREATE INDEX IF NOT EXISTS ro_certificado_plantillas_club ON ro_certificado_plantillas (business_id, nombre);

CREATE TABLE IF NOT EXISTS ro_socio_documentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT NOT NULL,
  socio_id INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  titulo TEXT NOT NULL,
  texto TEXT,
  estado TEXT NOT NULL DEFAULT 'solicitado',
  fecha TEXT NOT NULL,
  solicitado_por TEXT,
  revisado_por TEXT,
  archivo_key TEXT,
  archivo_nombre TEXT,
  archivo_mime TEXT,
  creado_por TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ro_socio_documentos_activacion
  ON ro_socio_documentos (business_id, socio_id)
  WHERE tipo = 'activacion';
CREATE INDEX IF NOT EXISTS ro_socio_documentos_socio
  ON ro_socio_documentos (business_id, socio_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ro_socio_documentos_estado
  ON ro_socio_documentos (business_id, estado, created_at DESC);

INSERT INTO ro_socio_documentos
  (business_id, socio_id, tipo, titulo, texto, estado, fecha, created_at, updated_at)
SELECT business_id, id, 'activacion', 'Constancia de activación en el club',
  'Se deja constancia de que {socio} fue activado en {club} el {fecha}.',
  'emitido', activado_at, CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM ro_socios
WHERE activado_at IS NOT NULL;
