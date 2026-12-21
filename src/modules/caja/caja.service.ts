import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CERO } from '../../common/dinero.js';
import {
  diasDelMes,
  inicioDelDia,
  mesDe,
  sumarDias,
} from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import {
  incluirEnCierre,
  type BuscarCierresDto,
  type CerrarMesDto,
} from './caja.dto.js';

@Injectable()
export class CajaService {
  constructor(private readonly prisma: PrismaService) {}

  listar(usuario: UsuarioSesion, filtros: BuscarCierresDto) {
    const { empresaId, sucursalId: propia } = alcance(usuario);
    if (
      propia !== undefined &&
      filtros.sucursalId !== undefined &&
      filtros.sucursalId !== propia
    ) {
      throw new ForbiddenException('Solo puedes ver tu sucursal');
    }
    return this.prisma.cierreCaja.findMany({
      where: {
        empresaId,
        sucursalId: propia ?? filtros.sucursalId,
        anio: filtros.anio,
      },
      include: incluirEnCierre,
      orderBy: [{ anio: 'desc' }, { mes: 'desc' }, { sucursalId: 'asc' }],
    });
  }

  /**
   * Guarda los totales del mes con la misma lógica que los reportes de ventas
   * y cobros. Solo se cierra un mes que ya terminó, una vez por sucursal.
   */
  async cerrar(usuario: UsuarioSesion, dto: CerrarMesDto) {
    const actual = mesDe(new Date());
    if (dto.anio * 12 + dto.mes >= actual.anio * 12 + actual.mes) {
      throw new UnprocessableEntityException(
        'Solo se cierra un mes que ya terminó',
      );
    }
    const { primero, ultimo } = diasDelMes(dto.anio, dto.mes);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const sucursal = await tx.sucursal.findFirst({
          where: { id: dto.sucursalId, empresaId: usuario.empresaId },
        });
        if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
        const donde = { empresaId: usuario.empresaId, sucursalId: sucursal.id };

        const ventas = await tx.contrato.aggregate({
          where: {
            ...donde,
            estado: { in: ['FIRMADO', 'FINALIZADO'] },
            fechaFirma: { gte: primero, lte: ultimo },
          },
          _sum: { prima: true, gastosAdministrativos: true },
          _count: true,
        });
        const cobros = await tx.pago.aggregate({
          where: {
            ...donde,
            anuladoEn: null,
            creadoEn: {
              gte: inicioDelDia(primero),
              lt: inicioDelDia(sumarDias(ultimo, 1)),
            },
          },
          _sum: { capital: true, interes: true, mora: true, monto: true },
          _count: true,
        });

        const cierre = await tx.cierreCaja.create({
          data: {
            ...donde,
            anio: dto.anio,
            mes: dto.mes,
            primas: ventas._sum.prima ?? CERO,
            gastos: ventas._sum.gastosAdministrativos ?? CERO,
            cantidadVentas: ventas._count,
            capital: cobros._sum.capital ?? CERO,
            interes: cobros._sum.interes ?? CERO,
            mora: cobros._sum.mora ?? CERO,
            total: cobros._sum.monto ?? CERO,
            cantidadCobros: cobros._count,
            nota: dto.nota,
            cerradoPorId: usuario.id,
          },
          include: incluirEnCierre,
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'caja.cerrar',
          entidad: 'cierre_caja',
          entidadId: cierre.id,
          sucursalId: sucursal.id,
          detalle: { anio: dto.anio, mes: dto.mes },
        });
        return cierre;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ese mes ya está cerrado para esa sucursal',
        );
      }
      throw error;
    }
  }
}

/** Lo usa la anulación de pagos: lo de un mes cerrado ya no cambia. */
export async function revisarMesAbierto(
  tx: Prisma.TransactionClient,
  sucursalId: number,
  instante: Date,
) {
  const { anio, mes } = mesDe(instante);
  const cierre = await tx.cierreCaja.findUnique({
    where: { sucursalId_anio_mes: { sucursalId, anio, mes } },
  });
  if (cierre) {
    throw new ConflictException(
      `La caja de ${String(mes).padStart(2, '0')}/${anio} ya está cerrada`,
    );
  }
}
