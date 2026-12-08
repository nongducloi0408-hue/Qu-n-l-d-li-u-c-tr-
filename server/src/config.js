import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');
const projectRoot = path.resolve(serverRoot, '..');

const envFileArg = (process.env.ENV_FILE || '').trim();
const preOffline =
  process.env.OFFLINE_MODE === 'true' ||
  process.env.OFFLINE_MODE === '1';

if (envFileArg) {
  const customEnvPath = path.resolve(serverRoot, envFileArg);
  if (fs.existsSync(customEnvPath)) {
    dotenv.config({ path: customEnvPath });
  }
} else if (preOffline) {
  const serverOfflineEnv = path.join(serverRoot, '.env.offline');
  const rootOfflineEnv = path.join(projectRoot, '.env.offline');
  if (fs.existsSync(serverOfflineEnv)) {
    dotenv.config({ path: serverOfflineEnv });
  } else if (fs.existsSync(rootOfflineEnv)) {
    dotenv.config({ path: rootOfflineEnv });
  }
  dotenv.config({ path: path.join(serverRoot, '.env') });
} else {
  const serverEnv = path.join(serverRoot, '.env');
  const serverOfflineEnv = path.join(serverRoot, '.env.offline');
  if (fs.existsSync(serverEnv)) {
    dotenv.config({ path: serverEnv });
  } else if (fs.existsSync(serverOfflineEnv)) {
    dotenv.config({ path: serverOfflineEnv });
  }
}

const isProd = process.env.NODE_ENV === 'production';
const isOffline =
  process.env.OFFLINE_MODE === 'true' ||
  process.env.OFFLINE_MODE === '1';
const databaseUrl = (process.env.DATABASE_URL || '').trim();
const explicitClient = (process.env.DB_CLIENT || '').trim().toLowerCase();
const dbClient = explicitClient || (databaseUrl ? 'postgres' : 'sqlite');

const rawOrigins = (
  process.env.CLIENT_ORIGIN ||
  process.env.CORS_ORIGIN ||
  process.env.FRONTEND_URL ||
  ''
).trim();

const clientOrigins = rawOrigins
  ? rawOrigins === '*'
    ? isProd && !isOffline
      ? []
      : '*'
    : rawOrigins
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean)
  : isProd && !isOffline
  ? []
  : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4000', 'http://127.0.0.1:4000'];

const jwtSecret =
  process.env.JWT_SECRET ||
  (isProd && !isOffline ? '' : 'ca_quyet_thang_quan_ly_cu_tru_jwt_secret_2026');

if (isProd && !isOffline && !jwtSecret) {
  console.warn('[CẢNH BÁO BẢO MẬT] Thiếu biến môi trường JWT_SECRET ở môi trường production!');
}

export const config = {
  isProd,
  isOffline,
  port: Number(process.env.PORT || 4000),
  jwtSecret: jwtSecret || 'ca_quyet_thang_fallback_runtime_secret_change_immediately',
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
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || '').trim() || 'gemini-3.8-flash',
};
