import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { strToU8, zipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { blankQuarter, blankStory, exampleWorkspace } from '../src/model.js';

const executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = process.env.BENTO_TEST_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
let dismissNextDialog = false;
page.on('dialog', dialog => {
  if (dismissNextDialog) { dismissNextDialog = false; return dialog.dismiss(); }
  return dialog.accept();
});

async function editCandidate(name) {
  const picker = page.locator('.candidate-picker');
  if (!await picker.evaluate(element => element.open)) await picker.locator('summary').click();
  await page.getByRole('button', { name, exact: true }).click();
}

function workbook() {
  const rows = Array.from({ length: 202 }, (_, index) => {
    const number = index + 2;
    const title = index === 0 ? 'Imported story' : index === 201 ? 'Late spreadsheet story' : `Other story ${number}`;
    return `<row r="${number}"><c r="A${number}" t="inlineStr"><is><t>${title}</t></is></c><c r="B${number}" t="inlineStr"><is><t>A reviewed benefit</t></is></c></row>`;
  }).join('');
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Stories" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Title</t></is></c><c r="B1" t="inlineStr"><is><t>Description</t></is></c></row>${rows}</sheetData></worksheet>`
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, strToU8(content)]))));
}

async function seedIllustrativeExample(target) {
  const fixture = exampleWorkspace().quarters[1];
  fixture.title = 'Example workspace';
  await target.getByRole('button', { name: 'Edit bento' }).waitFor();
  await target.waitForFunction(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('software-bento-studio', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise((resolve, reject) => {
      const request = db.transaction('workspace').objectStore('workspace').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }, null, { timeout: 10000 });
    db.close();
    return !!value;
  });
  await target.evaluate(async quarter => {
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
        request.result.quarters.push(quarter);
        request.result.quarters.sort((a, b) => a.label.localeCompare(b.label));
        store.put(request.result, 'current');
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, fixture);
  await target.reload();
}

try {
  await page.goto(url);
  await page.locator('.example-badge').waitFor();
  const fillsMediumRow = await page.locator('.bento-zone--medium').evaluate(zone => {
    const last = zone.lastElementChild.getBoundingClientRect();
    const first = zone.children[zone.children.length - 2].getBoundingClientRect();
    const bounds = zone.getBoundingClientRect();
    return Math.abs(first.left - bounds.left) < 1 && Math.abs(last.right - bounds.right) < 1 && Math.abs(first.top - last.top) < 1;
  });
  assert.equal(fillsMediumRow, true, 'An odd final medium tile fills its row rather than leaving an empty cell.');
  assert.equal(await page.locator('.inspector').count(), 0, 'The default view should not expose composer controls.');
  assert.equal(await page.locator('.score-pair').count(), 0, 'The default view should not expose edit parameters.');
  assert.equal(await page.locator('.story-row .icon-button').count(), 0, 'The default candidate list should be read-only.');
  assert.equal(await page.locator('.topbar .button--orange').count(), 1, 'Make belongs in global navigation.');
  assert.equal(await page.locator('.topbar .export-menu').count(), 1, 'Export belongs in global navigation.');
  assert.equal(await page.locator('.timeline-section .button').count(), 0, 'The quarter timeline should only navigate between releases.');
  assert.equal(await page.locator('.story-tile').first().evaluate(element => getComputedStyle(element).borderRadius), '0px');
  assert.equal(await page.getByRole('button', { name: 'Make a new bento' }).evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(252, 100, 8)');
  assert.equal(await page.getByRole('button', { name: 'Make a new bento' }).evaluate(element => getComputedStyle(element).borderRadius), '999px');
  assert.equal(await page.locator('.quarter.is-active').evaluate(element => getComputedStyle(element).borderBottomWidth), '1px');
  assert.equal(await page.getByRole('button', { name: 'Edit bento' }).evaluate(element => getComputedStyle(element).borderColor), 'rgb(126, 150, 255)');
  assert.equal(await page.getByText('Export bento', { exact: true }).evaluate(element => getComputedStyle(element).borderColor), 'rgb(126, 150, 255)');
  await seedIllustrativeExample(page);
  await page.getByRole('button', { name: 'Make a new bento' }).click();
  await page.getByRole('heading', { name: '2027-Q2 Release' }).waitFor();
  await page.locator('.inspector').waitFor();
  assert.equal(await page.locator('.example-badge').count(), 0, 'New releases should not inherit the example marker.');
  await page.getByRole('button', { name: 'Bento Studio home' }).click();
  assert.equal(await page.locator('.inspector').count(), 0, 'Home returns to the timeline viewer.');
  assert.equal(await page.locator('.quarter.is-active').innerText(), '2027-Q2 Release', 'Home keeps the current release selected.');
  await page.getByRole('button', { name: /2026-Q3 Release/ }).click();
  await page.getByText('Other versions', { exact: true }).click();
  await page.getByRole('button', { name: '2026-Q3 Release · Illustrative workspace' }).click();
  assert.equal(await page.locator('.example-badge').count(), 1, 'Existing example releases should retain their marker.');
  const viewOrder = await page.locator('.story-tile').evaluateAll(elements => elements.map(element => element.dataset.id));
  await page.getByRole('button', { name: 'Edit bento' }).click();
  assert.deepEqual(await page.locator('.story-tile').evaluateAll(elements => elements.map(element => element.dataset.id)), viewOrder, 'View and edit should show the same collage order.');
  await page.getByRole('button', { name: 'Add a candidate', exact: true }).click();
  await page.getByLabel('Value-led headline').fill('A clearer journey');
  await page.getByLabel('Supporting detail').fill('Know what to expect.');
  assert.match(await page.locator('.story-tile.is-selected').innerText(), /A clearer journey/, 'Changes preview in the selected tile.');
  dismissNextDialog = true;
  await page.getByRole('button', { name: 'Bento Studio home' }).click();
  assert.equal(await page.getByLabel('Value-led headline').inputValue(), 'A clearer journey', 'Cancelling home navigation preserves the unsaved candidate.');
  await page.getByText('Review and source details').click();
  await page.locator('#story-form select[name="impact"]').selectOption('XL');
  await page.locator('#story-form select[name="effort"]').selectOption('S');
  await page.locator('#story-form select[name="status"]').selectOption('proposed');
  await page.getByLabel('Details', { exact: true }).fill('First level of detail.');
  await page.getByLabel('Further context').fill('Second level of detail.');
  assert.equal(await page.locator('#story-form select[name="tier"]').inputValue(), 'medium', 'Impact does not change visual size.');
  assert.match(await page.getByLabel('Tile size').locator('option[value="hero"]').innerText(), /^L/);
  await page.getByLabel('Regional flags').fill('US, SE');
  await page.getByRole('button', { name: 'Save candidate' }).click();
  await page.getByText('Saved locally', { exact: true }).waitFor();
  assert.equal(await page.locator('.story-tile.is-selected').count(), 1);
  await page.getByText('Review and source details').click();
  assert.equal(await page.locator('#story-form select[name="impact"]').inputValue(), 'XL');
  assert.equal(await page.locator('#story-form select[name="effort"]').inputValue(), 'S');
  assert.equal(await page.getByLabel('Regional flags').inputValue(), 'US, SE');
  assert.equal(await page.locator('.story-tile.is-selected .region-flag').count(), 2);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.reload();
  assert.equal(await page.locator('.inspector').count(), 0, 'Reload should return to view mode.');
  assert.equal(await page.locator('.story-list').count(), 0, 'The collage is the candidate overview.');
  await page.getByRole('button', { name: 'View bento candidate: A clearer journey' }).click();
  assert.match(await page.locator('dialog').innerText(), /First level of detail/);
  assert.equal(await page.locator('.detail-signals').count(), 0, 'View details should not expose edit parameters.');
  assert.equal(await page.getByRole('button', { name: 'Edit candidate' }).count(), 0);
  await page.getByText('Further context and source').click();
  assert.match(await page.locator('dialog').innerText(), /Second level of detail/);
  await page.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Edit bento' }).click();
  await page.getByRole('button', { name: 'Import source' }).click();
  await page.locator('#source-file').setInputFiles({ name: 'example.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: workbook() });
  await page.getByText('Row 2', { exact: true }).waitFor();
  await page.locator('#sheet-form input[name="row"]').first().check();
  await page.locator('#sheet-next').click();
  await page.getByText('Late spreadsheet story', { exact: false }).locator('..').locator('input').check();
  await page.locator('#sheet-prev').click();
  assert.equal(await page.locator('#sheet-form input[name="row"]').first().isChecked(), true);
  await page.getByRole('button', { name: 'Add selected candidates' }).click();
  await editCandidate('Imported story');
  assert.equal(await page.getByLabel('Supporting detail').inputValue(), 'A reviewed benefit');
  await page.getByText('Review and source details').click();
  assert.equal(await page.locator('#story-form select[name="status"]').inputValue(), 'unknown');
  await page.getByText('Original source fields').click();
  assert.match(await page.locator('.source-fields').innerText(), /A reviewed benefit/);

  const pdfPage = await context.newPage();
  await pdfPage.setContent(`<html><body style="font-size:8px;line-height:10px"><div>Imported PDF story</div>${Array.from({ length: 205 }, (_, i) => `<div>PDF line ${i}</div>`).join('')}<div>PDF later story</div></body></html>`);
  const pdf = await pdfPage.pdf();
  await pdfPage.close();
  await page.getByRole('button', { name: 'Import source' }).click();
  await page.locator('#source-file').setInputFiles({ name: 'example.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.getByText('Imported PDF story', { exact: false }).waitFor();
  await page.locator('#pdf-form input[name="line"]').first().check();
  await page.locator('#pdf-next').click();
  await page.getByText('PDF later story', { exact: false }).locator('..').locator('input').check();
  await page.locator('#pdf-prev').click();
  assert.equal(await page.locator('#pdf-form input[name="line"]').first().isChecked(), true);
  await page.getByRole('button', { name: 'Add selected candidates' }).click();
  await editCandidate('Imported PDF story');

  await page.getByRole('button', { name: 'Import source' }).click();
  await page.locator('#source-file').setInputFiles({ name: 'earlier.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ features: [{ headline: 'Earlier story', tier: 'hero', platform: 'Example platform', icon: '★' }] })) });
  await page.locator('#legacy-form input[name="story"]').first().check();
  await page.getByRole('button', { name: 'Add selected candidates' }).click();
  await editCandidate('Earlier story');
  await page.getByText('Review and source details').click();
  assert.equal(await page.locator('#story-form select[name="status"]').inputValue(), 'unknown');

  await page.getByText('Workspace', { exact: true }).click();
  const backupEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up workspace' }).click();
  const backup = await backupEvent;
  const backupContents = await readFile(await backup.path());
  assert.match(backupContents.toString(), /Earlier story/);
  await page.locator('#restore-file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backupContents });
  await page.getByText('Backup restored on this device.').waitFor();

  const legacy = JSON.parse(await readFile('bento-data.json', 'utf8'));
  const tileCountBeforeImport = await page.locator('.story-tile').count();
  await page.getByRole('button', { name: 'Import source' }).click();
  await page.locator('#source-file').setInputFiles({ name: 'bento-data.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) });
  await page.locator('#legacy-form').waitFor();
  assert.equal(await page.locator('#legacy-form input[name="story"]').count(), legacy.features.length);
  for (const checkbox of await page.locator('#legacy-form input[name="story"]').all()) await checkbox.check();
  await page.getByRole('button', { name: 'Add selected candidates' }).click();
  assert.equal(await page.locator('.story-tile').count(), tileCountBeforeImport, 'Imported candidates do not enter the bento automatically.');
  if (!await page.locator('.candidate-picker').evaluate(element => element.open)) await page.locator('.candidate-picker summary').click();
  await page.getByRole('button', { name: `Add ${legacy.features.at(-1).headline} to bento` }).click();
  assert.equal(await page.locator('.story-tile').count(), tileCountBeforeImport + 1, await page.locator('.candidate-picker').innerText());

  await page.getByRole('button', { name: 'View bento', exact: true }).click();
  await page.getByRole('button', { name: 'Edit bento' }).waitFor();
  assert.equal(await page.locator('.score-pair').count(), 0);
  assert.equal(await page.locator('.story-list').count(), 0);
  assert.equal(await page.locator('.story-row .icon-button').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Back up workspace' }).count(), 0);
  await page.getByRole('button', { name: 'View bento candidate: A clearer journey' }).click();
  assert.equal(await page.locator('dialog').evaluate(el => el.classList.contains('dialog--sheet')), true);
  assert.equal(await page.locator('.detail-signals').count(), 0);
  await page.getByRole('button', { name: 'Done' }).click();
  const download = page.waitForEvent('download');
  await page.getByText('Export bento', { exact: true }).click();
  await page.getByRole('button', { name: 'HTML for Figma' }).click();
  assert.match((await download).suggestedFilename(), /\.html$/);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.print-header').isVisible(), true);
  const output = await page.pdf({ printBackground: true });
  assert.equal(output.subarray(0, 4).toString(), '%PDF');
  const outputDoc = await getDocument({ data: Uint8Array.from(output), useSystemFonts: true }).promise;
  let outputText = '';
  for (let i = 1; i <= outputDoc.numPages; i++) {
    const textContent = await (await outputDoc.getPage(i)).getTextContent();
    outputText += textContent.items.map(item => item.str || '').join(' ');
  }
  await outputDoc.destroy();
  assert.match(outputText, /A clearer journey/);
  assert.match(outputText, /Proposed/);
  assert.ok(outputText.includes(legacy.features.at(-1).headline), 'The PDF should include the last imported story.');
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: /2027-Q2 Release/ }).click();
  await page.getByRole('button', { name: 'Edit bento' }).click();
  await page.getByRole('button', { name: 'Release name' }).click();
  await page.locator('#quarter-form input[name="label"]').fill('release 16');
  await page.getByRole('button', { name: 'Save release' }).click();
  const quarterCount = await page.locator('.quarter').count();
  await page.getByRole('button', { name: 'Make a new bento' }).click();
  assert.match(await page.getByRole('alert').innerText(), /latest quarter label is not recognized/i);
  assert.equal(await page.locator('.quarter').count(), quarterCount);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await page.locator('.topbar .button--orange').isVisible(), true);
  assert.equal(await page.locator('.topbar .export-menu > summary').isVisible(), true);
  const editorContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const editorPage = await editorContext.newPage();
  await editorPage.goto(url);
  await seedIllustrativeExample(editorPage);
  await editorPage.getByText('Other versions', { exact: true }).click();
  await editorPage.getByRole('button', { name: '2026-Q3 Release · Illustrative workspace' }).click();
  await editorPage.getByRole('button', { name: 'Edit bento' }).click();
  await editorPage.getByRole('button', { name: 'Edit bento candidate: A clearer view of your journey' }).click();
  assert.equal(await editorPage.getByRole('button', { name: 'Move down' }).isDisabled(), true, 'A lone lead has no same-size neighbor.');
  await editorPage.getByText('Review and source details').click();
  await editorPage.getByLabel('Copy review').selectOption('approved');
  await editorPage.getByLabel('Value-led headline').fill('Unsaved headline');
  assert.equal(await editorPage.getByLabel('Copy review').inputValue(), 'draft', 'Changing approved copy returns it to draft.');
  assert.match(await editorPage.locator('.story-tile.is-selected').innerText(), /Unsaved headline/);
  assert.equal(await editorPage.locator('#save-state').innerText(), 'Unsaved candidate');
  assert.equal(await editorPage.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, 'Reloading warns about an unsaved draft.');
  editorPage.once('dialog', dialog => dialog.dismiss());
  await editorPage.getByRole('button', { name: 'View bento' }).click();
  assert.equal(await editorPage.getByLabel('Value-led headline').inputValue(), 'Unsaved headline', 'Rejecting discard keeps the draft.');
  editorPage.once('dialog', dialog => dialog.accept());
  await editorPage.getByRole('button', { name: 'View bento' }).click();
  await editorPage.getByRole('button', { name: 'View bento candidate: A clearer view of your journey' }).waitFor();
  await editorPage.getByRole('button', { name: 'Edit bento' }).click();
  await editorPage.getByRole('button', { name: 'Edit bento candidate: A clearer view of your journey' }).click();
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lE8AAAAASUVORK5CYII=', 'base64');
  await editorPage.locator('input[name="imageFile"]').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: image });
  await editorPage.locator('.story-tile.is-selected .story-tile__image').waitFor();
  await editorPage.getByLabel('Volvo icon').selectOption('parking');
  await editorPage.getByRole('button', { name: 'Save candidate' }).click();
  await editorPage.getByText('Saved locally').waitFor();
  await editorPage.reload();
  assert.equal(await editorPage.locator('.story-tile__image').count(), 1, 'Uploaded images persist into the viewer.');
  assert.equal(await editorPage.locator('.story-icon').count(), 1, 'Selected Volvo icons persist into the viewer.');
  await editorPage.getByRole('button', { name: 'Edit bento' }).click();
  await editorPage.getByRole('button', { name: 'Add a candidate', exact: true }).click();
  await editorPage.getByLabel('Value-led headline').fill('Another medium candidate');
  await editorPage.getByRole('button', { name: 'Save candidate' }).click();
  await editorPage.getByRole('button', { name: 'Move up' }).click();
  const headings = await editorPage.locator('.story-tile__bottom strong').allTextContents();
  assert.ok(headings.indexOf('Another medium candidate') < headings.indexOf('Make everyday controls easier'), 'Reordering skips other sizes.');
  assert.ok(headings.indexOf('More confidence when you park') < headings.indexOf('Another medium candidate'));
  await editorPage.setViewportSize({ width: 390, height: 844 });
  assert.equal(await editorPage.locator('.inspector').isVisible(), true);
  assert.equal(await editorPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'The mobile editor fits the viewport.');
  await editorPage.getByLabel('Value-led headline').fill('A'.repeat(160));
  const titleFits = await editorPage.locator('.story-tile.is-selected').evaluate(tile => {
    const tileBox = tile.getBoundingClientRect();
    const textBox = tile.querySelector('.story-tile__bottom').getBoundingClientRect();
    return textBox.bottom <= tileBox.bottom + 1;
  });
  assert.equal(titleFits, true, 'Long headlines remain inside their tile.');
  await editorContext.close();

  const capacityContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const capacityPage = await capacityContext.newPage();
  capacityPage.on('dialog', dialog => dialog.accept());
  capacityPage.on('pageerror', error => errors.push(error.message));
  await capacityPage.goto(url);
  await capacityPage.getByRole('button', { name: 'Edit bento' }).click();
  const quarter = blankQuarter('2026-Q3 Release');
  quarter.stories = Array.from({ length: 16 }, (_, index) => blankStory({
    headline: `Capacity story ${index}`,
    tier: index < 2 || index === 14 ? 'hero' : index < 6 ? 'medium' : 'small',
    inBento: index < 14,
    icon: index === 0 ? 'parking' : ''
  }));
  const backupFor = q => Buffer.from(JSON.stringify({ version: 1, selectedQuarter: q.id, quarters: [q] }));
  await capacityPage.locator('#restore-file').setInputFiles({ name: 'capacity.json', mimeType: 'application/json', buffer: backupFor(quarter) });
  await capacityPage.getByText('Backup restored on this device.').waitFor();
  assert.equal(await capacityPage.locator('.story-tile').count(), 14);
  await capacityPage.locator('.candidate-picker summary').click();
  await capacityPage.getByRole('button', { name: 'Add Capacity story 14 to bento' }).click();
  assert.match(await capacityPage.getByRole('alert').innerText(), /up to 14 stories/);
  assert.equal(await capacityPage.locator('.story-tile').count(), 14);
  await capacityPage.getByRole('button', { name: 'Remove Capacity story 13 from bento' }).click();
  await capacityPage.getByRole('button', { name: 'Add Capacity story 14 to bento' }).click();
  assert.equal(await capacityPage.locator('.story-tile').count(), 14);
  const heroBoxes = await capacityPage.locator('.bento-zone--hero .story-tile').all();
  const [firstHero, secondHero, thirdHero] = await Promise.all(heroBoxes.map(tile => tile.boundingBox()));
  assert.equal(heroBoxes.length, 3);
  assert.ok(firstHero.width > secondHero.width * 1.8 && Math.abs(secondHero.y - thirdHero.y) < 1, 'Three lead tiles adapt into a full-width tile and a split row.');
  await capacityPage.getByRole('button', { name: 'View bento' }).click();
  await capacityPage.emulateMedia({ media: 'print' });
  const capacityPdf = await capacityPage.pdf({ printBackground: true, preferCSSPageSize: true });
  const capacityDocument = await getDocument({ data: Uint8Array.from(capacityPdf), useSystemFonts: true }).promise;
  assert.equal(capacityDocument.numPages, 1, 'A typical 14-story bento fits the landscape PDF.');
  const capacityText = (await (await capacityDocument.getPage(1)).getTextContent()).items.map(item => item.str || '').join(' ');
  assert.match(capacityText, /Capacity story 14/);
  assert.doesNotMatch(capacityText, /Capacity story 13/);
  await capacityDocument.destroy();
  await capacityPage.emulateMedia({ media: 'screen' });
  await capacityPage.getByText('Export bento', { exact: true }).click();
  const htmlEvent = capacityPage.waitForEvent('download');
  await capacityPage.getByRole('button', { name: 'HTML for Figma' }).click();
  const exported = (await readFile(await (await htmlEvent).path())).toString();
  assert.match(exported, /Capacity story 14/);
  assert.doesNotMatch(exported, /Capacity story 13|Capacity story 15/);
  assert.match(exported, /data:image\/svg\+xml/, 'The HTML snapshot embeds the selected Volvo icon.');
  await capacityPage.reload();
  await capacityPage.locator('.story-tile').first().waitFor();
  assert.equal(await capacityPage.locator('.story-tile').count(), 14);

  await capacityPage.getByRole('button', { name: 'Edit bento' }).click();
  quarter.stories[14].inBento = true;
  await capacityPage.locator('#restore-file').setInputFiles({ name: 'over-capacity.json', mimeType: 'application/json', buffer: backupFor(quarter) });
  assert.match(await capacityPage.locator('.bento-empty').innerText(), /15 selected candidates/);
  assert.equal(await capacityPage.locator('.story-tile').count(), 0, 'Existing over-capacity backups are not silently truncated.');
  if (!await capacityPage.locator('.candidate-picker').evaluate(element => element.open)) await capacityPage.locator('.candidate-picker summary').click();
  await capacityPage.getByRole('button', { name: 'Remove Capacity story 13 from bento' }).click();
  assert.equal(await capacityPage.locator('.story-tile').count(), 14);
  await capacityContext.close();
  assert.deepEqual(errors, []);
  console.log('Browser workflow passed: timeline creation, default view, composer mode, imports, backup, export, print, and mobile.');
} finally {
  await browser.close();
}
