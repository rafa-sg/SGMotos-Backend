-- CreateEnum
CREATE TYPE "EstadoFactura" AS ENUM ('BORRADOR', 'EMITIDA', 'RECHAZADA', 'ANULADA');

-- CreateTable
CREATE TABLE "facturas" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "tipo" VARCHAR(2) NOT NULL,
    "codigo_generacion" UUID NOT NULL,
    "numero_control" VARCHAR(31),
    "estado" "EstadoFactura" NOT NULL DEFAULT 'BORRADOR',
    "contrato_id" INTEGER,
    "pago_id" INTEGER,
    "receptor_nombre" VARCHAR(250) NOT NULL,
    "receptor_documento" VARCHAR(17),
    "receptor_nrc" VARCHAR(20),
    "receptor_actividad" VARCHAR(150),
    "receptor_correo" VARCHAR(150),
    "receptor_telefono" VARCHAR(20),
    "receptor_direccion" VARCHAR(250),
    "lineas" JSONB NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "dte" JSONB,
    "sello_recepcion" VARCHAR(100),
    "emitida_en" TIMESTAMPTZ(3),
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facturas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "facturas_codigo_generacion_key" ON "facturas"("codigo_generacion");

-- CreateIndex
CREATE UNIQUE INDEX "facturas_numero_control_key" ON "facturas"("numero_control");

-- CreateIndex
CREATE INDEX "facturas_sucursal_id_creado_en_idx" ON "facturas"("sucursal_id", "creado_en");

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Factura o crédito fiscal, de una venta o de un cobro, nunca de ambos.
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_valores_check" CHECK (
  "tipo" IN ('01', '03')
  AND ("contrato_id" IS NULL) <> ("pago_id" IS NULL)
  AND "total" >= 0
);

-- Solo una factura vigente por venta y por cobro.
CREATE UNIQUE INDEX "facturas_contrato_vigente_key" ON "facturas"("contrato_id") WHERE "estado" <> 'ANULADA';
CREATE UNIQUE INDEX "facturas_pago_vigente_key" ON "facturas"("pago_id") WHERE "estado" <> 'ANULADA';
