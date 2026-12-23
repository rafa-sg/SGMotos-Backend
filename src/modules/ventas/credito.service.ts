import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { aTexto, redondear } from '../../common/dinero.js';
import { fechaATexto, fechaLocal } from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { describirMoto } from '../dte/describir.js';
import { EmisionService, type PagoVenta } from '../dte/emision.service.js';
import { CON_IVA } from '../dte/factura.js';
import type { EmitirDto } from '../dte/emitir.dto.js';
import type { SinDocumento } from './ventas.dto.js';

const VIGENTE = {
  esVigente: true,
  tipoDte: { in: ['01', '03'] },
} satisfies Prisma.DteWhereInput;

/**
 * Lo que se factura de un crédito: la venta completa al firmar y, al cobrar,
 * el interés y la mora de cada cuota. El abono a capital no lleva documento.
 */
@Injectable()
export class CreditoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emision: EmisionService,
  ) {}

  /** Repetirlo no crea otra venta ni otro documento. */
  async facturarContrato(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    contratoId: number,
    { puntoVentaId, tipoDocumento = '01' }: EmitirDto,
  ): Promise<void> {
    exigirPermiso(usuario);
    await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${contratoId} FOR UPDATE`;
    const c = await tx.contrato.findFirst({
      where: { id: contratoId, ...alcance(usuario) },
      include: {
        moto: { include: { modelo: true } },
        empresa: { include: { configFiscal: true } },
        venta: { include: { dtes: { where: VIGENTE } } },
      },
    });
    if (!c) throw new NotFoundException('Contrato no encontrado');
    if (c.estado === 'ANULADO') {
      throw new ConflictException('El contrato está anulado');
    }
    if (c.venta?.dtes.length) return;
    await this.exigirCaja(tx, puntoVentaId, c.sucursalId);

    let ventaId = c.venta?.id;
    if (ventaId) {
      // Se invalidó su documento: la venta es la misma.
      await tx.venta.update({ where: { id: ventaId }, data: { puntoVentaId } });
    } else {
      const config = c.empresa.configFiscal;
      if (config?.preciosIncluyenIva === false) {
        throw new UnprocessableEntityException(
          'El contrato financia el precio con IVA: no se puede facturar con precios sin IVA',
        );
      }
      const gastos = c.gastosAdministrativos;
      const conGastos = gastos.gt(0);
      const faltan = [
        config?.preciosIncluyenIva == null && 'si los precios incluyen IVA',
        conGastos &&
          config?.gastosIncluyenIva == null &&
          'si los gastos administrativos incluyen IVA',
      ].filter(Boolean);
      if (faltan.length > 0) {
        throw new UnprocessableEntityException(
          `Falta configurar para facturar: ${faltan.join(', ')}`,
        );
      }
      const gastosFinal = config!.gastosIncluyenIva
        ? gastos
        : redondear(gastos.times(CON_IVA));
      const total = c.precio.plus(gastosFinal);
      // La prima cubre los gastos y una parte del precio. Lo demás se financia.
      const alFirmar = total.minus(c.montoFinanciado);
      const plazo = { plazo: '02', periodo: c.plazoMeses, referencia: null };
      const pagos: PagoVenta[] = alFirmar.isZero()
        ? [{ codigo: null, monto: '0.00', ...plazo }]
        : [
            {
              codigo: '01',
              monto: aTexto(alFirmar),
              referencia: null,
              plazo: null,
              periodo: null,
            },
            { codigo: '13', monto: aTexto(c.montoFinanciado), ...plazo },
          ];
      const venta = await tx.venta.create({
        data: {
          empresaId: c.empresaId,
          sucursalId: c.sucursalId,
          puntoVentaId,
          usuarioId: usuario.id,
          clienteId: c.clienteId,
          contratoId,
          claveIdempotencia: randomUUID(),
          condicion: alFirmar.isZero() ? 2 : 3,
          total,
          pagos: pagos as unknown as Prisma.InputJsonArray,
          lineas: {
            create: [
              {
                numero: 1,
                motoId: c.motoId,
                descripcion: describirMoto(c.moto),
                cantidad: 1,
                precioUnitario: c.precio,
                total: c.precio,
              },
              ...(conGastos
                ? [
                    {
                      numero: 2,
                      esServicio: true,
                      descripcion: 'Gastos administrativos',
                      cantidad: 1,
                      precioUnitario: gastosFinal,
                      total: gastosFinal,
                    },
                  ]
                : []),
            ],
          },
        },
      });
      ventaId = venta.id;
    }
    const dteId = await this.emision.emitirVenta(
      tx,
      usuario,
      ventaId,
      tipoDocumento,
      randomUUID(),
    );
    await registrarAuditoria(tx, usuario, {
      accion: 'contratos.facturar',
      entidad: 'contrato',
      entidadId: contratoId,
      sucursalId: c.sucursalId,
      detalle: { ventaId, dteId },
    });
  }

  /** Guarda cada interés cobrado, con las fechas de vencimiento y de cobro. */
  async registrarIntereses(tx: Prisma.TransactionClient, pagoId: number) {
    const { creadoEn, cuotas } = await tx.pago.findUniqueOrThrow({
      where: { id: pagoId },
      include: { cuotas: { include: { cuota: true } } },
    });
    const fechaCobro = new Date(fechaLocal(creadoEn));
    await tx.cuotaInteres.createMany({
      data: cuotas.flatMap(({ cuota, interes, mora }) =>
        (
          [
            ['MORA', mora],
            ['INTERES', interes],
          ] as const
        )
          .filter(([, monto]) => monto.gt(0))
          .map(([concepto, monto]) => ({
            cuotaId: cuota.id,
            pagoId,
            concepto,
            monto,
            fechaVencimiento: cuota.fechaVencimiento,
            fechaCobro,
          })),
      ),
      skipDuplicates: true,
    });
  }

  /**
   * Un documento por cada interés y cada mora del pago. Repetirlo solo emite
   * los que falten.
   */
  async facturarPago(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    pagoId: number,
    { puntoVentaId, tipoDocumento }: EmitirDto,
  ): Promise<void> {
    exigirPermiso(usuario);
    // El mismo bloqueo del cobro y de la anulación.
    await tx.$queryRaw`
      SELECT c.id FROM contratos c JOIN pagos p ON p.contrato_id = c.id
      WHERE p.id = ${pagoId} FOR UPDATE OF c`;
    const pago = await tx.pago.findFirst({
      where: { id: pagoId, ...alcance(usuario) },
      include: {
        contrato: {
          include: { venta: { include: { dtes: { where: VIGENTE } } } },
        },
        empresa: { include: { configFiscal: true } },
      },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    if (pago.anuladoEn) throw new ConflictException('El pago está anulado');
    await this.registrarIntereses(tx, pagoId);
    const pendientes = await tx.cuotaInteres.findMany({
      where: { pagoId, dtes: { none: VIGENTE } },
      orderBy: { id: 'asc' },
    });
    if (pendientes.length === 0) return;

    const { contrato } = pago;
    const config = pago.empresa.configFiscal;
    const hayMora = pendientes.some((i) => i.concepto === 'MORA');
    const faltan = [
      !config?.momentoIvaInteres && 'cuándo se declara el IVA del interés',
      config?.tasasIncluyenIva == null && 'si las tasas incluyen IVA',
      hayMora && !config?.tratamientoMora && 'cómo se trata la mora',
    ].filter(Boolean);
    if (faltan.length > 0) {
      throw new UnprocessableEntityException(
        `Falta configurar para facturar intereses: ${faltan.join(', ')}`,
      );
    }
    if (config!.momentoIvaInteres === 'AL_VENCER') {
      throw new UnprocessableEntityException(
        'Solo está programado facturar el interés al cobrarlo',
      );
    }
    const porEmitir = pendientes.filter(
      (i) =>
        i.concepto === 'INTERES' ||
        config!.tratamientoMora === 'INTERES_GRAVADO',
    );
    if (porEmitir.length === 0) return;
    // Lo cobrado debe llevar el IVA adentro, o el documento lo restaría.
    if (config!.tasasIncluyenIva !== contrato.ivaPorcentaje.isZero()) {
      throw new UnprocessableEntityException(
        config!.tasasIncluyenIva
          ? 'El contrato ya sumó IVA a la tasa, pero la configuración dice que la tasa lo incluye'
          : 'Al interés de este contrato no se le sumó el IVA: revísalo con el contador',
      );
    }
    await this.exigirCaja(tx, puntoVentaId, contrato.sucursalId);
    // Por defecto, el mismo tipo de documento que llevó la venta.
    const tipo =
      tipoDocumento ??
      (contrato.venta?.dtes[0]?.tipoDte as '01' | '03' | undefined) ??
      '01';
    const dteIds: number[] = [];
    for (const { id } of porEmitir) {
      dteIds.push(
        await this.emision.emitirInteres(tx, usuario, id, puntoVentaId, tipo),
      );
    }
    await registrarAuditoria(tx, usuario, {
      accion: 'pagos.facturar',
      entidad: 'pago',
      entidadId: pagoId,
      sucursalId: contrato.sucursalId,
      detalle: { dteIds },
    });
  }

  /** Contratos y cobros vigentes a los que les falta su documento. */
  async sinDocumento(
    usuario: UsuarioSesion,
    desde?: string,
  ): Promise<SinDocumento> {
    const fecha = desde ? new Date(desde) : undefined;
    const config = await this.prisma.configFiscal.findUnique({
      where: { empresaId: usuario.empresaId },
    });
    const [contratos, intereses] = await Promise.all([
      this.prisma.contrato.findMany({
        where: {
          ...alcance(usuario),
          estado: { not: 'ANULADO' },
          fechaFirma: { gte: fecha },
          OR: [{ venta: null }, { venta: { dtes: { none: VIGENTE } } }],
        },
        include: { cliente: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.cuotaInteres.findMany({
        where: {
          pago: { ...alcance(usuario), anuladoEn: null },
          fechaCobro: { gte: fecha },
          dtes: { none: VIGENTE },
          ...(config?.tratamientoMora === 'MULTA_CONTRACTUAL' && {
            concepto: 'INTERES' as const,
          }),
        },
        include: { cuota: { include: { contrato: true } } },
        orderBy: { id: 'asc' },
      }),
    ]);
    return {
      contratos: contratos.map((c) => ({
        contratoId: c.id,
        sucursalId: c.sucursalId,
        numero: c.numero,
        cliente: c.cliente.nombre,
        fechaFirma: fechaATexto(c.fechaFirma),
        precio: aTexto(c.precio),
      })),
      intereses: intereses.map((i) => ({
        pagoId: i.pagoId!,
        sucursalId: i.cuota.contrato.sucursalId,
        numeroContrato: i.cuota.contrato.numero,
        cuota: i.cuota.numero,
        concepto: i.concepto,
        monto: aTexto(i.monto),
        fechaVencimiento: fechaATexto(i.fechaVencimiento),
        fechaCobro: fechaATexto(i.fechaCobro!),
      })),
    };
  }

  private async exigirCaja(
    tx: Prisma.TransactionClient,
    id: number,
    sucursalId: number,
  ) {
    const caja = await tx.puntoVenta.count({
      where: { id, sucursalId, activo: true },
    });
    if (!caja) {
      throw new NotFoundException('Caja no encontrada en la sucursal');
    }
  }
}

/** Cobrar y firmar no dan permiso para facturar (F14). */
function exigirPermiso({ permisos }: UsuarioSesion) {
  if (!permisos.includes('facturas.crear')) {
    throw new ForbiddenException('No tienes permiso para facturar');
  }
}
