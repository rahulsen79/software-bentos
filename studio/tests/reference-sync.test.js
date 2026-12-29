import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateWorkspace } from '../src/model.js';
import { applyReferenceConflict, reconcileReferences, referenceConflicts, resolveReferenceConflict } from '../src/reference-sync.js';

const baseline = JSON.parse(readFileSync(new URL('../src/reference-baseline-v2.json', import.meta.url), 'utf8'));
let counter = 0;
const createId = () => `test-id-${++counter}`;
const SOURCE = '3533:4691';
const key = node => `Figma reference · ${node}`;

// Simulates main.js seeding: each release copied with fresh ids.
function seeded(bundle = baseline, pick = () => true) {
  const quarters = structuredClone(bundle.quarters).filter(pick).map(quarter => ({
    ...quarter, id: createId(), stories: quarter.stories.map(story => ({ ...story, id: createId() }))
  }));
  return { version: 1, selectedQuarter: quarters.at(-1).id, quarters };
}

function revision3(edit = () => {}) {
  const bundle = structuredClone(baseline);
  for (const quarter of bundle.quarters) quarter.referenceRevision = 3;
  edit(bundle.quarters.find(quarter => quarter.referenceSource === SOURCE));
  return bundle;
}

const release = workspace => workspace.quarters.filter(quarter => quarter.referenceSource === SOURCE);
const story = (quarter, node) => quarter.stories.find(s => s.source === key(node));

test('untouched revision-2 copies update in place, keep ids and are idempotent', () => {
  const workspace = seeded();
  const before = release(workspace)[0];
  const incoming = revision3(quarter => { quarter.stories[0].summary = 'Refreshed copy.'; });
  const { workspace: next, changed, report } = reconcileReferences(workspace, incoming, { baseline, createId });
  assert.equal(changed, true);
  assert.equal(next.quarters.length, workspace.quarters.length);
  const [after] = release(next);
  assert.equal(after.id, before.id);
  assert.equal(after.referenceRevision, 3);
  assert.deepEqual(after.stories.map(s => s.id), before.stories.map(s => s.id));
  assert.equal(after.stories[0].summary, 'Refreshed copy.');
  assert.equal(report.conflicts.length, 0);
  assert.equal(release(workspace)[0].referenceRevision, 2, 'input is not mutated');
  const again = reconcileReferences(next, incoming, { baseline, createId });
  assert.equal(again.changed, false);
  assert.deepEqual(again.workspace, next);
});

test('edited copies merge three ways, keeping edits, local additions and deletions', () => {
  const workspace = seeded();
  const local = release(workspace)[0];
  story(local, '3533:4699').headline = 'My headline';
  story(local, '3533:4710').tier = 'small';
  story(local, '3533:4742').summary = 'Edited before removal upstream';
  local.stories = local.stories.filter(s => s.source !== key('3533:4752') && s.source !== key('3533:4770'));
  local.stories.push({ ...local.stories[0], id: 'local-addition', source: 'Workshop notes', headline: 'Local story' });

  const incoming = revision3(quarter => {
    const at = node => quarter.stories.find(s => s.source === key(node));
    at('3533:4699').summary = 'New supporting copy';
    at('3533:4710').tier = 'medium';
    at('3533:4710').headline = 'Upstream headline';
    at('3533:4752').summary = 'Changed upstream after local deletion';
    quarter.stories = quarter.stories.filter(s => ![key('3533:4742'), key('3533:4780')].includes(s.source));
    quarter.stories.splice(1, 0, { ...quarter.stories[1], id: 'upstream-new', source: key('3533:9999'), headline: 'Brand new' });
    quarter.title = 'Refreshed title';
  });
  const { workspace: next, report } = reconcileReferences(workspace, incoming, { baseline, createId });
  const [merged] = release(next);
  assert.equal(release(next).length, 1);
  assert.equal(merged.id, local.id);
  assert.equal(merged.title, 'Refreshed title');
  assert.equal(story(merged, '3533:4699').headline, 'My headline');
  assert.equal(story(merged, '3533:4699').summary, 'New supporting copy');
  assert.equal(story(merged, '3533:4710').tier, 'small', 'conflicting edit keeps the local value');
  assert.equal(story(merged, '3533:4710').headline, 'Upstream headline');
  assert.equal(story(merged, '3533:4742').summary, 'Edited before removal upstream');
  assert.equal(story(merged, '3533:4752'), undefined, 'local deletion is retained');
  assert.equal(story(merged, '3533:4770'), undefined);
  assert.equal(story(merged, '3533:4780'), undefined, 'untouched story removed upstream is dropped');
  assert.ok(merged.stories.some(s => s.id === 'local-addition'));
  assert.equal(merged.stories.findIndex(s => s.source === key('3533:9999')), 1, 'upstream addition follows its upstream neighbour');
  assert.deepEqual(referenceConflicts(merged).map(c => [c.kind, c.field || c.source]).sort(), [
    ['deleted-locally-changed-upstream', key('3533:4752')],
    ['field', 'tier'],
    ['removed-upstream', key('3533:4742')]
  ]);
  const tier = referenceConflicts(merged).find(c => c.field === 'tier');
  assert.deepEqual([tier.base, tier.local, tier.incoming], ['hero', 'small', 'medium']);
  assert.match(tier.message, /your tier was kept/);
  assert.equal(report.conflicts.length, 3);
  assert.equal(referenceConflicts(resolveReferenceConflict(merged, tier.id)).length, 2);
  assert.doesNotThrow(() => validateWorkspace(structuredClone(next)));
  assert.equal(reconcileReferences(next, incoming, { baseline, createId }).changed, false);
});

