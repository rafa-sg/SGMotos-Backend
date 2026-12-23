import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { CATALOGOS } from '../src/modules/dte/catalogos/catalogos.js';
import { siguienteNumeroControl } from '../src/modules/dte/numero-control.js';
import type { TipoDte } from '../src/modules/dte/tipos-dte.js';
import { Prisma, PrismaClient } from '../src/generated/prisma/client.js';

const corrida = randomUUID().slice(0, 8);
const ANIO = 2026;
const SELLO = 'A'.repeat(40);
let prisma: PrismaClient;
let empresaId: number, usuarioId: number;
let sucursales: number[], cajas: number[];

beforeAll(async () => {
  prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: 10,
    }),
  });
  empresaId = (
    await prisma.empresa.create({ data: { nombre: `DTE ${corrida}` } })
  ).id;
  const rol = await prisma.rol.create({ data: { nombre: `DTE ${corrida}` } });
  usuarioId = (
    await prisma.usuario.create({
      data: {
        empresaId,
        rolId: rol.id,
        usuario: `dte-${corrida}`,
        nombre: 'Prueba',
        claveHash: 'x',
      },
    })
  ).id;
  sucursales = [];
  cajas = [];
  for (const n of [1, 2]) {
    const s = await prisma.sucursal.create({
      data: { empresaId, nombre: `S${n} ${corrida}`, codigoMh: `S00${n}` },
    });
    sucursales.push(s.id);
    for (const p of [1, 2]) {
      const caja = await prisma.puntoVenta.create({
        data: {
          empresaId,
          sucursalId: s.id,
          codigoMh: `P00${p}`,
          nombre: `Caja ${p}`,
        },
      });
      cajas.push(caja.id);
    }
  }
});
afterAll(() => prisma.$disconnect());

const numero = (
  tx: Prisma.TransactionClient,
  sucursal = 0,
  caja = 1,
  tipoDte: TipoDte = '01',
  anio = ANIO,
) =>
  siguienteNumeroControl(tx, {
    tipoDte,
    ambiente: '00',
    anio,
    sucursalId: sucursales[sucursal],
    codigoSucursal: `S00${sucursal + 1}`,
    codigoPuntoVenta: `P00${caja}`,
  });

const nuevaVenta = async () =>
  (
    await prisma.venta.create({
      data: {
        empresaId,
        sucursalId: sucursales[0],
        usuarioId,
        claveIdempotencia: randomUUID(),
        condicion: 1,
        total: '1130',
        pagos: [],
      },
    })
  ).id;

const datosDte = (
  extra: Partial<Prisma.DteUncheckedCreateInput> = {},
): Prisma.DteUncheckedCreateInput => ({
  empresaId,
  sucursalId: sucursales[0],
  puntoVentaId: cajas[0],
  ambiente: '00',
  tipoDte: '01',
  version: 2,
  codigoGeneracion: randomUUID(),
  anio: ANIO,
  claveIdempotencia: randomUUID(),
  creadoPorId: usuarioId,
  ...extra,
});

async function sellado(ventaId?: number) {
  const numeroControl = await prisma.$transaction((tx) => numero(tx));
  return prisma.dte.create({
    data: datosDte({
      ventaId,
      numeroControl,
      estado: 'SELLADO',
      fechaEmision: new Date('2026-12-22'),
      totalPagar: '1130',
      documento: '{"b":1.10,"a":2}',
      documentoFirmado: 'firmado',
      respuesta: { estado: 'PRUEBA' },
      selloRecepcion: SELLO,
      selladoEn: new Date(),
    }),
  });
}

