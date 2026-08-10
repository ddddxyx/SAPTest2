import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export interface DatabaseTarget {
  connectionString: string;
  maintenanceConnectionString: string;
  databaseName: string;
  displayAddress: string;
}

export function parseDatabaseTarget(connectionString = process.env.DATABASE_URL): DatabaseTarget {
  if (!connectionString) throw new Error('DATABASE_URL is required. Copy .env.example to .env and set your local PostgreSQL password.');
  const target = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(target.protocol)) throw new Error('DATABASE_URL must use the postgresql:// protocol.');
  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ''));
  if (!databaseName) throw new Error('DATABASE_URL must include a database name, for example /visual_test.');
  const maintenance = new URL(target); maintenance.pathname = '/postgres';
  return { connectionString, maintenanceConnectionString: maintenance.toString(), databaseName, displayAddress: `${target.hostname}:${target.port || '5432'}/${databaseName}` };
}

export async function ensureLocalDatabase(target: DatabaseTarget): Promise<'created' | 'existing'> {
  const pool = new pg.Pool({ connectionString: target.maintenanceConnectionString, max: 1 });
  try {
    const existing = await pool.query<{ exists: boolean }>('SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1) AS exists', [target.databaseName]);
    if (existing.rows[0]?.exists) return 'existing';
    const identifier = target.databaseName.replaceAll('"', '""');
    await pool.query(`CREATE DATABASE "${identifier}"`);
    return 'created';
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot initialize local PostgreSQL at ${target.displayAddress}. Confirm the PostgreSQL service is running and the username/password in .env are correct. ${reason}`);
  } finally { await pool.end(); }
}

export async function migrateDatabase(target: DatabaseTarget): Promise<void> {
  const sql = await readFile(fileURLToPath(new URL('./schema.sql', import.meta.url)), 'utf8');
  const pool = new pg.Pool({ connectionString: target.connectionString, max: 1 });
  try { await pool.query(sql); } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot migrate local PostgreSQL at ${target.displayAddress}. ${reason}`);
  } finally { await pool.end(); }
}
