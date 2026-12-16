import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 ya no lee .env por su cuenta.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Vacía si no hay .env: "prisma generate" no necesita la base.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