test('duplicate versions from earlier additive loading consolidate when untouched', () => {
  const workspace = seeded();
  const edited = release(workspace)[0];
  edited.stories[0].headline = 'Edited in v2';
  const incoming = revision3(quarter => { quarter.stories[1].summary = 'Refreshed'; });
  const pristineV3 = seeded(incoming, q => q.referenceSource === SOURCE).quarters[0];
  const pristineV2 = seeded(baseline, q => q.referenceSource === SOURCE).quarters[0];
  workspace.quarters.push(pristineV3, pristineV2);
  workspace.selectedQuarter = pristineV3.id;
  const { workspace: next, report } = reconcileReferences(workspace, incoming, { baseline, createId });
  assert.deepEqual(release(next).map(q => q.id), [edited.id]);
  assert.equal(next.selectedQuarter, edited.id);
  assert.equal(release(next)[0].stories[0].headline, 'Edited in v2');
  assert.equal(release(next)[0].stories[1].summary, 'Refreshed');
  assert.deepEqual(report.releases.find(r => r.source === SOURCE).removedQuarterIds.sort(), [pristineV2.id, pristineV3.id].sort());
});

test('revision-1 copies are never assumed untouched unless they match the revision-2 baseline', () => {
  const workspace = seeded(baseline, q => q.referenceSource === SOURCE);
  const matchesV2 = { ...seeded(baseline, q => q.referenceSource === SOURCE).quarters[0], referenceRevision: 1 };
  const olderEdited = { ...seeded(baseline, q => q.referenceSource === SOURCE).quarters[0], referenceRevision: 1 };
  olderEdited.stories[0].headline = 'Older or edited wording';
  workspace.quarters.push(matchesV2, olderEdited);
  const incoming = revision3(quarter => { quarter.stories[0].summary = 'Refreshed'; });
  const { workspace: next } = reconcileReferences(workspace, incoming, { baseline, createId });
  const ids = release(next).map(q => q.id);
  assert.ok(!ids.includes(matchesV2.id), 'copy identical to revision 2 consolidates');
  assert.deepEqual(ids, [olderEdited.id], 'edited copy becomes the single version');
  const [merged] = release(next);
  assert.equal(merged.stories[0].headline, 'Older or edited wording');
  assert.equal(merged.stories[0].summary, baseline.quarters.find(q => q.referenceSource === SOURCE).stories[0].summary, 'without a baseline differences are not overwritten');
  assert.ok(referenceConflicts(merged).some(c => c.field === 'headline' && c.incoming !== c.local));
  assert.ok(referenceConflicts(merged).some(c => c.field === 'summary' && c.incoming === 'Refreshed'));
});

test('a second edited copy is retained and flagged instead of deleted', () => {
  const workspace = seeded();
  const first = release(workspace)[0];
  first.stories[0].headline = 'Edit A';
  const second = seeded(baseline, q => q.referenceSource === SOURCE).quarters[0];
  second.stories[0].headline = 'Edit B';
  workspace.quarters.push(second);
  workspace.selectedQuarter = second.id;
  const { workspace: next, report } = reconcileReferences(workspace, revision3(), { baseline, createId });
  assert.deepEqual(release(next).map(q => q.id), [first.id, second.id]);
  const kept = release(next).find(q => q.id === first.id);
  assert.equal(release(next).find(q => q.id === second.id).referenceRevision, 3, 'selected copy receives the merge');
  assert.deepEqual(referenceConflicts(kept).map(c => c.kind), ['unmerged-copy']);
  assert.equal(kept.stories[0].headline, 'Edit A');
  assert.ok(report.conflicts.some(c => c.quarterId === first.id));
  assert.equal(reconcileReferences(next, revision3(), { baseline, createId }).changed, false);
});

