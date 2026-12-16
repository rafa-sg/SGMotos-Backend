import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Decimal } from '../../common/dinero.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { sucursalParaCrear } from '../sucursales/sucursal-para-crear.js';
import type {
  BuscarMotosDto,
  CrearMotoDto,
  EditarMotoDto,
} from './motos.dto.js';

@Injectable()
export class MotosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(usuario: UsuarioSesion, filtros: BuscarMotosDto) {
    const contiene = { contains: filtros.buscar, mode: 'insensitive' } as const;
    const where: Prisma.MotoWhereInput = {
      ...alcance(usuario),
      estado: filtros.estado,
      ...(filtros.buscar && {
        OR: [
          { marca: contiene },
          { modelo: contiene },
          { chasis: contiene },
          { motor: contiene },
        ],
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.moto.findMany({
        where,
        orderBy: [{ marca: 'asc' }, { modelo: 'asc' }, { id: 'asc' }],
        ...aPagina(filtros),
      }),
      this.prisma.moto.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const moto = await this.prisma.moto.findFirst({
      where: { id, ...alcance(usuario) },
    });
    if (!moto) throw new NotFoundException('Moto no encontrada');
    return moto;
  }

  crear(usuario: UsuarioSesion, dto: CrearMotoDto) {
    this.validarPrecio(dto.precio);
    const { sucursalId: pedida, ...datos } = dto;
    return this.sinSerieRepetida(() =>
      this.prisma.$transaction(async (tx) => {
        const sucursalId = await sucursalParaCrear(tx, usuario, pedida);
        const moto = await tx.moto.create({ data: { ...datos, sucursalId } });
        await registrarAuditoria(tx, usuario, {
          accion: 'motos.crear',
          entidad: 'moto',
          entidadId: moto.id,
          sucursalId,
        });
        return moto;
      }),
    );
  }

  async editar(usuario: UsuarioSesion, id: number, datos: EditarMotoDto) {
    if (datos.precio !== undefined) this.validarPrecio(datos.precio);
    const { sucursalId } = await this.obtener(usuario, id);
    return this.sinSerieRepetida(() =>
      this.prisma.$transaction(async (tx) => {
        // La condición va en el UPDATE por si la moto se firma al mismo tiempo.
        const [moto] = await tx.moto.updateManyAndReturn({
          where: { id, estado: 'DISPONIBLE' },
          data: datos,
        });
        if (!moto) {
          throw new ConflictException('No se puede editar una moto vendida');
        }
        await registrarAuditoria(tx, usuario, {
          accion: 'motos.editar',
          entidad: 'moto',
          entidadId: id,
          sucursalId,
          detalle: { cambios: { ...datos } },
        });
        return moto;
      }),
    );
  }

  private validarPrecio(precio: string) {
    if (new Decimal(precio).isZero()) {
      throw new UnprocessableEntityException('El precio debe ser mayor que 0');
    }
  }

  private async sinSerieRepetida<T>(guardar: () => Promise<T>): Promise<T> {
    try {
      return await guardar();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe una moto con ese chasis o motor',
        );
      }
      throw error;
    }
  }
}
