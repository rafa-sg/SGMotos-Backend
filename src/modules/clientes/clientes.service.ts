import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina, type PaginaDto } from '../../common/validacion.js';
import { Prisma, type Cliente } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { registrarAuditoria } from '../auditoria/auditoria.js';
import type { DatosClienteDto, EditarClienteDto } from './clientes.dto.js';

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

  /** Se llama dentro de la transacción que crea la cotización. */
  async crear(
    tx: Prisma.TransactionClient,
    usuario: UsuarioSesion,
    sucursalId: number,
    datos: DatosClienteDto,
  ): Promise<Cliente> {
    const cliente = await this.sinDuiRepetido(() =>
      tx.cliente.create({ data: { ...datos, sucursalId } }),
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
      });
      if (!actual) throw new NotFoundException('Cliente no encontrado');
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
