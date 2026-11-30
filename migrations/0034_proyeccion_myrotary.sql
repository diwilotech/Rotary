-- Proyección del año rotario del distrito (julio a junio): ítems de ingreso y gasto previstos.
CREATE TABLE IF NOT EXISTS ro_proyeccion (
  id INTEGER PRIMARY KEY AUTOINCREMENT, business_id TEXT NOT NULL, anio INTEGER NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'egreso', categoria TEXT, concepto TEXT NOT NULL, monto INTEGER NOT NULL DEFAULT 0,
  mes TEXT, responsable TEXT, notas TEXT, created_at INTEGER, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS ro_proyeccion_b ON ro_proyeccion (business_id, anio);

-- Pago a My Rotary (cuotas de Rotary International): el distrito lo pide y cada club sube su comprobante.
CREATE TABLE IF NOT EXISTS ro_myrotary_cobros (
  id INTEGER PRIMARY KEY AUTOINCREMENT, business_id TEXT NOT NULL, distrito TEXT NOT NULL,
  nombre TEXT NOT NULL, periodo TEXT, valor_socio REAL, moneda TEXT NOT NULL DEFAULT 'USD', vence TEXT, instrucciones TEXT,
  created_at INTEGER, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS ro_myrotary_cobros_d ON ro_myrotary_cobros (distrito);
CREATE TABLE IF NOT EXISTS ro_myrotary_comprobantes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, cobro_id INTEGER NOT NULL, club_id TEXT NOT NULL,
  fecha TEXT, monto REAL, socios INTEGER, archivo_key TEXT, archivo_mime TEXT, archivo_nombre TEXT,
  estado TEXT NOT NULL DEFAULT 'enviado', nota TEXT, subido_por TEXT, revisado_por TEXT, created_at INTEGER, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS ro_myrotary_comp_c ON ro_myrotary_comprobantes (cobro_id, club_id);
