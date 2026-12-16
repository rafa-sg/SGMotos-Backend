-- CreateEnum
CREATE TYPE "PeriodoTasa" AS ENUM ('MENSUAL', 'ANUAL');

-- CreateEnum
CREATE TYPE "EstadoMoto" AS ENUM ('DISPONIBLE', 'VENDIDA');

-- CreateEnum
CREATE TYPE "EstadoContrato" AS ENUM ('BORRADOR', 'FIRMADO', 'FINALIZADO', 'ANULADO');

-- CreateTable
CREATE TABLE "sucursales" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "direccion" VARCHAR(250),
    "telefono" VARCHAR(20),
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "sucursales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "todas_las_sucursales" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permisos" (
    "codigo" VARCHAR(60) NOT NULL,

    CONSTRAINT "permisos_pkey" PRIMARY KEY ("codigo")
);

-- CreateTable
CREATE TABLE "roles_permisos" (
    "rol_id" INTEGER NOT NULL,
    "permiso_codigo" VARCHAR(60) NOT NULL,

    CONSTRAINT "roles_permisos_pkey" PRIMARY KEY ("rol_id","permiso_codigo")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "usuario" VARCHAR(50) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "clave_hash" VARCHAR(255) NOT NULL,
    "rol_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesiones" (
    "token_hash" CHAR(64) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "expira_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sesiones_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" SERIAL NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "nombre" VARCHAR(250) NOT NULL,
    "dui" VARCHAR(10),
    "nit" VARCHAR(17),
    "celular" VARCHAR(20),
    "telefono_fijo" VARCHAR(20),
    "telefono_trabajo" VARCHAR(20),
    "direccion_casa" VARCHAR(250),
    "direccion_trabajo" VARCHAR(250),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motos" (
    "id" SERIAL NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "chasis" VARCHAR(50) NOT NULL,
    "motor" VARCHAR(50) NOT NULL,
    "marca" VARCHAR(50) NOT NULL,
    "modelo" VARCHAR(80) NOT NULL,
    "anio" INTEGER NOT NULL,
    "precio" DECIMAL(12,2) NOT NULL,
    "estado" "EstadoMoto" NOT NULL DEFAULT 'DISPONIBLE',

    CONSTRAINT "motos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planes" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "plazo_minimo" INTEGER NOT NULL,
    "plazo_maximo" INTEGER NOT NULL,
    "tasa" DECIMAL(8,4) NOT NULL,
    "periodo_tasa" "PeriodoTasa" NOT NULL,
    "prima_minima_porcentaje" DECIMAL(5,2) NOT NULL,
    "mora_por_cuota" DECIMAL(12,2) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "planes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cotizaciones" (
    "id" SERIAL NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "moto_id" INTEGER NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "precio" DECIMAL(12,2) NOT NULL,
    "prima" DECIMAL(12,2) NOT NULL,
    "monto_financiado" DECIMAL(12,2) NOT NULL,
    "plazo_meses" INTEGER NOT NULL,
    "tasa" DECIMAL(8,4) NOT NULL,
    "periodo_tasa" "PeriodoTasa" NOT NULL,
    "prima_minima_porcentaje" DECIMAL(5,2) NOT NULL,
    "mora_por_cuota" DECIMAL(12,2) NOT NULL,
    "cuota" DECIMAL(12,2) NOT NULL,
    "total_intereses" DECIMAL(12,2) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cotizaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contratos" (
    "id" SERIAL NOT NULL,
    "numero" SERIAL NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "moto_id" INTEGER NOT NULL,
    "cotizacion_id" INTEGER NOT NULL,
    "estado" "EstadoContrato" NOT NULL,
    "precio" DECIMAL(12,2) NOT NULL,
    "prima" DECIMAL(12,2) NOT NULL,
    "monto_financiado" DECIMAL(12,2) NOT NULL,
    "plazo_meses" INTEGER NOT NULL,
    "tasa" DECIMAL(8,4) NOT NULL,
    "periodo_tasa" "PeriodoTasa" NOT NULL,
    "prima_minima_porcentaje" DECIMAL(5,2) NOT NULL,
    "mora_por_cuota" DECIMAL(12,2) NOT NULL,
    "cuota" DECIMAL(12,2) NOT NULL,
    "fecha_firma" DATE NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contratos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuotas" (
    "id" SERIAL NOT NULL,
    "contrato_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha_vencimiento" DATE NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "capital" DECIMAL(12,2) NOT NULL,
    "interes" DECIMAL(12,2) NOT NULL,
    "capital_pagado" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "interes_pagado" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "mora_pagada" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "cuotas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos" (
    "id" SERIAL NOT NULL,
    "contrato_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "clave_idempotencia" UUID NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "capital" DECIMAL(12,2) NOT NULL,
    "interes" DECIMAL(12,2) NOT NULL,
    "mora" DECIMAL(12,2) NOT NULL,
    "recibido" DECIMAL(12,2) NOT NULL,
    "cambio" DECIMAL(12,2) NOT NULL,
    "capital_restante" DECIMAL(12,2) NOT NULL,
    "comentario" VARCHAR(500),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos_cuotas" (
    "pago_id" INTEGER NOT NULL,
    "cuota_id" INTEGER NOT NULL,
    "capital" DECIMAL(12,2) NOT NULL,
    "interes" DECIMAL(12,2) NOT NULL,
    "mora" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "pagos_cuotas_pkey" PRIMARY KEY ("pago_id","cuota_id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "sucursal_id" INTEGER,
    "accion" VARCHAR(60) NOT NULL,
    "entidad" VARCHAR(40) NOT NULL,
    "entidad_id" INTEGER NOT NULL,
    "detalle" JSONB,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sucursales_nombre_key" ON "sucursales"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "roles_nombre_key" ON "roles"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_usuario_key" ON "usuarios"("usuario");

-- CreateIndex
CREATE INDEX "sesiones_usuario_id_idx" ON "sesiones"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_dui_key" ON "clientes"("dui");

-- CreateIndex
CREATE INDEX "clientes_sucursal_id_nombre_idx" ON "clientes"("sucursal_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "motos_chasis_key" ON "motos"("chasis");

-- CreateIndex
CREATE UNIQUE INDEX "motos_motor_key" ON "motos"("motor");

-- CreateIndex
CREATE INDEX "motos_sucursal_id_estado_idx" ON "motos"("sucursal_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "planes_nombre_key" ON "planes"("nombre");

-- CreateIndex
CREATE INDEX "cotizaciones_sucursal_id_creado_en_idx" ON "cotizaciones"("sucursal_id", "creado_en");

-- CreateIndex
CREATE UNIQUE INDEX "contratos_numero_key" ON "contratos"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "contratos_cotizacion_id_key" ON "contratos"("cotizacion_id");

-- CreateIndex
CREATE INDEX "contratos_sucursal_id_estado_idx" ON "contratos"("sucursal_id", "estado");

-- CreateIndex
CREATE INDEX "contratos_cliente_id_idx" ON "contratos"("cliente_id");

-- CreateIndex
CREATE INDEX "cuotas_fecha_vencimiento_idx" ON "cuotas"("fecha_vencimiento");

-- CreateIndex
CREATE UNIQUE INDEX "cuotas_contrato_id_numero_key" ON "cuotas"("contrato_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "pagos_clave_idempotencia_key" ON "pagos"("clave_idempotencia");

-- CreateIndex
CREATE INDEX "pagos_contrato_id_idx" ON "pagos"("contrato_id");

-- CreateIndex
CREATE INDEX "pagos_sucursal_id_creado_en_idx" ON "pagos"("sucursal_id", "creado_en");

-- CreateIndex
CREATE INDEX "pagos_cuotas_cuota_id_idx" ON "pagos_cuotas"("cuota_id");

-- CreateIndex
CREATE INDEX "auditoria_entidad_entidad_id_idx" ON "auditoria"("entidad", "entidad_id");

-- AddForeignKey
ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_permiso_codigo_fkey" FOREIGN KEY ("permiso_codigo") REFERENCES "permisos"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motos" ADD CONSTRAINT "motos_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_moto_id_fkey" FOREIGN KEY ("moto_id") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "planes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_moto_id_fkey" FOREIGN KEY ("moto_id") REFERENCES "motos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_cotizacion_id_fkey" FOREIGN KEY ("cotizacion_id") REFERENCES "cotizaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cuotas" ADD CONSTRAINT "cuotas_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_contrato_id_fkey" FOREIGN KEY ("contrato_id") REFERENCES "contratos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_cuotas" ADD CONSTRAINT "pagos_cuotas_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_cuotas" ADD CONSTRAINT "pagos_cuotas_cuota_id_fkey" FOREIGN KEY ("cuota_id") REFERENCES "cuotas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_sucursal_id_fkey" FOREIGN KEY ("sucursal_id") REFERENCES "sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reglas que Prisma no puede expresar en el esquema.

-- Una moto no puede tener dos contratos activos.
CREATE UNIQUE INDEX "contratos_moto_activa_key" ON "contratos"("moto_id") WHERE "estado" = 'FIRMADO';

ALTER TABLE "motos" ADD CONSTRAINT "motos_precio_check" CHECK ("precio" > 0);

ALTER TABLE "planes" ADD CONSTRAINT "planes_valores_check" CHECK (
  "plazo_minimo" >= 1
  AND "plazo_maximo" >= "plazo_minimo"
  AND "tasa" >= 0
  AND "prima_minima_porcentaje" >= 0
  AND "prima_minima_porcentaje" < 100
  AND "mora_por_cuota" >= 0
);

ALTER TABLE "cuotas" ADD CONSTRAINT "cuotas_saldos_check" CHECK (
  "monto" = "capital" + "interes"
  AND "capital_pagado" BETWEEN 0 AND "capital"
  AND "interes_pagado" BETWEEN 0 AND "interes"
  AND "mora_pagada" >= 0
);

ALTER TABLE "pagos" ADD CONSTRAINT "pagos_montos_check" CHECK (
  "monto" > 0
  AND "monto" = "capital" + "interes" + "mora"
  AND "cambio" = "recibido" - "monto"
  AND "cambio" >= 0
);
