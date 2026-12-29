// Three-way reconciliation of Figma-derived reference releases into a saved Studio workspace.
// Pure: inputs are never mutated; the caller decides whether to persist the returned workspace.
import { validateWorkspace } from './model.js';

const QUARTER_META = new Set(['id', 'stories', 'referenceSource', 'referenceRevision', 'referenceConflicts', 'referenceCopyReviewed']);
const STORY_META = new Set(['id']);

const revisionOf = quarter => Number(quarter?.referenceRevision) || 1;
const storyKey = story => (typeof story?.source === 'string' ? story.source.trim() : '');
const normalize = value => (value === undefined || value === null ? '' : value);
const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
const fieldsOf = (skip, ...records) => [...new Set(records.filter(Boolean).flatMap(Object.keys))].filter(key => !skip.has(key));
const titleOf = story => story?.headline || story?.sourceTitle || storyKey(story) || 'Untitled story';

function sameRecord(skip, a, b) {
  return fieldsOf(skip, a, b).every(key => same(a[key], b[key]));
}

export function sameStoryContent(a, b) {
  return sameRecord(STORY_META, a, b);
}

export function sameReferenceContent(a, b) {
  return sameRecord(QUARTER_META, a, b)
    && a.stories.length === b.stories.length
    && a.stories.every((story, index) => sameStoryContent(story, b.stories[index]));
}

function readBundle(bundle, name) {
  const quarters = validateWorkspace(structuredClone(bundle)).quarters;
  const bySource = new Map();
  for (const quarter of quarters) {
    if (typeof quarter.referenceSource !== 'string' || !quarter.referenceSource) throw new Error(`A ${name} reference release is missing its source identifier.`);
    if (bySource.has(quarter.referenceSource)) throw new Error(`The ${name} references contain ${quarter.referenceSource} more than once.`);
    bySource.set(quarter.referenceSource, quarter);
  }
  return bySource;
}

function groupByKey(stories) {
  const map = new Map();
  for (const story of stories) {
    const key = storyKey(story);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(story);
  }
  return map;
}

// Field-level merge. base === undefined means no common ancestor is known (two-way).
function mergeFields(skip, base, local, incoming, onConflict) {
  const result = { ...local };
  for (const key of fieldsOf(skip, base, local, incoming)) {
    const l = local[key];
    const i = incoming[key];
    if (same(l, i)) continue;
    if (base && same(l, base[key])) { result[key] = i; continue; }
    if (base && same(i, base[key])) continue;
    onConflict(key, base ? base[key] : undefined, l, i);
  }
  return result;
}

function mergeStories({ base, local, incoming, revision, createId, conflict, summary }) {
  const baseMap = base ? groupByKey(base.stories) : new Map();
  const localMap = groupByKey(local.stories);
  const incomingMap = groupByKey(incoming.stories);
  const ambiguous = key => (baseMap.get(key)?.length || 0) > 1 || (localMap.get(key)?.length || 0) > 1 || (incomingMap.get(key)?.length || 0) > 1;
  const handled = new Set();
  const result = [];

  for (const story of local.stories) {
    const key = storyKey(story);
    if (!key) { result.push(story); continue; }
    if (ambiguous(key)) {
      result.push(story);
      if (!handled.has(key)) {
        handled.add(key);
        conflict({ kind: 'ambiguous-source', source: key, storyId: story.id, incoming: incomingMap.get(key) || [],
          message: `Several stories use the source “${key}”, so revision ${revision} was not applied to them automatically. Compare them and keep the right copy.` });
      }
      continue;
    }
    handled.add(key);
    const b = baseMap.get(key)?.[0];
    const i = incomingMap.get(key)?.[0];
    if (i) {
      result.push(mergeFields(STORY_META, base ? b : undefined, story, i, (field, baseValue, localValue, incomingValue) => conflict({
        kind: 'field', source: key, storyId: story.id, field, base: baseValue, local: localValue, incoming: incomingValue,
        message: `“${titleOf(story)}”: your ${field} was kept. Revision ${revision} has a different ${field}.`
      })));
      continue;
    }
    if (b && sameStoryContent(story, b)) { summary.removedStories.push({ source: key, storyId: story.id }); continue; }
    result.push(story);
    if (b || !base) {
      conflict({ kind: 'removed-upstream', source: key, storyId: story.id,
        message: `“${titleOf(story)}” is not in revision ${revision}. It was kept${b ? ' because you edited it' : ' because its earlier version could not be verified'}; remove it if it is no longer needed.` });
    }
  }

  for (const [index, story] of incoming.stories.entries()) {
    const key = storyKey(story);
    if (key && handled.has(key)) continue;
    if (key && ambiguous(key)) {
      handled.add(key);
      conflict({ kind: 'ambiguous-source', source: key, storyId: null, incoming: incomingMap.get(key),
        message: `Revision ${revision} has several stories with the source “${key}”; they were not added automatically.` });
      continue;
    }
    if (key) handled.add(key);
    const b = key ? baseMap.get(key)?.[0] : undefined;
    if (b) {
      if (!sameStoryContent(b, story)) {
        conflict({ kind: 'deleted-locally-changed-upstream', source: key, storyId: null, incoming: story,
          message: `You removed “${titleOf(b)}”, and revision ${revision} changed it. It has not been restored.` });
      }
      continue;
    }
    const added = { ...structuredClone(story), id: createId() };
    if (!base) {
      added.inBento = false;
      conflict({ kind: 'added-unverified', source: key || null, storyId: added.id,
        message: `“${titleOf(story)}” from revision ${revision} was added as a candidate outside the bento because it may have been removed here before.` });
    }
    summary.addedStories.push({ source: key || null, storyId: added.id });
    const previous = incoming.stories.slice(0, index).reverse().map(storyKey).find(k => k && result.some(s => storyKey(s) === k));
    const at = previous ? result.findLastIndex(s => storyKey(s) === previous) + 1 : result.length;
    result.splice(at, 0, added);
  }
  return result;
}

