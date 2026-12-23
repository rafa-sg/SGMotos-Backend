-- CreateEnum
CREATE TYPE "MomentoIvaInteres" AS ENUM ('AL_VENCER', 'AL_COBRAR');

-- CreateEnum
CREATE TYPE "TratamientoMora" AS ENUM ('INTERES_GRAVADO', 'MULTA_CONTRACTUAL');

-- CreateEnum
CREATE TYPE "EstadoUnidad" AS ENUM ('DISPONIBLE', 'VENDIDA');

-- CreateEnum
CREATE TYPE "EstadoVenta" AS ENUM ('VIGENTE', 'ANULADA');

-- CreateEnum
CREATE TYPE "ConceptoInteres" AS ENUM ('INTERES', 'MORA');

-- CreateEnum
CREATE TYPE "EstadoDte" AS ENUM ('PENDIENTE', 'GENERADO', 'FIRMADO', 'TRANSMITIENDO', 'SELLADO', 'INVALIDADO', 'ERROR_VALIDACION', 'RECHAZADO', 'INCIERTO', 'CONTINGENCIA');

-- CreateEnum
CREATE TYPE "TipoEvento" AS ENUM ('INVALIDACION', 'CONTINGENCIA', 'RETORNO');

-- CreateEnum
CREATE TYPE "AccionTransmision" AS ENUM ('ENVIO', 'CONSULTA');

-- CreateEnum
CREATE TYPE "MedioEntrega" AS ENUM ('CORREO', 'MENSAJERIA', 'DESCARGA', 'IMPRESO');

-- AlterTable
ALTER TABLE "articulos" ADD COLUMN     "modelo" VARCHAR(80);

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "cod_actividad" VARCHAR(6),
ADD COLUMN     "cod_departamento" VARCHAR(2),
ADD COLUMN     "cod_distrito" VARCHAR(2),
ADD COLUMN     "cod_municipio" VARCHAR(2),
ADD COLUMN     "correo" VARCHAR(100),
ADD COLUMN     "nombre_comercial" VARCHAR(150),
ADD COLUMN     "nrc" VARCHAR(8);

-- AlterTable
ALTER TABLE "motos" ADD COLUMN     "color" VARCHAR(40);

-- AlterTable
ALTER TABLE "sucursales" ADD COLUMN     "cod_departamento" VARCHAR(2),
ADD COLUMN     "cod_distrito" VARCHAR(2),
ADD COLUMN     "cod_municipio" VARCHAR(2),
ADD COLUMN     "codigo_mh" VARCHAR(4),
ADD COLUMN     "tipo_establecimiento" VARCHAR(2);

-- CreateTable
CREATE TABLE "config_fiscal" (
    "empresa_id" INTEGER NOT NULL,
    "nombre_comercial" VARCHAR(150),
    "cod_actividad" VARCHAR(6),
    "telefono" VARCHAR(30),
    "correo" VARCHAR(100),
    "monto_identificacion" DECIMAL(12,2) NOT NULL DEFAULT 25000,
    "precios_incluyen_iva" BOOLEAN,
    "momento_iva_interes" "MomentoIvaInteres",
    "tasas_incluyen_iva" BOOLEAN,
    "tratamiento_mora" "TratamientoMora",

    CONSTRAINT "config_fiscal_pkey" PRIMARY KEY ("empresa_id")
);

-- CreateTable
CREATE TABLE "catalogos_mh" (
    "catalogo" VARCHAR(3) NOT NULL,
    "grupo" VARCHAR(2) NOT NULL DEFAULT '',
    "codigo" VARCHAR(6) NOT NULL,
    "valor" VARCHAR(300) NOT NULL,

    CONSTRAINT "catalogos_mh_pkey" PRIMARY KEY ("catalogo","grupo","codigo")
);

