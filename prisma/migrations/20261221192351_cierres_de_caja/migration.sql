-- CreateTable
CREATE TABLE "cierres_caja" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "primas" DECIMAL(14,2) NOT NULL,
    "gastos" DECIMAL(14,2) NOT NULL,
    "cantidad_ventas" INTEGER NOT NULL,
    "capital" DECIMAL(14,2) NOT NULL,
    "interes" DECIMAL(14,2) NOT NULL,
    "mora" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "cantidad_cobros" INTEGER NOT NULL,
    "nota" VARCHAR(500),
    "cerrado_por_id" INTEGER NOT NULL,
    "cerrado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cierres_caja_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cierres_caja_empresa_id_anio_idx" ON "cierres_caja"("empresa_id", "anio");

-- CreateIndex
CREATE UNIQUE INDEX "cierres_caja_sucursal_id_anio_mes_key" ON "cierres_caja"("sucursal_id", "anio", "mes");

-- AddForeignKey
ALTER TABLE "cierres_caja" ADD CONSTRAINT "cierres_caja_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cierres_caja" ADD CONSTRAINT "cierres_caja_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cierres_caja" ADD CONSTRAINT "cierres_caja_cerrado_por_id_fkey" FOREIGN KEY ("cerrado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Mes válido y montos no negativos.
ALTER TABLE "cierres_caja" ADD CONSTRAINT "cierres_caja_valores_check" CHECK (
  "mes" BETWEEN 1 AND 12 AND "anio" BETWEEN 2000 AND 2100
  AND "primas" >= 0 AND "gastos" >= 0 AND "capital" >= 0
  AND "interes" >= 0 AND "mora" >= 0 AND "total" >= 0
  AND "cantidad_ventas" >= 0 AND "cantidad_cobros" >= 0
);
