-- Un código identifica una sola sala abierta en toda la app, para permitir el ingreso entre clubes al compartirlo.
DROP INDEX IF EXISTS ro_juego_salas_codigo;

UPDATE ro_juego_salas
SET codigo = 'X' || id
WHERE estado <> 'terminada'
  AND id IN (
    SELECT id FROM (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY codigo ORDER BY created_at, id) n
      FROM ro_juego_salas
      WHERE estado <> 'terminada'
    )
    WHERE n > 1
  );

CREATE UNIQUE INDEX ro_juego_salas_codigo ON ro_juego_salas (codigo) WHERE estado <> 'terminada';
