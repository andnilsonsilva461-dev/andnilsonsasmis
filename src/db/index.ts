import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_SQL_PATTERN =
  /Connection terminated unexpectedly|Client has encountered a connection error|Cannot use a pool after calling end|timeout exceeded when trying to connect|Query read timeout|connection timeout|socket hang up|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENOENT|57P01|57P02|57P03|57P04|40001|08001|08003|08004|08006/i;

export function isTransientSqlError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { code?: unknown; cause?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const msg = err instanceof Error ? err.message : String(err);
  if (TRANSIENT_SQL_PATTERN.test(code) || TRANSIENT_SQL_PATTERN.test(msg)) {
    return true;
  }
  if (e.cause && e.cause !== err) {
    return isTransientSqlError(e.cause);
  }
  return false;
}

const RETRY_DELAYS_MS = [400, 800, 1200, 1800, 2500];

async function withSqlRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientSqlError(err) || attempt === RETRY_DELAYS_MS.length) {
        throw err;
      }
      const delay = RETRY_DELAYS_MS[attempt];
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

const guardedClients = new WeakSet<PoolClient>();

function attachClientErrorGuard(client: PoolClient) {
  if (guardedClients.has(client)) return;
  guardedClients.add(client);
  client.on('error', (err) => {
    if (isTransientSqlError(err)) {
      console.warn('SQL checked-out client transient disconnect:', err.message);
      return;
    }
    console.error('Unexpected SQL client error:', err);
  });
}

export function hasDatabaseConfig(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim() || process.env.SQL_HOST?.trim());
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    const isLocalDbUrl = Boolean(databaseUrl && /localhost|127\.0\.0\.1/i.test(databaseUrl));
    const sslDisabled = Boolean(databaseUrl && /sslmode=disable/i.test(databaseUrl));

    const poolConfig = databaseUrl
      ? {
          connectionString: databaseUrl,
          ssl: isLocalDbUrl || sslDisabled ? undefined : { rejectUnauthorized: false },
          max: 12,
          idleTimeoutMillis: 25000,
          connectionTimeoutMillis: 25000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
        }
      : {
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 12,
          idleTimeoutMillis: 25000,
          connectionTimeoutMillis: 25000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
        };

    const rawPool = new Pool(poolConfig);

    rawPool.on('error', (err) => {
      if (isTransientSqlError(err)) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('SQL idle pool client recycled:', msg);
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });

    const originalQuery = rawPool.query.bind(rawPool) as (...args: unknown[]) => unknown;
    (rawPool as unknown as { query: (...args: unknown[]) => unknown }).query = (
      ...args: unknown[]
    ) => {
      if (typeof args[args.length - 1] === 'function') {
        return originalQuery(...args);
      }
      return withSqlRetry(() => originalQuery(...args) as Promise<unknown>);
    };

    const originalConnect = rawPool.connect.bind(rawPool) as (...args: unknown[]) => unknown;
    (rawPool as unknown as { connect: (...args: unknown[]) => unknown }).connect = (
      ...args: unknown[]
    ) => {
      if (typeof args[0] === 'function') {
        return originalConnect(...args);
      }
      return withSqlRetry(async () => {
        const client = (await originalConnect(...args)) as PoolClient;
        attachClientErrorGuard(client);
        return client;
      });
    };

    global._postgresPool = rawPool;
  }
  return global._postgresPool;
};

const pool = createPool();

export async function ensureDatabaseReady(): Promise<void> {
  await pool.query('SELECT 1');
}

export const db = drizzle(pool, { schema });
