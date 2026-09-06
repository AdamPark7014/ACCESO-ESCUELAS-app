-- El valor por omisión de la columna nueva dejó en PENDIENTE a los avisos que
-- ya se habían mandado antes de que la cola existiera.
--
-- El despachador NO los reenvía —filtra por `enviadaEn IS NULL`, y esa línea
-- evitó un reenvío masivo a familias que ya habían recibido su aviso—, pero la
-- fila sigue diciendo «pendiente» de algo que salió hace semanas. Cualquier
-- tablero de la cola los cuenta como trabajo por hacer, y no lo son.
--
-- `enviadaEn` con fecha es la prueba de que se entregó: se corrige el estado
-- para que la columna nueva concuerde con el hecho que ya estaba registrado.
UPDATE "Notificacion"
   SET "estado" = 'ENVIADO'
 WHERE "enviadaEn" IS NOT NULL
   AND "estado" = 'PENDIENTE';
