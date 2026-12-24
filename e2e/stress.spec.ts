import { bigPartner } from '../src/core/sample/bigPartner';
import type { Partner } from '../src/core/types';
import { check, expect, test, visit } from './app';
import { SERVER } from './server';

const CODE = 'BGP2345';
const WORD = 'Featherstonehaugh'.repeat(5).slice(0, 80);
/** The longest names, references and amounts anyone may enter, with nowhere to break a line. */
function longest(): Partner {
  const partner = bigPartner(12, 12, '2026-01-30');
  const amountMinor = 1_000_000_000;
  return {
    ...partner,
    terms: { ...partner.terms, name: WORD, handMinor: amountMinor },
    members: partner.members.map((m) => ({ ...m, name: WORD, phone: '9'.repeat(30) })),
    throws: partner.throws.map((t) => ({ ...t, amountMinor, ref: WORD })),
  };
}

const CASES = [
  ['the longest text', longest],
  ['100 hands, a year in', () => bigPartner(100, 12, '2026-01-30')],
] as const;

for (const [name, partner] of CASES)
  for (const role of ['banker', 'member'] as const)
    test(`every screen fits ${name} · ${role}`, async ({ page }) => {
      // The sample data is replaced in the phone's storage, which the database doesn't use.
      test.skip(!!SERVER, 'sample data only');
      test.setTimeout(90_000);
      const key = 'BGPARTNER234';
      const data = {
        partners: {
          [CODE]: {
            partner: partner(),
            bankerKey: key,
            createdBy: '',
            codes: [
              { memberId: 'm2', code: 'AACE77', issuedAt: '2026-01-01T12:00:00Z', phones: [] },
            ],
            retired: [],
            resets: {},
          },
        },
        guesses: {},
      };
      const saved = {
        partnerCode: CODE,
        role,
        ...(role === 'banker' ? { bankerKey: key } : { memberCode: 'AACE77' }),
      };
      await page.addInitScript(
        ([partners, demo]) => {
          localStorage.setItem('partner.saved', JSON.stringify(partners));
          localStorage.setItem('partner.demo', JSON.stringify(demo));
        },
        [[saved], data] as const,
      );
      const inside = ['', '/board', '/activity', '/throw', '/swap', '/receipt/m2-1'];
      if (role === 'banker') inside.push('/pay', '/codes', '/member/m2');
      for (const path of ['/', '/partners', '/profile', ...inside.map((p) => `/p/${CODE}${p}`)]) {
        await visit(page, path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await check(page);
      }
    });
