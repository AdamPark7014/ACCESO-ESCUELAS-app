-- Un solo intento abierto (CREADO o PENDIENTE) por cargo: dos «Pagar» a la
-- vez no pueden abrir dos sesiones cobrables del mismo cargo.
-- Los duplicados viejos se cancelan dejando el más reciente; si alguno se
-- llegó a pagar, el webhook o la conciliación (que revisa CANCELADO) lo aplica.
UPDATE "PagoIntento" a SET "estado" = 'CANCELADO'
WHERE a."estado" IN ('CREADO', 'PENDIENTE') AND EXISTS (
  SELECT 1 FROM "PagoIntento" b
  WHERE b."cargoId" = a."cargoId" AND b."estado" IN ('CREADO', 'PENDIENTE')
    AND (b."creadoEn" > a."creadoEn" OR (b."creadoEn" = a."creadoEn" AND b."id" > a."id"))
);
CREATE UNIQUE INDEX "PagoIntento_un_abierto_por_cargo"
  ON "PagoIntento"("cargoId") WHERE "estado" IN ('CREADO', 'PENDIENTE');
