import {
  createParamDecorator,
  ForbiddenException,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { CodigoPermiso } from './permisos.js';

export interface UsuarioSesion {
  id: number;
  usuario: string;
  nombre: string;
  rol: string;
  empresaId: number;
  sucursalId: number | null;
  todasLasSucursales: boolean;
  permisos: string[];
}

export type RequestConUsuario = Request & { usuario?: UsuarioSesion };

export const ACCESO = 'acceso';
export type Acceso = CodigoPermiso | 'PUBLICO' | 'SOLO_SESION';

/** Cada endpoint declara uno de estos tres. Si no declara ninguno, se rechaza. */
export const Publico = () => SetMetadata(ACCESO, 'PUBLICO');
export const SoloSesion = () => SetMetadata(ACCESO, 'SOLO_SESION');
export const Permiso = (codigo: CodigoPermiso) => SetMetadata(ACCESO, codigo);

export const UsuarioActual = createParamDecorator(
  (_: unknown, contexto: ExecutionContext) =>
    contexto.switchToHttp().getRequest<RequestConUsuario>().usuario,
);

/**
 * Filtro de empresa y sucursal. Toda consulta de datos del negocio debe
 * incluirlo, para que nadie vea ni toque registros que no le corresponden.
 */
export function alcance(usuario: UsuarioSesion): {
  empresaId: number;
  sucursalId?: number;
} {
  const { empresaId } = usuario;
  if (usuario.todasLasSucursales) return { empresaId };
  if (usuario.sucursalId === null) {
    throw new ForbiddenException('Tu usuario no tiene una sucursal asignada');
  }
  return { empresaId, sucursalId: usuario.sucursalId };
}
