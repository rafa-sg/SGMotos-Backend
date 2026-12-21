-- AlterTable
ALTER TABLE "sucursales" ADD COLUMN     "correo" VARCHAR(150),
ADD COLUMN     "departamento" VARCHAR(50),
ADD COLUMN     "lat" DECIMAL(10,7),
ADD COLUMN     "lon" DECIMAL(10,7);

-- Coordenadas válidas.
ALTER TABLE "sucursales" ADD CONSTRAINT "sucursales_coordenadas_check" CHECK (
  ("lat" IS NULL OR "lat" BETWEEN -90 AND 90)
  AND ("lon" IS NULL OR "lon" BETWEEN -180 AND 180)
);
