import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CODE_ALPHABET,
  formatBankerKey,
  formatMemberCode,
  formatPartnerCode,
  makeBankerKey,
  makeMemberCode,
  makePartnerCode,
  parseBankerKey,
  parseMemberCode,
  parsePartnerCode,
  parsePersonalLink,
  personalLinkPath,
} from './codes';

/** Repeats a list of bytes, standing in for the phone's random source. */
const bytes = (list: number[]) => {
  let i = 0;
  return () => list[i++ % list.length]!;
};
const anyBytes = fc.array(fc.integer({ min: 0, max: 247 }), { minLength: 1, maxLength: 40 });

describe('the alphabet', () => {
  it('has no characters that look alike', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
    expect(new Set(CODE_ALPHABET).size).toBe(31);
  });
});

describe('making codes', () => {
  it('starts a partner code with letters from its name', () => {
    expect(makePartnerCode('Office Partner 2027', bytes([5]))).toMatch(/^OFC/);
    expect(makePartnerCode('Family Pardna', bytes([5]))).toMatch(/^FAM/);
  });
  it('fills in for short or non-Latin names', () => {
    expect(makePartnerCode('Li', bytes([3]))).toHaveLength(7);
    expect(parsePartnerCode(makePartnerCode('', bytes([0, 30, 7])))).not.toBeNull();
  });
  it('skips bytes that would make some characters likelier than others', () => {
    expect(makeMemberCode(bytes([248, 255, 0]))).toBe('AAAAAA');
  });
  it('always makes codes that read back, without look-alikes in the random part', async () => {
    await fc.assert(
      fc.property(fc.string(), anyBytes, (name, list) => {
        const partner = makePartnerCode(name, bytes(list));
        const member = makeMemberCode(bytes(list));
        const key = makeBankerKey(bytes(list));
        expect(partner).not.toMatch(/[01IL]/);
        expect(partner.slice(3) + member + key).not.toMatch(/[01OIL]/);
        expect(parsePartnerCode(formatPartnerCode(partner))).toBe(partner);
        expect(parseMemberCode(formatMemberCode(member))).toBe(member);
        expect(parseBankerKey(formatBankerKey(key))).toBe(key);
        expect(parsePersonalLink(personalLinkPath(partner, member))).toEqual({
          partnerCode: partner,
          memberCode: member,
        });
      }),
    );
  });
});

describe('reading codes', () => {
  it('ignores case, dashes and spaces', () => {
    expect(parsePartnerCode(' ofc-7q2k ')).toBe('OFC7Q2K');
    expect(parsePartnerCode('OFC7Q2K')).toBe('OFC7Q2K');
    expect(parseMemberCode('k7m 42q')).toBe('K7M42Q');
  });
  it('reads a zero as O in the letters part, where digits never appear', () => {
    expect(parsePartnerCode('0FC-7Q2K')).toBe('OFC7Q2K');
  });
  it.each(['', 'OFC-7Q2', 'OFC-7Q2KK', 'OFC-7Q2O', '7FC-7Q2K', 'OF!-7Q2K'])(
    'refuses partner code %j',
    (t) => {
      expect(parsePartnerCode(t)).toBeNull();
    },
  );
  it.each(['', 'K7M-42', 'K7M-42QQ', 'K7M-420'])('refuses member code %j', (t) => {
    expect(parseMemberCode(t)).toBeNull();
  });
  it('shows codes the way the design does', () => {
    expect(formatPartnerCode('OFC7Q2K')).toBe('OFC-7Q2K');
    expect(formatMemberCode('K7M42Q')).toBe('K7M-42Q');
    expect(formatBankerKey('ABCDEFGH2345')).toBe('ABCD EFGH 2345');
  });
  it('reads the personal link from the handoff, and refuses half a link', () => {
    expect(parsePersonalLink('OFC7Q2K-K7M42Q')).toEqual({
      partnerCode: 'OFC7Q2K',
      memberCode: 'K7M42Q',
    });
    expect(parsePersonalLink('OFC7Q2K')).toBeNull();
    expect(parsePersonalLink('OFC7Q2K-NOPE')).toBeNull();
    expect(parsePersonalLink('NOPE-K7M42Q')).toBeNull();
  });
});
