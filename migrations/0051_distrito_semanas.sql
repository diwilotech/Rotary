-- Foto semanal de cada club del distrito (la del lunes de esa semana): el tablero del distrito abre con la última foto y
-- las gráficas de evolución semana a semana; las cifras de hoy se piden solo con «Ver cifras de hoy».
-- clave = la del distrito (código, o «programa:código»); datos = JSON con las cifras del club (las mismas del tablero).
CREATE TABLE IF NOT EXISTS ro_distrito_semanas (
  clave TEXT NOT NULL, semana TEXT NOT NULL, business_id TEXT NOT NULL, nombre TEXT, programa TEXT, datos TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (clave, semana, business_id)
);
