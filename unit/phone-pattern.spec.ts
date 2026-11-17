import { expect, test } from '@playwright/test';
import {
  BUSINESS_PHONE_SHA256,
  PHONE_RE,
  hasBusinessPhone,
  isExactBusinessPhone,
  otherPhones,
  phoneLinkProblems,
  sha256,
} from '../e2e/support/privacy';

/**
 * The privacy pattern needs tests of its own: a pattern that misses a spelling lets a number ship,
 * and one that fires on look-alikes (minified code, SVG path data, decimals) gets switched off.
 * Every sample is built at runtime from zero digits, so no number is ever written into the repo.
 */
const z = (n: number) => '0'.repeat(n);

/** [label, text]: the label writes each dummy digit as x. */
const PHONE_SPELLINGS: readonly (readonly [string, string])[] = [
  ['07xx xxx xxx', `07${z(2)} ${z(3)} ${z(3)}`],
  ['07xxxxxxxx', `07${z(8)}`],
  ['07xx.xxx.xxx', `07${z(2)}.${z(3)}.${z(3)}`],
  ['07xx-xxx-xxx', `07${z(2)}-${z(3)}-${z(3)}`],
  ['07xx/xxx xxx', `07${z(2)}/${z(3)} ${z(3)}`],
  ['07xx xx xx xx', `07${z(2)} ${z(2)} ${z(2)} ${z(2)}`],
  ['(07xx) xxx xxx', `(07${z(2)}) ${z(3)} ${z(3)}`],
  ['0 7xx xxx xxx', `0 7${z(2)} ${z(3)} ${z(3)}`],
  ['+40 7xx xxx xxx', `+40 7${z(2)} ${z(3)} ${z(3)}`],
  ['+40 0 7xx xxx xxx', `+40 0 7${z(2)} ${z(3)} ${z(3)}`],
  ['+407xxxxxxxx', `+407${z(8)}`],
  ['+40-7xx-xxx-xxx', `+40-7${z(2)}-${z(3)}-${z(3)}`],
  ['+40.7xx.xxx.xxx', `+40.7${z(2)}.${z(3)}.${z(3)}`],
  ['+40 (0)7xx xxx xxx', `+40 (0)7${z(2)} ${z(3)} ${z(3)}`],
  ['0040 7xx xxx xxx', `0040 7${z(2)} ${z(3)} ${z(3)}`],
  ['tel:+407xxxxxxxx', `tel:+407${z(8)}`],
  ['Tel.07xx xxx xxx', `Tel.07${z(2)} ${z(3)} ${z(3)}`],
  ['Mob.07xxxxxxxx', `Mob.07${z(8)}`],
  ['call 07xxxxxxxx.', `call 07${z(8)}.`],
];

/** Digit runs that only look like a number: decimals, SVG path data, minified code, longer runs. */
const NOT_PHONES: readonly (readonly [string, string])[] = [
  ['decimal .07xxxxxxxx', `.07${z(8)}`],
  ['decimal 0.07xxxxxxxx', `0.07${z(8)}`],
  ['decimal 40.7xxxxxxxx', `40.7${z(8)}`],
  ['glued to a name a07xxxxxxxx', `a07${z(8)}`],
  ['longer run 107xxxxxxxx', `107${z(8)}`],
  ['longer run 07xxxxxxxxxxx', `07${z(11)}`],
  ['too short 07xxxxxxx', `07${z(7)}`],
  ['SVG path digits 0 7 x x x x x x x x', `M2 0 7 ${Array.from({ length: 8 }, () => '0').join(' ')}`],
  ['SVG path decimals -.07xx-.xxx.xxx', `l-.07${z(2)}-.${z(3)}.${z(3)}`],
  ['SVG path decimal after a command c.07xx.xxx.xxx', `c.07${z(2)}.${z(3)}.${z(3)}`],
  ['minified decimal after a keyword return.07xxxxxxxx*e', `return.07${z(8)}*e`],
  ['minified decimal after a keyword case.07xxxxxxxx:', `case.07${z(8)}:`],
];

test.describe('phone-number pattern', { tag: '@unit' }, () => {
  for (const [label, text] of PHONE_SPELLINGS) {
    test(`catches ${label}`, () => {
      expect(PHONE_RE.test(text)).toBe(true);
      expect(PHONE_RE.test(`Contact: ${text} (evenings)`), 'also inside a sentence').toBe(true);
    });
  }
  for (const [label, text] of NOT_PHONES) {
    test(`leaves alone ${label}`, () => {
      expect(PHONE_RE.test(text)).toBe(false);
    });
  }
});

/**
 * The business-number allowance (4355+): the pages may show exactly one number. The real one is known
 * to the suite only by its hash; here a dummy business number (40 7 and eight zeros) and its hash
 * stand in for it, so the rules are tested without writing any number into the repo.
 */
