import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { UsuarioSesion } from '../../common/sesion.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { LoginDto } from './auth.dto.js';
import { cifrarClave, verificarClave } from './clave.js';

export const DURACION_SESION_MS = 12 * 60 * 60 * 1000;

const conRol = {
  rol: { include: { permisos: true } },
} satisfies Prisma.UsuarioInclude;
type UsuarioConRol = Prisma.UsuarioGetPayload<{ include: typeof conRol }>;

const hashDe = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const aSesion = (u: UsuarioConRol): UsuarioSesion => ({
  id: u.id,
  usuario: u.usuario,
  nombre: u.nombre,
  rol: u.rol.nombre,
  empresaId: u.empresaId,
  sucursalId: u.sucursalId,
  todasLasSucursales: u.rol.todasLasSucursales,
  permisos: u.rol.permisos.map((p) => p.permisoCodigo),
});

@Injectable()
export class AuthService {
  // Se compara aunque el usuario no exista, para no revelarlo por el tiempo.
  private readonly claveFalsa = cifrarClave(randomBytes(16).toString('hex'));

  constructor(private readonly prisma: PrismaService) {}

  async iniciar(dto: LoginDto) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { usuario: dto.usuario.toLowerCase() },
      include: conRol,
    });
    const correcta = await verificarClave(
      dto.clave,
      usuario?.claveHash ?? (await this.claveFalsa),
    );
    if (!usuario?.activo || !correcta) {
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }

    const token = randomBytes(32).toString('base64url');
    const ahora = Date.now();
    await this.prisma.$transaction([
      this.prisma.sesion.deleteMany({
        where: { usuarioId: usuario.id, expiraEn: { lte: new Date(ahora) } },
      }),
      this.prisma.sesion.create({
        data: {
          tokenHash: hashDe(token),
          usuarioId: usuario.id,
          expiraEn: new Date(ahora + DURACION_SESION_MS),
        },
      }),
    ]);
    return { token, usuario: aSesion(usuario) };
  }

  async usuarioDe(token: unknown): Promise<UsuarioSesion | null> {
    if (typeof token !== 'string' || !token) return null;
    const sesion = await this.prisma.sesion.findUnique({
      where: { tokenHash: hashDe(token) },
      include: { usuario: { include: conRol } },
    });
    if (!sesion || sesion.expiraEn <= new Date() || !sesion.usuario.activo) {
      return null;
    }
    return aSesion(sesion.usuario);
  }

  async cerrar(token: unknown) {
    if (typeof token !== 'string') return;
    await this.prisma.sesion.deleteMany({
      where: { tokenHash: hashDe(token) },
    });
  }
}
