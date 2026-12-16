import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina, type PaginaDto } from '../../common/validacion.js';
import { Prisma, type Cliente } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import { sucursalParaCrear } from '../sucursales/sucursal-para-crear.js';
import type {
  CrearClienteDto,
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

  async listar(usuario: UsuarioSesion, filtros: PaginaDto) {
    const where: Prisma.ClienteWhereInput = {
      ...alcance(usuario),
      ...(filtros.buscar && buscarCliente(filtros.buscar)),
    };
    const [datos, total] = await Promise.all([
      this.prisma.cliente.findMany({
        where,
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        ...aPagina(filtros),
      }),
      this.prisma.cliente.count({ where }),
    ]);
    return { datos, total };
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
