import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  borrarFoto,
  guardarFoto,
  type ArchivoSubido,
} from '../../common/archivos.js';
import { aTexto } from '../../common/dinero.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import type {
  ArticuloCatalogo,
  Existencia,
  MotoCatalogo,
} from './catalogo.dto.js';
import type { MarcaCatalogo } from './marcas.dto.js';
import {
  aModelo,
  MAXIMO_FOTOS,
  type EditarModeloDto,
  type ModeloRespuesta,
} from './modelos.dto.js';

const CARPETA = 'modelos';

/** "Cocina GRS con horno" → "cocina-grs-con-horno" */
export const aClave = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

@Injectable()
export class CatalogoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ---- Panel -------------------------------------------------------------

  async modelos(usuario: UsuarioSesion): Promise<ModeloRespuesta[]> {
    const [modelos, conteo] = await Promise.all([
      this.prisma.modelo.findMany({
        where: { empresaId: usuario.empresaId },
        orderBy: [{ marca: 'asc' }, { nombre: 'asc' }],
      }),
      this.disponibles(usuario),
    ]);
    return modelos.map((m) => aModelo(m, conteo.get(m.id) ?? 0));
  }

  async modelo(usuario: UsuarioSesion, id: number): Promise<ModeloRespuesta> {
    const modelo = await this.propio(this.prisma, usuario, id);
    const conteo = await this.disponibles(usuario, id);
    return aModelo(modelo, conteo.get(id) ?? 0);
  }

  async editar(usuario: UsuarioSesion, id: number, dto: EditarModeloDto) {
    if (dto.visibleEnWeb === null || dto.fotos === null) {
      throw new UnprocessableEntityException(
        'visibleEnWeb y fotos no pueden ser null',
      );
    }
    const { specs, ...resto } = dto;
    if (specs && Object.values(specs).some((v) => typeof v !== 'string')) {
      throw new UnprocessableEntityException('specs lleva solo textos');
    }
    let quitadas: string[] = [];
    try {
      await this.prisma.$transaction(async (tx) => {
        const actual = await this.propio(tx, usuario, id, true);
        if (dto.fotos) {
          if (dto.fotos.some((f) => !actual.fotos.includes(f))) {
            throw new UnprocessableEntityException(
              'fotos solo puede reordenar o quitar las que ya tiene',
            );
          }
          quitadas = actual.fotos.filter((f) => !dto.fotos!.includes(f));
          resto.fotos = [...new Set(dto.fotos)];
        }
        await tx.modelo.update({
          where: { id },
          data: {
            ...resto,
            ...(specs !== undefined && {
              specs: specs === null ? Prisma.DbNull : specs,
            }),
          },
        });
        await registrarAuditoria(tx, usuario, {
          accion: 'modelos.editar',
          entidad: 'modelo',
          entidadId: id,
          detalle: { campos: Object.keys(dto) },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Otro modelo ya usa esa clave');
      }
      throw error;
    }
    for (const ruta of quitadas) await borrarFoto(CARPETA, ruta);
    return this.modelo(usuario, id);
  }

  async agregarFoto(
    usuario: UsuarioSesion,
    id: number,
    archivo: ArchivoSubido | undefined,
  ) {
    const actual = await this.propio(this.prisma, usuario, id);
    if (actual.fotos.length >= MAXIMO_FOTOS) {
      throw new UnprocessableEntityException(
        `Un modelo tiene como máximo ${MAXIMO_FOTOS} fotos`,
      );
    }
    const ruta = await guardarFoto(CARPETA, id, archivo);
    await this.prisma.$transaction(async (tx) => {
      // Se agrega en la base, no sobre la lista leída antes.
      await tx.modelo.update({
        where: { id },
        data: { fotos: { push: ruta } },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'modelos.foto',
        entidad: 'modelo',
        entidadId: id,
      });
    });
    return this.modelo(usuario, id);
  }

  async quitarFoto(usuario: UsuarioSesion, id: number, ruta: string) {
    await this.prisma.$transaction(async (tx) => {
      const actual = await this.propio(tx, usuario, id, true);
      if (!actual.fotos.includes(ruta)) {
        throw new NotFoundException('El modelo no tiene esa foto');
      }
      await tx.modelo.update({
        where: { id },
        data: { fotos: actual.fotos.filter((f) => f !== ruta) },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'modelos.quitar-foto',
        entidad: 'modelo',
        entidadId: id,
      });
    });
    await borrarFoto(CARPETA, ruta);
    return this.modelo(usuario, id);
  }

  private async propio(
    tx: Prisma.TransactionClient,
    { empresaId }: UsuarioSesion,
    id: number,
    bloquear = false,
  ) {
    // Bloquea la fila para que dos cambios de fotos no se pisen.
    if (bloquear) {
      await tx.$queryRaw`SELECT id FROM modelos WHERE id = ${id} FOR UPDATE`;
    }
    const modelo = await tx.modelo.findFirst({ where: { id, empresaId } });
    if (!modelo) throw new NotFoundException('Modelo no encontrado');
    return modelo;
  }

  private async disponibles(usuario: UsuarioSesion, modeloId?: number) {
    const filas = await this.prisma.moto.groupBy({
      by: ['modeloId'],
      where: { ...alcance(usuario), estado: 'DISPONIBLE', modeloId },
      _count: true,
    });
    return new Map(filas.map((f) => [f.modeloId, f._count]));
  }

  // ---- Web pública -------------------------------------------------------

  private empresa(empresaId?: number) {
    return empresaId ?? Number(this.config.get('EMPRESA_WEB_ID', 1));
  }

  async motosPublicas(empresaId?: number): Promise<MotoCatalogo[]> {
    const empresa = this.empresa(empresaId);
    const modelos = await this.prisma.modelo.findMany({
      where: { empresaId: empresa, visibleEnWeb: true, clave: { not: null } },
      include: {
        motos: {
          where: {
            estado: 'DISPONIBLE',
            sucursal: { activa: true, visibleEnWeb: true },
          },
          select: { sucursal: { select: { id: true, nombre: true } } },
        },
      },
      orderBy: [{ marca: 'asc' }, { nombre: 'asc' }],
    });
    return modelos.map((m) => ({
      id: m.id,
      clave: m.clave!,
      marca: m.marca,
      nombre: m.nombre,
      categoria: m.categoria,
      cc: m.cc,
      precio: m.precioWeb && aTexto(m.precioWeb),
      antes: m.precioAntes && aTexto(m.precioAntes),
      specs: m.specs as Record<string, string> | null,
      fotos: m.fotos,
      existencias: contar(m.motos.map((x) => ({ ...x.sucursal, cantidad: 1 }))),
    }));
  }

  marcasPublicas(empresaId?: number): Promise<MarcaCatalogo[]> {
    return this.prisma.marca.findMany({
      where: { empresaId: this.empresa(empresaId) },
      select: { id: true, nombre: true, logoUrl: true },
      orderBy: { nombre: 'asc' },
    });
  }

  async articulosPublicos(empresaId?: number): Promise<ArticuloCatalogo[]> {
    const articulos = await this.prisma.articulo.findMany({
      where: {
        empresaId: this.empresa(empresaId),
        activo: true,
        sucursal: { activa: true, visibleEnWeb: true },
      },
      include: { sucursal: { select: { id: true, nombre: true } } },
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }, { sucursalId: 'asc' }],
    });
    const grupos = new Map<string, typeof articulos>();
    for (const a of articulos) {
      const llave = [a.categoria, a.nombre, a.marca ?? '']
        .map((t) => t.toLowerCase())
        .join('|');
      grupos.set(llave, [...(grupos.get(llave) ?? []), a]);
    }
    const claves = new Set<string>();
    return [...grupos.values()].map((grupo) => {
      const [a] = grupo;
      // Si dos marcas comparten nombre, la clave lleva también la marca.
      let clave = aClave(a.nombre);
      if (claves.has(clave)) clave = aClave(`${a.nombre} ${a.marca ?? ''}`);
      claves.add(clave);
      const precios = grupo
        .map((x) => x.precio)
        .filter((p) => p !== null)
        .sort((x, y) => x.comparedTo(y));
      return {
        clave,
        categoria: a.categoria,
        nombre: a.nombre,
        marca: a.marca,
        precio: precios[0] ? aTexto(precios[0]) : null,
        fotos: [
          ...new Set(grupo.map((x) => x.fotoUrl).filter((f) => f !== null)),
        ],
        existencias: contar(
          grupo.map((x) => ({ ...x.sucursal, cantidad: x.stock })),
        ),
      };
    });
  }
}

/** Suma por sucursal y deja solo las que tienen unidades. */
function contar(
  filas: { id: number; nombre: string; cantidad: number }[],
): Existencia[] {
  const porSucursal = new Map<number, Existencia>();
  for (const { id, nombre, cantidad } of filas) {
    const actual = porSucursal.get(id) ?? {
      sucursalId: id,
      sucursal: nombre,
      disponibles: 0,
    };
    actual.disponibles += cantidad;
    porSucursal.set(id, actual);
  }
  return [...porSucursal.values()]
    .filter((e) => e.disponibles > 0)
    .sort((a, b) => a.sucursalId - b.sucursalId);
}
