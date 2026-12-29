import test from 'node:test';
import assert from 'node:assert/strict';
import { BENTO_LIMIT, bentoStories, blankQuarter, blankStory, formatQuarterLabel, nextQuarter, storyFromRow, storiesFromLegacy, suggestedTier, validateWorkspace } from '../src/model.js';

test('priority suggestions use impact only and preserve missing ratings', () => {
  assert.equal(suggestedTier('XL'), 'hero');
  assert.equal(suggestedTier('L'), 'medium');
  assert.equal(suggestedTier('M'), 'small');
  assert.equal(suggestedTier(''), null);
});

test('mapped source rows never infer confirmation or platforms', () => {
  const story = storyFromRow(['Title', 'A benefit'], { headline: 0, summary: 1 }, 'example.xlsx, row 2');
  assert.equal(story.headline, 'Title');
  assert.equal(story.summary, 'A benefit');
  assert.equal(story.platform, '');
  assert.equal(story.status, 'unknown');
  assert.equal(story.source, 'example.xlsx, row 2');
  assert.equal(story.sourceTitle, 'Title');
  assert.equal(story.inBento, false);
});

test('older saved stories remain selected while imported candidates stay available outside the bento', () => {
  const legacyStory = blankStory({ headline: 'Existing' });
  delete legacyStory.inBento;
  const candidate = storyFromRow(['New'], { headline: 0 }, 'source');
  assert.deepEqual(bentoStories({ stories: [legacyStory, candidate] }), [legacyStory]);
  assert.equal(BENTO_LIMIT, 14);
});

test('quarter labels cross year boundaries and invalid labels are rejected', () => {
  assert.equal(blankQuarter('26 Q3').title, '');
  assert.equal(blankQuarter('2027-Q2 Release').illustrative, false);
  assert.equal(formatQuarterLabel('26 Q3'), '2026-Q3 Release');
  assert.equal(nextQuarter('26 Q4'), '2027-Q1 Release');
  assert.equal(nextQuarter('2026-Q2'), '2026-Q3 Release');
  assert.equal(nextQuarter('release 16'), '');
});

test('workspace restore rejects malformed and duplicate records', () => {
  const quarter = blankQuarter('26 Q3');
  quarter.stories.push(blankStory());
  const restored = validateWorkspace({ version: 1, selectedQuarter: 'missing', quarters: [quarter] });
  assert.equal(restored.selectedQuarter, quarter.id);
  const legacyQuarter = blankQuarter('26 Q4');
  delete legacyQuarter.illustrative;
  assert.equal(validateWorkspace({ version: 1, example: true, selectedQuarter: legacyQuarter.id, quarters: [legacyQuarter] }).quarters[0].illustrative, true);
  assert.throws(() => validateWorkspace({ version: 1, quarters: [quarter, quarter] }), /invalid quarter/);
  assert.throws(() => validateWorkspace({ version: 1, quarters: [] }), /not a supported/);
});

test('earlier bento imports retain editorial fields without inventing confirmation', () => {
  const [story] = storiesFromLegacy({ features: [{ headline: 'A feature', subheadline: 'A benefit', tier: 'hero', platform: 'A / B', tag: 'Safety', icon: '★' }] }, 'old.json');
  assert.equal(story.tier, 'hero');
  assert.equal(story.platform, 'A / B');
  assert.equal(story.symbol, '★');
  assert.equal(story.status, 'unknown');
  assert.throws(() => storiesFromLegacy({ features: [{ headline: '' }] }, 'old.json'), /needs a headline/);
});
