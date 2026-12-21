import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { cifrarClave } from '../auth/clave.js';
import {
  incluirEnUsuario,
  type BuscarUsuariosDto,
  type CrearUsuarioDto,
  type EditarUsuarioDto,
} from './usuarios.dto.js';

@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

  roles() {
    return this.prisma.rol.findMany({
      select: { id: true, nombre: true },
      orderBy: { id: 'asc' },
    });
  }

  async listar({ empresaId }: UsuarioSesion, filtros: BuscarUsuariosDto) {
    const contiene = { contains: filtros.buscar, mode: 'insensitive' } as const;
    const where: Prisma.UsuarioWhereInput = {
      empresaId,
      activo: filtros.activo,
      ...(filtros.buscar && {
        OR: [{ usuario: contiene }, { nombre: contiene }],
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.usuario.findMany({
        where,
        include: incluirEnUsuario,
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        ...aPagina(filtros),
      }),
      this.prisma.usuario.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener({ empresaId }: UsuarioSesion, id: number) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { id, empresaId },
      include: incluirEnUsuario,
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado');
    return usuario;
  }

  crear(actual: UsuarioSesion, dto: CrearUsuarioDto) {
    return this.sinUsuarioRepetido(() =>
      this.prisma.$transaction(async (tx) => {
        const sucursalId = await this.sucursalDelRol(
          tx,
          actual,
          dto.rolId,
          dto.sucursalId,
        );
        const usuario = await tx.usuario.create({
          data: {
            empresaId: actual.empresaId,
            usuario: dto.usuario,
            nombre: dto.nombre,
            rolId: dto.rolId,
            sucursalId,
            claveHash: await cifrarClave(dto.clave),
          },
          include: incluirEnUsuario,
        });
        await registrarAuditoria(tx, actual, {
          accion: 'usuarios.crear',
          entidad: 'usuario',
          entidadId: usuario.id,
          detalle: { usuario: usuario.usuario, rol: usuario.rol.nombre },
        });
        return usuario;
      }),
    );
  }

  editar(actual: UsuarioSesion, id: number, dto: EditarUsuarioDto) {
    if (dto.nombre === null || dto.rolId === null || dto.activo === null) {
      throw new UnprocessableEntityException(
        'nombre, rolId y activo no pueden ser null',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const antes = await tx.usuario.findFirst({
        where: { id, empresaId: actual.empresaId },
      });
      if (!antes) throw new NotFoundException('Usuario no encontrado');
      if (id === actual.id) {
        if (dto.activo === false) {
          throw new UnprocessableEntityException(
            'No puedes desactivar tu propio usuario',
          );
        }
        if (dto.rolId !== undefined && dto.rolId !== antes.rolId) {
          throw new UnprocessableEntityException(
            'No puedes cambiar tu propio rol',
          );
        }
      }

      const rolId = dto.rolId ?? antes.rolId;
      const cambiaSucursal =
        dto.rolId !== undefined || dto.sucursalId !== undefined;
      const sucursalId = cambiaSucursal
        ? await this.sucursalDelRol(
            tx,
            actual,
            rolId,
            dto.sucursalId === undefined ? antes.sucursalId : dto.sucursalId,
          )
        : undefined;

      const usuario = await tx.usuario.update({
        where: { id },
        data: {
          nombre: dto.nombre,
          rolId: dto.rolId,
          sucursalId,
          activo: dto.activo,
          claveHash: dto.clave ? await cifrarClave(dto.clave) : undefined,
        },
        include: incluirEnUsuario,
      });
      // Con otra clave o desactivado, nadie sigue dentro con la sesión vieja.
      if (dto.clave || dto.activo === false) {
        await tx.sesion.deleteMany({ where: { usuarioId: id } });
      }
      await registrarAuditoria(tx, actual, {
        accion: 'usuarios.editar',
        entidad: 'usuario',
        entidadId: id,
        // Solo los nombres de los campos: la clave nunca se guarda aquí.
        detalle: { campos: Object.keys(dto) },
      });
      return usuario;
    });
  }

  /**
   * Quien ve todas las sucursales no lleva sucursal. Los demás deben tener una
   * activa de la misma empresa.
   */
  private async sucursalDelRol(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
    rolId: number,
    pedida: number | null | undefined,
  ): Promise<number | null> {
    const rol = await tx.rol.findUnique({ where: { id: rolId } });
    if (!rol) throw new NotFoundException('Rol no encontrado');
    if (rol.todasLasSucursales) return null;
    if (pedida === null || pedida === undefined) {
      throw new UnprocessableEntityException(
        `El rol ${rol.nombre} necesita una sucursal`,
      );
    }
    const sucursal = await tx.sucursal.findFirst({
      where: { id: pedida, empresaId, activa: true },
    });
    if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
    return sucursal.id;
  }

  private async sinUsuarioRepetido<T>(guardar: () => Promise<T>): Promise<T> {
    try {
      return await guardar();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe un usuario con ese nombre');
      }
      throw error;
    }
  }
}
