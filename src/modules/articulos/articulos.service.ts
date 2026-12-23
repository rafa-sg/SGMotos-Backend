import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { sucursalParaCrear } from '../sucursales/sucursal-para-crear.js';
import type {
  BuscarArticulosDto,
  CambiarStockDto,
  CrearArticuloDto,
  EditarArticuloDto,
} from './articulos.dto.js';

/** Una marca vacía se guarda como null. */
const marcaDe = (marca?: string | null) =>
  marca === undefined ? undefined : marca || null;

@Injectable()
export class ArticulosService {
  constructor(private readonly prisma: PrismaService) {}

  private donde(usuario: UsuarioSesion, sucursalId?: number) {
    const { empresaId, sucursalId: propia } = alcance(usuario);
    if (
      propia !== undefined &&
      sucursalId !== undefined &&
      sucursalId !== propia
    ) {
      throw new ForbiddenException('Solo puedes ver tu sucursal');
    }
    return { empresaId, sucursalId: propia ?? sucursalId };
  }

  async listar(usuario: UsuarioSesion, filtros: BuscarArticulosDto) {
    const contiene = { contains: filtros.buscar, mode: 'insensitive' } as const;
    const where: Prisma.ArticuloWhereInput = {
      ...this.donde(usuario, filtros.sucursalId),
      ...(filtros.categoria && {
        categoria: { equals: filtros.categoria, mode: 'insensitive' },
      }),
      ...(filtros.conStock !== undefined && {
        stock: filtros.conStock ? { gt: 0 } : 0,
      }),
      ...(filtros.buscar && {
        OR: [
          { nombre: contiene },
          { marca: contiene },
          { categoria: contiene },
        ],
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.articulo.findMany({
        where,
        orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }, { id: 'asc' }],
        ...aPagina(filtros),
      }),
      this.prisma.articulo.count({ where }),
    ]);
    return { datos, total };
  }

  async categorias(usuario: UsuarioSesion): Promise<string[]> {
    const filas = await this.prisma.articulo.findMany({
      where: this.donde(usuario),
      distinct: ['categoria'],
      select: { categoria: true },
      orderBy: { categoria: 'asc' },
    });
    return filas.map((f) => f.categoria);
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const articulo = await this.prisma.articulo.findFirst({
      where: { id, ...alcance(usuario) },
    });
    if (!articulo) throw new NotFoundException('Artículo no encontrado');
    return articulo;
  }

  crear(usuario: UsuarioSesion, dto: CrearArticuloDto) {
    const { sucursalId: pedida, ...datos } = dto;
    return this.sinRepetir(() =>
      this.prisma.$transaction(async (tx) => {
        const sucursalId = await sucursalParaCrear(tx, usuario, pedida);
        const articulo = await tx.articulo.create({
          data: {
            ...datos,
            marca: marcaDe(datos.marca),
            empresaId: usuario.empresaId,
            sucursalId,
          },
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'articulos.crear',
          entidad: 'articulo',
          entidadId: articulo.id,
          sucursalId,
        });
        return articulo;
      }),
    );
  }

  async editar(usuario: UsuarioSesion, id: number, dto: EditarArticuloDto) {
    for (const campo of ['categoria', 'nombre', 'stock', 'activo'] as const) {
      if (dto[campo] === null) {
        throw new UnprocessableEntityException(`${campo} no puede ser null`);
      }
    }
    const { sucursalId } = await this.obtener(usuario, id);
    return this.sinRepetir(() =>
      this.prisma.$transaction(async (tx) => {
        const articulo = await tx.articulo.update({
          where: { id },
          data: { ...dto, marca: marcaDe(dto.marca) },
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'articulos.editar',
          entidad: 'articulo',
          entidadId: id,
          sucursalId,
          detalle: { campos: Object.keys(dto) },
        });
        return articulo;
      }),
    );
  }

  /** Suma o resta en una sola sentencia, para que dos clics no se pisen. */
  async cambiarStock(usuario: UsuarioSesion, id: number, dto: CambiarStockDto) {
    const { sucursalId } = await this.obtener(usuario, id);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.articulo.updateMany({
        where: { id, stock: { gte: -dto.cambio } },
        data: { stock: { increment: dto.cambio } },
      });
      if (count === 0) {
        throw new UnprocessableEntityException(
          'El stock no puede quedar negativo',
        );
      }
      await registrarAuditoria(tx, usuario, {
        accion: 'articulos.stock',
        entidad: 'articulo',
        entidadId: id,
        sucursalId,
        detalle: { cambio: dto.cambio },
      });
      return tx.articulo.findUniqueOrThrow({ where: { id } });
    });
  }

  async eliminar(usuario: UsuarioSesion, id: number) {
    const { sucursalId } = await this.obtener(usuario, id);
    const vendidas = await this.prisma.articuloUnidad.count({
      where: { articuloId: id },
    });
    if (vendidas > 0) {
      throw new ConflictException('El artículo ya tiene ventas. Desactívalo');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.articulo.delete({ where: { id } });
      await registrarAuditoria(tx, usuario, {
        accion: 'articulos.eliminar',
        entidad: 'articulo',
        entidadId: id,
        sucursalId,
      });
    });
  }

  private async sinRepetir<T>(guardar: () => Promise<T>): Promise<T> {
    try {
      return await guardar();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe ese artículo, con esa marca, en la sucursal',
        );
      }
      throw error;
    }
  }
}
