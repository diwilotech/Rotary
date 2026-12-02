-- Enlace del perfil del socio en My Rotary (https://my.rotary.org/es/domui/profile/<uuid>).
-- Tenerlo cuenta como «está en My Rotary» igual que el ID o la fecha.
ALTER TABLE ro_socios ADD COLUMN myrotary_url TEXT;
