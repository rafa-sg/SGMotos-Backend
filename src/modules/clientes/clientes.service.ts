import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { aTexto, CERO, sumar } from '../../common/dinero.js';
import { fechaATexto, hoy, sumarDias } from '../../common/fechas.js';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import { Prisma, type Cliente } from '../../generated/prisma/client.js';
import { aCliente } from './clientes.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { estadoDeCuenta } from '../contratos/estado-de-cuenta.js';
import { exigirCodigo } from '../dte/catalogos/catalogos.js';
import { sucursalParaCrear } from '../sucursales/sucursal-para-crear.js';
import type {
  BuscarClientesDto,
  ClienteConResumen,
  CrearClienteDto,
  EstadoPago,
  ResumenPago,
  DatosClienteDto,
  EditarClienteDto,
} from './clientes.dto.js';

export const buscarCliente = (texto: string): Prisma.ClienteWhereInput => ({
  OR: [
    { nombre: { contains: texto, mode: 'insensitive' } },
    { dui: { contains: texto } },
    { celular: { contains: texto } },
  ],
});

@Injectable()
export class ClientesService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(
    usuario: UsuarioSesion,
    filtros: BuscarClientesDto,
  ): Promise<{ datos: ClienteConResumen[]; total: number }> {
    const fecha = hoy();
    const alcanzado = alcance(usuario);
    const where: Prisma.ClienteWhereInput = {
      AND: [
        alcanzado,
        filtros.buscar ? buscarCliente(filtros.buscar) : {},
        filtros.estadoPago
          ? this.conEstado(filtros.estadoPago, fecha, filtros.dias ?? 7)
          : {},
      ],
    };
    const [clientes, total] = await Promise.all([
      this.prisma.cliente.findMany({
        where,
        include: {
          contratos: {
            where: { ...alcanzado, estado: 'FIRMADO' },
            include: { cuotas: { orderBy: { numero: 'asc' } } },
          },
        },
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        ...aPagina(filtros),
      }),
      this.prisma.cliente.count({ where }),
    ]);
    const dias = filtros.dias ?? 7;
    return {
      datos: clientes.map(({ contratos, ...cliente }) => ({
        ...aCliente(cliente),
        resumen: resumenDe(contratos, fecha, dias),
      })),
      total,
    };
  }

  /**
   * Los mismos criterios que resumenDe, en la consulta. Una cuota está impaga
   * mientras le falte capital, porque el capital se cubre al final.
   */
  private conEstado(
    estado: EstadoPago,
    fecha: Date,
    dias: number,
  ): Prisma.ClienteWhereInput {
    const impaga = { capitalPagado: { lt: this.prisma.cuota.fields.capital } };
    const contrato = (cuotas?: Prisma.CuotaWhereInput) => ({
      contratos: {
        some: {
          estado: 'FIRMADO' as const,
          ...(cuotas && { cuotas: { some: { ...impaga, ...cuotas } } }),
        },
      },
    });
    const enMora = contrato({ fechaVencimiento: { lt: fecha } });
    const porVencer = contrato({
      fechaVencimiento: { gte: fecha, lte: sumarDias(fecha, dias) },
    });
    switch (estado) {
      case 'EN_MORA':
        return enMora;
      case 'POR_VENCER':
        return { AND: [porVencer, { NOT: enMora }] };
      case 'AL_DIA':
        return { AND: [contrato(), { NOT: enMora }, { NOT: porVencer }] };
      case 'SIN_CONTRATO':
        return { NOT: contrato() };
    }
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const cliente = await this.prisma.cliente.findFirst({
      where: { id, ...alcance(usuario) },
    });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');
    return cliente;
  }

  registrar(usuario: UsuarioSesion, dto: CrearClienteDto) {
    const { sucursalId, ...datos } = dto;
    return this.prisma.$transaction(async (tx) =>
      this.crear(
        tx,
        usuario,
        await sucursalParaCrear(tx, usuario, sucursalId),
        datos,
      ),
    );
  }

  /** También la usa la cotización, dentro de su propia transacción. */
  async crear(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    sucursalId: number,
    datos: DatosClienteDto,
  ): Promise<Cliente> {
    exigirCodigosFiscales(datos);
    const cliente = await this.sinDuiRepetido(() =>
      tx.cliente.create({
        data: { ...datos, empresaId: usuario.empresaId, sucursalId },
      }),
    );
    await registrarAuditoria(tx, usuario, {
      accion: 'clientes.crear',
      entidad: 'cliente',
      entidadId: cliente.id,
      sucursalId,
    });
    return cliente;
  }

  editar(usuario: UsuarioSesion, id: number, datos: EditarClienteDto) {
    return this.prisma.$transaction(async (tx) => {
      const actual = await tx.cliente.findFirst({
        where: { id, ...alcance(usuario) },
        include: { _count: { select: { contratos: true } } },
      });
      if (!actual) throw new NotFoundException('Cliente no encontrado');
      if (datos.dui === null && actual._count.contratos > 0) {
        throw new UnprocessableEntityException(
          'No se puede quitar el DUI de un cliente con contrato',
        );
      }
      exigirCodigosFiscales({ ...actual, ...sinOmitidos(datos) });
      const cliente = await this.sinDuiRepetido(() =>
        tx.cliente.update({ where: { id }, data: datos }),
      );
      await registrarAuditoria(tx, usuario, {
        accion: 'clientes.editar',
        entidad: 'cliente',
        entidadId: id,
        sucursalId: cliente.sucursalId,
        detalle: { campos: Object.keys(datos) },
      });
      return cliente;
    });
  }

  private async sinDuiRepetido<T>(guardar: () => Promise<T>): Promise<T> {
    try {
      return await guardar();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe un cliente con ese DUI');
      }
      throw error;
    }
  }
}