describe('número de control', () => {
  it('40 emisiones a la vez, en dos cajas y dos tipos, no repiten ni saltan', async () => {
    const lista = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        prisma.$transaction(
          (tx) => numero(tx, 1, (i % 2) + 1, i % 3 ? '01' : '03'),
          { maxWait: 20_000, timeout: 20_000 },
        ),
      ),
    );
    const secuencia = lista.map((n) => Number(n.slice(-15)));
    expect(secuencia.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 40 }, (_, i) => i + 1),
    );
  });
  it('si la emisión falla, el número no se pierde', async () => {
    const antes = await prisma.$transaction((tx) => numero(tx));
    await expect(
      prisma.$transaction(async (tx) => {
        await numero(tx);
        throw new Error('falla');
      }),
    ).rejects.toThrow('falla');
    const despues = await prisma.$transaction((tx) => numero(tx));
    expect(Number(despues.slice(-15))).toBe(Number(antes.slice(-15)) + 1);
  });
  it('vuelve a 1 al cambiar de año', async () => {
    const n = await prisma.$transaction((tx) => numero(tx, 0, 1, '01', 2027));
    expect(n).toBe('DTE-01-S001P001-000000000000001');
  });
  it('la base rechaza un número repetido en el año', async () => {
    const { numeroControl } = await sellado();
    await expect(
      prisma.dte.create({ data: datosDte({ numeroControl }) }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});

describe('un solo documento por venta', () => {
  it('con doble clic simultáneo queda uno', async () => {
    const ventaId = await nuevaVenta();
    const intentos = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        prisma.dte.create({ data: datosDte({ ventaId }) }),
      ),
    );
    expect(intentos.filter((i) => i.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.dte.count({ where: { ventaId } })).toBe(1);
  });
  it('no permite marcar como no vigente un documento que sigue activo', async () => {
    const ventaId = await nuevaVenta();
    await expect(
      prisma.dte.create({ data: datosDte({ ventaId, esVigente: false }) }),
    ).rejects.toThrow();
  });
  it('un reemplazo convive con el original y toma su lugar al invalidarlo', async () => {
    const ventaId = await nuevaVenta();
    const original = await sellado(ventaId);
    const reemplazo = await prisma.dte.create({
      data: datosDte({ ventaId, reemplazaAId: original.id, esVigente: false }),
    });
    await prisma.$transaction([
      prisma.dte.update({
        where: { id: original.id },
        data: { estado: 'INVALIDADO', esVigente: false },
      }),
      prisma.dte.update({
        where: { id: reemplazo.id },
        data: { esVigente: true },
      }),
    ]);
    const vigentes = await prisma.dte.findMany({
      where: { ventaId, esVigente: true },
    });
    expect(vigentes.map((d) => d.id)).toEqual([reemplazo.id]);
  });
});

describe('un documento sellado', () => {
  it('no se edita, no se borra y conserva el JSON exacto', async () => {
    const { id } = await sellado();
    const cambios: Prisma.DteUncheckedUpdateInput[] = [
      { documento: '{}' },
      { documentoFirmado: 'otro' },
      { totalPagar: '1' },
      { selloRecepcion: 'B'.repeat(40) },
      { respuesta: { estado: 'OTRO' } },
      { observado: true },
      { estado: 'PENDIENTE' },
      { estado: 'PENDIENTE', selloRecepcion: null },
    ];
    for (const data of cambios) {
      await expect(prisma.dte.update({ where: { id }, data })).rejects.toThrow(
        /Un documento sellado (no se edita|solo se puede)/,
      );
    }
    await expect(prisma.dte.delete({ where: { id } })).rejects.toThrow(
      /no se borra/,
    );
    await expect(prisma.$executeRaw`TRUNCATE "dte" CASCADE`).rejects.toThrow(
      /No se puede vaciar|no se modifica/,
    );
    const igual = await prisma.dte.findUniqueOrThrow({ where: { id } });
    expect(igual.documento).toBe('{"b":1.10,"a":2}');
    expect(igual.estado).toBe('SELLADO');
  });
  it('se puede invalidar, pero no volver atrás', async () => {
    const { id } = await sellado();
    await prisma.dte.update({ where: { id }, data: { estado: 'INVALIDADO' } });
    await expect(
      prisma.dte.update({ where: { id }, data: { estado: 'SELLADO' } }),
    ).rejects.toThrow(/solo se puede invalidar/);
  });
  it('no existe sin sello, ni con un sello mal formado', async () => {
    await expect(
      prisma.dte.create({ data: datosDte({ estado: 'SELLADO' }) }),
    ).rejects.toThrow();
    await expect(
      prisma.dte.create({
        data: datosDte({ estado: 'SELLADO', selloRecepcion: 'corto' }),
      }),
    ).rejects.toThrow();
  });
});

describe('historial y catálogos', () => {
  it('una transmisión se completa una sola vez', async () => {
    const dte = await prisma.dte.create({ data: datosDte() });
    const { id } = await prisma.dteTransmision.create({
      data: { dteId: dte.id, accion: 'ENVIO' },
    });
    const data = { terminadaEn: new Date(), estadoHttp: 200 };
    await prisma.dteTransmision.update({ where: { id }, data });
    await expect(
      prisma.dteTransmision.update({
        where: { id },
        data: { estadoHttp: 500 },
      }),
    ).rejects.toThrow(/no se modifica/);
    await expect(
      prisma.dteTransmision.delete({ where: { id } }),
    ).rejects.toThrow(/no se modifica/);
  });
  it('la caja debe ser de la misma sucursal', async () => {
    await expect(
      prisma.dte.create({ data: datosDte({ puntoVentaId: cajas[2] }) }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
  it('la tabla tiene los mismos códigos que el código', async () => {
    const filas = await prisma.catalogoMh.findMany();
    const clave = (f: string[]) => f.join('|');
    expect(
      filas.map((f) => clave([f.catalogo, f.grupo, f.codigo, f.valor])).sort(),
    ).toEqual(CATALOGOS.map(clave).sort());
  });
  it('lo que el contador no ha decidido queda vacío', async () => {
    const config = await prisma.configFiscal.create({ data: { empresaId } });
    expect(config).toMatchObject({
      preciosIncluyenIva: null,
      momentoIvaInteres: null,
      tasasIncluyenIva: null,
      tratamientoMora: null,
    });
  });
});
