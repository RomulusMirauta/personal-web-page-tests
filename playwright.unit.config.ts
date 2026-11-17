import { defineConfig } from '@playwright/test';

/** Pure unit tests (no browser): helpers of the suite itself, such as the privacy pattern. */
export default defineConfig({
  testDir: 'unit',
  // Its own output folder: a unit run never wipes the artifacts of an E2E run going on in test-results/.
  outputDir: 'test-results-unit',
  fullyParallel: true,
  reporter: [['list']],
});