const sinOmitidos = <T extends object>(datos: T) =>
  Object.fromEntries(
    Object.entries(datos).filter(([, valor]) => valor !== undefined),
  ) as Partial<T>;

function exigirCodigosFiscales(
  c: Partial<
    Pick<
      Cliente,
      'codActividad' | 'codDepartamento' | 'codMunicipio' | 'codDistrito'
    >
  >,
) {
  if (c.codActividad) exigirCodigo('019', c.codActividad);
  const lugar = [c.codDepartamento, c.codMunicipio, c.codDistrito];
  if (!lugar.some(Boolean)) return;
  if (!c.codDepartamento || !c.codMunicipio || !c.codDistrito) {
    throw new UnprocessableEntityException(
      'El departamento, el municipio y el distrito van juntos',
    );
  }
  exigirCodigo('012', c.codDepartamento);
  exigirCodigo('013', c.codMunicipio, c.codDepartamento);
  exigirCodigo('008', c.codDistrito, c.codDepartamento);
}

type ContratoParaResumen = Parameters<typeof estadoDeCuenta>[0];

/** Resumen de los contratos vigentes de un cliente. */
export function resumenDe(
  contratos: ContratoParaResumen[],
  fecha: Date,
  dias: number,
): ResumenPago {
  const cuentas = contratos.map((c) => estadoDeCuenta(c, fecha));
  const proximas = cuentas
    .map((c) => c.proxima)
    .filter((p) => p !== null)
    .sort(
      (a, b) =>
        a.cuota.fechaVencimiento.getTime() - b.cuota.fechaVencimiento.getTime(),
    );
  const proxima = proximas[0] ?? null;
  const limite = sumarDias(fecha, dias);
  const estadoPago: EstadoPago =
    contratos.length === 0
      ? 'SIN_CONTRATO'
      : cuentas.some((c) => c.atrasadas.length > 0)
        ? 'EN_MORA'
        : proxima && proxima.cuota.fechaVencimiento <= limite
          ? 'POR_VENCER'
          : 'AL_DIA';
  return {
    estadoPago,
    contratosActivos: contratos.length,
    saldo: aTexto(sumar(cuentas.map((c) => c.totalPendiente))),
    exigibleHoy: aTexto(sumar(cuentas.map((c) => c.exigibleHoy))),
    diasAtraso: Math.max(0, ...cuentas.map((c) => c.diasAtraso)),
    proximaCuota: proxima && {
      fechaVencimiento: fechaATexto(proxima.cuota.fechaVencimiento),
      totalPendiente: aTexto(proxima.total ?? CERO),
    },
  };
}
