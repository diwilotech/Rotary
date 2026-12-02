-- Un socio puede tener dos cargos en la junta (p. ej. Tesorería y Dirección de Proyectos). cargo = el principal; cargo2 = el segundo.
ALTER TABLE ro_socios ADD COLUMN cargo2 TEXT;
