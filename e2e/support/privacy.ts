import { createHash } from 'node:crypto';

/**
 * The privacy rule the suite enforces on every public page: one phone number only, the owner's
 * business number (shown since 4355 on Contact, /cv/, the vCard and the JSON-LD), and no other number
 * in any spelling. WhatsApp only as wa.me/<the business number>, never a whatsapp.com link.
 *
 * PHONE_RE matches a Romanian mobile number (+40 7xx xxx xxx) in the spellings people actually write:
 *   start   +40, 0040 or 40, then maybe a trunk 0 or "(0)"; or, without a country prefix, the
 *           trunk 0 (maybe after "(", maybe before a space: 0 7xx xxx xxx). A bare 9-digit run is
 *           never taken for a number.
 *   number  a 7 and 8 more digits. Between groups of at least two digits, one or two of
 *           space . - / ( ) may stand: 07xx xxx xxx, 07xx xx xx xx, (07xx) xxx xxx, +40.7xx.xxx.xxx.
 *   edges   no letter, digit, "+" or dot right before, except the dot of a whole-word Tel., Mob.
 *           or Nr. ("Tel.07…" counts); no letter or digit right after.
 * The edge rules keep it off minified code and SVG path data, which are full of digit runs: a dot
 * right before a run is a decimal point (".07…", "c.07…", "return.07…"), and path data chains
 * one-digit numbers with spaces, dots and minus signs.
 *
 * Its fixtures (unit/phone-pattern.spec.ts) are built from zero digits at runtime, and the business
 * number is known here only by its SHA-256 (as the app's own guards know it), so no number, real or
 * dummy, is ever written into this repository.
 */
const SEP = String.raw`[\s.\-/()]`;
/** Optional separators between two digit groups of at least two digits each. */
const GAP = String.raw`(?:(?<=\d\d)${SEP}{1,2}(?=\d\d))?`;
/** The abbreviations whose dot may stand right before a number. */
const ABBR = String.raw`\b(?:[Tt]el|TEL|[Mm]ob|MOB|[Nn]r|NR)`;

export const PHONE_RE = new RegExp(
  String.raw`(?<![\w+])(?<!(?<!${ABBR})\.)` +
    String.raw`(?:(?:\+|00)40${SEP}{0,2}(?:\(0\)${SEP}?|0)?|40\s?(?:\(0\)\s?|0)?|\(?0\s?)` +
    String.raw`7(?:${GAP}\d){8}(?!\w)`,
);

/** A generic international number written for people (+<country> and 8–13 more digits, grouped). */
export const INTL_PHONE_RE = /(?<![\w+])\+\d{1,3}[\s.\-()]{0,2}(?:\d[\s.\-()]{0,2}){8,13}\d?(?!\w)/;

/**
 * SHA-256 of the business number's key (phoneKey below): the only number the pages may show. The same
 * hash the app's own guards keep. A test may pass another hash (the unit corpus uses a dummy number).
 */
export const BUSINESS_PHONE_SHA256 = 'd25e3865b83d79f377bf597f6b7af1a6894fe610248c6fee547fb16a569ea6b5';

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

/** One key per Romanian mobile number, whatever the spelling: "40" and the last 9 digits. */
export function phoneKey(text: string): string {
  const digits = text.replace(/\D/g, '');
  return digits.length >= 9 ? `40${digits.slice(-9)}` : digits;
}

/** The full international number of a dialled target ("+40 7…" or "0040…" → "407…"); null otherwise. */
export function internationalNumber(text: string): string | null {
  const m = /^(?:\+|00)(\d{8,15})$/.exec(text.trim().replace(/[\s.\-/()]/g, ''));
  return m ? m[1] : null;
}

/**
 * True when a number written in text is the business number. A national spelling (07…) is compared
 * by its last 9 digits; an international one (+…, 00…) must be exactly 40 and those 9 digits, so a
 * foreign number that ends in the same digits is another number.
 */
export function isBusinessPhone(text: string, hash = BUSINESS_PHONE_SHA256): boolean {
  const intl = internationalNumber(text.replace(/\(0\)/g, ''));
  if (intl !== null) return phoneKey(intl) === intl && sha256(intl) === hash;
  return sha256(phoneKey(text)) === hash;
}

/** True only for a tel: target or a wa.me path that dials the business number in full (+40…, 0040… or 40…). */
export function isExactBusinessPhone(target: string, hash = BUSINESS_PHONE_SHA256): boolean {
  const t = target.trim();
  const n = internationalNumber(t) ?? (/^\d+$/.test(t) ? t : null);
  return n !== null && phoneKey(n) === n && sha256(n) === hash;
}

/** Every phone-like spelling in a text (both patterns), with its index. */
function phoneLike(text: string): { index: number; match: string }[] {
  const out: { index: number; match: string }[] = [];
  for (const re of [PHONE_RE, INTL_PHONE_RE]) {
    for (const m of text.matchAll(new RegExp(re.source, 'g'))) out.push({ index: m.index, match: m[0] });
  }
  return out;
}

/** Every phone number in a text other than the business number, each with a little context. */
export function otherPhones(text: string, hash = BUSINESS_PHONE_SHA256): string[] {
  return phoneLike(text)
    .filter((m) => !isBusinessPhone(m.match, hash))
    .map((m) => `"${text.slice(Math.max(0, m.index - 20), m.index + m.match.length + 20)}"`);
}

/** True when the text spells the business number at least once. */
export function hasBusinessPhone(text: string, hash = BUSINESS_PHONE_SHA256): boolean {
  return phoneLike(text).some((m) => isBusinessPhone(m.match, hash));
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Phone and WhatsApp links that are not the business number: every tel: link dials it in full (+40…),
 * sms: links never ship, wa.me names exactly its digits, and no whatsapp.com link ships.
 */
export function phoneLinkProblems(text: string, hash = BUSINESS_PHONE_SHA256): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(tel|sms):([^\s"'<>)\\]*)/gi)) {
    if (m[1].toLowerCase() === 'sms') out.push(`an sms: link "${m[0]}"`);
    // A tel: target dials the full international number: "+40…" or "0040…", never bare digits.
    else if (internationalNumber(safeDecode(m[2])) === null || !isExactBusinessPhone(safeDecode(m[2]), hash)) out.push(`a tel: link to another number "${m[0]}"`);
  }
  for (const m of text.matchAll(/\bwa\.me\/([^\s"'<>)\\]*)/gi)) {
    const target = safeDecode(m[1]).replace(/[?#].*$/, '').replace(/\/+$/, '');
    if (!/^\d+$/.test(target) || !isExactBusinessPhone(target, hash)) out.push(`a WhatsApp link to another number "${m[0]}"`);
  }
  for (const m of text.matchAll(/\b(?:[a-z]+\.)?whatsapp\.com\b/gi)) out.push(`a ${m[0]} link`);
  return out;
}
