import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  borrarFoto,
  guardarFoto,
  type ArchivoSubido,
} from '../../common/archivos.js';
import type { UsuarioSesion } from '../../common/sesion.js';
import { Prisma, type Marca } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import type { MarcaRespuesta } from './marcas.dto.js';

const CARPETA = 'marcas';
const CARPETA_MODELOS = 'modelos';

@Injectable()
export class MarcasService {
  constructor(private readonly prisma: PrismaService) {}

  listar({ empresaId }: UsuarioSesion): Promise<MarcaRespuesta[]> {
    return this.consultar(this.prisma, empresaId);
  }

  crear(usuario: UsuarioSesion, nombre: string): Promise<MarcaRespuesta> {
    return this.sinRepetir(() =>
      this.prisma.$transaction(async (tx) => {
        const { id } = await tx.marca.create({
          data: { empresaId: usuario.empresaId, nombre },
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'marcas.crear',
          entidad: 'marca',
          entidadId: id,
        });
        return this.una(tx, usuario, id);
      }),
    );
  }

  editar(
    usuario: UsuarioSesion,
    id: number,
    nombre: string,
  ): Promise<MarcaRespuesta> {
    return this.sinRepetir(() =>
      this.prisma.$transaction(async (tx) => {
        const { empresaId } = usuario;
        const antes = await this.bloquear(tx, usuario, id);
        await tx.marca.update({ where: { id }, data: { nombre } });
        await tx.$executeRaw`
          UPDATE modelos SET marca = ${nombre}
          WHERE empresa_id = ${empresaId}
            AND lower(marca) = lower(${antes.nombre})`;
        await registrarAuditoria(tx, usuario, {
          accion: 'marcas.editar',
          entidad: 'marca',
          entidadId: id,
          detalle: { antes: antes.nombre, despues: nombre },
        });
        return this.una(tx, usuario, id);
      }),
    );
  }

  async eliminar(usuario: UsuarioSesion, id: number): Promise<void> {
    const { logo, fotos } = await this.prisma.$transaction(async (tx) => {
      const marca = await this.bloquear(tx, usuario, id);
      const { motos, modelosWeb } = await this.una(tx, usuario, id);
      if (motos > 0) {
        throw new ConflictException('No se elimina una marca con motos');
      }
      // Una moto por encargo no tiene unidades, pero su ficha sale en la web.
      if (modelosWeb > 0) {
        throw new ConflictException(
          'No se elimina una marca con modelos para la web',
        );
      }
      const modelos = await tx.$queryRaw<{ nombre: string; fotos: string[] }[]>`
        DELETE FROM modelos
        WHERE empresa_id = ${usuario.empresaId}
          AND lower(marca) = lower(${marca.nombre})
        RETURNING nombre, fotos`;
      await tx.marca.delete({ where: { id } });
      await registrarAuditoria(tx, usuario, {
        accion: 'marcas.eliminar',
        entidad: 'marca',
        entidadId: id,
        detalle: {
          nombre: marca.nombre,
          modelos: modelos.map((m) => m.nombre),
        },
      });
      return { logo: marca.logoUrl, fotos: modelos.flatMap((m) => m.fotos) };
    });
    await borrarFoto(CARPETA, logo);
    for (const ruta of fotos) await borrarFoto(CARPETA_MODELOS, ruta);
  }

  async cambiarLogo(
    usuario: UsuarioSesion,
    id: number,
    archivo: ArchivoSubido | undefined,
  ): Promise<MarcaRespuesta> {
    await this.una(this.prisma, usuario, id);
    const logoUrl = await guardarFoto(CARPETA, id, archivo, 'logo');
    let anterior: string | null;
    try {
      anterior = await this.prisma.$transaction(async (tx) => {
        const antes = await this.bloquear(tx, usuario, id);
        await tx.marca.update({ where: { id }, data: { logoUrl } });
        await registrarAuditoria(tx, usuario, {
          accion: 'marcas.logo',
          entidad: 'marca',
          entidadId: id,
        });
        return antes.logoUrl;
      });
    } catch (error) {
      await borrarFoto(CARPETA, logoUrl);
      throw error;
    }
    await borrarFoto(CARPETA, anterior);
    return this.una(this.prisma, usuario, id);
  }

  private consultar(
    tx: Prisma.TransactionClient,
    empresaId: number,
    id?: number,
  ) {
    return tx.$queryRaw<MarcaRespuesta[]>`
      SELECT m.id, m.nombre, m.logo_url AS "logoUrl",
             count(DISTINCT x.id)::int AS modelos,
             count(DISTINCT x.id) FILTER (WHERE x.clave IS NOT NULL)::int
               AS "modelosWeb",
             count(t.id)::int AS motos
      FROM marcas m
      LEFT JOIN modelos x ON x.empresa_id = m.empresa_id
        AND lower(x.marca) = lower(m.nombre)
      LEFT JOIN motos t ON t.modelo_id = x.id
      WHERE m.empresa_id = ${empresaId}
        ${id === undefined ? Prisma.empty : Prisma.sql`AND m.id = ${id}`}
      GROUP BY m.id
      ORDER BY lower(m.nombre)`;
  }

  private async una(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
    id: number,
  ) {
    const [marca] = await this.consultar(tx, empresaId, id);
    if (!marca) throw new NotFoundException('Marca no encontrada');
    return marca;
  }

  /** Mientras dura, nadie registra una moto con esta marca (modeloDe). */
  private async bloquear(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
    id: number,
  ): Promise<Marca> {
    await tx.$queryRaw`SELECT id FROM marcas WHERE id = ${id} FOR UPDATE`;
    const marca = await tx.marca.findFirst({ where: { id, empresaId } });
    if (!marca) throw new NotFoundException('Marca no encontrada');
    return marca;
  }

  private async sinRepetir<T>(guardar: () => Promise<T>): Promise<T> {
    try {
      return await guardar();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe esa marca');
      }
      throw error;
    }
  }
}
