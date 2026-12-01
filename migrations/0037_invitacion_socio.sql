-- Invitación personal por WhatsApp: enlace /unirse/<token> atado a UNA ficha de socio sin acceso (solo se guarda el hash).
ALTER TABLE ro_socios ADD COLUMN invita_hash TEXT;
ALTER TABLE ro_socios ADD COLUMN invita_at INTEGER;
CREATE INDEX IF NOT EXISTS ro_socios_invita ON ro_socios (invita_hash);
