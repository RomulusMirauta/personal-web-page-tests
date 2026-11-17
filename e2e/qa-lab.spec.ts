import { dispatch, openApp, screenOrder, settle } from './support/app';
import { expect, test } from './support/test';

/**
 * QA Lab (4356): the test counts are named by suite ("App unit suite", "App E2E suite"), so the
 * app's own figures never read as this public repository's; the link to the public tests repository
 * says it is a separate suite, opens a new tab and is named in sentence case.
 */
test.describe('QA Lab', () => {
  test('the counts are named by suite; the public tests repo is "a separate suite", in a new tab', async ({ page }) => {
    await openApp(page);
    test.skip(!(await screenOrder(page)).includes('lab'), 'no QA Lab screen');
    await dispatch(page, { t: 'tab/set', screen: 'lab' });
    await settle(page);
    const region = page.getByRole('region', { name: 'QA Lab' });
    await expect(region).toBeVisible();
    for (const label of ['App unit suite', 'App E2E suite']) {
      const tile = region.getByText(label, { exact: true });
      await expect(tile, label).toHaveCount(1);
      // Its count is a number (with a thousands separator, maybe).
      const card = tile.locator('xpath=ancestor::*[self::li or self::article or self::section][1]');
      await expect(card, `${label}: a count`).toContainText(/\b\d{1,3}(,\d{3})*\b/);
    }
    const repo = region.getByRole('link', { name: /^Public tests repo \(a separate suite\)/ });
    await expect(repo).toHaveCount(1);
    await expect(repo).toHaveAttribute('href', /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?$/);
    await expect(repo).toHaveAttribute('target', '_blank');
    await expect(repo).toHaveAccessibleName(/\(opens in a new tab\)$/);
  });
});
