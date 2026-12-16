-- CreateEnum
CREATE TYPE "MetodoInteres" AS ENUM ('SALDO', 'FIJO');

-- CreateEnum
CREATE TYPE "TipoPrima" AS ENUM ('PORCENTAJE', 'MONTO');

-- CreateTable
CREATE TABLE "empresas" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "nit" VARCHAR(17),
    "nrc" VARCHAR(20),

    CONSTRAINT "empresas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracion" (
    "empresa_id" INTEGER NOT NULL,
    "metodo_interes" "MetodoInteres" NOT NULL DEFAULT 'FIJO',
    "iva_porcentaje" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "cuotas_para_avisar" INTEGER NOT NULL DEFAULT 2,

    CONSTRAINT "configuracion_pkey" PRIMARY KEY ("empresa_id")
);

-- CreateTable
CREATE TABLE "topes_legales" (
    "id" SERIAL NOT NULL,
    "tasa_maxima_anual" DECIMAL(8,4) NOT NULL,
    "vigente_desde" DATE NOT NULL,

    CONSTRAINT "topes_legales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "perfiles" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "tasa" DECIMAL(8,4) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "perfiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelos" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "marca" VARCHAR(50) NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "prima_minima_tipo" "TipoPrima",
    "prima_minima" DECIMAL(12,2),

    CONSTRAINT "modelos_pkey" PRIMARY KEY ("id")
);

-- Todo lo registrado hasta hoy es de esta empresa, la número 1.
INSERT INTO "empresas" ("nombre") VALUES ('SGMotos');
INSERT INTO "configuracion" ("empresa_id") SELECT "id" FROM "empresas";

-- DropForeignKey
ALTER TABLE "auditoria" DROP CONSTRAINT "auditoria_sucursal_id_fkey";

-- DropForeignKey
ALTER TABLE "clientes" DROP CONSTRAINT "clientes_sucursal_id_fkey";

-- DropForeignKey
ALTER TABLE "contratos" DROP CONSTRAINT "contratos_sucursal_id_fkey";

-- DropForeignKey
ALTER TABLE "cotizaciones" DROP CONSTRAINT "cotizaciones_sucursal_id_fkey";

-- DropForeignKey
ALTER TABLE "motos" DROP CONSTRAINT "motos_sucursal_id_fkey";

-- DropForeignKey
ALTER TABLE "pagos" DROP CONSTRAINT "pagos_sucursal_id_fkey";

-- DropForeignKey
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_sucursal_id_fkey";

-- DropIndex
DROP INDEX "planes_nombre_key";

-- DropIndex
DROP INDEX "sucursales_nombre_key";

-- La empresa se llena con la 1 y después hay que indicarla.
ALTER TABLE "auditoria" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "auditoria" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "clientes" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "clientes" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "contratos" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "contratos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "cotizaciones" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "cotizaciones" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "motos" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "motos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "pagos" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "pagos" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "planes" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "planes" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "sucursales" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "sucursales" ALTER COLUMN "empresa_id" DROP DEFAULT;
ALTER TABLE "usuarios" ADD COLUMN "empresa_id" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "usuarios" ALTER COLUMN "empresa_id" DROP DEFAULT;

-- Promociones: con fechas de inicio y fin, y siempre con tasa 0.
ALTER TABLE "planes"
  ADD COLUMN "fecha_inicio" DATE,
  ADD COLUMN "fecha_fin" DATE;
ALTER TABLE "planes" ADD CONSTRAINT "planes_promocion_check" CHECK (
  num_nonnulls("fecha_inicio", "fecha_fin") = 0
  OR (num_nonnulls("fecha_inicio", "fecha_fin") = 2 AND "fecha_inicio" <= "fecha_fin" AND "tasa" = 0)
);

-- Perfil o tasa propia del cliente: siempre con motivo, usuario y fecha.
ALTER TABLE "clientes"
  ADD COLUMN "perfil_id" INTEGER,
  ADD COLUMN "tasa" DECIMAL(8,4),
  ADD COLUMN "perfil_motivo" VARCHAR(500),
  ADD COLUMN "perfil_asignado_por_id" INTEGER,
  ADD COLUMN "perfil_asignado_en" TIMESTAMPTZ(3);
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_perfil_check" CHECK (
  "tasa" >= 0
  AND num_nonnulls("perfil_motivo", "perfil_asignado_por_id", "perfil_asignado_en")
    = CASE WHEN num_nonnulls("perfil_id", "tasa") = 0 THEN 0 ELSE 3 END
);

-- La marca y el modelo de cada moto pasan a la tabla de modelos.
CREATE UNIQUE INDEX "modelos_empresa_marca_nombre_key"
  ON "modelos" ("empresa_id", lower("marca"), lower("nombre"));
INSERT INTO "modelos" ("empresa_id", "marca", "nombre")
  SELECT DISTINCT ON (lower("marca"), lower("modelo")) "empresa_id", "marca", "modelo"
  FROM "motos" ORDER BY lower("marca"), lower("modelo"), "id";
