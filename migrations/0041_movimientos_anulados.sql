-- Movimientos anulados (tachados): no se borran. El monto pasa a monto_anulado y monto queda en 0, así no suma en ningún
-- total; reactivar devuelve el monto. anulado_at/anulado_motivo dicen cuándo y por qué.
ALTER TABLE ro_movimientos ADD COLUMN anulado_at INTEGER;
ALTER TABLE ro_movimientos ADD COLUMN anulado_motivo TEXT;
ALTER TABLE ro_movimientos ADD COLUMN monto_anulado INTEGER;
