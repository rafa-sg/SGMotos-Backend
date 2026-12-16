import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/**
 * Las pruebas usan su propia base. Nunca se borra: cada ejecución crea
 * sucursales, usuarios y motos con nombres únicos.
 */
export default function setup() {
  if (!process.env.DATABASE_URL && existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('Las pruebas solo se ejecutan contra una base local');
  }
  url.pathname = '/sgmotos_test';
  process.env.DATABASE_URL = url.toString();
  execSync('pnpm exec prisma migrate deploy', { stdio: 'pipe' });
}