test('ambiguous source matches and unverified additions are preserved for review', () => {
  const workspace = seeded();
  const local = release(workspace)[0];
  local.stories.push({ ...local.stories[0], id: 'manual-copy', headline: 'Duplicated by hand' });
  const incoming = revision3(quarter => { quarter.stories[0].headline = 'Upstream change'; });
  const { workspace: next } = reconcileReferences(workspace, incoming, { baseline, createId });
  const [merged] = release(next);
  assert.equal(merged.stories.filter(s => s.source === key('3533:4699')).length, 2);
  assert.ok(merged.stories.every(s => s.headline !== 'Upstream change'));
  assert.deepEqual(referenceConflicts(merged).map(c => c.kind), ['ambiguous-source']);

  const noBase = seeded(baseline, q => q.referenceSource === SOURCE);
  noBase.quarters[0].referenceRevision = 1;
  noBase.quarters[0].stories.pop();
  const result = reconcileReferences(noBase, revision3(), { baseline: null, createId }).workspace;
  const restored = release(result)[0].stories.at(-1);
  assert.equal(restored.inBento, false, 'possibly deleted stories return outside the bento');
  assert.ok(referenceConflicts(release(result)[0]).some(c => c.kind === 'added-unverified' && c.storyId === restored.id));
});

test('new releases are added, newer local copies are left alone and bad input is rejected', () => {
  const workspace = seeded(baseline, q => q.referenceSource !== SOURCE);
  workspace.quarters[0].referenceRevision = 9;
  const { workspace: next, report } = reconcileReferences(workspace, revision3(), { baseline, createId });
  assert.equal(release(next).length, 1);
  assert.equal(report.releases.find(r => r.source === SOURCE).action, 'added');
  assert.equal(report.releases.find(r => r.source === workspace.quarters[0].referenceSource).action, 'local-newer');
  assert.doesNotThrow(() => validateWorkspace(structuredClone(next)));
  const missing = revision3(); delete missing.quarters[0].referenceSource;
  assert.throws(() => reconcileReferences(workspace, missing, { baseline }), /missing its source identifier/);
  assert.throws(() => reconcileReferences(workspace, baseline, { baseline: revision3() }), /baseline .* is newer/);
});

function conflicted() {
  const workspace = seeded();
  const local = release(workspace)[0];
  story(local, '3533:4699').headline = 'My headline';
  story(local, '3533:4742').summary = 'Edited before removal upstream';
  local.title = 'My title';
  local.stories = local.stories.filter(s => s.source !== key('3533:4752'));
  const incoming = revision3(quarter => {
    const at = node => quarter.stories.find(s => s.source === key(node));
    at('3533:4699').headline = 'Upstream headline';
    at('3533:4752').summary = 'Changed upstream after local deletion';
    quarter.title = 'Upstream title';
    quarter.stories = quarter.stories.filter(s => s.source !== key('3533:4742'));
  });
  const next = reconcileReferences(workspace, incoming, { baseline, createId }).workspace;
  const quarter = release(next)[0];
  const find = (kind, extra = () => true) => referenceConflicts(quarter).find(c => c.kind === kind && extra(c));
  return { workspace: next, quarter, find, incoming };
}

test('field conflicts apply the refreshed value only while the local value is unchanged', () => {
  const { workspace, quarter, find } = conflicted();
  const headline = find('field', c => c.field === 'headline');
  const title = find('field', c => c.field === 'title');
  const applied = applyReferenceConflict(workspace, quarter.id, headline.id, 'use-incoming');
  const after = release(applied.workspace)[0];
  assert.equal(after.stories.find(s => s.id === headline.storyId).headline, 'Upstream headline');
  assert.ok(!referenceConflicts(after).some(c => c.id === headline.id));
  assert.equal(story(quarter, '3533:4699').headline, 'My headline', 'input is not mutated');
  assert.equal(release(applyReferenceConflict(workspace, quarter.id, title.id, 'use-incoming').workspace)[0].title, 'Upstream title');
  const dismissed = release(applyReferenceConflict(workspace, quarter.id, title.id, 'keep-local').workspace)[0];
  assert.equal(dismissed.title, 'My title');
  assert.ok(!referenceConflicts(dismissed).some(c => c.id === title.id));

  const edited = structuredClone(workspace);
  release(edited)[0].stories.find(s => s.id === headline.storyId).headline = 'Edited again';
  assert.throws(() => applyReferenceConflict(edited, quarter.id, headline.id, 'use-incoming'), { code: 'stale' });
  assert.throws(() => applyReferenceConflict(applied.workspace, quarter.id, headline.id, 'use-incoming'), { code: 'conflict-missing' });
  const tampered = structuredClone(workspace);
  release(tampered)[0].referenceConflicts.find(c => c.id === title.id).field = 'referenceSource';
  assert.throws(() => applyReferenceConflict(tampered, quarter.id, title.id, 'use-incoming'), { code: 'unsupported' });
});

