import { randomBytes } from 'node:crypto';
import { CODE_ALPHABET } from '../../src/core/codes';
import { demoServer } from '../../src/shell/demo';
import { pool, value } from './database';

/** Puts a copy of the sample partners in the local database, each under a new partner code. */
export async function seedDemo(demo = demoServer()): Promise<ReadonlyMap<string, string>> {
  const newCodes = new Map<string, string>();
  for (const [demoCode, record] of Object.entries(demo.partners)) {
    const letters = [...randomBytes(4)].map((b) => CODE_ALPHABET.charAt(b % 31)).join('');
    const code = demoCode.slice(0, 3) + letters;
    await pool.query('select app_test.seed($1, $2, $3, $4)', [
      code,
      record.bankerKey,
      record.partner,
      JSON.stringify(record.codes),
    ]);
    newCodes.set(demoCode, code);
  }
  return newCodes;
}

/** What the database now holds for one of them. */
export const seeded = (code: string) =>
  value('select app.partner_json(p, null) from app.partners p where partner_code = $1', [code]);

export const closeDatabase = () => pool.end();
