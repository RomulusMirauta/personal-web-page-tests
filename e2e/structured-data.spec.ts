import { isExactBusinessPhone } from './support/privacy';
import { expect, test } from './support/test';

/**
 * Structured data (JSON-LD) for search engines, as served (no JavaScript needed): a ProfilePage whose
 * main entity is the Person, with the facts the app shows: name, job title, email, the business
 * telephone (4355), a dateModified, languages, credentials, skills (knowsAbout) and what work is
 * sought (seeks: the roles, remote regions, and on-site / hybrid from Iași).
 */
type Json = Record<string, unknown>;

async function profile(request: import('@playwright/test').APIRequestContext, path: string): Promise<Json> {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  const blocks = [...(await response.text()).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]) as Json);
  const page = blocks.find((b) => b['@type'] === 'ProfilePage');
  expect(page, `${path}: a ProfilePage`).toBeDefined();
  return page!;
}

test.describe('structured data', { tag: '@all-devices' }, () => {
  test('/: a ProfilePage about the Person, with the business telephone, email, credentials and skills', { tag: '@critical' }, async ({ request }) => {
    const page = await profile(request, '/');
    expect(page.dateModified, 'dateModified is a date').toMatch(/^\d{4}-\d{2}-\d{2}/);
    const person = page.mainEntity as Json;
    expect(person['@type']).toBe('Person');
    expect(person.name).toMatch(/\S+ \S+/);
    expect(person.jobTitle).toMatch(/QA/);
    expect(person.email, 'an email address').toMatch(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i);
    expect(isExactBusinessPhone(String(person.telephone)), `telephone "${person.telephone}" is the business number`).toBe(true);
    const knows = person.knowsAbout as string[];
    expect(knows.length, 'knowsAbout lists the skills').toBeGreaterThanOrEqual(30);
    expect(new Set(knows).size, 'no skill twice').toBe(knows.length);
    const languages = (person.knowsLanguage as Json[]).map((l) => l.name);
    expect(languages).toContain('English');
    const credentials = person.hasCredential as Json[];
    expect(credentials.length).toBeGreaterThan(0);
    for (const c of credentials) {
      expect(c['@type']).toBe('EducationalOccupationalCredential');
      expect(String(c.name).length).toBeGreaterThan(2);
      expect((c.recognizedBy as Json)?.name, `${c.name}: recognized by a school`).toBeTruthy();
    }
    // A credential is never a certification the owner does not hold.
    expect(credentials.map((c) => String(c.name)).join(' | ')).not.toMatch(/ISTQB/);
  });

  test('/: seeks names the roles (Also open to included), the contract types, the remote regions and on-site / hybrid from Iași', async ({ request }) => {
    const person = (await profile(request, '/')).mainEntity as Json;
    const seeks = person.seeks as Json;
    expect(seeks['@type']).toBe('Demand');
    expect(seeks.name).toMatch(/Senior QA Automation Engineer/);
    expect(seeks.name).toMatch(/\bSDET\b/);
    expect(seeks.name, 'Also open to').toContain('Full-Stack Developer (Node.js + React)');
    expect(String(seeks.disambiguatingDescription)).toContain('B2B contracts (PFA / SRL) or employment contracts (CIM)');
    const regions = seeks.areaServed as string[];
    expect(regions[0]).toBe('Worldwide');
    expect(regions.length).toBeGreaterThan(5);
    const place = seeks.availableAtOrFrom as Json;
    expect(place['@type']).toBe('Place');
    expect((place.address as Json).addressLocality).toBe('Iași');
    expect(String(seeks.description)).toMatch(/hybrid and on-site/i);
  });

  test('/cv/ carries the same Person', async ({ request }) => {
    const home = (await profile(request, '/')).mainEntity as Json;
    const cv = (await profile(request, '/cv/')).mainEntity as Json;
    for (const key of ['name', 'jobTitle', 'email', 'telephone']) expect(cv[key], key).toEqual(home[key]);
  });
});
