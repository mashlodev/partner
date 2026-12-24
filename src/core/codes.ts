/** Letters and digits that can't be mistaken for each other: no 0, O, 1, I or L. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const RANDOM = `[${CODE_ALPHABET}]`;
/**
 * A partner code opens with three letters from the partner's name. O is allowed there because
 * digits never are, so it can't be read as a zero.
 */
const PREFIX = '[A-HJKMN-Z]';

const PARTNER_CODE = new RegExp(`^${PREFIX}{3}${RANDOM}{4}$`);
const MEMBER_CODE = new RegExp(`^${RANDOM}{6}$`);
const BANKER_KEY = new RegExp(`^${RANDOM}{12}$`);

/** Returns one random byte. The shell passes the phone's secure random source. */
export type NextByte = () => number;

function randomCharacters(length: number, nextByte: NextByte): string {
  // Bytes past the last whole multiple of 31 would favour the first few letters, so skip them.
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let code = '';
  while (code.length < length) {
    const byte = nextByte();
    if (byte < limit) code += CODE_ALPHABET.charAt(byte % CODE_ALPHABET.length);
  }
  return code;
}

export function makePartnerCode(name: string, nextByte: NextByte): string {
  const letters = name.normalize('NFD').toUpperCase().match(new RegExp(PREFIX, 'g')) ?? [];
  const prefix = [...new Set(letters)].slice(0, 3).join('');
  let fill = '';
  while (prefix.length + fill.length < 3) fill += randomCharacters(1, nextByte).replace(/\d/, 'X');
  return prefix + fill + randomCharacters(4, nextByte);
}

export const makeMemberCode = (nextByte: NextByte): string => randomCharacters(6, nextByte);
export const makeBankerKey = (nextByte: NextByte): string => randomCharacters(12, nextByte);

const clean = (text: string) => text.replace(/[\s-]/g, '').toUpperCase();
const matching = (pattern: RegExp, code: string) => (pattern.test(code) ? code : null);

export function parsePartnerCode(text: string): string | null {
  const code = clean(text);
  return matching(PARTNER_CODE, code.slice(0, 3).replaceAll('0', 'O') + code.slice(3));
}

export const parseMemberCode = (text: string): string | null => matching(MEMBER_CODE, clean(text));
export const parseBankerKey = (text: string): string | null => matching(BANKER_KEY, clean(text));

export const formatPartnerCode = (code: string): string => `${code.slice(0, 3)}-${code.slice(3)}`;
export const formatMemberCode = (code: string): string => `${code.slice(0, 3)}-${code.slice(3)}`;
export const formatBankerKey = (key: string): string =>
  `${key.slice(0, 4)} ${key.slice(4, 8)} ${key.slice(8)}`;

/** The part of a personal link after "#/j/". */
export const personalLinkPath = (partnerCode: string, memberCode: string): string =>
  `${partnerCode}-${memberCode}`;

export function parsePersonalLink(
  path: string,
): { readonly partnerCode: string; readonly memberCode: string } | null {
  const both = clean(path);
  const partnerCode = parsePartnerCode(both.slice(0, 7));
  const memberCode = parseMemberCode(both.slice(7));
  return partnerCode && memberCode ? { partnerCode, memberCode } : null;
}
