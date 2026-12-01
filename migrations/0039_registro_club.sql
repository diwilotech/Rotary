-- Registro: un enlace fijo por club (se guarda para volver a mostrarlo), nombres por partes y perfil pendiente tras el primer ingreso.
ALTER TABLE ro_club_config ADD COLUMN registro_token TEXT;
ALTER TABLE ro_socios ADD COLUMN primer_nombre TEXT;
ALTER TABLE ro_socios ADD COLUMN segundo_nombre TEXT;
ALTER TABLE ro_socios ADD COLUMN primer_apellido TEXT;
ALTER TABLE ro_socios ADD COLUMN segundo_apellido TEXT;
ALTER TABLE ro_socios ADD COLUMN nombre_usual TEXT;     -- el nombre con el que lo llaman (primero o segundo)
ALTER TABLE ro_socios ADD COLUMN apellido_usual TEXT;   -- el apellido principal (primero o segundo)
ALTER TABLE ro_socios ADD COLUMN perfil_pendiente INTEGER NOT NULL DEFAULT 0;  -- 1: al entrar se le pide completar su perfil