ALTER TABLE "motos" ADD COLUMN "modelo_id" INTEGER;
UPDATE "motos" m SET "modelo_id" = x."id" FROM "modelos" x
  WHERE lower(x."marca") = lower(m."marca") AND lower(x."nombre") = lower(m."modelo");
ALTER TABLE "motos"
  ALTER COLUMN "modelo_id" SET NOT NULL,
  DROP COLUMN "marca",
  DROP COLUMN "modelo";

-- Lo existente se calculó con interés fijo y sin IVA. La prima mínima pasa a dólares.
ALTER TABLE "cotizaciones"
  ADD COLUMN "metodo_interes" "MetodoInteres" NOT NULL DEFAULT 'FIJO',
  ADD COLUMN "iva_porcentaje" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "prima_minima" DECIMAL(12,2);
UPDATE "cotizaciones" SET "prima_minima" = round("precio" * "prima_minima_porcentaje" / 100, 2);
ALTER TABLE "cotizaciones"
  ALTER COLUMN "metodo_interes" DROP DEFAULT,
  ALTER COLUMN "iva_porcentaje" DROP DEFAULT,
  ALTER COLUMN "prima_minima" SET NOT NULL,
  DROP COLUMN "prima_minima_porcentaje",
  ADD CONSTRAINT "cotizaciones_condiciones_check" CHECK ("iva_porcentaje" BETWEEN 0 AND 100 AND "prima_minima" >= 0);

-- Lo existente se calculó con interés fijo y sin IVA. La prima mínima pasa a dólares.
ALTER TABLE "contratos"
  ADD COLUMN "metodo_interes" "MetodoInteres" NOT NULL DEFAULT 'FIJO',
  ADD COLUMN "iva_porcentaje" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "prima_minima" DECIMAL(12,2);
UPDATE "contratos" SET "prima_minima" = round("precio" * "prima_minima_porcentaje" / 100, 2);
ALTER TABLE "contratos"
  ALTER COLUMN "metodo_interes" DROP DEFAULT,
  ALTER COLUMN "iva_porcentaje" DROP DEFAULT,
  ALTER COLUMN "prima_minima" SET NOT NULL,
  DROP COLUMN "prima_minima_porcentaje",
  ADD CONSTRAINT "contratos_condiciones_check" CHECK ("iva_porcentaje" BETWEEN 0 AND 100 AND "prima_minima" >= 0);

-- Toda moto recogida dice por qué, quién y cuándo.
ALTER TABLE "contratos"
  ADD COLUMN "motivo_recogida" VARCHAR(500),
  ADD COLUMN "recogida_por_id" INTEGER,
  ADD COLUMN "recogida_en" TIMESTAMPTZ(3);
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_recogida_check" CHECK (
  num_nonnulls("motivo_recogida", "recogida_por_id", "recogida_en")
    = CASE WHEN "estado" = 'MOTO_RECOGIDA' THEN 3 ELSE 0 END
);

ALTER TABLE "configuracion" ADD CONSTRAINT "configuracion_valores_check" CHECK (
  "iva_porcentaje" BETWEEN 0 AND 100 AND "cuotas_para_avisar" >= 1
);
ALTER TABLE "topes_legales" ADD CONSTRAINT "topes_legales_tasa_check" CHECK ("tasa_maxima_anual" > 0);
ALTER TABLE "perfiles" ADD CONSTRAINT "perfiles_tasa_check" CHECK ("tasa" >= 0);
ALTER TABLE "modelos" ADD CONSTRAINT "modelos_prima_check" CHECK (
  num_nonnulls("prima_minima_tipo", "prima_minima") IN (0, 2)
  AND "prima_minima" >= 0
  AND ("prima_minima_tipo" IS DISTINCT FROM 'PORCENTAJE' OR "prima_minima" < 100)
);

-- CreateIndex
CREATE UNIQUE INDEX "empresas_nombre_key" ON "empresas"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "topes_legales_vigente_desde_key" ON "topes_legales"("vigente_desde");

-- CreateIndex
CREATE UNIQUE INDEX "perfiles_empresa_id_nombre_key" ON "perfiles"("empresa_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "planes_empresa_id_nombre_key" ON "planes"("empresa_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "sucursales_empresa_id_nombre_key" ON "sucursales"("empresa_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "sucursales_id_empresa_id_key" ON "sucursales"("id", "empresa_id");

-- AddForeignKey
ALTER TABLE "configuracion" ADD CONSTRAINT "configuracion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sucursales" ADD CONSTRAINT "sucursales_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "perfiles" ADD CONSTRAINT "perfiles_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_perfil_id_fkey" FOREIGN KEY ("perfil_id") REFERENCES "perfiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_perfil_asignado_por_id_fkey" FOREIGN KEY ("perfil_asignado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelos" ADD CONSTRAINT "modelos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motos" ADD CONSTRAINT "motos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motos" ADD CONSTRAINT "motos_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motos" ADD CONSTRAINT "motos_modelo_id_fkey" FOREIGN KEY ("modelo_id") REFERENCES "modelos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planes" ADD CONSTRAINT "planes_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_recogida_por_id_fkey" FOREIGN KEY ("recogida_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;
