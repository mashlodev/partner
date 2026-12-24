import { randomBytes } from 'node:crypto';
import { CODE_ALPHABET } from '../../src/core/codes';
import { demoServer } from '../../src/shell/demo';
import { pool, value } from './database';

/** Puts a copy of the sample partners in the local database, each under a new partner code. */
export async function seedDemo(demo = demoServer()): Promise<ReadonlyMap<string, string>> {
  const newCodes = new Map<string, string>();
  for (const [demoCode, record] of Object.entries(demo.partners)) {
    const seed = async (): Promise<string> => {
      const letters = [...randomBytes(4)].map((b) => CODE_ALPHABET.charAt(b % 31)).join('');
      const code = demoCode.slice(0, 3) + letters;
      try {
        await pool.query('select app_test.seed($1, $2, $3, $4)', [
          code,
          record.bankerKey,
          record.partner,
          JSON.stringify(record.codes),
        ]);
      } catch (error) {
        // Another test already has this code. It is rare, but it happens over many runs.
        if ((error as { constraint?: string }).constraint !== 'partners_partner_code_key')
          throw error;
        return seed();
      }
      return code;
    };
    const code = await seed();
    newCodes.set(demoCode, code);
  }
  return newCodes;
}

/** What the database now holds for one of them. */
export const seeded = (code: string) =>
  value('select app.partner_json(p, null) from app.partners p where partner_code = $1', [code]);

export const closeDatabase = () => pool.end();
