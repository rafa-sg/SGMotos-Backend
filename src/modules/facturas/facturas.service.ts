import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto, sumar, type Decimal } from '../../common/dinero.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina, type PaginaDto } from '../../common/validacion.js';
import { Prisma, type Cliente } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import {
  incluirEnFactura,
  type CrearFacturaDto,
  type LineaFactura,
} from './facturas.dto.js';

const linea = (descripcion: string, monto: Decimal): LineaFactura => ({
  descripcion,
  cantidad: 1,
  precioUnitario: aTexto(monto),
  monto: aTexto(monto),
});

@Injectable()
export class FacturasService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(usuario: UsuarioSesion, filtros: PaginaDto) {
    const where: Prisma.FacturaWhereInput = {
      ...alcance(usuario),
      ...(filtros.buscar && {
        OR: [
          {
            receptorNombre: { contains: filtros.buscar, mode: 'insensitive' },
          },
          { receptorDocumento: { contains: filtros.buscar } },
          { numeroControl: { contains: filtros.buscar } },
        ],
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.factura.findMany({
        where,
        include: incluirEnFactura,
        orderBy: { id: 'desc' },
        ...aPagina(filtros),
      }),
      this.prisma.factura.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const factura = await this.prisma.factura.findFirst({
      where: { id, ...alcance(usuario) },
      include: incluirEnFactura,
    });
    if (!factura) throw new NotFoundException('Factura no encontrada');
    return factura;
  }

  /**
   * Arma el borrador con los datos de la venta o del cobro. Qué se factura y
   * cómo se desglosa el IVA está «Sin regla»: los montos son los cobrados.
   */
  async crear(usuario: UsuarioSesion, dto: CrearFacturaDto) {
    if ((dto.contratoId === undefined) === (dto.pagoId === undefined)) {
      throw new BadRequestException('Envía contratoId o pagoId, solo uno');
    }
    const receptor = dto.receptor ?? {};
    try {
      return await this.prisma.$transaction(async (tx) => {
        const origen = dto.contratoId
          ? await this.deVenta(tx, usuario, dto.contratoId)
          : await this.deCobro(tx, usuario, dto.pagoId!);
        const { cliente } = origen;
        if (dto.tipo === '03') {
          if (!cliente.nit || !receptor.nrc || !receptor.actividad) {
            throw new UnprocessableEntityException(
              'El crédito fiscal necesita NIT del cliente, NRC y actividad económica',
            );
          }
        }
        const factura = await tx.factura.create({
          data: {
            empresaId: usuario.empresaId,
            sucursalId: origen.sucursalId,
            tipo: dto.tipo,
            // Postgres lo guarda en minúsculas; el DTE lo pide en mayúsculas.
            codigoGeneracion: randomUUID(),
            contratoId: dto.contratoId,
            pagoId: dto.pagoId,
            receptorNombre: cliente.nombre,
            receptorDocumento:
              dto.tipo === '03' ? cliente.nit : (cliente.dui ?? cliente.nit),
            receptorNrc: receptor.nrc,
            receptorActividad: receptor.actividad,
            receptorCorreo: receptor.correo,
            receptorTelefono: cliente.celular,
            receptorDireccion: cliente.direccionCasa,
            lineas: origen.lineas as unknown as Prisma.InputJsonArray,
            total: sumar(origen.lineas.map((l) => new Prisma.Decimal(l.monto))),
            creadoPorId: usuario.id,
          },
          include: incluirEnFactura,
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'facturas.crear',
          entidad: 'factura',
          entidadId: factura.id,
          sucursalId: factura.sucursalId,
          detalle: {
            tipo: dto.tipo,
            contratoId: dto.contratoId ?? null,
            pagoId: dto.pagoId ?? null,
          },
        });
        return factura;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya hay una factura vigente para eso');
      }
      throw error;
    }
  }

  private async deVenta(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    id: number,
  ) {
    const contrato = await tx.contrato.findFirst({
      where: { id, ...alcance(usuario) },
      include: { cliente: true, moto: { include: { modelo: true } } },
    });
    if (!contrato) throw new NotFoundException('Contrato no encontrado');
    if (contrato.estado === 'ANULADO') {
      throw new ConflictException('El contrato está anulado');
    }
    const { moto } = contrato;
    return {
      sucursalId: contrato.sucursalId,
      cliente: contrato.cliente as Cliente,
      lineas: [
        linea(
          `Motocicleta ${moto.modelo.marca} ${moto.modelo.nombre} ${moto.anio}, chasis ${moto.chasis}, motor ${moto.motor}`,
          contrato.precio,
        ),
      ],
    };
  }

  private async deCobro(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    id: number,
  ) {
    const pago = await tx.pago.findFirst({
      where: { id, ...alcance(usuario) },
      include: { contrato: { include: { cliente: true } } },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    if (pago.anuladoEn) throw new ConflictException('El pago está anulado');
    const numero = pago.contrato.numero;
    const lineas = [
      linea(`Abono a capital, contrato ${numero}`, pago.capital),
      linea(`Intereses, contrato ${numero}`, pago.interes),
      linea(`Mora, contrato ${numero}`, pago.mora),
    ].filter((l) => l.monto !== '0.00');
    return {
      sucursalId: pago.sucursalId,
      cliente: pago.contrato.cliente,
      lineas,
    };
  }
}
