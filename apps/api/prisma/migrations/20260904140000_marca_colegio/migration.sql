-- Marca del colegio (white-label).
--
-- Aditiva y sin pérdida: tres columnas nulables sobre una tabla que ya existe.
-- Ningún DEFAULT y ningún NOT NULL, así que Postgres no reescribe la tabla ni
-- toma un lock largo: un plantel en producción no se entera.
--
-- Un tenant sin marca configurada se queda en NULL y la interfaz se pinta con
-- los colores de la plataforma. Nada de esto es dato personal: es el logo y el
-- color de la escuela, y por eso no entra en el inventario de ARCO.

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "marcaColorPrimario" TEXT,
ADD COLUMN     "marcaLogoUrl" TEXT,
ADD COLUMN     "marcaNombreCorto" TEXT;
