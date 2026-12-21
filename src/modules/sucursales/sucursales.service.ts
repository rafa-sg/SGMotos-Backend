import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  carpetaArchivos,
  extensionDeImagen,
  RUTA_ARCHIVOS,
  TAMANO_MAXIMO_FOTO,
  type ArchivoSubido,
} from '../../common/archivos.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { Prisma, type Sucursal } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import type { CrearSucursalDto, EditarSucursalDto } from './sucursales.dto.js';

const CARPETA = 'sucursales';

@Injectable()
export class SucursalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Quien ve todas, también las ocultas e inactivas. Los demás, la suya. */
  listar(usuario: UsuarioSesion) {
    const { empresaId, sucursalId } = alcance(usuario);
    return this.prisma.sucursal.findMany({
      where: {
        empresaId,
        ...(sucursalId !== undefined && { id: sucursalId, activa: true }),
      },
      orderBy: { id: 'asc' },
    });
  }

  /** Las que muestra la página pública. */
  publicas(empresaId?: number) {
    return this.prisma.sucursal.findMany({
      where: {
        empresaId: empresaId ?? Number(this.config.get('EMPRESA_WEB_ID', 1)),
        activa: true,
        visibleEnWeb: true,
      },
      orderBy: { id: 'asc' },
    });
  }

  crear(usuario: UsuarioSesion, dto: CrearSucursalDto) {
    return this.sinNombreRepetido(() =>
      this.prisma.$transaction(async (tx) => {
        const sucursal = await tx.sucursal.create({
          data: { ...dto, empresaId: usuario.empresaId },
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'sucursales.crear',
          entidad: 'sucursal',
          entidadId: sucursal.id,
        });
        return sucursal;
      }),
    );
  }

  editar(usuario: UsuarioSesion, id: number, dto: EditarSucursalDto) {
    if (
      dto.nombre === null ||
      dto.visibleEnWeb === null ||
      dto.activa === null
    ) {
      throw new UnprocessableEntityException(
        'nombre, visibleEnWeb y activa no pueden ser null',
      );
    }
    return this.sinNombreRepetido(() =>
      this.prisma.$transaction(async (tx) => {
        await this.propia(tx, usuario, id);
        const sucursal = await tx.sucursal.update({ where: { id }, data: dto });
        await registrarAuditoria(tx, usuario, {
          accion: 'sucursales.editar',
          entidad: 'sucursal',
          entidadId: id,
          detalle: { cambios: { ...dto } },
        });
        return sucursal;
      }),
    );
  }

  /** Solo se borra si nunca se usó. Si tiene datos, se oculta o desactiva. */
  async eliminar(usuario: UsuarioSesion, id: number) {
    let foto: string | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        foto = (await this.propia(tx, usuario, id)).fotoUrl;
        await tx.sucursal.delete({ where: { id } });
        await registrarAuditoria(tx, usuario, {
          accion: 'sucursales.eliminar',
          entidad: 'sucursal',
          entidadId: id,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'La sucursal tiene usuarios, motos, clientes u operaciones. Ocúltala de la web o desactívala',
        );
      }
      throw error;
    }
    await this.borrarArchivo(foto);
  }

  async guardarFoto(
    usuario: UsuarioSesion,
    id: number,
    archivo: ArchivoSubido | undefined,
  ): Promise<string> {
    if (!archivo) throw new UnprocessableEntityException('Falta el campo foto');
    if (archivo.size > TAMANO_MAXIMO_FOTO) {
      throw new UnprocessableEntityException('La foto pesa más de 5 MB');
    }
    const extension = extensionDeImagen(archivo.buffer);
    if (!extension) {
      throw new UnprocessableEntityException(
        'La foto debe ser JPG, PNG o WebP',
      );
    }

    const anterior = (await this.propia(this.prisma, usuario, id)).fotoUrl;
    const nombre = `${id}-${randomUUID()}.${extension}`;
    const carpeta = join(carpetaArchivos(), CARPETA);
    await mkdir(carpeta, { recursive: true });
    await writeFile(join(carpeta, nombre), archivo.buffer);

    const fotoUrl = `${RUTA_ARCHIVOS}/${CARPETA}/${nombre}`;
    await this.prisma.$transaction(async (tx) => {
      await tx.sucursal.update({ where: { id }, data: { fotoUrl } });
      await registrarAuditoria(tx, usuario, {
        accion: 'sucursales.foto',
        entidad: 'sucursal',
        entidadId: id,
      });
    });
    await this.borrarArchivo(anterior);
    return fotoUrl;
  }

  private async propia(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
    id: number,
  ): Promise<Sucursal> {
    const sucursal = await tx.sucursal.findFirst({ where: { id, empresaId } });
    if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
    return sucursal;
  }

  /** basename evita que una ruta guardada apunte fuera de la carpeta. */
  private async borrarArchivo(fotoUrl: string | null) {
    // Las de /img/ las sirve el frontend: no son archivos de la API.
    if (!fotoUrl?.startsWith(`${RUTA_ARCHIVOS}/${CARPETA}/`)) return;
    await rm(join(carpetaArchivos(), CARPETA, basename(fotoUrl)), {
      force: true,
    });
  }

  private async sinNombreRepetido<T>(guardar: () => Promise<T>): Promise<T> {
    try {
      return await guardar();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe una sucursal con ese nombre');
      }
      throw error;
    }
  }
}
