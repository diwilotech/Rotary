-- Registro sin enlace personal (enlace general del club o eligiendo el club): queda pendiente hasta que la junta lo apruebe.
-- aprobacion = 'pendiente' mientras tanto; aprobacion_datos = JSON { nuevo: ficha creada por el registro, traslado: 'si'|'no'|null }.
ALTER TABLE ro_socios ADD COLUMN aprobacion TEXT;
ALTER TABLE ro_socios ADD COLUMN aprobacion_datos TEXT;
CREATE INDEX IF NOT EXISTS ro_socios_aprobacion ON ro_socios (business_id, aprobacion);
