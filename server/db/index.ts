import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import dns from 'dns';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.js';

dns.setDefaultResultOrder('ipv4first');

function ipv4FirstLookup(
  hostname: string,
  options: dns.LookupOneOptions | dns.LookupAllOptions,
  callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void
) {
  dns.lookup(hostname, { ...(options as any), family: 4 }, (err, address, family) => {
    if (!err && address) {
      callback(null, address, family);
      return;
    }
    dns.lookup(hostname, options as any, callback as any);
  });
}

export type AppDatabase = ReturnType<typeof drizzlePg<typeof schema>>;

let dbInstance: AppDatabase | null = null;
let pgliteClient: any | null = null;
let pgPool: pg.Pool | null = null;

export function getPgPool(): pg.Pool | null {
  return pgPool;
}

export async function getDb(): Promise<AppDatabase> {
  if (dbInstance) return dbInstance;

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl && process.env.USE_PGLITE !== 'true') {
    pgPool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
      ...( { lookup: ipv4FirstLookup } as Record<string, unknown> ),
    });
    dbInstance = drizzlePg(pgPool, { schema });
    return dbInstance;
  }

  const [{ PGlite }, { drizzle: drizzlePglite }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
  ]);

  const dataDir = process.env.PGLITE_DATA_DIR || path.resolve(process.cwd(), 'data', 'pgdata');
  if (dataDir !== 'memory://') {
    fs.mkdirSync(dataDir, { recursive: true });
    pgliteClient = new PGlite(dataDir);
  } else {
    pgliteClient = new PGlite();
  }
  await pgliteClient.waitReady;
  dbInstance = drizzlePglite(pgliteClient, { schema }) as unknown as AppDatabase;
  return dbInstance;
}

export async function execRawSql(sqlText: string): Promise<void> {
  await getDb();
  if (pgliteClient) {
    await pgliteClient.exec(sqlText);
  } else if (pgPool) {
    await pgPool.query(sqlText);
  }
}

export async function closeDb(): Promise<void> {
  if (pgliteClient) {
    await pgliteClient.close();
    pgliteClient = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  dbInstance = null;
}

export function resetDbInstanceForTests(): void {
  dbInstance = null;
  pgliteClient = null;
  pgPool = null;
}
