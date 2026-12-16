import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify<string, Buffer, number, Buffer>(scryptCallback);

export async function cifrarClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scrypt(clave, sal, 64);
  return `${sal.toString('base64')}:${hash.toString('base64')}`;
}

export async function verificarClave(
  clave: string,
  guardada: string,
): Promise<boolean> {
  const [sal, hash] = guardada
    .split(':')
    .map((parte) => Buffer.from(parte, 'base64'));
  return timingSafeEqual(await scrypt(clave, sal, 64), hash);
}
