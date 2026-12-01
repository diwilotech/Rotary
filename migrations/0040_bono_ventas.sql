-- Ventas de bonos distritales del club: qué socio vendió cada bono y a quién (comprador), con cantidad y números de bono.
CREATE TABLE IF NOT EXISTS ro_bono_ventas (
  id INTEGER PRIMARY KEY AUTOINCREMENT, business_id TEXT NOT NULL, bono_id INTEGER NOT NULL,
  socio_id INTEGER, comprador TEXT NOT NULL, telefono TEXT, cantidad INTEGER NOT NULL DEFAULT 1, numeros TEXT,
  fecha TEXT, notas TEXT, registrado_por TEXT, created_at INTEGER, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS ro_bono_ventas_b ON ro_bono_ventas (business_id, bono_id);
