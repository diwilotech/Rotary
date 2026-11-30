-- My Rotary: el valor puede ser por socio o total del club (valor_socio guarda el valor en ambos casos).
ALTER TABLE ro_myrotary_cobros ADD COLUMN modo TEXT NOT NULL DEFAULT 'por_socio';
