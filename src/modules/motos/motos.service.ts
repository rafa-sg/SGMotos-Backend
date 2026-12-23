import {
  ConflictException,
  ForbiddenException,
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
import { modeloDe } from './modelo-de.js';
import {
  incluirEnMoto,
  type BuscarMotosDto,
  type CrearMotoDto,
  type EditarMotoDto,
} from './motos.dto.js';

@Injectable()
export class MotosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(usuario: UsuarioSesion, filtros: BuscarMotosDto) {
    const contiene = { contains: filtros.buscar, mode: 'insensitive' } as const;
    const exacto = (valor?: string) =>
      valor === undefined
        ? undefined
        : ({ equals: valor, mode: 'insensitive' } as const);
    const { empresaId, sucursalId: propia } = alcance(usuario);
    if (
      propia !== undefined &&
      filtros.sucursalId !== undefined &&
      filtros.sucursalId !== propia
    ) {
      throw new ForbiddenException('Solo puedes ver tu sucursal');
    }
    const where: Prisma.MotoWhereInput = {
      empresaId,
      sucursalId: propia ?? filtros.sucursalId,
      estado: filtros.estado,
      modelo: { marca: exacto(filtros.marca), nombre: exacto(filtros.modelo) },
      ...(filtros.buscar && {
        OR: [
          { modelo: { OR: [{ marca: contiene }, { nombre: contiene }] } },
          { chasis: contiene },
          { motor: contiene },
        ],
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.moto.findMany({
        where,
        include: incluirEnMoto,
        orderBy: [
          { modelo: { marca: 'asc' } },
          { modelo: { nombre: 'asc' } },
          { id: 'asc' },
        ],
        ...aPagina(filtros),
      }),
      this.prisma.moto.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const moto = await this.prisma.moto.findFirst({
      where: { id, ...alcance(usuario) },
      include: incluirEnMoto,
    });
    if (!moto) throw new NotFoundException('Moto no encontrada');
    return moto;
  }

  crear(usuario: UsuarioSesion, dto: CrearMotoDto) {
    this.validarPrecio(dto.precio);
    const { sucursalId: pedida, marca, modelo, ...datos } = dto;
    return this.sinSerieRepetida(() =>
      this.prisma.$transaction(async (tx) => {
        const sucursalId = await sucursalParaCrear(tx, usuario, pedida);
        const moto = await tx.moto.create({
          data: {
            ...datos,
            empresaId: usuario.empresaId,
            sucursalId,
            modeloId: await modeloDe(tx, usuario, marca, modelo),
          },
          include: incluirEnMoto,
        });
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

  async editar(usuario: UsuarioSesion, id: number, dto: EditarMotoDto) {
    if (dto.precio !== undefined) this.validarPrecio(dto.precio);
    const { marca, modelo, ...datos } = dto;
    const { sucursalId, modelo: actual } = await this.obtener(usuario, id);
    // A una vendida solo se le completa el color, que exige la factura (M5).
    const soloColor =
      Boolean(dto.color) &&
      Object.entries(dto).every(([k, v]) => k === 'color' || v === undefined);
    return this.sinSerieRepetida(() =>
      this.prisma.$transaction(async (tx) => {
        // La condición va en el UPDATE por si la moto se firma al mismo tiempo.
        const [moto] = await tx.moto.updateManyAndReturn({
          where: {
            id,
            OR: [
              { estado: 'DISPONIBLE' },
              ...(soloColor ? [{ color: null }] : []),
            ],
          },
          data: {
            ...datos,
            modeloId:
              marca === undefined && modelo === undefined
                ? undefined
                : await modeloDe(
                    tx,
                    usuario,
                    marca ?? actual.marca,
                    modelo ?? actual.nombre,
                  ),
          },
          include: incluirEnMoto,
        });
        if (!moto) {
          throw new ConflictException('No se puede editar una moto vendida');
        }
        await registrarAuditoria(tx, usuario, {
          accion: 'motos.editar',
          entidad: 'moto',
          entidadId: id,
          sucursalId,
          detalle: { cambios: { ...dto } },
        });
        return moto;
      }),
    );
  }

  /**
   * Borra una moto cargada por error. Solo si está disponible y nunca se
   * cotizó: si tiene historia, se conserva.
   */
  async eliminar(usuario: UsuarioSesion, id: number) {
    const { sucursalId } = await this.obtener(usuario, id);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.moto.deleteMany({
        where: {
          id,
          estado: 'DISPONIBLE',
          cotizaciones: { none: {} },
          contratos: { none: {} },
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'Solo se elimina una moto disponible que nunca se cotizó',
        );
      }
      await registrarAuditoria(tx, usuario, {
        accion: 'motos.eliminar',
        entidad: 'moto',
        entidadId: id,
        sucursalId,
      });
    });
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