-- CreateTable
CREATE TABLE "puntos_venta" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "codigo_mh" VARCHAR(4) NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "puntos_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dte_correlativos" (
    "sucursal_id" INTEGER NOT NULL,
    "ambiente" VARCHAR(2) NOT NULL,
    "anio" INTEGER NOT NULL,
    "ultimo" BIGINT NOT NULL,

    CONSTRAINT "dte_correlativos_pkey" PRIMARY KEY ("sucursal_id","ambiente","anio")
);

-- CreateTable
CREATE TABLE "articulo_unidades" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "articulo_id" INTEGER NOT NULL,
    "serie" VARCHAR(80) NOT NULL,
    "estado" "EstadoUnidad" NOT NULL DEFAULT 'DISPONIBLE',

    CONSTRAINT "articulo_unidades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ventas" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "punto_venta_id" INTEGER,
    "usuario_id" INTEGER NOT NULL,
    "cliente_id" INTEGER,
    "contrato_id" INTEGER,
    "clave_idempotencia" UUID NOT NULL,
    "estado" "EstadoVenta" NOT NULL DEFAULT 'VIGENTE',
    "condicion" INTEGER NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "pagos" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ventas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venta_lineas" (
    "id" SERIAL NOT NULL,
    "venta_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "moto_id" INTEGER,
    "articulo_id" INTEGER,
    "articulo_unidad_id" INTEGER,
    "descripcion" VARCHAR(1500) NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "venta_lineas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuota_intereses" (
    "id" SERIAL NOT NULL,
    "cuota_id" INTEGER NOT NULL,
    "pago_id" INTEGER,
    "concepto" "ConceptoInteres" NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "fecha_vencimiento" DATE NOT NULL,
    "fecha_cobro" DATE,

    CONSTRAINT "cuota_intereses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dte" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "punto_venta_id" INTEGER NOT NULL,
    "ambiente" VARCHAR(2) NOT NULL,
    "tipo_dte" VARCHAR(2) NOT NULL,
    "version" INTEGER NOT NULL,
    "codigo_generacion" UUID NOT NULL,
    "numero_control" VARCHAR(31),
    "anio" INTEGER NOT NULL,
    "estado" "EstadoDte" NOT NULL DEFAULT 'PENDIENTE',
    "observado" BOOLEAN NOT NULL DEFAULT false,
    "clave_idempotencia" UUID NOT NULL,
    "venta_id" INTEGER,
    "cuota_interes_id" INTEGER,
    "reemplaza_a_id" INTEGER,
    "es_vigente" BOOLEAN NOT NULL DEFAULT true,
    "cliente_id" INTEGER,
    "fecha_emision" DATE,
    "tipo_contingencia" INTEGER,
    "total_pagar" DECIMAL(14,2),
    "documento" TEXT,
    "documento_firmado" TEXT,
    "respuesta" JSON,
    "sello_recepcion" VARCHAR(40),
    "sellado_en" TIMESTAMPTZ(3),
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dte_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dte_relacionados" (
    "id" SERIAL NOT NULL,
    "dte_id" INTEGER NOT NULL,
    "relacionado_id" INTEGER,
    "tipo_documento" VARCHAR(2) NOT NULL,
    "tipo_generacion" INTEGER NOT NULL,
    "numero_documento" VARCHAR(36) NOT NULL,
    "fecha_emision" DATE NOT NULL,

    CONSTRAINT "dte_relacionados_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dte_eventos" (
    "id" SERIAL NOT NULL,
    "empresa_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "punto_venta_id" INTEGER NOT NULL,
    "ambiente" VARCHAR(2) NOT NULL,
    "tipo" "TipoEvento" NOT NULL,
    "version" INTEGER NOT NULL,
    "codigo_generacion" UUID NOT NULL,
    "clave_idempotencia" UUID NOT NULL,
    "estado" "EstadoDte" NOT NULL DEFAULT 'PENDIENTE',
    "motivo_codigo" INTEGER,
    "motivo" VARCHAR(500),
    "inicio" TIMESTAMPTZ(3),
    "fin" TIMESTAMPTZ(3),
    "responsable_nombre" VARCHAR(100),
    "responsable_tipo_doc" VARCHAR(2),
    "responsable_documento" VARCHAR(25),
    "solicita_nombre" VARCHAR(100),
    "solicita_tipo_doc" VARCHAR(2),
    "solicita_documento" VARCHAR(20),
    "documento" TEXT,
    "documento_firmado" TEXT,
    "respuesta" JSON,
    "sello_recepcion" VARCHAR(40),
    "sellado_en" TIMESTAMPTZ(3),
    "usuario_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dte_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dte_evento_documentos" (
    "evento_id" INTEGER NOT NULL,
    "dte_id" INTEGER NOT NULL,
    "reemplazo_id" INTEGER,

    CONSTRAINT "dte_evento_documentos_pkey" PRIMARY KEY ("evento_id","dte_id")
);

-- CreateTable
CREATE TABLE "dte_transmisiones" (
    "id" SERIAL NOT NULL,
    "dte_id" INTEGER,
    "evento_id" INTEGER,
    "accion" "AccionTransmision" NOT NULL,
    "estado_http" INTEGER,
    "respuesta" JSON,
    "error" VARCHAR(1000),
    "iniciada_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terminada_en" TIMESTAMPTZ(3),

    CONSTRAINT "dte_transmisiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dte_entregas" (
    "id" SERIAL NOT NULL,
    "dte_id" INTEGER NOT NULL,
    "medio" "MedioEntrega" NOT NULL,
    "destino" VARCHAR(150),
    "exitosa" BOOLEAN NOT NULL,
    "detalle" VARCHAR(500),
    "usuario_id" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dte_entregas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "puntos_venta_sucursal_id_codigo_mh_key" ON "puntos_venta"("sucursal_id", "codigo_mh");

-- CreateIndex
CREATE UNIQUE INDEX "puntos_venta_id_sucursal_id_key" ON "puntos_venta"("id", "sucursal_id");

-- CreateIndex
CREATE UNIQUE INDEX "articulo_unidades_articulo_id_serie_key" ON "articulo_unidades"("articulo_id", "serie");

-- CreateIndex
CREATE UNIQUE INDEX "ventas_contrato_id_key" ON "ventas"("contrato_id");

-- CreateIndex
CREATE UNIQUE INDEX "ventas_clave_idempotencia_key" ON "ventas"("clave_idempotencia");

-- CreateIndex
CREATE INDEX "ventas_sucursal_id_creado_en_idx" ON "ventas"("sucursal_id", "creado_en");

-- CreateIndex
CREATE UNIQUE INDEX "venta_lineas_venta_id_numero_key" ON "venta_lineas"("venta_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "dte_codigo_generacion_key" ON "dte"("codigo_generacion");

-- CreateIndex
CREATE UNIQUE INDEX "dte_clave_idempotencia_key" ON "dte"("clave_idempotencia");

-- CreateIndex
CREATE INDEX "dte_sucursal_id_creado_en_idx" ON "dte"("sucursal_id", "creado_en");

-- CreateIndex
CREATE INDEX "dte_estado_idx" ON "dte"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "dte_empresa_id_ambiente_anio_numero_control_key" ON "dte"("empresa_id", "ambiente", "anio", "numero_control");

-- CreateIndex
CREATE UNIQUE INDEX "dte_relacionados_dte_id_numero_documento_key" ON "dte_relacionados"("dte_id", "numero_documento");

-- CreateIndex
CREATE UNIQUE INDEX "dte_eventos_codigo_generacion_key" ON "dte_eventos"("codigo_generacion");

-- CreateIndex
CREATE UNIQUE INDEX "dte_eventos_clave_idempotencia_key" ON "dte_eventos"("clave_idempotencia");

-- CreateIndex
CREATE INDEX "dte_eventos_sucursal_id_creado_en_idx" ON "dte_eventos"("sucursal_id", "creado_en");

-- CreateIndex
CREATE INDEX "dte_evento_documentos_dte_id_idx" ON "dte_evento_documentos"("dte_id");

-- CreateIndex
CREATE INDEX "dte_transmisiones_dte_id_idx" ON "dte_transmisiones"("dte_id");

-- CreateIndex
CREATE INDEX "dte_transmisiones_evento_id_idx" ON "dte_transmisiones"("evento_id");

-- CreateIndex
CREATE INDEX "dte_entregas_dte_id_idx" ON "dte_entregas"("dte_id");

-- CreateIndex
CREATE UNIQUE INDEX "sucursales_empresa_id_codigo_mh_key" ON "sucursales"("empresa_id", "codigo_mh");

-- AddForeignKey
ALTER TABLE "config_fiscal" ADD CONSTRAINT "config_fiscal_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puntos_venta" ADD CONSTRAINT "puntos_venta_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puntos_venta" ADD CONSTRAINT "puntos_venta_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_correlativos" ADD CONSTRAINT "dte_correlativos_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articulo_unidades" ADD CONSTRAINT "articulo_unidades_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articulo_unidades" ADD CONSTRAINT "articulo_unidades_articulo_id_fkey" FOREIGN KEY ("articulo_id") REFERENCES "articulos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_punto_venta_id_sucursal_id_fkey" FOREIGN KEY ("punto_venta_id", "sucursal_id") REFERENCES "puntos_venta"("id", "sucursal_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "ventas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_moto_id_fkey" FOREIGN KEY ("moto_id") REFERENCES "motos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_articulo_id_fkey" FOREIGN KEY ("articulo_id") REFERENCES "articulos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_articulo_unidad_id_fkey" FOREIGN KEY ("articulo_unidad_id") REFERENCES "articulo_unidades"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuota_intereses" ADD CONSTRAINT "cuota_intereses_cuota_id_fkey" FOREIGN KEY ("cuota_id") REFERENCES "cuotas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuota_intereses" ADD CONSTRAINT "cuota_intereses_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_punto_venta_id_sucursal_id_fkey" FOREIGN KEY ("punto_venta_id", "sucursal_id") REFERENCES "puntos_venta"("id", "sucursal_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "ventas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_cuota_interes_id_fkey" FOREIGN KEY ("cuota_interes_id") REFERENCES "cuota_intereses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_reemplaza_a_id_fkey" FOREIGN KEY ("reemplaza_a_id") REFERENCES "dte"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte" ADD CONSTRAINT "dte_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_relacionados" ADD CONSTRAINT "dte_relacionados_dte_id_fkey" FOREIGN KEY ("dte_id") REFERENCES "dte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_relacionados" ADD CONSTRAINT "dte_relacionados_relacionado_id_fkey" FOREIGN KEY ("relacionado_id") REFERENCES "dte"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_eventos" ADD CONSTRAINT "dte_eventos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_eventos" ADD CONSTRAINT "dte_eventos_sucursal_id_empresa_id_fkey" FOREIGN KEY ("sucursal_id", "empresa_id") REFERENCES "sucursales"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_eventos" ADD CONSTRAINT "dte_eventos_punto_venta_id_sucursal_id_fkey" FOREIGN KEY ("punto_venta_id", "sucursal_id") REFERENCES "puntos_venta"("id", "sucursal_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_eventos" ADD CONSTRAINT "dte_eventos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_evento_documentos" ADD CONSTRAINT "dte_evento_documentos_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "dte_eventos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_evento_documentos" ADD CONSTRAINT "dte_evento_documentos_dte_id_fkey" FOREIGN KEY ("dte_id") REFERENCES "dte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_evento_documentos" ADD CONSTRAINT "dte_evento_documentos_reemplazo_id_fkey" FOREIGN KEY ("reemplazo_id") REFERENCES "dte"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_transmisiones" ADD CONSTRAINT "dte_transmisiones_dte_id_fkey" FOREIGN KEY ("dte_id") REFERENCES "dte"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_transmisiones" ADD CONSTRAINT "dte_transmisiones_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "dte_eventos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_entregas" ADD CONSTRAINT "dte_entregas_dte_id_fkey" FOREIGN KEY ("dte_id") REFERENCES "dte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dte_entregas" ADD CONSTRAINT "dte_entregas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Códigos con la forma que pide Hacienda.
ALTER TABLE "sucursales" ADD CONSTRAINT "sucursales_codigo_mh_check"
  CHECK ("codigo_mh" IS NULL OR "codigo_mh" ~ '^[MSBP][0-9]{3}$');
ALTER TABLE "puntos_venta" ADD CONSTRAINT "puntos_venta_codigo_mh_check"
  CHECK ("codigo_mh" ~ '^P[0-9]{3}$');
ALTER TABLE "config_fiscal" ADD CONSTRAINT "config_fiscal_monto_check"
  CHECK ("monto_identificacion" >= 0);
ALTER TABLE "dte_correlativos" ADD CONSTRAINT "dte_correlativos_check" CHECK (
  "ambiente" IN ('00', '01') AND "anio" BETWEEN 2026 AND 2200
  AND "ultimo" BETWEEN 1 AND 999999999999999
);

ALTER TABLE "ventas" ADD CONSTRAINT "ventas_check" CHECK (
  "condicion" IN (1, 2, 3) AND "total" >= 0
  -- Lo que lleva crédito tiene contrato, y al revés.
  AND ("condicion" = 1) = ("contrato_id" IS NULL)
);
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_check" CHECK (
  num_nonnulls("moto_id", "articulo_id") = 1
  AND ("articulo_unidad_id" IS NULL OR "articulo_id" IS NOT NULL)
  AND "cantidad" > 0
  -- Lo que tiene chasis o serie va de uno en uno.
  AND (("moto_id" IS NULL AND "articulo_unidad_id" IS NULL) OR "cantidad" = 1)
  AND "precio_unitario" >= 0 AND "descuento" >= 0 AND "total" >= 0
  AND "total" = "cantidad" * "precio_unitario" - "descuento"
);
ALTER TABLE "cuota_intereses" ADD CONSTRAINT "cuota_intereses_check"
  CHECK ("monto" > 0);
-- Un interés por cuota, pago y concepto; y uno solo mientras no se ha cobrado.
CREATE UNIQUE INDEX "cuota_intereses_cobrado_key"
  ON "cuota_intereses"("cuota_id", "pago_id", "concepto") WHERE "pago_id" IS NOT NULL;
CREATE UNIQUE INDEX "cuota_intereses_pendiente_key"
  ON "cuota_intereses"("cuota_id", "concepto") WHERE "pago_id" IS NULL;

ALTER TABLE "dte" ADD CONSTRAINT "dte_check" CHECK (
  "ambiente" IN ('00', '01')
  AND "tipo_dte" IN ('01', '03', '04', '05', '06')
  AND ("numero_control" IS NULL OR "numero_control" ~
    ('^DTE-' || "tipo_dte" || '-[MSBP][0-9]{3}P[0-9]{3}-[0-9]{15}$'))
  AND ("tipo_contingencia" IS NULL OR "tipo_contingencia" BETWEEN 1 AND 5)
  AND num_nonnulls("venta_id", "cuota_interes_id") <= 1
  AND "reemplaza_a_id" IS DISTINCT FROM "id"
  -- Solo un reemplazo o un invalidado puede no ser el vigente.
  AND ("es_vigente" OR "reemplaza_a_id" IS NOT NULL OR "estado" = 'INVALIDADO')
  AND ("sello_recepcion" IS NOT NULL) = ("estado" IN ('SELLADO', 'INVALIDADO'))
  AND ("sello_recepcion" IS NULL OR (
    "sello_recepcion" ~ '^[A-Z0-9]{40}$'
    AND num_nulls("numero_control", "fecha_emision", "total_pagar", "documento",
      "documento_firmado", "respuesta", "sellado_en") = 0
  ))
);
ALTER TABLE "dte_eventos" ADD CONSTRAINT "dte_eventos_check" CHECK (
  "ambiente" IN ('00', '01')
  AND ("tipo" = 'CONTINGENCIA' OR num_nonnulls("inicio", "fin") = 0)
  AND ("fin" IS NULL OR "fin" >= "inicio")
  AND ("sello_recepcion" IS NOT NULL) = ("estado" IN ('SELLADO', 'INVALIDADO'))
  AND ("sello_recepcion" IS NULL OR (
    "sello_recepcion" ~ '^[A-Z0-9]{40}$'
    AND num_nulls("documento", "documento_firmado", "respuesta", "sellado_en") = 0
  ))
);
ALTER TABLE "dte_transmisiones" ADD CONSTRAINT "dte_transmisiones_check"
  CHECK (num_nonnulls("dte_id", "evento_id") = 1);

-- Una venta o un interés solo tiene un documento vigente (Factura o CCF).
CREATE UNIQUE INDEX "dte_venta_vigente_key" ON "dte"("venta_id")
  WHERE "es_vigente" AND "tipo_dte" IN ('01', '03');
CREATE UNIQUE INDEX "dte_interes_vigente_key" ON "dte"("cuota_interes_id")
  WHERE "es_vigente" AND "tipo_dte" IN ('01', '03');
-- Un documento con error se sustituye una sola vez.
CREATE UNIQUE INDEX "dte_reemplazo_key" ON "dte"("reemplaza_a_id")
  WHERE "estado" <> 'INVALIDADO';

-- Lo sellado no se edita: solo puede pasar a INVALIDADO. Lo firmado no se borra.
CREATE FUNCTION "dte_proteger"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'No se puede vaciar %', TG_TABLE_NAME;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD."documento_firmado" IS NOT NULL THEN
      RAISE EXCEPTION 'Un documento firmado no se borra';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."sello_recepcion" IS NOT NULL THEN
    IF to_jsonb(NEW) - 'estado' - 'es_vigente' IS DISTINCT FROM
       to_jsonb(OLD) - 'estado' - 'es_vigente' THEN
      RAISE EXCEPTION 'Un documento sellado no se edita';
    END IF;
    -- to_jsonb ordena las claves de las columnas JSON: se compara también el texto.
    IF NEW."respuesta"::text IS DISTINCT FROM OLD."respuesta"::text THEN
      RAISE EXCEPTION 'Un documento sellado no se edita';
    END IF;
    IF NEW."estado" <> OLD."estado" AND NOT (OLD."estado" = 'SELLADO' AND NEW."estado" = 'INVALIDADO') THEN
      RAISE EXCEPTION 'Un documento sellado solo se puede invalidar';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "dte_proteger" BEFORE UPDATE OR DELETE ON "dte"
  FOR EACH ROW EXECUTE FUNCTION "dte_proteger"();
CREATE TRIGGER "dte_no_vaciar" BEFORE TRUNCATE ON "dte"
  FOR EACH STATEMENT EXECUTE FUNCTION "dte_proteger"();
CREATE TRIGGER "dte_eventos_proteger" BEFORE UPDATE OR DELETE ON "dte_eventos"
  FOR EACH ROW EXECUTE FUNCTION "dte_proteger"();
CREATE TRIGGER "dte_eventos_no_vaciar" BEFORE TRUNCATE ON "dte_eventos"
  FOR EACH STATEMENT EXECUTE FUNCTION "dte_proteger"();

-- El historial de llamadas a Hacienda se completa una vez y no se borra.
CREATE FUNCTION "dte_transmisiones_proteger"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."terminada_en" IS NULL THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'El historial de transmisiones no se modifica';
END $$;
CREATE TRIGGER "dte_transmisiones_proteger" BEFORE UPDATE OR DELETE ON "dte_transmisiones"
  FOR EACH ROW EXECUTE FUNCTION "dte_transmisiones_proteger"();
CREATE TRIGGER "dte_transmisiones_no_vaciar" BEFORE TRUNCATE ON "dte_transmisiones"
  FOR EACH STATEMENT EXECUTE FUNCTION "dte_transmisiones_proteger"();
