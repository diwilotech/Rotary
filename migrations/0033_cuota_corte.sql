-- Cuota distrital: socios de cada club a una fecha de corte (el distrito cobra con ese número y no con los socios activos de hoy)
-- JSON {"fecha": "YYYY-MM-DD", "clubes": {"<business_id>": n}}
ALTER TABLE ro_cuota_distrital ADD COLUMN socios_corte TEXT;