const DUMMY = `407${z(8)}`;
const DUMMY_HASH = sha256(DUMMY);
/** Another Romanian number: the dummy with its last digit changed, built at runtime. */
const OTHER_LOCAL = `07${z(7)}${String(1)}`;

test.describe('business-number allowance', { tag: '@unit' }, () => {
  test('the shipped hash is a SHA-256 and differs from the dummy one', () => {
    expect(BUSINESS_PHONE_SHA256).toMatch(/^[0-9a-f]{64}$/);
    expect(BUSINESS_PHONE_SHA256).not.toBe(DUMMY_HASH);
  });

  for (const [label, text] of [
    ['+40 7xx xxx xxx', `+40 7${z(2)} ${z(3)} ${z(3)}`],
    ['07xx xxx xxx', `07${z(2)} ${z(3)} ${z(3)}`],
    ['0040 7xx xxx xxx', `0040 7${z(2)} ${z(3)} ${z(3)}`],
    ['+40 (0)7xx xxx xxx', `+40 (0)7${z(2)} ${z(3)} ${z(3)}`],
  ] as const) {
    test(`allows the business number as ${label}`, () => {
      expect(otherPhones(`Phone: ${text}.`, DUMMY_HASH)).toEqual([]);
      expect(hasBusinessPhone(`Phone: ${text}.`, DUMMY_HASH)).toBe(true);
    });
  }

  test('flags any other Romanian number next to the business one', () => {
    const text = `+40 7${z(2)} ${z(3)} ${z(3)} or ${OTHER_LOCAL}`;
    expect(otherPhones(text, DUMMY_HASH)).toHaveLength(1);
  });

  test('flags a foreign number that ends in the business digits', () => {
    expect(otherPhones(`call +49 7${z(2)} ${z(3)} ${z(3)}`, DUMMY_HASH).length).toBeGreaterThan(0);
    expect(otherPhones(`call +4915 7${z(2)} ${z(3)} ${z(3)}`, DUMMY_HASH).length).toBeGreaterThan(0);
  });

  test('without the business hash every number is another number', () => {
    expect(otherPhones(`+40 7${z(2)} ${z(3)} ${z(3)}`)).toHaveLength(2); // both patterns see it
  });

  test('links: tel: and wa.me only to the business number in full', () => {
    expect(phoneLinkProblems(`<a href="tel:+${DUMMY}">`, DUMMY_HASH)).toEqual([]);
    expect(phoneLinkProblems(`<a href="tel:00${DUMMY}">`, DUMMY_HASH)).toEqual([]);
    expect(phoneLinkProblems(`<a href="https://wa.me/${DUMMY}">`, DUMMY_HASH)).toEqual([]);
    expect(phoneLinkProblems(`<a href="tel:+${DUMMY.slice(0, -1)}1">`, DUMMY_HASH)).toHaveLength(1);
    expect(phoneLinkProblems(`<a href="tel:${OTHER_LOCAL.slice(0, -1)}0">`, DUMMY_HASH), 'a national tel: target is not the full number').toHaveLength(1);
    expect(phoneLinkProblems(`<a href="tel:+49${DUMMY.slice(2)}">`, DUMMY_HASH), 'a foreign number ending in the same digits').toHaveLength(1);
    expect(phoneLinkProblems(`<a href="sms:+${DUMMY}">`, DUMMY_HASH)).toHaveLength(1);
    expect(phoneLinkProblems(`<a href="https://wa.me/49${DUMMY.slice(2)}">`, DUMMY_HASH)).toHaveLength(1);
    expect(phoneLinkProblems(`<a href="https://wa.me/">`, DUMMY_HASH)).toHaveLength(1);
    expect(phoneLinkProblems(`<a href="https://api.whatsapp.com/send?phone=${DUMMY}">`, DUMMY_HASH)).toHaveLength(1);
    expect(phoneLinkProblems('a list of bots: WhatsApp, Slack', DUMMY_HASH), 'the plain word is not a link').toEqual([]);
  });

  test('exact business target: digits, +40 or 0040 only', () => {
    expect(isExactBusinessPhone(`+${DUMMY}`, DUMMY_HASH)).toBe(true);
    expect(isExactBusinessPhone(`+40 7${z(2)} ${z(3)} ${z(3)}`, DUMMY_HASH)).toBe(true);
    expect(isExactBusinessPhone(DUMMY, DUMMY_HASH)).toBe(true);
    expect(isExactBusinessPhone(`+4915${DUMMY.slice(2)}`, DUMMY_HASH)).toBe(false);
    expect(isExactBusinessPhone(`0${DUMMY.slice(2)}`, DUMMY_HASH)).toBe(false);
  });
});
