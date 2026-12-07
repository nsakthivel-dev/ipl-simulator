import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.js';

export type AppDatabase = ReturnType<typeof drizzlePg<typeof schema>>;

let dbInstance: AppDatabase | null = null;
let pgliteClient: PGlite | null = null;
let pgPool: pg.Pool | null = null;

export async function getDb(): Promise<AppDatabase> {
  if (dbInstance) return dbInstance;

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl && process.env.USE_PGLITE !== 'true') {
    pgPool = new pg.Pool({ connectionString: databaseUrl });
    dbInstance = drizzlePg(pgPool, { schema });
    return dbInstance;
  }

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
