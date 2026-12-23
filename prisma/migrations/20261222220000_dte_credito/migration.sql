-- Si los gastos administrativos ya incluyen IVA. Vacío: no se ha decidido.
ALTER TABLE "config_fiscal" ADD COLUMN "gastos_incluyen_iva" BOOLEAN;

-- La venta a crédito lleva una línea de gastos, que no es una moto ni un artículo.
ALTER TABLE "venta_lineas" ADD COLUMN "es_servicio" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "venta_lineas" DROP CONSTRAINT "venta_lineas_check";
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_check" CHECK (
  num_nonnulls("moto_id", "articulo_id") = CASE WHEN "es_servicio" THEN 0 ELSE 1 END
  AND ("articulo_unidad_id" IS NULL OR "articulo_id" IS NOT NULL)
  AND "cantidad" > 0
  -- Lo que tiene chasis o serie va de uno en uno.
  AND (("moto_id" IS NULL AND "articulo_unidad_id" IS NULL) OR "cantidad" = 1)
  AND "precio_unitario" >= 0 AND "descuento" >= 0 AND "total" >= 0
  AND "total" = "cantidad" * "precio_unitario" - "descuento"
);
