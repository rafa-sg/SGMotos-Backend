import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto, Decimal, sumar } from '../../common/dinero.js';
import { hoy } from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { Prisma, type Cuota } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { aplicarPago } from './aplicar-pago.js';
import {
  incluirEnPago,
  type DesglosePago,
  type RegistrarPagoDto,
} from './pagos.dto.js';

const CLAVE_USADA = 'La claveIdempotencia ya se usó en otro cobro';

@Injectable()
export class PagosService {
  constructor(private readonly prisma: PrismaService) {}

  async registrar(
    usuario: UsuarioSesion,
    contratoId: number,
    dto: RegistrarPagoDto,
  ) {
    try {
      return await this.prisma.$transaction((tx) =>
        this.cobrar(tx, usuario, contratoId, dto),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(CLAVE_USADA);
      }
      throw error;
    }
  }

  /** El mismo cálculo del cobro, sin guardar nada. */
  async calcular(
    usuario: UsuarioSesion,
    contratoId: number,
    monto: string,
  ): Promise<DesglosePago> {
    const contrato = await this.prisma.contrato.findFirst({
      where: { id: contratoId, ...alcance(usuario) },
      include: { cuotas: { orderBy: { numero: 'asc' } } },
    });
    if (!contrato) throw new NotFoundException('Contrato no encontrado');
    const d = this.desglosar(contrato, new Decimal(monto));
    return {
      monto: aTexto(new Decimal(monto)),
      mora: aTexto(d.mora),
      interes: aTexto(d.interes),
      capital: aTexto(d.capital),
      capitalRestante: aTexto(d.capitalRestante),
    };
  }

  async listar(usuario: UsuarioSesion, contratoId: number) {
    const contrato = await this.prisma.contrato.findFirst({
      where: { id: contratoId, ...alcance(usuario) },
      include: { pagos: { include: incluirEnPago, orderBy: { id: 'desc' } } },
    });
    if (!contrato) throw new NotFoundException('Contrato no encontrado');
    return contrato.pagos;
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const pago = await this.prisma.pago.findFirst({
      where: { id, ...alcance(usuario) },
      include: incluirEnPago,
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    return pago;
  }

  private async cobrar(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    contratoId: number,
    dto: RegistrarPagoDto,
  ) {
    // Bloquea el contrato: los cobros simultáneos se procesan uno por uno.
    await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${contratoId} FOR UPDATE`;
    const contrato = await tx.contrato.findFirst({
      where: { id: contratoId, ...alcance(usuario) },
      include: { cuotas: { orderBy: { numero: 'asc' } } },
    });
    if (!contrato) throw new NotFoundException('Contrato no encontrado');

    const monto = new Decimal(dto.monto);
    const recibido = new Decimal(dto.recibido);

    const previo = await tx.pago.findUnique({
      where: { claveIdempotencia: dto.claveIdempotencia },
      include: incluirEnPago,
    });
    if (previo) {
      if (previo.contratoId !== contratoId || !previo.monto.equals(monto)) {
        throw new ConflictException(CLAVE_USADA);
      }
      return previo;
    }

    if (recibido.lessThan(monto)) {
      throw new UnprocessableEntityException(
        'Lo recibido no alcanza para el monto',
      );
    }
    const { aplicaciones, capital, interes, mora, capitalRestante } =
      this.desglosar(contrato, monto);

    for (const a of aplicaciones) {
      await tx.cuota.update({
        where: { id: a.cuotaId },
        data: {
          capitalPagado: { increment: a.capital },
          interesPagado: { increment: a.interes },
          moraPagada: { increment: a.mora },
        },
      });
    }

    const pago = await tx.pago.create({
      data: {
        contratoId,
        sucursalId: contrato.sucursalId,
        usuarioId: usuario.id,
        claveIdempotencia: dto.claveIdempotencia,
        monto,
        capital,
        interes,
        mora,
        recibido,
        cambio: recibido.minus(monto),
        capitalRestante,
        comentario: dto.comentario,
        cuotas: { create: aplicaciones },
      },
      include: incluirEnPago,
    });
    // En cada cuota el capital se cubre al final: sin capital, no queda deuda.
    if (capitalRestante.isZero()) {
      await tx.contrato.update({
        where: { id: contratoId },
        data: { estado: 'FINALIZADO' },
      });
    }
    await registrarAuditoria(tx, usuario, {
      accion: 'pagos.registrar',
      entidad: 'pago',
      entidadId: pago.id,
      sucursalId: pago.sucursalId,
      detalle: { contratoId, monto: aTexto(monto) },
    });
    return pago;
  }

  private desglosar(
    contrato: { estado: string; moraPorcentaje: Decimal; cuotas: Cuota[] },
    monto: Decimal,
  ) {
    if (contrato.estado !== 'FIRMADO') {
      throw new ConflictException('El contrato no tiene cobros pendientes');
    }
    if (monto.isZero()) {
      throw new UnprocessableEntityException('El monto debe ser mayor que 0');
    }
    const { sobrante, ...reparto } = aplicarPago(
      contrato.cuotas,
      monto,
      contrato.moraPorcentaje,
      hoy(),
    );
    if (!sobrante.isZero()) {
      throw new UnprocessableEntityException(
        `El monto supera la deuda de ${aTexto(monto.minus(sobrante))}`,
      );
    }
    const capitalAntes = sumar(
      contrato.cuotas.map((c) => c.capital.minus(c.capitalPagado)),
    );
    return { ...reparto, capitalRestante: capitalAntes.minus(reparto.capital) };
  }
}
