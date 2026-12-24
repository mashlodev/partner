import { Pool } from 'pg';
import type { PortError } from '../../src/shell/dataPort';

/** The local database that `npx supabase start` runs. These tests never touch a hosted project. */
export const API_URL = 'http://127.0.0.1:54321';
/** The same on every computer that runs Supabase locally, so it isn't a secret. */
export const PUBLIC_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

export const pool = new Pool({
  connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  max: 4,
});

export async function rows<T>(sql: string, values: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, values)).rows as T[];
}

/** The first column of the first row. */
export async function value<T>(sql: string, values: unknown[] = []): Promise<T> {
  const [row] = await rows<Record<string, T>>(sql, values);
  return Object.values(row ?? {})[0] as T;
}

/** What a phone gets from one of the public functions. */
export async function call<T extends object>(
  name: string,
  args: Record<string, unknown>,
): Promise<T & { error?: PortError }> {
  const names = Object.keys(args);
  const list = names.map((n, i) => `${n} => $${String(i + 1)}`).join(', ');
  return value(
    `select public.${name}(${list})`,
    Object.values(args).map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)),
  );
}

export async function errorOf(sql: string, values: unknown[] = []): Promise<string> {
  try {
    await pool.query(sql, values);
  } catch (error) {
    return (error as { code: string }).code;
  }
  return 'no error';
}