function freshCopy(quarter, createId) {
  const copy = structuredClone(quarter);
  copy.id = createId();
  for (const story of copy.stories) story.id = createId();
  return copy;
}

/**
 * Reconcile a refreshed reference bundle into a saved workspace.
 * @param workspace  saved workspace (validated, version 1)
 * @param incoming   refreshed bundle, e.g. revision 3
 * @param options.baseline  the bundle the workspace was last seeded from (revision 2); optional
 * @param options.createId  id factory, defaults to crypto.randomUUID
 * @returns {{ workspace, changed, report }}
 */
export function reconcileReferences(workspace, incoming, { baseline = null, createId = () => crypto.randomUUID() } = {}) {
  const next = validateWorkspace(structuredClone(workspace));
  const incomingBySource = readBundle(incoming, 'refreshed');
  const baselineBySource = baseline ? readBundle(baseline, 'baseline') : new Map();
  const report = { changed: false, releases: [], conflicts: [] };

  for (const [source, theirs] of incomingBySource) {
    const revision = revisionOf(theirs);
    const base = baselineBySource.get(source);
    if (base && revisionOf(base) > revision) throw new Error(`The baseline for ${source} is newer than the refreshed reference.`);
    const entry = { source, label: theirs.label, revision, action: 'unchanged', quarterId: null, removedQuarterIds: [], retainedQuarterIds: [], removedStories: [], addedStories: [], conflicts: 0 };
    report.releases.push(entry);
    const copies = next.quarters.filter(q => q.referenceSource === source);
    if (copies.some(q => revisionOf(q) > revision)) { entry.action = 'local-newer'; continue; }

    const hasNotes = q => Array.isArray(q.referenceConflicts) && q.referenceConflicts.length > 0;
    const classify = q => {
      if (hasNotes(q)) return revisionOf(q) >= revision ? 'edited-current' : base && revisionOf(q) === revisionOf(base) ? 'edited-baseline' : 'edited-unknown';
      if (sameReferenceContent(q, theirs)) return 'pristine-current';
      if (base && sameReferenceContent(q, base)) return 'pristine-baseline';
      if (revisionOf(q) >= revision) return 'edited-current';
      return base && revisionOf(q) === revisionOf(base) ? 'edited-baseline' : 'edited-unknown';
    };
    const kinds = new Map(copies.map(q => [q, classify(q)]));
    const pick = kind => {
      const matching = copies.filter(q => kinds.get(q) === kind);
      return matching.find(q => q.id === next.selectedQuarter) || matching[0];
    };
    const target = pick('edited-current') || pick('edited-baseline') || pick('edited-unknown') || pick('pristine-current') || pick('pristine-baseline');
    const conflict = details => {
      const record = { id: createId(), revision, ...details };
      entry.conflicts++;
      report.conflicts.push({ quarterId: entry.quarterId, label: theirs.label, ...record });
      (target.referenceConflicts ||= []).push(record);
    };

    if (!target) {
      const added = freshCopy(theirs, createId);
      next.quarters.push(added);
      Object.assign(entry, { action: 'added', quarterId: added.id, addedStories: added.stories.map(s => ({ source: storyKey(s) || null, storyId: s.id })) });
      report.changed = true;
      continue;
    }
    entry.quarterId = target.id;
    const kind = kinds.get(target);

    if (kind === 'edited-baseline' || kind === 'edited-unknown') {
      const mergeBase = kind === 'edited-baseline' ? base : null;
      const merged = mergeFields(QUARTER_META, mergeBase || undefined, target, theirs, (field, baseValue, localValue, incomingValue) => conflict({
        kind: 'field', source: null, storyId: null, field, base: baseValue, local: localValue, incoming: incomingValue,
        message: `Release ${field}: your value was kept. Revision ${revision} has a different ${field}.`
      }));
      merged.stories = mergeStories({ base: mergeBase, local: target, incoming: theirs, revision, createId, conflict, summary: entry });
      Object.assign(target, merged, { referenceRevision: revision, referenceConflicts: target.referenceConflicts });
      if (!target.referenceConflicts) delete target.referenceConflicts;
      entry.action = kind === 'edited-baseline' ? 'merged' : 'merged-without-baseline';
    } else if (kind === 'pristine-baseline') {
      const ids = new Map(target.stories.map(s => [storyKey(s), s.id]));
      const replacement = structuredClone(theirs);
      for (const story of replacement.stories) {
        const key = storyKey(story);
        story.id = key && ids.has(key) ? ids.get(key) : createId();
        ids.delete(key);
      }
      Object.assign(target, replacement, { id: target.id });
      entry.action = 'updated';
    }
    if (entry.action !== 'unchanged') report.changed = true;

    for (const copy of copies) {
      if (copy === target) continue;
      if (kinds.get(copy).startsWith('pristine')) {
        next.quarters.splice(next.quarters.indexOf(copy), 1);
        entry.removedQuarterIds.push(copy.id);
        if (next.selectedQuarter === copy.id) next.selectedQuarter = target.id;
        report.changed = true;
        continue;
      }
      entry.retainedQuarterIds.push(copy.id);
      if ((Number(copy.referenceCopyReviewed) || 0) < revision && !(copy.referenceConflicts || []).some(note => note.kind === 'unmerged-copy' && note.revision === revision)) {
        const record = { id: createId(), revision, kind: 'unmerged-copy', source: null, storyId: null, mergedInto: target.id,
          message: `This edited copy (revision ${revisionOf(copy)}) was kept separately. Revision ${revision} was applied to another copy of ${theirs.label}; move any edits you need, then remove this copy.` };
        (copy.referenceConflicts ||= []).push(record);
        report.conflicts.push({ quarterId: copy.id, label: theirs.label, ...record });
        entry.conflicts++;
        report.changed = true;
      }
    }
  }
  return { workspace: validateWorkspace(next), changed: report.changed, report };
}

