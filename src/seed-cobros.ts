// Clientes y ventas inventados, con fechas en los últimos meses, para probar
// cobros, reportes y recordatorios. Usa los mismos servicios que la API y
// después mueve las fechas al pasado. Se puede ejecutar varias veces.
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { hoy, sumarDias, sumarMeses } from './common/fechas.js';
import { PERMISOS } from './common/permisos.js';
import type { UsuarioSesion } from './common/sesion.js';
import { ContratosService } from './modules/contratos/contratos.service.js';
import { CotizacionesService } from './modules/cotizaciones/cotizaciones.service.js';
import { PagosService } from './modules/pagos/pagos.service.js';
import { PrismaService } from './prisma/prisma.service.js';

const NOMBRES = [
  'José Antonio',
  'María Elena',
  'Juan Carlos',
  'Ana Gabriela',
  'Carlos Ernesto',
  'Rosa María',
  'Luis Alberto',
  'Karla Patricia',
  'Miguel Ángel',
  'Sandra Beatriz',
  'Jorge Alexander',
  'Claudia Yamileth',
  'Francisco Javier',
  'Gloria Esperanza',
  'Óscar Mauricio',
  'Wendy Carolina',
  'Mario Roberto',
  'Silvia Marisol',
  'Kevin Alexis',
  'Andrea Lissette',
  'Pedro Pablo',
  'Marta Alicia',
  'Rafael Antonio',
  'Ingrid Vanessa',
  'Edwin Josué',
  'Delmy Yesenia',
  'Wilfredo Ernesto',
  'Fátima Abigail',
  'Nelson Orlando',
  'Reina Isabel',
];
const APELLIDOS = [
  'Hernández',
  'López',
  'Martínez',
  'García',
  'Rodríguez',
  'Pérez',
  'Flores',
  'Ramírez',
  'Cruz',
  'Rivera',
  'Alvarado',
  'Romero',
  'Aguilar',
  'Mejía',
  'Guardado',
  'Portillo',
  'Menjívar',
  'Orellana',
  'Landaverde',
  'Chávez',
];
/** Zonas de cada sucursal del seed, en su orden. */
const ZONAS = [
  ['Barrio San Pedro', 'Colonia Las Brisas', 'Cantón San Jerónimo'].map(
    (z) => `${z}, Metapán, Santa Ana`,
  ),
  ['Barrio El Calvario', 'Colonia San José', 'Cantón Potenciana'].map(
    (z) => `${z}, Nueva Concepción, Chalatenango`,
  ),
  ['Barrio El Centro', 'Colonia El Mirador', 'Cantón Santa Rosa'].map(
    (z) => `${z}, Agua Caliente, Chalatenango`,
  ),
];

/** DUI con su dígito verificador: pesos 9 a 2 y módulo 10. */
export function duiValido(base: number): string {
  const digitos = String(base).padStart(8, '0');
  const suma = [...digitos].reduce((s, d, i) => s + Number(d) * (9 - i), 0);
  return `${digitos}-${(10 - (suma % 10)) % 10}`;
}

interface Venta {
  /** Días desde la firma; la primera cuota vence un mes después */
  dias: number;
  plazo: number;
  /** Cuotas ya vencidas que quedan sin pagar */
  deja?: number;
  /** Abono parcial a la siguiente cuota, hace 5 días */
  abono?: string;
}

/** La mayoría al día; dos en mora, uno parcial, uno finalizado y uno por vencer. */
const VENTAS: Venta[] = [
  { dias: 175, plazo: 12 },
  { dias: 160, plazo: 18, deja: 2 }, // en mora
  { dias: 150, plazo: 4 }, // finalizado
  { dias: 140, plazo: 24 },
  { dias: 128, plazo: 12 },
  { dias: 120, plazo: 18 },
  { dias: 110, plazo: 12, deja: 1 }, // en mora
  { dias: 100, plazo: 24 },
  { dias: 95, plazo: 10, abono: '35.00' }, // pago parcial
  { dias: 88, plazo: 12 },
  { dias: 80, plazo: 18 },
  { dias: 72, plazo: 12 },
  { dias: 65, plazo: 24 },
  { dias: 58, plazo: 12, deja: 1 }, // en mora
  { dias: 50, plazo: 18 },
  { dias: 44, plazo: 12 },
  { dias: 36, plazo: 24 },
  { dias: 26, plazo: 6 }, // la primera vence esta semana
  { dias: 18, plazo: 12 },
  { dias: 9, plazo: 18 },
];

