-- Interés fijo mensual, mora como porcentaje y gastos administrativos.

ALTER TABLE "planes" DROP CONSTRAINT "planes_valores_check";

ALTER TABLE "planes" DROP COLUMN "periodo_tasa";
ALTER TABLE "cotizaciones" DROP COLUMN "periodo_tasa";
ALTER TABLE "contratos" DROP COLUMN "periodo_tasa";
DROP TYPE "PeriodoTasa";

ALTER TABLE "planes" RENAME COLUMN "mora_por_cuota" TO "mora_porcentaje";
ALTER TABLE "planes" ALTER COLUMN "mora_porcentaje" SET DATA TYPE DECIMAL(5,2);
ALTER TABLE "cotizaciones" RENAME COLUMN "mora_por_cuota" TO "mora_porcentaje";
ALTER TABLE "cotizaciones" ALTER COLUMN "mora_porcentaje" SET DATA TYPE DECIMAL(5,2);
ALTER TABLE "contratos" RENAME COLUMN "mora_por_cuota" TO "mora_porcentaje";
ALTER TABLE "contratos" ALTER COLUMN "mora_porcentaje" SET DATA TYPE DECIMAL(5,2);

-- Los planes existentes reciben los $35 del sistema anterior. Lo ya cotizado
-- o firmado se calculó sin gastos.
ALTER TABLE "planes" ADD COLUMN "gastos_administrativos" DECIMAL(12,2) NOT NULL DEFAULT 35;
ALTER TABLE "planes" ALTER COLUMN "gastos_administrativos" DROP DEFAULT;
ALTER TABLE "cotizaciones" ADD COLUMN "gastos_administrativos" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "cotizaciones" ALTER COLUMN "gastos_administrativos" DROP DEFAULT;
ALTER TABLE "contratos" ADD COLUMN "gastos_administrativos" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "contratos" ALTER COLUMN "gastos_administrativos" DROP DEFAULT;

ALTER TABLE "planes" ADD CONSTRAINT "planes_valores_check" CHECK (
  "plazo_minimo" >= 1
  AND "plazo_maximo" >= "plazo_minimo"
  AND "tasa" >= 0
  AND "prima_minima_porcentaje" >= 0
  AND "prima_minima_porcentaje" < 100
  AND "mora_porcentaje" BETWEEN 0 AND 100
  AND "gastos_administrativos" >= 0
);