export function referenceConflicts(quarter) {
  return Array.isArray(quarter?.referenceConflicts) ? quarter.referenceConflicts : [];
}

export function resolveReferenceConflict(quarter, conflictId) {
  return { ...quarter, referenceConflicts: referenceConflicts(quarter).filter(note => note.id !== conflictId) };
}

export class ReferenceConflictError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReferenceConflictError';
    this.code = code;
  }
}

const PROTECTED_FIELDS = new Set([...QUARTER_META, 'id']);

function allIds(workspace) {
  return new Set(workspace.quarters.flatMap(quarter => [quarter.id, ...quarter.stories.map(story => story.id)]));
}

function uniqueId(workspace, createId) {
  const taken = allIds(workspace);
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = createId();
    if (typeof candidate === 'string' && candidate && !taken.has(candidate)) return candidate;
  }
  throw new ReferenceConflictError('id-collision', 'A unique story id could not be created.');
}

/**
 * Apply or dismiss one reference conflict.
 * decision: 'keep-local' only dismisses the note; workspace content is never changed;
 *           'use-incoming' applies the refreshed reference's version;
 *           'remove-copy' (unmerged-copy only) deletes that copy, and only when options.confirmQuarterId === quarterId.
 * Throws ReferenceConflictError (with .code) instead of guessing when the action is unsafe.
 * @returns {{ workspace, changed, conflict, storyId, removedQuarterId }}
 */
