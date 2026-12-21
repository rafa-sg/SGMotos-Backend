-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "anulado_en" TIMESTAMPTZ(3),
ADD COLUMN     "anulado_por_id" INTEGER,
ADD COLUMN     "motivo_anulacion" VARCHAR(500);

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_anulado_por_id_fkey" FOREIGN KEY ("anulado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Todo pago anulado dice por qué, quién y cuándo. Los demás, nada de eso.
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_anulacion_check" CHECK (
  num_nonnulls("motivo_anulacion", "anulado_por_id", "anulado_en") IN (0, 3)
);
