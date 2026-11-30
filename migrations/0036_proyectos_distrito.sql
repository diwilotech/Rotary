-- Proyectos del distrito a los que se unen los clubes, descripción de cada cargo, y diseño de los documentos del distrito.
CREATE TABLE IF NOT EXISTS ro_dproyectos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, business_id TEXT NOT NULL, distrito TEXT NOT NULL,
  nombre TEXT NOT NULL, descripcion TEXT, objetivo TEXT, area TEXT, lugar TEXT, fecha_inicio TEXT, fecha_fin TEXT,
  estado TEXT NOT NULL DEFAULT 'convocatoria', meta_beneficiados INTEGER, presupuesto INTEGER, aporte_sugerido TEXT,
  created_at INTEGER, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS ro_dproyectos_d ON ro_dproyectos (distrito);
CREATE TABLE IF NOT EXISTS ro_dproyectos_clubes (
  proyecto_id INTEGER NOT NULL, club_id TEXT NOT NULL, aporte TEXT, responsable TEXT, socios INTEGER,
  proyecto_local_id INTEGER, created_at INTEGER, PRIMARY KEY (proyecto_id, club_id)
);
ALTER TABLE ro_club_config ADD COLUMN cargos_info TEXT;
ALTER TABLE ro_club_config ADD COLUMN formato_diseno TEXT;