test('a locally deleted story can be restored once with a new unique id', () => {
  const { workspace, quarter, find } = conflicted();
  const deleted = find('deleted-locally-changed-upstream');
  const ids = [quarter.id, quarter.stories[0].id, 'restored-id'];
  const { workspace: next, storyId } = applyReferenceConflict(workspace, quarter.id, deleted.id, 'use-incoming', { createId: () => ids.shift() });
  assert.equal(storyId, 'restored-id', 'ids already in the workspace are skipped');
  const restored = release(next)[0].stories.filter(s => s.source === key('3533:4752'));
  assert.deepEqual(restored.map(s => [s.id, s.summary]), [['restored-id', 'Changed upstream after local deletion']]);
  assert.doesNotThrow(() => validateWorkspace(structuredClone(next)));
  assert.throws(() => applyReferenceConflict(next, quarter.id, deleted.id, 'use-incoming'), { code: 'conflict-missing' });

  const readded = structuredClone(workspace);
  release(readded)[0].stories.push({ ...structuredClone(quarter.stories[0]), id: 'manual', source: key('3533:4752') });
  assert.throws(() => applyReferenceConflict(readded, quarter.id, deleted.id, 'use-incoming'), { code: 'already-present' });
  assert.equal(story(release(applyReferenceConflict(workspace, quarter.id, deleted.id, 'keep-local').workspace)[0], '3533:4752'), undefined);
});

test('upstream removals and ambiguous matches need an explicit choice', () => {
  const { workspace, quarter, find } = conflicted();
  const removed = find('removed-upstream');
  assert.equal(story(release(applyReferenceConflict(workspace, quarter.id, removed.id, 'use-incoming').workspace)[0], '3533:4742'), undefined);
  assert.ok(story(release(applyReferenceConflict(workspace, quarter.id, removed.id, 'keep-local').workspace)[0], '3533:4742'));

  const duplicate = seeded();
  const local = release(duplicate)[0];
  local.stories.push({ ...local.stories[0], id: 'manual-copy' });
  const merged = reconcileReferences(duplicate, revision3(q => { q.stories[0].headline = 'Changed'; }), { baseline, createId }).workspace;
  const ambiguous = referenceConflicts(release(merged)[0])[0];
  assert.throws(() => applyReferenceConflict(merged, local.id, ambiguous.id, 'use-incoming'), { code: 'manual-review' });
  assert.equal(release(applyReferenceConflict(merged, local.id, ambiguous.id, 'keep-local').workspace)[0].stories.length, local.stories.length);
  assert.throws(() => applyReferenceConflict(merged, local.id, ambiguous.id, 'merge'), { code: 'unknown-decision' });
});

test('separately kept copies are only removed with explicit confirmation', () => {
  const workspace = seeded();
  const first = release(workspace)[0];
  first.stories[0].headline = 'Edit A';
  const second = seeded(baseline, q => q.referenceSource === SOURCE).quarters[0];
  second.stories[0].headline = 'Edit B';
  workspace.quarters.push(second);
  workspace.selectedQuarter = first.id;
  const next = reconcileReferences(workspace, revision3(), { baseline, createId }).workspace;
  const note = referenceConflicts(next.quarters.find(q => q.id === second.id))[0];
  assert.equal(note.kind, 'unmerged-copy');
  assert.throws(() => applyReferenceConflict(next, second.id, note.id, 'use-incoming'), { code: 'manual-review' });
  assert.throws(() => applyReferenceConflict(next, second.id, note.id, 'remove-copy'), { code: 'confirmation-required' });

  const kept = applyReferenceConflict(next, second.id, note.id, 'keep-local').workspace;
  assert.deepEqual(release(kept).map(q => q.id), [first.id, second.id]);
  assert.equal(reconcileReferences(kept, revision3(), { baseline, createId }).changed, false, 'a dismissed copy is not flagged again');

  const selected = { ...structuredClone(next), selectedQuarter: second.id };
  const removed = applyReferenceConflict(selected, second.id, note.id, 'remove-copy', { confirmQuarterId: second.id });
  assert.equal(removed.removedQuarterId, second.id);
  assert.deepEqual(release(removed.workspace).map(q => q.id), [first.id]);
  assert.equal(removed.workspace.selectedQuarter, first.id);

  const orphan = structuredClone(next);
  orphan.quarters = orphan.quarters.filter(q => q.id !== first.id);
  assert.throws(() => applyReferenceConflict(orphan, second.id, note.id, 'remove-copy', { confirmQuarterId: second.id }), { code: 'target-missing' });
});
