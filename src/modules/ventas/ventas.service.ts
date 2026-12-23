import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto, Decimal, sumar } from '../../common/dinero.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { describirArticulo, describirMoto } from '../dte/describir.js';
import { EmisionService, type PagoVenta } from '../dte/emision.service.js';
import { calcularFactura, type LineaVenta } from '../dte/factura.js';
import {
  incluirEnVenta,
  type BuscarVentasDto,
  type CrearVentaDto,
  type LineaVentaDto,
} from './ventas.dto.js';

@Injectable()
export class VentasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emision: EmisionService,
  ) {}

  async listar(usuario: UsuarioSesion, filtros: BuscarVentasDto) {
    const where: Prisma.VentaWhereInput = {
      ...alcance(usuario),
      ...(filtros.buscar && {
        lineas: {
          some: {
            descripcion: { contains: filtros.buscar, mode: 'insensitive' },
          },
        },
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.venta.findMany({
        where,
        include: incluirEnVenta,
        orderBy: { id: 'desc' },
        ...aPagina(filtros),
      }),
      this.prisma.venta.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const venta = await this.prisma.venta.findFirst({
      where: { id, ...alcance(usuario) },
      include: incluirEnVenta,
    });
    if (!venta) throw new NotFoundException('Venta no encontrada');
    return venta;
  }

  /** Vende de contado y pide el documento. Se guardan los dos o ninguno. */
  async crear(usuario: UsuarioSesion, dto: CrearVentaDto) {
    const repetida = await this.porClave(usuario, dto.claveIdempotencia);
    if (repetida) return repetida;
    try {
      const id = await this.prisma.$transaction((tx) =>
        this.vender(tx, usuario, dto),
      );
      return await this.obtener(usuario, id);
    } catch (error) {
      // Con doble clic, el segundo choca con lo que ya guardó el primero.
      const primera = await this.porClave(usuario, dto.claveIdempotencia);
      if (primera) return primera;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Esa serie ya se vendió');
      }
      throw error;
    }
  }

  private porClave(usuario: UsuarioSesion, claveIdempotencia: string) {
    return this.prisma.venta.findFirst({
      where: { claveIdempotencia, ...alcance(usuario) },
      include: incluirEnVenta,
    });
  }

  private async vender(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    dto: CrearVentaDto,
  ): Promise<number> {
    const caja = await tx.puntoVenta.findFirst({
      where: {
        id: dto.puntoVentaId,
        activo: true,
        ...alcance(usuario),
        sucursal: { activa: true },
      },
    });
    if (!caja) throw new NotFoundException('Caja no encontrada');
    const { sucursalId, empresaId } = caja;
    if (dto.clienteId !== undefined) {
      const cliente = await tx.cliente.findFirst({
        where: { id: dto.clienteId, ...alcance(usuario) },
      });
      if (!cliente) throw new NotFoundException('Cliente no encontrado');
    }
    const config = await tx.configFiscal.findUnique({ where: { empresaId } });
    if (!config || config.preciosIncluyenIva === null) {
      throw new UnprocessableEntityException(
        'Falta configurar para facturar: si los precios incluyen IVA',
      );
    }

    // Siempre en el mismo orden, para que dos ventas no se bloqueen entre sí.
    const orden = [...dto.lineas].sort(
      (a, b) =>
        (a.motoId ?? 0) - (b.motoId ?? 0) ||
        (a.articuloId ?? 0) - (b.articuloId ?? 0),
    );
    const lineas: (LineaVenta &
      Prisma.VentaLineaUncheckedCreateWithoutVentaInput)[] = [];
    for (const [i, linea] of orden.entries()) {
      const { precio, ...producto } = await this.apartar(tx, sucursalId, linea);
      const descuento = new Decimal(linea.descuento ?? 0);
      if (descuento.gte(precio)) {
        throw new UnprocessableEntityException(
          'El descuento debe ser menor que el precio',
        );
      }
      lineas.push({
        ...producto,
        numero: i + 1,
        cantidad: 1,
        precioUnitario: precio,
        descuento,
        total: precio.minus(descuento),
      });
    }

    const { total } = calcularFactura(lineas, config.preciosIncluyenIva);
    const pagado = sumar(dto.pagos.map((p) => new Decimal(p.monto)));
    if (!pagado.equals(total)) {
      throw new UnprocessableEntityException(
        `Los pagos suman ${aTexto(pagado)} y el total es ${aTexto(total)}`,
      );
    }
    const pagos = dto.pagos.map(({ codigo, monto, referencia }): PagoVenta => ({
      codigo,
      monto,
      referencia: referencia ?? null,
      plazo: null,
      periodo: null,
    }));
    const venta = await tx.venta.create({
      data: {
        empresaId,
        sucursalId,
        puntoVentaId: caja.id,
        usuarioId: usuario.id,
        clienteId: dto.clienteId,
        claveIdempotencia: dto.claveIdempotencia,
        condicion: 1,
        total,
        pagos: pagos as unknown as Prisma.InputJsonArray,
        lineas: { create: lineas },
      },
    });
    const dteId = await this.emision.emitirVenta(
      tx,
      usuario,
      venta.id,
      dto.tipoDocumento ?? '01',
      venta.claveIdempotencia,
    );
    await registrarAuditoria(tx, usuario, {
      accion: 'ventas.crear',
      entidad: 'venta',
      entidadId: venta.id,
      sucursalId,
      detalle: { dteId, total: aTexto(total) },
    });
    return venta.id;
  }

  /** Saca el producto del inventario y devuelve cómo se describe. */
  private async apartar(
    tx: Prisma.TransactionClient,
    sucursalId: number,
    { motoId, articuloId, serie }: LineaVentaDto,
  ) {
    if ((motoId === undefined) === (articuloId === undefined)) {
      throw new BadRequestException(
        'Cada línea lleva motoId o articuloId, solo uno',
      );
    }
    if (motoId !== undefined) {
      // La condición va en el UPDATE por si la moto se vende al mismo tiempo.
      const [moto] = await tx.moto.updateManyAndReturn({
        where: { id: motoId, sucursalId, estado: 'DISPONIBLE' },
        data: { estado: 'VENDIDA' },
        include: { modelo: true },
      });
      const descripcion = describirMoto(moto);
      return { motoId, precio: moto.precio, descripcion };
    }

    if (!serie) {
      throw new BadRequestException('Falta la serie del artículo');
    }
    const [articulo] = await tx.articulo.updateManyAndReturn({
      where: { id: articuloId, sucursalId, activo: true, stock: { gt: 0 } },
      data: { stock: { decrement: 1 } },
    });
    const numeroSerie = serie.toUpperCase();
    const descrito = describirArticulo(articulo, numeroSerie);
    // Una serie repetida choca con el índice único.
    const unidad = await tx.articuloUnidad.create({
      data: {
        empresaId: articulo.empresaId,
        sucursalId,
        articuloId: articulo.id,
        serie: numeroSerie,
        estado: 'VENDIDA',
      },
    });
    return {
      articuloId: articulo.id,
      articuloUnidadId: unidad.id,
      ...descrito,
    };
  }
}
