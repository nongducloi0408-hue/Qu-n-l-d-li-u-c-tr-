import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

/**
 * Tầng trừu tượng kết nối Cơ sở dữ liệu (Database Adapter).
 * Hỗ trợ chạy song song:
 * - SQLite (better-sqlite3 + WAL mode) khi chạy thử trên máy hoặc mạng nội bộ.
 * - PostgreSQL (node-postgres Pool + Transaction) khi deploy công khai lên Supabase / Neon / Render.
 */

let sqliteDb = null;
let pgPool = null;
let sqliteTxQueue = Promise.resolve();
const txStorage = new AsyncLocalStorage();

export function isPostgres() {
  return config.dbClient === 'postgres';
}

function ensureDbDirectory(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function getSqliteDb() {
  if (sqliteDb) return sqliteDb;
  ensureDbDirectory(config.dbPath);

  try {
    const mod = await import('better-sqlite3');
    const BetterSqlite3 = mod.default;
    const db = new BetterSqlite3(config.dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    sqliteDb = db;
    return sqliteDb;
  } catch (err) {
    if (err?.code === 'ERR_DLOPEN_FAILED' || /NODE_MODULE_VERSION|bindings/i.test(String(err?.message))) {
      const { DatabaseSync } = await import('node:sqlite');
      const syncDb = new DatabaseSync(config.dbPath);
      syncDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
      const toArgs = (p) => {
        const arr = Array.isArray(p) ? p : p !== undefined ? [p] : [];
        return arr.map((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v));
      };
      sqliteDb = {
        exec: (sql) => syncDb.exec(sql),
        close: () => syncDb.close(),
        prepare: (sql) => {
          const stmt = syncDb.prepare(sql);
          return {
            all: (p = []) => stmt.all(...toArgs(p)).map((r) => ({ ...r })),
            get: (p = []) => {
              const row = stmt.get(...toArgs(p));
              return row ? { ...row } : undefined;
            },
            run: (p = []) => {
              const r = stmt.run(...toArgs(p));
              return { changes: Number(r.changes || 0), lastInsertRowid: Number(r.lastInsertRowid || 0) };
            },
          };
        },
      };
      return sqliteDb;
    }
    throw err;
  }
}

function getPgPool() {
  if (pgPool) return pgPool;
  if (!config.databaseUrl) {
    throw new Error('Thiếu biến môi trường DATABASE_URL cho kết nối PostgreSQL.');
  }
  pgPool = new Pool({
    connectionString: config.databaseUrl,
    ssl: config.dbSsl ? { rejectUnauthorized: false } : false,
    max: 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  return pgPool;
}

/**
 * Chuyển đổi placeholder `?` sang `$1, $2...` cho PostgreSQL (bỏ qua `?` trong chuỗi literal).
 */
function convertPlaceholdersToPg(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export async function queryAll(sql, params = []) {
  if (isPostgres()) {
    const client = txStorage.getStore() || getPgPool();
    const res = await client.query(convertPlaceholdersToPg(sql), params);
    return res.rows;
  }
  const db = await getSqliteDb();
  return db.prepare(sql).all(params);
}

export async function queryOne(sql, params = []) {
  if (isPostgres()) {
    const rows = await queryAll(sql, params);
    return rows[0] || undefined;
  }
  const db = await getSqliteDb();
  return db.prepare(sql).get(params);
}

export async function execute(sql, params = []) {
  if (isPostgres()) {
    const client = txStorage.getStore() || getPgPool();
    let pgSql = convertPlaceholdersToPg(sql).trim().replace(/;$/, '');
    const isInsert = /^INSERT\s+INTO\s+/i.test(pgSql);
    if (isInsert && !/\bRETURNING\b/i.test(pgSql)) {
      pgSql += ' RETURNING id';
    }
    const res = await client.query(pgSql, params);
    return {
      changes: res.rowCount ?? 0,
      lastInsertRowid: isInsert && res.rows[0]?.id ? Number(res.rows[0].id) : null,
    };
  }
  const db = await getSqliteDb();
  const result = db.prepare(sql).run(params);
  return {
    changes: result.changes,
    lastInsertRowid: Number(result.lastInsertRowid),
  };
}

export async function execScript(sql) {
  if (isPostgres()) {
    const client = txStorage.getStore() || getPgPool();
    await client.query(sql);
    return;
  }
  const db = await getSqliteDb();
  db.exec(sql);
}

export async function runTransaction(fn) {
  if (isPostgres()) {
    // Hỗ trợ nested call nếu đã nằm trong transaction
    if (txStorage.getStore()) {
      return await fn();
    }
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await txStorage.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // Tuần tự hóa transaction trên SQLite để hỗ trợ hàm async an toàn khi nhiều người ghi đồng thời
  const run = async () => {
    const db = await getSqliteDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  };

  const next = sqliteTxQueue.then(run, run);
  sqliteTxQueue = next.catch(() => {});
  return next;
}

export async function closeDb() {
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}
