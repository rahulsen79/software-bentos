import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

await access('studio/src/local/references.json');
const bundle = JSON.parse(await readFile('studio/src/local/references.json', 'utf8'));
const baseline = JSON.parse(await readFile('studio/src/reference-baseline-v2.json', 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));

try {
  await page.goto(process.env.BENTO_TEST_URL || 'http://127.0.0.1:4173/');
  await page.getByText('Figma reference copy · review source details').waitFor();
  assert.equal(await page.locator('.quarter').count(), 5);
  assert.equal(await page.getByText('Other versions').count(), 0, 'Unedited examples do not duplicate the references.');
  assert.equal(await page.locator('.release-state').innerText().then(text => text.includes('Draft')), true);
  const htmlEvent = page.waitForEvent('download');
  await page.getByText('Export bento', { exact: true }).click();
  await page.getByRole('button', { name: 'HTML for Figma' }).click();
  assert.match(await readFile(await (await htmlEvent).path(), 'utf8'), /2027-Q1 Release · Draft/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const element = document.querySelector('.quarter.is-active');
    const active = element.getBoundingClientRect();
    const timeline = element.parentElement.getBoundingClientRect();
    return active.left >= timeline.left && active.right <= timeline.right;
  }, null, { timeout: 5000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const reference of bundle.quarters) {
    await page.locator('.quarter').filter({ hasText: reference.label }).click();
    assert.equal(await page.locator('.story-tile').count(), reference.stories.length);
    assert.equal(await page.locator('.story-tile__image').count(), reference.stories.filter(story => story.tier !== 'small' && story.image).length);
    assert.equal(await page.locator('.story-tile__overlay').count(), reference.stories.filter(story => story.tier !== 'small' && story.imageOverlay).length);
    await page.waitForFunction(() => [...document.querySelectorAll('.story-tile img')].every(image => image.complete && image.naturalWidth > 0));
    for (const story of reference.stories.filter(item => item.sourceLabels)) {
      const tile = page.locator('.story-tile').filter({ hasText: story.headline });
      for (const label of story.sourceLabels.split(',').map(value => value.trim())) assert.ok((await tile.innerText()).includes(label), `${reference.label} omitted source label ${label}`);
    }
    await page.evaluate(() => { window.printCalled = false; window.print = () => { window.printCalled = true; }; });
    await page.getByText('Export bento', { exact: true }).click();
    await page.getByRole('button', { name: 'PDF', exact: true }).click();
    await page.waitForFunction(() => window.printCalled || document.querySelector('.notice--error'), { timeout: 10000 });
    const warning = await page.locator('.notice--error').count() ? await page.locator('.notice--error').innerText() : '';
    assert.equal(warning, '', `${reference.label}: ${warning}`);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
    const document = await getDocument({ data: Uint8Array.from(pdf), useSystemFonts: true }).promise;
    assert.equal(document.numPages, 1, `${reference.label} should fit one page`);
    const pdfPage = await document.getPage(1);
    const viewport = pdfPage.getViewport({ scale: 1 });
    assert.ok(Math.abs(viewport.width / viewport.height - 16 / 9) < 0.001);
    const contents = (await pdfPage.getTextContent()).items.map(item => item.str || '').join(' ');
    const normalize = value => value.replace(/\s+/g, '').trim();
    for (const [index, story] of reference.stories.entries()) {
      assert.ok(normalize(contents).includes(normalize(story.headline)), `${reference.label} omitted headline ${index + 1}`);
      if (story.summary) assert.ok(normalize(contents).includes(normalize(story.summary)), `${reference.label} omitted supporting copy ${index + 1}`);
    }
    await document.destroy();
    await page.emulateMedia({ media: 'screen' });
  }
  await page.reload();
  assert.equal(await page.locator('.quarter').count(), 5, 'References are not duplicated on reload.');
  await page.getByRole('button', { name: 'Edit bento' }).click();
  await page.locator('.story-tile').first().click();
  const savedHeadline = await page.getByLabel('Value-led headline').inputValue();
  await page.getByLabel('Value-led headline').fill(`${savedHeadline} revised`);
  await page.getByLabel('Supporting detail').fill('Long copy '.repeat(500));
  await page.getByRole('button', { name: 'Save candidate' }).click();
  await page.getByText('Saved locally', { exact: true }).waitFor();
  await page.reload();
  assert.ok((await page.locator('.story-tile').first().innerText()).includes(`${savedHeadline} revised`), 'Reference edits persist.');
  await page.evaluate(() => { window.printCalled = false; window.print = () => { window.printCalled = true; }; });
  await page.getByText('Export bento', { exact: true }).click();
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  await page.getByRole('alert').waitFor();
  assert.match(await page.getByRole('alert').innerText(), /does not fit the 16:9 PDF/);
  assert.equal(await page.evaluate(() => window.printCalled), false, 'Overflow must not print silently.');
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('software-bento-studio', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readwrite');
      const store = tx.objectStore('workspace');
      const request = store.get('current');
      request.onsuccess = () => {
        const workspace = request.result;
        const current = workspace.quarters.find(quarter => quarter.id === workspace.selectedQuarter);
        current.referenceRevision = 1;
        store.put(workspace, 'current');
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  assert.ok((await page.locator('.story-tile').first().innerText()).includes(`${savedHeadline} revised`), 'An older edited reference is preserved and remains selected.');
  assert.equal(await page.getByText('Other versions').count(), 0, 'Refreshing an edited release does not add another copy.');
  await page.getByRole('button', { name: /Review reference updates/ }).click();
  assert.match(await page.locator('.reference-review').innerText(), /your .* was kept/i);
  await page.getByRole('button', { name: 'Keep mine' }).first().click();
  if (await page.locator('dialog[open]').count()) await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
  const selectedId = await page.locator('.quarter.is-active').getAttribute('data-id');
  await page.waitForFunction(async id => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('software-bento-studio', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const saved = await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readonly');
      const request = tx.objectStore('workspace').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return saved?.selectedQuarter === id;
  }, selectedId);
  await page.reload();
  await page.locator('.quarter.is-active').waitFor();
  assert.equal(await page.locator('.quarter').count(), 5);
  assert.equal(await page.getByText('Other versions').count(), 0, 'The same reference is not duplicated on reload.');
  assert.deepEqual(errors, []);
  const migrationContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const migrationPage = await migrationContext.newPage();
  await migrationPage.goto(process.env.BENTO_TEST_URL || 'http://127.0.0.1:4173/');
  await migrationPage.getByText('Figma reference copy · review source details').waitFor();
  const older = structuredClone(baseline);
  const previous = older.quarters.find(quarter => quarter.referenceSource === '3333:4580');
  previous.stories.find(story => story.source.endsWith('3333:4597')).headline = 'My steering edit';
  older.selectedQuarter = previous.id;
  await migrationPage.evaluate(async workspace => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('software-bento-studio', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readwrite');
      tx.objectStore('workspace').put(workspace, 'current');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, older);
  await migrationPage.reload();
  await migrationPage.getByRole('button', { name: 'View bento candidate: My steering edit' }).waitFor();
  assert.equal(await migrationPage.locator('.quarter').count(), 5);
  assert.equal(await migrationPage.getByText('Other versions').count(), 0);
  await migrationPage.getByRole('button', { name: /Review reference updates/ }).click();
  const conflict = migrationPage.locator('.reference-review__item').filter({ hasText: 'your headline was kept' });
  assert.match(await conflict.innerText(), /Resume Pilot Assist from steering wheel/);
  await conflict.getByRole('button', { name: 'Use source' }).click();
  await migrationPage.getByRole('button', { name: 'View bento candidate: Resume Pilot Assist from steering wheel' }).waitFor();
  await migrationContext.close();
  console.log('Reference releases, draft status, persistent loading and 16:9 PDF verified.');
} finally {
  await browser.close();
}
