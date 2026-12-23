-- Los eventos también esperan su turno para enviarse, como la tabla dte.
ALTER TABLE "dte_eventos" ADD COLUMN "proximo_intento_en" TIMESTAMPTZ(3),
ADD COLUMN "intentos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "ultimo_error" VARCHAR(1000);

CREATE INDEX "dte_eventos_proximo_intento_en_idx" ON "dte_eventos"("proximo_intento_en");

-- Lo sellado sale de la cola.
ALTER TABLE "dte_eventos" ADD CONSTRAINT "dte_eventos_cola_check" CHECK (
  "intentos" >= 0 AND ("sello_recepcion" IS NULL OR "proximo_intento_en" IS NULL)
);

-- Una caja tiene una sola contingencia abierta.
CREATE UNIQUE INDEX "dte_eventos_contingencia_abierta_key"
  ON "dte_eventos"("punto_venta_id") WHERE "tipo" = 'CONTINGENCIA' AND "fin" IS NULL;
