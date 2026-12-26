'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

// A restored application tab starts before Playwright can install its clock;
// even one such tab can persist a real-date visit in the shared IndexedDB.
async function launchClockedProfile(profile, options) {
  const context = await chromium.launchPersistentContext(profile, options);
  const restored = context.pages().map(page => page.url()).filter(url => /^(file|https?):/.test(url));
  if (restored.length) {
    await context.close();
    assert.fail('Unexpected restored document before the QA clock was installed: ' + restored.join(', '));
  }
  return context;
}

async function closeForRestart(context) {
  // Leave just a blank page as the session's restore target. Closing the last
  // window with the app still visible may keep it in Chromium's session file.
  const blank = context.pages().find(page => page.url() === 'about:blank') || await context.newPage();
  for (const page of context.pages()) {
    if (page !== blank) await page.close({ runBeforeUnload: false });
  }
  await context.close(); // retain the profile, including its IndexedDB
}

module.exports = { launchClockedProfile, closeForRestart };