export function applyReferenceConflict(workspace, quarterId, conflictId, decision, { createId = () => crypto.randomUUID(), confirmQuarterId = null } = {}) {
  if (!['keep-local', 'use-incoming', 'remove-copy'].includes(decision)) throw new ReferenceConflictError('unknown-decision', `Unknown decision “${decision}”.`);
  const next = validateWorkspace(structuredClone(workspace));
  const quarter = next.quarters.find(q => q.id === quarterId);
  if (!quarter) throw new ReferenceConflictError('quarter-missing', 'This release is no longer in the workspace.');
  const conflict = referenceConflicts(quarter).find(note => note.id === conflictId);
  if (!conflict) throw new ReferenceConflictError('conflict-missing', 'This conflict has already been resolved.');
  const outcome = { conflict, storyId: conflict.storyId || null, removedQuarterId: null };
  const dismiss = () => {
    quarter.referenceConflicts = quarter.referenceConflicts.filter(note => note.id !== conflictId);
    if (!quarter.referenceConflicts.length) delete quarter.referenceConflicts;
  };
  const findStory = () => {
    const story = quarter.stories.find(s => s.id === conflict.storyId);
    if (!story) throw new ReferenceConflictError('story-missing', 'The story for this conflict has been removed. Dismiss the conflict instead.');
    return story;
  };

  if (decision === 'remove-copy') {
    if (conflict.kind !== 'unmerged-copy') throw new ReferenceConflictError('unsupported', 'Only a separately kept copy can be removed.');
    if (confirmQuarterId !== quarterId) throw new ReferenceConflictError('confirmation-required', 'Removing a copy needs explicit confirmation of that copy.');
    const survivor = next.quarters.find(q => q.id === conflict.mergedInto && q.referenceSource === quarter.referenceSource);
    if (!survivor) throw new ReferenceConflictError('target-missing', 'The updated copy no longer exists, so this copy is the only version left and was not removed.');
    next.quarters.splice(next.quarters.indexOf(quarter), 1);
    if (next.selectedQuarter === quarter.id) next.selectedQuarter = survivor.id;
    return { workspace: validateWorkspace(next), changed: true, ...outcome, removedQuarterId: quarter.id };
  }

  if (decision === 'use-incoming') {
    switch (conflict.kind) {
      case 'field': {
        if (PROTECTED_FIELDS.has(conflict.field) || (conflict.storyId && STORY_META.has(conflict.field))) throw new ReferenceConflictError('unsupported', `${conflict.field} cannot be changed from a conflict.`);
        const record = conflict.storyId ? findStory() : quarter;
        if (!same(record[conflict.field], conflict.local)) throw new ReferenceConflictError('stale', `${conflict.field} was edited after this conflict was recorded. Review it manually or dismiss the conflict.`);
        if (conflict.incoming === undefined) delete record[conflict.field];
        else record[conflict.field] = structuredClone(conflict.incoming);
        break;
      }
      case 'deleted-locally-changed-upstream': {
        if (!conflict.incoming || !conflict.source) throw new ReferenceConflictError('unsupported', 'The refreshed story was not recorded, so it cannot be restored.');
        if (quarter.stories.some(s => storyKey(s) === conflict.source)) throw new ReferenceConflictError('already-present', 'A story with this source is already in the release, so restoring it would create a duplicate.');
        const restored = { ...structuredClone(conflict.incoming), id: uniqueId(next, createId) };
        quarter.stories.push(restored);
        outcome.storyId = restored.id;
        break;
      }
      case 'removed-upstream':
        quarter.stories.splice(quarter.stories.indexOf(findStory()), 1);
        break;
      case 'added-unverified':
        findStory();
        break;
      default:
        throw new ReferenceConflictError('manual-review', `${conflict.kind} conflicts cannot be applied automatically. Edit the release, then dismiss the conflict.`);
    }
  } else if (conflict.kind === 'unmerged-copy') {
    quarter.referenceCopyReviewed = Math.max(Number(quarter.referenceCopyReviewed) || 0, conflict.revision);
  }
  dismiss();
  return { workspace: validateWorkspace(next), changed: true, ...outcome };
}