export async function sembrarVentas(
  empresaId: number,
  sucursales: number[],
): Promise<{ clientes: number; contratos: number }> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const prisma = app.get(PrismaService);
    const cotizaciones = app.get(CotizacionesService);
    const contratos = app.get(ContratosService);
    const pagos = app.get(PagosService);

    // Clientes: celulares de prueba 7000-01xx, no números reales.
    const clientes: { id: number; sucursalId: number }[] = [];
    let nuevosClientes = 0;
    for (const [i, nombre] of NOMBRES.entries()) {
      const dui = duiValido(31_000_000 + i * 7_919);
      const sucursalId = sucursales[i % sucursales.length];
      let cliente = await prisma.cliente.findUnique({ where: { dui } });
      if (!cliente) {
        const zonas = ZONAS[i % ZONAS.length];
        cliente = await prisma.cliente.create({
          data: {
            empresaId,
            sucursalId,
            nombre: `${nombre} ${APELLIDOS[i % APELLIDOS.length]} ${APELLIDOS[(i * 7 + 3) % APELLIDOS.length]}`,
            dui,
            celular: `7000-01${String(i + 1).padStart(2, '0')}`,
            direccionCasa: zonas[Math.floor(i / 3) % zonas.length],
          },
        });
        nuevosClientes += 1;
      }
      clientes.push({ id: cliente.id, sucursalId: cliente.sucursalId });
    }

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
    const fecha = hoy();
    let nuevosContratos = 0;

    for (const [i, venta] of VENTAS.entries()) {
      const cliente = clientes[i];
      const yaEsta = await prisma.contrato.findFirst({
        where: { empresaId, clienteId: cliente.id },
      });
      if (yaEsta) continue;
      const motos = await prisma.moto.findMany({
        where: {
          empresaId,
          sucursalId: cliente.sucursalId,
          estado: 'DISPONIBLE',
          modelo: { clave: { not: null } },
        },
        orderBy: { id: 'asc' },
      });
      if (motos.length === 0) continue;
      const moto = motos[(i * 7) % motos.length];

      const cotizacion = await cotizaciones.crear(usuario, {
        motoId: moto.id,
        prima: moto.precio.times(i % 3 === 0 ? 0.3 : 0.2).toFixed(2),
        plazoMeses: venta.plazo,
        clienteId: cliente.id,
      });
      const contratoId = await contratos.firmar(usuario, cotizacion.id);
      const cuotas = await prisma.cuota.findMany({
        where: { contratoId },
        orderBy: { numero: 'asc' },
      });

      const firma = sumarDias(fecha, -venta.dias);
      const vence = (numero: number) => sumarMeses(firma, numero);
      const vencidas = cuotas.filter((c) => vence(c.numero) < fecha).length;
      const pagar = Math.max(0, vencidas - (venta.deja ?? 0));

      // Se cobran hoy, antes de vencer, y luego se mueven al pasado.
      const pagados: number[] = [];
      for (const cuota of cuotas.slice(0, pagar)) {
        const pago = await pagos.registrar(usuario, contratoId, {
          claveIdempotencia: randomUUID(),
          monto: cuota.monto.toFixed(2),
          recibido: cuota.monto.toFixed(2),
        });
        pagados.push(pago.id);
      }
      const abono = venta.abono
        ? await pagos.registrar(usuario, contratoId, {
            claveIdempotencia: randomUUID(),
            monto: venta.abono,
            recibido: venta.abono,
          })
        : null;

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
        ...(abono
          ? [
              prisma.pago.update({
                where: { id: abono.id },
                data: { creadoEn: aLas3(sumarDias(fecha, -5)) },
              }),
            ]
          : []),
      ]);
      nuevosContratos += 1;
    }
    return { clientes: nuevosClientes, contratos: nuevosContratos };
  } finally {
    await app.close();
  }
}
