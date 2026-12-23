import {
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { aTexto } from '../../common/dinero.js';
import { fechaLocal } from '../../common/fechas.js';
import {
  alcance,
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { leerAmbiente } from './ambiente.js';
import { CATALOGOS, exigirCodigo } from './catalogos/catalogos.js';
import {
  CodigoCatalogo,
  ConfigFiscalRespuesta,
  CrearPuntoVentaDto,
  EditarConfigFiscalDto,
  EditarPuntoVentaDto,
  PuntoVentaRespuesta,
  SucursalFiscalActual,
  SucursalFiscalDto,
  SucursalFiscalRespuesta,
} from './configuracion-fiscal.dto.js';

/** La numeración vuelve a 1 cada año. */
const anioActual = () => Number(fechaLocal(new Date()).slice(0, 4));

/** Datos fiscales de la empresa, las sucursales y las cajas. */
@ApiTags('dte')
@Controller('configuracion-fiscal')
export class ConfiguracionFiscalController {
  constructor(private readonly prisma: PrismaService) {}

  /** Lo que sale null no se ha decidido o falta */
  @Get()
  @Permiso('sucursales.editar')
  obtener(
    @UsuarioActual() { empresaId }: UsuarioSesion,
  ): Promise<ConfigFiscalRespuesta> {
    return this.leer(this.prisma, empresaId);
  }

  /** Se aplica a lo que se emita después */
  @Patch()
  @Permiso('sucursales.editar')
  editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: EditarConfigFiscalDto,
  ): Promise<ConfigFiscalRespuesta> {
    const { empresaId } = usuario;
    const { nit, nrc, montoIdentificacion, ...datos } = dto;
    if (dto.codActividad) exigirCodigo('019', dto.codActividad);
    if (montoIdentificacion === null) {
      throw new UnprocessableEntityException(
        'montoIdentificacion no puede ser null',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const antes = await this.leer(tx, empresaId);
      await tx.empresa.update({ where: { id: empresaId }, data: { nit, nrc } });
      const cambios = { ...datos, montoIdentificacion };
      await tx.configFiscal.upsert({
        where: { empresaId },
        create: { ...cambios, empresaId },
        update: cambios,
      });
      const despues = await this.leer(tx, empresaId);
      await registrarAuditoria(tx, usuario, {
        accion: 'configuracion-fiscal.editar',
        entidad: 'configuracion-fiscal',
        entidadId: empresaId,
        detalle: { antes: { ...antes }, despues: { ...despues } },
      });
      return despues;
    });
  }

  /** Los datos fiscales de cada sucursal activa. null es que falta */
  @Get('sucursales')
  @Permiso('sucursales.editar')
  async sucursales(
    @UsuarioActual() usuario: UsuarioSesion,
  ): Promise<SucursalFiscalActual[]> {
    const { empresaId, sucursalId } = alcance(usuario);
    const filas = await this.prisma.sucursal.findMany({
      where: { empresaId, id: sucursalId, activa: true },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        nombre: true,
        direccion: true,
        codigoMh: true,
        tipoEstablecimiento: true,
        codDepartamento: true,
        codMunicipio: true,
        codDistrito: true,
        dteCorrelativos: {
          where: { ambiente: leerAmbiente(process.env), anio: anioActual() },
        },
      },
    });
    return filas.map(({ dteCorrelativos: [numero], ...sucursal }) => ({
      ...sucursal,
      ultimoNumero: numero ? Number(numero.ultimo) : null,
    }));
  }

  @Put('sucursales/:id')
  @Permiso('sucursales.editar')
  async sucursal(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SucursalFiscalDto,
  ): Promise<SucursalFiscalRespuesta> {
    const { ultimoNumero, ...datos } = dto;
    exigirCodigo('009', dto.tipoEstablecimiento);
    exigirCodigo('012', dto.codDepartamento);
    exigirCodigo('013', dto.codMunicipio, dto.codDepartamento);
    exigirCodigo('008', dto.codDistrito, dto.codDepartamento);
    await this.exigirSucursal(usuario, id);
    return this.sinRepetir('Otra sucursal ya tiene ese código', () =>
      this.prisma.$transaction(async (tx) => {
        const sucursal = await tx.sucursal.update({
          where: { id },
          data: datos,
        });
        if (ultimoNumero !== undefined) {
          const subidas = await tx.$executeRaw`
            INSERT INTO "dte_correlativos" ("sucursal_id", "ambiente", "anio", "ultimo")
            VALUES (${id}, ${leerAmbiente(process.env)}, ${anioActual()}, ${ultimoNumero})
            ON CONFLICT ("sucursal_id", "ambiente", "anio")
            DO UPDATE SET "ultimo" = EXCLUDED."ultimo"
            WHERE "dte_correlativos"."ultimo" <= EXCLUDED."ultimo"`;
          if (subidas === 0) {
            throw new ConflictException(
              'Ese número ya se usó: la numeración no puede bajar',
            );
          }
        }
        await registrarAuditoria(tx, usuario, {
          accion: 'configuracion-fiscal.sucursal',
          entidad: 'sucursal',
          entidadId: id,
          sucursalId: id,
          detalle: { ...dto },
        });
        return {
          id,
          nombre: sucursal.nombre,
          codigoMh: sucursal.codigoMh,
          tipoEstablecimiento: sucursal.tipoEstablecimiento,
          codDepartamento: sucursal.codDepartamento,
          codMunicipio: sucursal.codMunicipio,
          codDistrito: sucursal.codDistrito,
        };
      }),
    );
  }

  /**
   * Códigos de Hacienda, como "019" para las actividades económicas. Son
   * públicos y el vendedor los necesita para la dirección del cliente.
   */
  @Get('catalogos/:catalogo')
  @Permiso('clientes.ver')
  catalogo(@Param('catalogo') catalogo: string): CodigoCatalogo[] {
    const filas = CATALOGOS.filter((fila) => fila[0] === catalogo);
    if (filas.length === 0) {
      throw new NotFoundException('Catálogo no encontrado');
    }
    return filas.map(([, grupo, codigo, valor]) => ({ codigo, valor, grupo }));
  }

  @Get('puntos-venta')
  @Permiso('facturas.ver')
  puntosVenta(
    @UsuarioActual() usuario: UsuarioSesion,
  ): Promise<PuntoVentaRespuesta[]> {
    return this.prisma.puntoVenta.findMany({
      where: alcance(usuario),
      omit: { empresaId: true },
      orderBy: [{ sucursalId: 'asc' }, { codigoMh: 'asc' }],
    });
  }

  @Post('puntos-venta')
  @Permiso('sucursales.editar')
  async crearPuntoVenta(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearPuntoVentaDto,
  ): Promise<PuntoVentaRespuesta> {
    await this.exigirSucursal(usuario, dto.sucursalId);
    return this.sinRepetir(
      'Esa sucursal ya tiene una caja con ese código',
      () =>
        this.prisma.$transaction(async (tx) => {
          const { empresaId: _, ...punto } = await tx.puntoVenta.create({
            data: { ...dto, empresaId: usuario.empresaId },
          });
          await registrarAuditoria(tx, usuario, {
            accion: 'puntos-venta.crear',
            entidad: 'punto-venta',
            entidadId: punto.id,
            sucursalId: dto.sucursalId,
            detalle: { codigoMh: dto.codigoMh },
          });
          return punto;
        }),
    );
  }

  @Patch('puntos-venta/:id')
  @Permiso('sucursales.editar')
  async editarPuntoVenta(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarPuntoVentaDto,
  ): Promise<PuntoVentaRespuesta> {
    if (dto.nombre === null || dto.activo === null) {
      throw new UnprocessableEntityException(
        'nombre y activo no pueden ser null',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const antes = await tx.puntoVenta.findFirst({
        where: { id, ...alcance(usuario) },
      });
      if (!antes) throw new NotFoundException('Caja no encontrada');
      const { empresaId: _, ...punto } = await tx.puntoVenta.update({
        where: { id },
        data: { nombre: dto.nombre, activo: dto.activo },
      });
      await registrarAuditoria(tx, usuario, {
        accion: 'puntos-venta.editar',
        entidad: 'punto-venta',
        entidadId: id,
        sucursalId: punto.sucursalId,
        detalle: {
          antes: { nombre: antes.nombre, activo: antes.activo },
          despues: { nombre: punto.nombre, activo: punto.activo },
        },
      });
      return punto;
    });
  }

  private async exigirSucursal(usuario: UsuarioSesion, id: number) {
    const { empresaId, sucursalId } = alcance(usuario);
    const sucursal = await this.prisma.sucursal.findFirst({
      where: { id, empresaId },
    });
    if (!sucursal || (sucursalId !== undefined && sucursalId !== id)) {
      throw new NotFoundException('Sucursal no encontrada');
    }
  }

  private async sinRepetir<T>(mensaje: string, hacer: () => Promise<T>) {
    try {
      return await hacer();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(mensaje);
      }
      throw error;
    }
  }

  private async leer(
    tx: Prisma.TransactionClient,
    empresaId: number,
  ): Promise<ConfigFiscalRespuesta> {
    const { nit, nrc, configFiscal } = await tx.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      include: { configFiscal: true },
    });
    return {
      nit,
      nrc,
      razonSocial: configFiscal?.razonSocial ?? null,
      nombreComercial: configFiscal?.nombreComercial ?? null,
      codActividad: configFiscal?.codActividad ?? null,
      telefono: configFiscal?.telefono ?? null,
      correo: configFiscal?.correo ?? null,
      montoIdentificacion: configFiscal
        ? aTexto(configFiscal.montoIdentificacion)
        : '25000.00',
      preciosIncluyenIva: configFiscal?.preciosIncluyenIva ?? null,
      gastosIncluyenIva: configFiscal?.gastosIncluyenIva ?? null,
      momentoIvaInteres: configFiscal?.momentoIvaInteres ?? null,
      tasasIncluyenIva: configFiscal?.tasasIncluyenIva ?? null,
      tratamientoMora: configFiscal?.tratamientoMora ?? null,
    };
  }
}
