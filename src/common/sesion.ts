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
 * Filtro de sucursal. Toda consulta de datos del negocio debe incluirlo,
 * para que un vendedor no vea ni toque registros de otra sucursal.
 */
export function alcance(usuario: UsuarioSesion): { sucursalId?: number } {
  if (usuario.todasLasSucursales) return {};
  if (usuario.sucursalId === null) {
    throw new ForbiddenException('Tu usuario no tiene una sucursal asignada');
  }
  return { sucursalId: usuario.sucursalId };
}
