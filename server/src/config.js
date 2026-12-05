import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(serverRoot, '.env') });

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const explicitClient = (process.env.DB_CLIENT || '').trim().toLowerCase();
const dbClient = explicitClient || (databaseUrl ? 'postgres' : 'sqlite');

const rawOrigins = (
  process.env.CLIENT_ORIGIN ||
  process.env.CORS_ORIGIN ||
  process.env.FRONTEND_URL ||
  '*'
).trim();

const clientOrigins =
  rawOrigins === '*'
    ? '*'
    : rawOrigins
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);

export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'ca_quyet_thang_quan_ly_cu_tru_jwt_secret_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  dbClient,
  databaseUrl,
  dbSsl:
    process.env.DB_SSL === 'false'
      ? false
      : process.env.DB_SSL === 'true' ||
        (Boolean(databaseUrl) && !databaseUrl.includes('localhost') && !databaseUrl.includes('127.0.0.1')),
  dbPath: process.env.DB_PATH
    ? path.resolve(serverRoot, process.env.DB_PATH)
    : path.join(serverRoot, 'data', 'residence.db'),
  clientOrigins,
};
