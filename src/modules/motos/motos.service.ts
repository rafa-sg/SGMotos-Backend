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
    const where: Prisma.MotoWhereInput = {
      ...alcance(usuario),
      estado: filtros.estado,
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
    return this.sinSerieRepetida(() =>
      this.prisma.$transaction(async (tx) => {
        // La condición va en el UPDATE por si la moto se firma al mismo tiempo.
        const [moto] = await tx.moto.updateManyAndReturn({
          where: { id, estado: 'DISPONIBLE' },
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
