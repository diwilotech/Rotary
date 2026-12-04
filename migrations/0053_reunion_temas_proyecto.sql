CREATE TABLE IF NOT EXISTS ro_reunion_temas_proyecto (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT NOT NULL,
  reunion_id INTEGER NOT NULL,
  proyecto_id INTEGER NOT NULL,
  tarea_id INTEGER,
  tarea_titulo TEXT,
  texto TEXT NOT NULL,
  creado_por TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ro_reunion_temas_reunion ON ro_reunion_temas_proyecto (business_id, reunion_id, created_at);
CREATE INDEX IF NOT EXISTS ro_reunion_temas_proyecto_idx ON ro_reunion_temas_proyecto (business_id, proyecto_id, reunion_id);
