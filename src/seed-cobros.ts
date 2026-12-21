// Contratos inventados con fechas en el pasado, para probar cobros y
// recordatorios. Usa los mismos servicios que la API y después mueve las fechas.
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { PERMISOS } from './common/permisos.js';
import { hoy, sumarDias, sumarMeses } from './common/fechas.js';
import type { UsuarioSesion } from './common/sesion.js';
import { ContratosService } from './modules/contratos/contratos.service.js';
import { CotizacionesService } from './modules/cotizaciones/cotizaciones.service.js';
import { PagosService } from './modules/pagos/pagos.service.js';
import { PrismaService } from './prisma/prisma.service.js';

interface Caso {
  cliente: string;
  /** Días desde la firma; la primera cuota vence un mes después */
  firmadoHaceDias: number;
  plazoMeses: number;
  /** Cuotas completas que pagó, cada una dos días antes de vencer */
  cuotasPagadas: number;
  /** Abono parcial a la siguiente cuota, hace 5 días */
  abono?: string;
}

const CASOS: Caso[] = [
  // Al día: pagó 3 y la cuarta vence en unos 20 días.
  { cliente: 'Al Día', firmadoHaceDias: 100, plazoMeses: 12, cuotasPagadas: 3 },
  // Debe 2 cuotas, una ya con mora.
  {
    cliente: 'En Mora',
    firmadoHaceDias: 130,
    plazoMeses: 12,
    cuotasPagadas: 2,
  },
  // La primera cuota vence en 4 días.
  {
    cliente: 'Por Vencer',
    firmadoHaceDias: 26,
    plazoMeses: 6,
    cuotasPagadas: 0,
  },
  // Pagó todo: queda FINALIZADO.
  {
    cliente: 'Finalizado',
    firmadoHaceDias: 150,
    plazoMeses: 4,
    cuotasPagadas: 4,
  },
  // Pagó una y abonó parte de la segunda, que ya venció.
  {
    cliente: 'Pago Parcial',
    firmadoHaceDias: 70,
    plazoMeses: 10,
    cuotasPagadas: 1,
    abono: '40.00',
  },
  // Recién firmado, sin pagos.
  { cliente: 'Nuevo', firmadoHaceDias: 12, plazoMeses: 8, cuotasPagadas: 0 },
];

export async function sembrarCobros(empresaId: number): Promise<number> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const prisma = app.get(PrismaService);
    const cotizaciones = app.get(CotizacionesService);
    const contratos = app.get(ContratosService);
    const pagos = app.get(PagosService);

    const admin = await prisma.usuario.findUniqueOrThrow({
      where: { usuario: 'admin' },
    });
    const usuario: UsuarioSesion = {
      id: admin.id,
      usuario: admin.usuario,
      nombre: admin.nombre,
      rol: 'Administrador',
      empresaId,
      sucursalId: null,
      todasLasSucursales: true,
      permisos: [...PERMISOS],
    };
    const sucursales = await prisma.sucursal.findMany({
      where: { empresaId },
      orderBy: { id: 'asc' },
    });
    const fecha = hoy();
    let creados = 0;

    for (const [i, caso] of CASOS.entries()) {
      const dui = `1000000${i + 1}-0`;
      const yaEsta = await prisma.contrato.findFirst({
        where: { empresaId, cliente: { dui } },
      });
      if (yaEsta) continue;

      const sucursalId = sucursales[i % sucursales.length].id;
      const moto = await prisma.moto.findFirst({
        where: { empresaId, sucursalId, estado: 'DISPONIBLE' },
        orderBy: { id: 'asc' },
      });
      if (!moto) continue;

      const prima = moto.precio.times(0.2).toFixed(2);
      const existente = await prisma.cliente.findFirst({ where: { dui } });
      const cotizacion = await cotizaciones.crear(usuario, {
        motoId: moto.id,
        prima,
        plazoMeses: caso.plazoMeses,
        ...(existente
          ? { clienteId: existente.id }
          : {
              cliente: {
                nombre: `Cliente ${caso.cliente} (prueba)`,
                dui,
                celular: `7000-10${String(i + 1).padStart(2, '0')}`,
                direccionCasa: 'Dirección inventada',
              },
            }),
      });
      const contratoId = await contratos.firmar(usuario, cotizacion.id);
      const cuotas = await prisma.cuota.findMany({
        where: { contratoId },
        orderBy: { numero: 'asc' },
      });

      // Se cobran hoy, antes de vencer, y luego se mueven al pasado.
      const pagados: number[] = [];
      for (const cuota of cuotas.slice(0, caso.cuotasPagadas)) {
        const pago = await pagos.registrar(usuario, contratoId, {
          claveIdempotencia: randomUUID(),
          monto: cuota.monto.toFixed(2),
          recibido: cuota.monto.toFixed(2),
        });
        pagados.push(pago.id);
      }
      let abonoId: number | null = null;
      if (caso.abono) {
        const pago = await pagos.registrar(usuario, contratoId, {
          claveIdempotencia: randomUUID(),
          monto: caso.abono,
          recibido: caso.abono,
        });
        abonoId = pago.id;
      }

      const firma = sumarDias(fecha, -caso.firmadoHaceDias);
      const vence = (numero: number) => sumarMeses(firma, numero);
      // Las 15:00 de El Salvador de un día.
      const aLas3 = (dia: Date) => new Date(dia.getTime() + 21 * 3_600_000);
      await prisma.$transaction([
        prisma.contrato.update({
          where: { id: contratoId },
          data: { fechaFirma: firma },
        }),
        prisma.cotizacion.update({
          where: { id: cotizacion.id },
          data: { creadoEn: aLas3(firma) },
        }),
        ...cuotas.map((cuota) =>
          prisma.cuota.update({
            where: { id: cuota.id },
            data: { fechaVencimiento: vence(cuota.numero) },
          }),
        ),
        ...pagados.map((id, k) =>
          prisma.pago.update({
            where: { id },
            data: { creadoEn: aLas3(sumarDias(vence(k + 1), -2)) },
          }),
        ),
        ...(abonoId
          ? [
              prisma.pago.update({
                where: { id: abonoId },
                data: { creadoEn: aLas3(sumarDias(fecha, -5)) },
              }),
            ]
          : []),
      ]);
      creados += 1;
    }
    return creados;
  } finally {
    await app.close();
  }
}
