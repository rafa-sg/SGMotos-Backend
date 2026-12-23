import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { alcance, type UsuarioSesion } from '../../common/sesion.js';
import { aPagina } from '../../common/validacion.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { BuscarDteDto, RegistrarEntregaDto } from './dte.dto.js';
import { archivoFirmado } from './json-dte.js';
import { pdfDte } from './pdf.js';

/** Consulta y entrega de los documentos. Los crea EmisionService. */
@Injectable()
export class DteService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(usuario: UsuarioSesion, filtros: BuscarDteDto) {
    const where: Prisma.DteWhereInput = {
      ...alcance(usuario),
      estado: filtros.estado,
      tipoDte: filtros.tipoDte,
      ...(filtros.buscar && {
        OR: [
          { numeroControl: { contains: filtros.buscar, mode: 'insensitive' } },
          {
            cliente: {
              nombre: { contains: filtros.buscar, mode: 'insensitive' },
            },
          },
        ],
      }),
    };
    const [datos, total] = await Promise.all([
      this.prisma.dte.findMany({
        where,
        include: { cliente: true },
        orderBy: { id: 'desc' },
        ...aPagina(filtros),
      }),
      this.prisma.dte.count({ where }),
    ]);
    return { datos, total };
  }

  async obtener(usuario: UsuarioSesion, id: number) {
    const dte = await this.prisma.dte.findFirst({
      where: { id, ...alcance(usuario) },
      include: {
        cliente: true,
        relacionados: true,
        transmisiones: { orderBy: { id: 'asc' } },
        entregas: { orderBy: { id: 'asc' } },
        eventos: { include: { evento: true }, orderBy: { eventoId: 'asc' } },
        reemplazos: { orderBy: { id: 'asc' }, select: { id: true } },
      },
    });
    if (!dte) throw new NotFoundException('Documento no encontrado');
    return dte;
  }

  /** Con sello, o transitorio: firmado en contingencia (Normativa 11.2). */
  private async entregable(usuario: UsuarioSesion, id: number) {
    const dte = await this.obtener(usuario, id);
    const transitorio =
      dte.tipoContingencia !== null &&
      dte.documentoFirmado !== null &&
      dte.estado !== 'RECHAZADO';
    if (!dte.selloRecepcion && !transitorio) {
      throw new ConflictException('El documento todavía no tiene sello');
    }
    return { ...dte, codigo: dte.codigoGeneracion.toUpperCase() };
  }

  async archivoJson(usuario: UsuarioSesion, id: number) {
    const dte = await this.entregable(usuario, id);
    return { nombre: `${dte.codigo}.json`, contenido: archivoFirmado(dte) };
  }

  async archivoPdf(usuario: UsuarioSesion, id: number) {
    const dte = await this.entregable(usuario, id);
    return {
      nombre: `${dte.codigo}.pdf`,
      contenido: await pdfDte(
        dte.documento!,
        dte.selloRecepcion,
        dte.estado === 'INVALIDADO',
      ),
    };
  }

  /** Deja prueba de que el documento se entregó al cliente. */
  async registrarEntrega(
    usuario: UsuarioSesion,
    id: number,
    dto: RegistrarEntregaDto,
  ) {
    await this.entregable(usuario, id);
    await this.prisma.dteEntrega.create({
      data: { ...dto, dteId: id, exitosa: true, usuarioId: usuario.id },
    });
    return this.obtener(usuario, id);
  }
}
