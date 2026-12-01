-- Las cuotas anuladas antes de lib/libro.js perdían su ingreso en la Caja menor (se borraba). Se crea su movimiento anulado
-- (monto 0, monto_anulado = valor) para que se vean tachadas en Finanzas y Cuotas y se puedan reactivar.
INSERT INTO ro_movimientos (business_id, caja, tipo, fecha, concepto, categoria, monto, monto_anulado, anulado_at, socio_id, pago_id, observaciones, created_at, updated_at)
SELECT p.business_id, 'menor', 'ingreso', p.fecha, 'Cuota · ' || COALESCE(s.nombre, 'socio'), 'Cuotas', 0, p.monto, COALESCE(p.updated_at, p.created_at), p.socio_id, p.id, p.observaciones, p.created_at, COALESCE(p.updated_at, p.created_at)
FROM ro_pagos p LEFT JOIN ro_socios s ON s.id = p.socio_id AND s.business_id = p.business_id
WHERE p.estado = 'anulado' AND NOT EXISTS (SELECT 1 FROM ro_movimientos m WHERE m.business_id = p.business_id AND m.pago_id = p.id);
