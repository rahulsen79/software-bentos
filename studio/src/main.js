import './style.css';
import studioStyles from './style.css?inline';
import { BENTO_LIMIT, bentoStories, isInBento, blankQuarter, blankStory, escapeHtml as e, exampleWorkspace, formatQuarterLabel, nextQuarter, SIZES, STATUSES, statusLabel, storyFromRow, storiesFromLegacy, TIERS, validateWorkspace } from './model.js';
import { loadWorkspace, saveWorkspace } from './storage.js';
import { volvoIcons, volvoIcon } from './volvo-icons.js';
import { applyReferenceConflict, reconcileReferences, referenceConflicts, sameReferenceContent } from './reference-sync.js';
import wordmark from './assets/volvo-wordmark.png';

const localReferenceBundles = import.meta.env.VITE_DISABLE_LOCAL_REFERENCES === '1' ? [] : Object.values(import.meta.glob('./local/*.json', { eager: true, import: 'default' }));
const app = document.querySelector('#app');
let workspace;
let mode = 'view';
let activeStory = null;
let draftStory = null;
let draftIsNew = false;
let draftDirty = false;
let saveQueue = Promise.resolve();
let saveState = 'saving';
let saveVersion = 0;
let notice = '';
let candidatesOpen = false;

const icons = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v3h16v-3"/>',
  download: '<path d="M12 4v12m-4-4 4 4 4-4M4 18v2h16v-2"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  edit: '<path d="m4 20 4-.8L19 8l-3-3L5 16l-1 4ZM14.5 6.5l3 3"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h5M9 12h6M9 16h6"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Zm10-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const current = () => workspace.quarters.find(q => q.id === workspace.selectedQuarter);
const storyFor = id => current().stories.find(s => s.id === id);
const text = value => e(value || '');
const selected = (value, wanted) => value === wanted ? ' selected' : '';
const options = (values, value, label = x => x) => values.map(v => `<option value="${e(v)}"${selected(v, value)}>${e(label(v))}</option>`).join('');
const tierLabel = tier => ({ hero: 'L — Landscape', medium: 'M — Square', small: 'S — Icon and text' })[tier] || 'M — Square';
const quarterTitle = quarter => quarter.title && quarter.title !== 'Software release' ? quarter.title : formatQuarterLabel(quarter.label);
const safeImage = src => /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(src || '') ? src : '';
const shortStatus = status => `<span class="status status--${e(STATUSES.includes(status) ? status : 'unknown')}"><span aria-hidden="true"></span>${e(statusLabel(status))}</span>`;
const categoryClass = value => {
  const category = String(value || '').toLowerCase();
  return ({ safety: 'safety', sustainability: 'sustainability', convenience: 'sustainability', connectivity: 'convenience', ux: 'default' })[category] || 'default';
};
const regionFlags = value => String(value || '').split(',').map(code => code.trim().toUpperCase()).filter(code => /^[A-Z]{2}$/.test(code)).map(code => `<span class="region-flag" role="img" aria-label="${e(code)}">${[...code].map(char => String.fromCodePoint(127397 + char.charCodeAt(0))).join('')}</span>`).join('');

function persist() {
  const snapshot = structuredClone(workspace);
  const version = ++saveVersion;
  saveState = 'saving';
  saveQueue = saveQueue.catch(() => {}).then(() => saveWorkspace(snapshot));
  saveQueue.then(() => {
    if (version !== saveVersion) return;
    saveState = 'saved';
    const indicator = document.querySelector('#save-state');
    if (indicator) indicator.textContent = draftDirty ? 'Unsaved candidate' : 'Saved locally';
  }, error => {
    if (version !== saveVersion) return;
    saveState = 'error';
    notice = `Changes could not be saved on this device: ${error.message}. Export a backup and check browser storage.`;
    render();
  });
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function storyTile(story, index, renderMode = mode) {
  const image = story.tier === 'small' ? '' : safeImage(story.image);
  const overlay = story.tier === 'small' ? '' : safeImage(story.imageOverlay);
  const isSelected = renderMode === 'edit' && draftStory?.id === story.id;
  return `<button type="button" class="story-tile story-tile--${e(TIERS.includes(story.tier) ? story.tier : 'medium')} ${image ? 'has-image' : `story-tone-${index % 4}`} ${isSelected ? 'is-selected' : ''}" data-action="story-detail" data-id="${e(story.id)}" ${renderMode === 'edit' ? `aria-pressed="${isSelected}"` : ''} aria-label="${renderMode === 'edit' ? 'Edit' : 'View'} bento candidate: ${text(story.headline || 'untitled candidate')}">
    ${image ? `<img class="story-tile__image${story.imageFit === 'contain' ? ' story-tile__image--contain' : ''}" src="${image}" alt="">` : ''}
    <span class="story-tile__shade"></span>
    ${overlay ? `<img class="story-tile__overlay" src="${overlay}" alt="">` : ''}
    <span class="story-tile__content">
      <span class="story-tile__top">${story.icon === 'source' && safeImage(story.iconData) ? `<img class="story-icon" src="${safeImage(story.iconData)}" alt="">` : volvoIcon(story.icon)}<span class="region-flags">${regionFlags(story.regions)}</span>${story.status !== 'unknown' ? shortStatus(story.status) : ''}</span>
      <span class="story-tile__bottom">
        <strong>${text(story.headline || 'Untitled candidate')}</strong>
        ${story.summary ? `<span class="story-tile__summary">${text(story.summary)}</span>` : ''}
        <span class="tile-meta">${story.category ? `<span class="tag tag--${categoryClass(story.category)}">${text(story.category)}</span>` : ''}${story.platform && story.platform !== 'Not assessed' ? `<span class="tag tag--outline">${text(story.platform)}</span>` : ''}${String(story.sourceLabels || '').split(',').map(label => label.trim()).filter(Boolean).map(label => `<span class="tag tag--outline tag--source">${text(label)}</span>`).join('')}</span>
      </span>
    </span>
  </button>`;
}

function rankedStories(quarter) {
  return [...quarter.stories].sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
}

function bentoMarkup(quarter, renderMode = mode) {
  const stories = quarter.stories.map(story => draftStory && !draftIsNew && story.id === draftStory.id && renderMode === 'edit' ? draftStory : story);
  if (renderMode === 'edit' && draftIsNew && draftStory) stories.push(draftStory);
  const ranked = rankedStories({ stories: stories.filter(isInBento) });
  if (ranked.length > BENTO_LIMIT) return `<div class="bento-empty"><h3>This bento has ${ranked.length} selected candidates.</h3><p>Remove ${ranked.length - BENTO_LIMIT} from the bento in Edit mode to meet the ${BENTO_LIMIT}-story limit. All candidates remain available.</p></div>`;
  if (!ranked.length) return '<div class="bento-empty"><h3>No stories selected yet.</h3></div>';
  const zones = TIERS.map(tier => {
    const items = ranked.filter(story => (TIERS.includes(story.tier) ? story.tier : 'medium') === tier);
    return items.length ? `<div class="bento-zone bento-zone--${tier} bento-zone--count-${items.length}">${items.map(story => storyTile(story, ranked.indexOf(story), renderMode)).join('')}</div>` : '';
  }).join('');
  return `<div class="bento-grid">${zones}</div>`;
}

function timelineMarkup() {
  const groups = new Map();
  for (const quarter of workspace.quarters) {
    const label = formatQuarterLabel(quarter.label);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(quarter);
  }
  const primary = [];
  const alternatives = [];
  for (const [label, quarters] of groups) {
    const shown = quarters.find(quarter => quarter.id === workspace.selectedQuarter)
      || quarters.filter(quarter => quarter.referenceSource).sort((a, b) => (b.referenceRevision || 1) - (a.referenceRevision || 1))[0] || quarters[0];
    primary.push(`<button class="quarter ${shown.id === workspace.selectedQuarter ? 'is-active' : ''}" data-action="select-quarter" data-id="${e(shown.id)}" ${shown.id === workspace.selectedQuarter ? 'aria-current="true"' : ''}><span>${text(label)}</span></button>`);
    alternatives.push(...quarters.filter(quarter => quarter !== shown).map(quarter => `<button data-action="select-quarter" data-id="${e(quarter.id)}">${text(label)} · ${quarter.referenceSource ? `Reference copy v${Number(quarter.referenceRevision) || 1}` : quarter.illustrative ? 'Illustrative workspace' : 'Workspace copy'}${referenceConflicts(quarter).length ? ' · Review edits' : ''}</button>`));
  }
  return `<nav class="timeline" aria-label="Quarter releases">${primary.join('')}</nav>${alternatives.length ? `<details class="timeline-versions"><summary>Other versions</summary><div>${alternatives.join('')}</div></details>` : ''}`;
}

function revealActiveQuarter() {
  const active = document.querySelector('.quarter.is-active');
  if (!active) return;
  const timeline = active.parentElement;
  const activeRect = active.getBoundingClientRect();
  const timelineRect = timeline.getBoundingClientRect();
  timeline.scrollLeft += activeRect.left - timelineRect.left - (timelineRect.width - activeRect.width) / 2;
}

window.addEventListener('resize', revealActiveQuarter);

function render() {
  const q = current();
  if (!q) return;
  const pendingElsewhere = workspace.quarters.find(quarter => quarter.id !== q.id && referenceConflicts(quarter).length);
  app.innerHTML = `<header class="topbar">
      <div class="brand"><button class="brand__mark" type="button" data-action="home" aria-label="Bento Studio home"><img src="${wordmark}" alt=""></button><span class="brand__divider"></span><span>Software Bento Studio</span></div>
      <div class="top-actions">
        <button class="button button--orange" data-action="new-bento">${icon('plus')} Make a new bento</button>
        <details class="export-menu"><summary class="button button--blue">${icon('download')} Export bento</summary><div class="export-menu__items">
          <button data-action="print">PDF</button><button data-action="figma-html">HTML for Figma</button>
        </div></details>
        ${mode === 'edit' ? `<span id="save-state" class="save-state" role="status">${draftDirty ? 'Unsaved candidate' : saveState === 'saved' ? 'Saved locally' : saveState === 'saving' ? 'Saving…' : 'Not saved'}</span>
        <details class="utility-menu"><summary class="button button--outline">Workspace</summary><div class="utility-menu__items">
          <button data-action="backup">${icon('download')} Back up workspace</button>
          <button data-action="restore">${icon('upload')} Restore workspace</button>
        </div></details>` : ''}
      </div>
    </header>
    <main id="main">
      ${notice ? `<div class="notice notice--error" role="alert">${text(notice)} <button data-action="dismiss" aria-label="Dismiss message">×</button></div>` : ''}
      ${pendingElsewhere ? `<div class="notice">Another saved release has reference updates to review. <button data-action="select-quarter" data-id="${e(pendingElsewhere.id)}">Review ${text(formatQuarterLabel(pendingElsewhere.label))}</button></div>` : ''}
      ${mode === 'view' ? `<section class="timeline-section" aria-label="Release timeline">
        <div class="section-top"><h2>Quarter releases</h2></div>
        <div class="timeline-row">${timelineMarkup()}</div>
      </section>` : ''}
      <div class="workspace-grid ${mode === 'edit' ? 'workspace-grid--edit' : ''}">
        <section class="bento-section" aria-label="Selected quarter bento">
          <div class="bento-heading"><div><h1>${text(quarterTitle(q))}</h1>${q.code || q.date ? `<p>${[q.code, q.date ? `Target: ${q.date}` : ''].filter(Boolean).map(text).join(' · ')}</p>` : ''}<div class="release-state">${q.draft ? '<span class="status">Draft</span>' : shortStatus(q.status)}${q.illustrative ? '<span class="example-badge">Illustrative example</span>' : ''}${q.referenceSource ? '<span class="example-badge">Figma reference copy · review source details</span>' : ''}</div></div>
            <div class="bento-actions">${referenceConflicts(q).length ? `<button class="button button--outline" data-action="review-reference">Review reference updates (${referenceConflicts(q).length})</button>` : ''}${mode === 'view' ? `<button class="button button--blue" data-action="mode" data-mode="edit">${icon('edit')} Edit bento</button>` : `<button class="button button--outline" data-action="mode" data-mode="view">View bento</button>`}</div></div>
          <div id="print-area"><div class="print-header"><div class="print-logo">V O L V O</div><h1>${text(quarterTitle(q))}</h1><p>${quarterTitle(q) !== formatQuarterLabel(q.label) ? `${text(formatQuarterLabel(q.label))} · ` : ''}${q.code ? `${text(q.code)} · ` : ''}${q.date ? `Target: ${text(q.date)} · ` : ''}${q.draft ? 'Draft' : e(statusLabel(q.status))}</p>${q.illustrative ? '<p>Illustrative example</p>' : ''}</div><div class="bento-artboard">${bentoMarkup(q)}</div></div>
          ${mode === 'edit' ? `<div class="canvas-actions"><button class="button button--outline" data-action="add-story">${icon('plus')} Add a candidate</button></div>` : ''}
        </section>
        ${mode === 'edit' ? inspectorMarkup() : ''}
      </div>
    </main>
    <input id="restore-file" type="file" accept=".json,application/json" hidden>
    <dialog id="dialog" class="dialog"></dialog>`;
  if (mode === 'edit' && draftStory) bindStoryEditor();
  revealActiveQuarter();
  document.querySelector('.candidate-picker')?.addEventListener('toggle', event => { candidatesOpen = event.currentTarget.open; });
}

function showDialog(content, wide = false) {
  const dialog = document.querySelector('#dialog');
  dialog.className = `dialog${wide ? ' dialog--wide' : ''}`;
  dialog.innerHTML = content;
  dialog.showModal();
  return dialog;
}

function dialogHeader(title, subtitle = '') {
  return `<div class="dialog-header"><div><h2>${e(title)}</h2>${subtitle ? `<p>${e(subtitle)}</p>` : ''}</div><button type="button" class="icon-button" data-dialog-action="close" aria-label="Close">${icon('close')}</button></div>`;
}

function referenceDialog() {
  const notes = referenceConflicts(current());
  const value = input => {
    const image = safeImage(input);
    if (image) return `<img class="reference-review__image" src="${image}" alt="Reference comparison image">`;
    if (typeof input === 'object' && input !== null) return `<pre>${text(JSON.stringify(input, null, 2))}</pre>`;
    return `<p>${text(input === undefined || input === null || input === '' ? '(empty)' : String(input))}</p>`;
  };
  showDialog(`${dialogHeader('Review reference updates', 'Your existing edits are kept until you choose otherwise.')}
    <div class="reference-review">${notes.map(note => `<section class="reference-review__item">
      <p>${text(note.message)}</p>
      ${note.kind === 'field' ? `<div class="reference-review__values"><div><strong>Yours</strong>${value(note.local)}</div><div><strong>From Figma</strong>${value(note.incoming)}</div></div>` : ''}
      <div class="reference-review__actions">
        <button class="button button--outline" data-action="resolve-reference" data-id="${e(note.id)}" data-decision="keep-local">Keep mine</button>
        ${['field', 'deleted-locally-changed-upstream', 'removed-upstream', 'added-unverified'].includes(note.kind) ? `<button class="button button--blue" data-action="resolve-reference" data-id="${e(note.id)}" data-decision="use-incoming">${note.kind === 'deleted-locally-changed-upstream' ? 'Restore source story' : note.kind === 'removed-upstream' ? 'Remove story' : 'Use source'}</button>` : ''}
        ${note.kind === 'unmerged-copy' ? `<button class="button button--danger" data-action="resolve-reference" data-id="${e(note.id)}" data-decision="remove-copy">Delete this copy</button>` : ''}
      </div>
    </section>`).join('')}</div>`, true);
}

function quarterDialog(quarter) {
  const isNew = !quarter;
  const q = quarter || blankQuarter(nextQuarter(workspace.quarters.at(-1)?.label || '') || '');
  showDialog(`${dialogHeader(isNew ? 'Add a quarter' : 'Edit release')}
    <form id="quarter-form" class="form-grid">
      <label>Quarter <input name="label" required maxlength="30" value="${text(q.label)}" placeholder="e.g. 2027-Q1 Release"></label>
      <label>Release name <input name="title" maxlength="100" value="${text(q.title === 'Software release' ? '' : q.title)}"></label>
      <label>Internal release code <input name="code" maxlength="80" value="${text(q.code)}" placeholder="Optional"></label>
      <label>Target date or window <input name="date" maxlength="80" value="${text(q.date)}" placeholder="Optional; subject to change"></label>
      <label>Release status <select name="status">${options(STATUSES, q.status, statusLabel)}</select><small>Confirm only after owner review.</small></label>
      <div class="dialog-footer"><button type="button" class="button button--outline" data-dialog-action="close">Cancel</button><button class="button button--blue" type="submit">${isNew ? 'Add quarter' : 'Save release'}</button></div>
    </form>`);
  document.querySelector('#quarter-form').addEventListener('submit', event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (isNew) { Object.assign(q, data); workspace.quarters.push(q); workspace.selectedQuarter = q.id; }
    else Object.assign(q, data);
    persist(); render();
  });
}

function inspectorMarkup() {
  const s = draftStory;
  const index = s && !draftIsNew ? current().stories.findIndex(item => item.id === s.id) : -1;
  const peers = index >= 0 ? current().stories.filter(item => item.tier === s.tier) : [];
  const peerIndex = peers.findIndex(item => item.id === s?.id);
  const count = bentoStories(current()).length;
  return `<aside class="inspector" aria-label="Bento composer">
    <div class="inspector-header"><h2>${s ? (draftIsNew ? 'Add a candidate' : 'Edit candidate') : 'Bento composer'}</h2>
      <div class="inspector-tools"><button class="button button--subtle" data-action="edit-quarter">Release name</button><button class="button button--subtle" data-action="import">${icon('upload')} Import source</button></div></div>
    <details class="candidate-picker" ${candidatesOpen ? 'open' : ''}><summary>Candidates <span>${count} / ${BENTO_LIMIT} in bento</span></summary>
      <div class="candidate-list">${current().stories.map(item => `<div class="candidate-entry"><button type="button" class="candidate-name" data-action="story-detail" data-id="${e(item.id)}">${text(item.headline || 'Untitled candidate')}</button><button type="button" class="candidate-toggle" data-action="toggle-bento" data-id="${e(item.id)}" aria-label="${isInBento(item) ? 'Remove' : 'Add'} ${text(item.headline || 'untitled candidate')} ${isInBento(item) ? 'from' : 'to'} bento">${isInBento(item) ? 'Remove' : 'Add'}</button></div>`).join('') || '<p>No candidates yet.</p>'}</div>
    </details>
    ${s ? `<form id="story-form" class="inspector-form">
      ${!isInBento(s) ? '<p class="candidate-note">Not in the bento. Use Candidates to add it when ready.</p>' : ''}
      <label>Value-led headline <input name="headline" required maxlength="160" value="${text(s.headline)}"></label>
      <label>Supporting detail <textarea name="summary" rows="2">${text(s.summary)}</textarea></label>
      <div class="inspector-pair"><label>Outcome or category <input name="category" maxlength="80" value="${text(s.category)}"></label>
      <label>Platform reach <input name="platform" maxlength="120" value="${text(s.platform)}"></label></div>
      <label>Tile size <select name="tier">${options(TIERS, s.tier, tierLabel)}</select><small>Size is a visual choice, independent of impact and effort.</small></label>
      <label>Volvo icon <select name="icon"><option value="">No icon</option>${safeImage(s.iconData) ? `<option value="source"${selected('source', s.icon)}>Original reference icon</option>` : ''}${Object.entries(volvoIcons).map(([key, value]) => `<option value="${e(key)}"${selected(key, s.icon)}>${e(value.label)}</option>`).join('')}</select></label>
      <label>Source labels <input name="sourceLabels" value="${text(s.sourceLabels)}" placeholder="e.g. NEW, OneHMI"><small>Separate labels with commas.</small></label>
      <label>Regional flags <input name="regions" value="${text(s.regions)}" pattern="[A-Za-z]{2}(\\s*,\\s*[A-Za-z]{2})*" placeholder="e.g. US, SE"><small>Two-letter country codes, separated by commas. Only add confirmed regional nuances.</small></label>
      <label>Bento image <input type="file" name="imageFile" accept="image/png,image/jpeg,image/webp"><small>${s.imageName ? `Current: ${text(s.imageName)}. ` : ''}PNG, JPEG or WebP; stored locally. S tiles use icons and text only.</small></label>
      <label>Image presentation <select name="imageFit"><option value="cover"${selected(s.imageFit || 'cover', 'cover')}>Fill tile</option><option value="contain"${selected(s.imageFit, 'contain')}>Fit illustration</option></select></label>
      ${s.image ? '<label class="checkbox"><input type="checkbox" name="removeImage"> Remove current image</label>' : ''}
      <label>Artwork overlay <input type="file" name="overlayFile" accept="image/png,image/jpeg,image/webp"><small>${s.overlayName ? `Current: ${text(s.overlayName)}. ` : ''}Optional second image layer; stored locally.</small></label>
      ${s.imageOverlay ? '<label class="checkbox"><input type="checkbox" name="removeOverlay"> Remove artwork overlay</label>' : ''}
      <details class="inspector-more"><summary>Review and source details</summary>
        <div class="inspector-fields"><label>Status <select name="status">${options(STATUSES, s.status, statusLabel)}</select></label>
        <label>Copy review <select name="copyStatus">${options(['draft', 'approved'], s.copyStatus || 'draft', value => value === 'draft' ? 'Draft' : 'Approved')}</select></label>
        <label>Original source title <input name="sourceTitle" value="${text(s.sourceTitle)}" readonly></label>
        <div class="inspector-pair"><label>Impact <select name="impact">${options(SIZES, s.impact, x => x || 'Not rated')}</select></label>
        <label>Effort <select name="effort">${options(SIZES, s.effort, x => x || 'Not rated')}</select></label></div>
        <label>Details <textarea name="detail" rows="3">${text(s.detail)}</textarea></label>
        <label>Further context <textarea name="context" rows="3">${text(s.context)}</textarea></label>
        <label>Source or evidence <input name="source" value="${text(s.source)}"></label></div>
        ${Array.isArray(s.sourceRow) && s.sourceRow.length ? `<details class="source-fields"><summary>Original source fields</summary>${s.sourceRow.map(field => `<p><strong>${text(field.column)}:</strong> ${text(field.value)}</p>`).join('')}</details>` : ''}
      </details>
      ${index >= 0 ? `<div class="inspector-order"><span>Order within size</span><button type="button" class="button button--outline" data-action="move-story" data-direction="-1" data-id="${e(s.id)}" ${peerIndex <= 0 ? 'disabled' : ''}>Move up</button><button type="button" class="button button--outline" data-action="move-story" data-direction="1" data-id="${e(s.id)}" ${peerIndex >= peers.length - 1 ? 'disabled' : ''}>Move down</button></div>` : ''}
      <div class="inspector-footer"><button type="submit" class="button button--blue">Save candidate</button><button type="button" class="button button--outline" data-action="cancel-story">Cancel</button>${draftIsNew ? '' : '<button type="button" class="button button--danger" data-action="delete-story">Delete</button>'}</div>
      <div id="form-error" class="form-error" role="alert"></div>
    </form>` : '<p class="inspector-empty">Select a tile to edit it, or add a candidate.</p>'}
  </aside>`;
}

function bindStoryEditor() {
  const form = document.querySelector('#story-form');
  const originalImage = draftStory.image || '';
  const originalImageName = draftStory.imageName || '';
  const originalOverlay = draftStory.imageOverlay || '';
  const originalOverlayName = draftStory.overlayName || '';
  let imageVersion = 0;
  let overlayVersion = 0;
  const updatePreview = event => {
    if (['headline', 'summary'].includes(event.target.name) && form.elements.copyStatus.value === 'approved') form.elements.copyStatus.value = 'draft';
    for (const key of ['headline', 'summary', 'tier', 'status', 'impact', 'effort', 'platform', 'category', 'detail', 'context', 'source', 'sourceTitle', 'copyStatus', 'icon', 'regions', 'imageFit', 'sourceLabels']) draftStory[key] = form.elements[key].value;
    draftDirty = true;
    const indicator = document.querySelector('#save-state');
    if (indicator) indicator.textContent = 'Unsaved candidate';
    document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
  };
  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);
  form.elements.imageFile.addEventListener('change', async () => {
    const version = ++imageVersion;
    const file = form.elements.imageFile.files[0];
    if (!file) {
      draftStory.image = form.elements.removeImage?.checked ? '' : originalImage;
      draftStory.imageName = form.elements.removeImage?.checked ? '' : originalImageName;
      document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) return;
    try {
      const image = await readFileAsDataUrl(file);
      if (!form.isConnected || imageVersion !== version) return;
      draftStory.image = image;
      draftStory.imageName = file.name;
      document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
    } catch (error) {
      if (form.isConnected) document.querySelector('#form-error').textContent = error.message;
    }
  });
  form.elements.removeImage?.addEventListener('change', () => {
    if (form.elements.imageFile.files.length) return;
    draftStory.image = form.elements.removeImage.checked ? '' : originalImage;
    draftStory.imageName = form.elements.removeImage.checked ? '' : originalImageName;
    document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
  });
  form.elements.overlayFile.addEventListener('change', async () => {
    const version = ++overlayVersion;
    const file = form.elements.overlayFile.files[0];
    if (!file) {
      draftStory.imageOverlay = form.elements.removeOverlay?.checked ? '' : originalOverlay;
      draftStory.overlayName = form.elements.removeOverlay?.checked ? '' : originalOverlayName;
      document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
      return;
    }
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG, or WebP image.');
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose an image smaller than 8 MB.');
      const overlay = await readFileAsDataUrl(file);
      if (!form.isConnected || overlayVersion !== version) return;
      draftStory.imageOverlay = overlay;
      draftStory.overlayName = file.name;
      document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
    } catch (error) {
      if (form.isConnected) document.querySelector('#form-error').textContent = error.message;
    }
  });
  form.elements.removeOverlay?.addEventListener('change', () => {
    if (form.elements.overlayFile.files.length) return;
    draftStory.imageOverlay = form.elements.removeOverlay.checked ? '' : originalOverlay;
    draftStory.overlayName = form.elements.removeOverlay.checked ? '' : originalOverlayName;
    document.querySelector('.bento-artboard').innerHTML = bentoMarkup(current());
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const file = data.get('imageFile');
    let image = draftStory.image || '';
    let imageName = draftStory.imageName || '';
    const overlayFile = data.get('overlayFile');
    let overlay = draftStory.imageOverlay || '';
    let overlayName = draftStory.overlayName || '';
    try {
      if (data.has('removeImage')) { image = ''; imageName = ''; }
      if (file && file.size) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG, or WebP image.');
        if (file.size > 8 * 1024 * 1024) throw new Error('Choose an image smaller than 8 MB.');
        image = await readFileAsDataUrl(file);
        imageName = file.name;
      }
      if (data.has('removeOverlay')) { overlay = ''; overlayName = ''; }
      if (overlayFile && overlayFile.size) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(overlayFile.type)) throw new Error('Choose a PNG, JPEG, or WebP image.');
        if (overlayFile.size > 8 * 1024 * 1024) throw new Error('Choose an image smaller than 8 MB.');
        overlay = await readFileAsDataUrl(overlayFile);
        overlayName = overlayFile.name;
      }
      for (const key of ['headline', 'summary', 'tier', 'status', 'impact', 'effort', 'platform', 'category', 'detail', 'context', 'source', 'sourceTitle', 'copyStatus', 'icon', 'regions', 'imageFit', 'sourceLabels']) draftStory[key] = String(data.get(key) || '').trim();
      draftStory.image = image; draftStory.imageName = imageName;
      draftStory.imageOverlay = overlay; draftStory.overlayName = overlayName;
      if (draftIsNew) current().stories.push(draftStory);
      else Object.assign(storyFor(draftStory.id), draftStory);
      draftIsNew = false;
      draftDirty = false;
      persist(); render();
    } catch (error) {
      document.querySelector('#form-error').textContent = error.message;
    }
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function detailDialog(story) {
  activeStory = story.id;
  const dialog = showDialog(`${dialogHeader(story.headline || 'Untitled candidate', story.summary)}
    <div class="detail-body">
      <div class="detail-meta">${shortStatus(story.status)} ${story.category ? `<span class="tag">${text(story.category)}</span>` : ''}${story.platform ? `<span class="tag tag--outline">${text(story.platform)}</span>` : ''}</div>
      ${mode === 'edit' ? `<div class="detail-signals"><div><span>Priority</span><strong>${e(tierLabel(story.tier))}</strong></div><div><span>Impact</span><strong>${text(story.impact || 'Not rated')}</strong></div><div><span>Effort</span><strong>${text(story.effort || 'Not rated')}</strong></div></div>` : ''}
      ${story.detail ? `<h3>Details</h3><p>${text(story.detail)}</p>` : ''}
      ${story.copyStatus !== 'approved' ? '<p>Copy: Draft</p>' : ''}
      <details><summary>Further context and source</summary><p>${text(story.context || 'No further context has been added.')}</p><p class="source-label">Source: ${text(story.source || 'Not recorded')}</p></details>
      <div class="dialog-footer">${mode === 'edit' ? `<button class="button button--outline" data-dialog-action="edit-active">${icon('edit')} Edit candidate</button>` : ''}<button class="button button--blue" data-dialog-action="close">Done</button></div>
    </div>`);
  dialog.classList.add('dialog--sheet');
}

function importDialog() {
  showDialog(`${dialogHeader('Import source', 'Files stay on this device.')}
    <div class="import-body">
      <label class="upload-box">${icon('upload')}<strong>Choose a source file</strong><span>Text-based PDF, .xlsx, or earlier bento JSON, up to 30 MB</span><input id="source-file" type="file" accept=".pdf,.xlsx,.json,application/pdf,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      <p class="form-note">Review imported candidates before adding them to a bento.</p>
      <div id="import-content" aria-live="polite"></div>
      <div id="import-error" class="form-error" role="alert"></div>
    </div>`, true);
  document.querySelector('#source-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    const content = document.querySelector('#import-content');
    const errorBox = document.querySelector('#import-error');
    errorBox.textContent = '';
    content.innerHTML = '<p class="muted">Reading file locally…</p>';
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error('Choose a file smaller than 30 MB.');
      if (/\.json$/i.test(file.name)) legacyPreview(storiesFromLegacy(JSON.parse(await file.text()), file.name));
      else {
        const { readPdf, readSpreadsheet } = await import('./import.js');
        if (/\.xlsx$/i.test(file.name)) spreadsheetPreview(await readSpreadsheet(file), file.name);
        else if (/\.pdf$/i.test(file.name)) pdfPreview(await readPdf(file), file.name);
        else throw new Error('Choose a PDF, .xlsx workbook, or earlier bento JSON file.');
      }
    } catch (error) {
      content.innerHTML = '';
      errorBox.textContent = `Could not read this source: ${error.message}`;
    }
  });
}

function legacyPreview(stories) {
  document.querySelector('#import-content').innerHTML = `<form id="legacy-form"><div class="import-heading"><h3>Review earlier bento candidates</h3><span>${stories.length} found</span></div>
    <p class="muted">Priorities, tags, and platforms are kept. Status starts as not reviewed; images need to be added again.</p>
    <div class="import-rows">${stories.map((story, index) => `<label class="import-row"><input type="checkbox" name="story" value="${index}"><span><strong>${text(tierLabel(story.tier))}</strong> ${text(story.headline)}</span></label>`).join('') || '<p class="muted">No candidates found.</p>'}</div>
    <div class="dialog-footer"><button type="button" class="button button--outline" data-dialog-action="close">Cancel</button><button type="submit" class="button button--blue">Add selected candidates</button></div><div class="form-error" id="legacy-error" role="alert"></div></form>`;
  document.querySelector('#legacy-form').addEventListener('submit', event => {
    event.preventDefault();
    const selected = new FormData(event.currentTarget).getAll('story').map(Number);
    if (!selected.length) { document.querySelector('#legacy-error').textContent = 'Select at least one candidate to import.'; return; }
    current().stories.push(...selected.map(index => stories[index]));
    notice = `${selected.length} earlier ${selected.length === 1 ? 'candidate was' : 'candidates were'} imported with status not reviewed. Review before using the bento.`;
    persist(); render();
  });
}

function spreadsheetPreview(sheets, filename) {
  const container = document.querySelector('#import-content');
  container.innerHTML = `<div class="import-heading"><h3>Map the spreadsheet</h3><span>${text(filename)}</span></div>
    <label>Sheet <select id="sheet-select">${sheets.map((sheet, i) => `<option value="${i}">${text(sheet.name)}</option>`).join('')}</select></label>
    <p class="muted">Choose the columns to use, then select the rows to import.</p>
    <div id="sheet-preview"></div>`;
  const select = document.querySelector('#sheet-select');
  const draw = () => {
    const sheet = sheets[Number(select.value)];
    const [header, ...rows] = sheet.rows;
    const chosenRows = new Set();
    const pageSize = 200;
    let pageNumber = 0;
    const columns = header.cells;
    const find = pattern => Math.max(-1, columns.findIndex(value => pattern.test(value)));
    const columnSelect = (name, label, pattern, required = false) => `<label>${label}<select name="${name}" ${required ? 'required' : ''}><option value="">Not mapped</option>${columns.map((column, i) => `<option value="${i}"${i === find(pattern) ? ' selected' : ''}>${text(column || `Column ${i + 1}`)}</option>`).join('')}</select></label>`;
    document.querySelector('#sheet-preview').innerHTML = `<form id="sheet-form">
      <div class="mapping-grid">${columnSelect('headline', 'Candidate title *', /^(summary|title|name|headline|issue summary)$/i, true)}${columnSelect('summary', 'Supporting detail', /^(description|benefit|subheadline|supporting story)$/i)}${columnSelect('platform', 'Platform', /^(platform|vehicle platform|platforms)$/i)}${columnSelect('category', 'Category', /^(category|outcome|theme)$/i)}${columnSelect('detail', 'Details', /^(detail|details|context)$/i)}</div>
      <div class="import-heading"><h3>Rows to add</h3><span id="sheet-range"></span></div>
      <div class="import-rows" id="sheet-rows"></div>
      <div class="import-pagination"><button type="button" class="button button--outline" id="sheet-prev">Previous</button><span id="sheet-count"></span><button type="button" class="button button--outline" id="sheet-next">Next</button></div>
      <div class="dialog-footer"><button type="button" class="button button--outline" data-dialog-action="close">Cancel</button><button type="submit" class="button button--blue">Add selected candidates</button></div><div class="form-error" id="sheet-error" role="alert"></div></form>`;
    const drawRows = () => {
      const start = pageNumber * pageSize;
      const end = Math.min(start + pageSize, rows.length);
      document.querySelector('#sheet-range').textContent = rows.length ? `${start + 1}–${end} of ${rows.length}` : 'No rows';
      document.querySelector('#sheet-count').textContent = `${chosenRows.size} selected`;
      document.querySelector('#sheet-prev').disabled = pageNumber === 0;
      document.querySelector('#sheet-next').disabled = end >= rows.length;
      document.querySelector('#sheet-rows').innerHTML = rows.slice(start, end).map((row, offset) => {
        const index = start + offset;
        return `<label class="import-row"><input type="checkbox" name="row" value="${index}" ${chosenRows.has(index) ? 'checked' : ''}><span><strong>Row ${row.number}</strong> ${text(row.cells.filter(Boolean).slice(0, 3).join(' · ').slice(0, 240) || 'Empty row')}</span></label>`;
      }).join('') || '<p class="muted">No rows below the header.</p>';
    };
    document.querySelector('#sheet-rows').addEventListener('change', event => {
      if (event.target.name !== 'row') return;
      const index = Number(event.target.value);
      if (event.target.checked) chosenRows.add(index); else chosenRows.delete(index);
      document.querySelector('#sheet-count').textContent = `${chosenRows.size} selected`;
    });
    document.querySelector('#sheet-prev').addEventListener('click', () => { pageNumber--; drawRows(); });
    document.querySelector('#sheet-next').addEventListener('click', () => { pageNumber++; drawRows(); });
    drawRows();
    document.querySelector('#sheet-form').addEventListener('submit', event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const chosen = [...chosenRows].sort((a, b) => a - b);
      if (!chosen.length) { document.querySelector('#sheet-error').textContent = 'Select at least one row to import.'; return; }
      const mapping = Object.fromEntries(['headline', 'summary', 'platform', 'category', 'detail'].map(key => [key, data.get(key) === '' ? -1 : Number(data.get(key))]));
      const imported = chosen.map(i => {
        const story = storyFromRow(rows[i].cells, mapping, `${filename} · ${sheet.name} · row ${rows[i].number}`);
        story.sourceRow = rows[i].cells.map((value, index) => ({ column: columns[index] || `Column ${index + 1}`, value })).filter(field => field.value);
        return story;
      });
      if (imported.some(s => !s.headline)) { document.querySelector('#sheet-error').textContent = 'Every selected row needs a value in the candidate title column.'; return; }
      current().stories.push(...imported);
      notice = `${imported.length} ${imported.length === 1 ? 'candidate was' : 'candidates were'} imported with status not reviewed. Review before using the bento.`;
      persist(); render();
    });
  };
  select.addEventListener('change', draw);
  draw();
}

function pdfPreview(pages, filename) {
  const lines = pages.flatMap(page => page.lines.map((line, index) => ({ line, page: page.number, index })));
  const chosenLines = new Set();
  const pageSize = 200;
  let pageNumber = 0;
  const container = document.querySelector('#import-content');
  container.innerHTML = `<form id="pdf-form"><div class="import-heading"><h3>Choose text to turn into drafts</h3><span>${text(filename)}</span></div>
    <p class="muted">PDF text may lose its original structure. Imported candidates stay not reviewed.</p>
    <div class="import-heading"><h3>Extracted lines</h3><span id="pdf-range"></span></div>
    <div class="import-rows" id="pdf-rows"></div>
    <div class="import-pagination"><button type="button" class="button button--outline" id="pdf-prev">Previous</button><span id="pdf-count"></span><button type="button" class="button button--outline" id="pdf-next">Next</button></div>
    <div class="dialog-footer"><button type="button" class="button button--outline" data-dialog-action="close">Cancel</button><button class="button button--blue" type="submit">Add selected candidates</button></div><div id="pdf-error" class="form-error" role="alert"></div></form>`;
  const drawLines = () => {
    const start = pageNumber * pageSize;
    const end = Math.min(start + pageSize, lines.length);
    document.querySelector('#pdf-range').textContent = `${start + 1}–${end} of ${lines.length}`;
    document.querySelector('#pdf-count').textContent = `${chosenLines.size} selected`;
    document.querySelector('#pdf-prev').disabled = pageNumber === 0;
    document.querySelector('#pdf-next').disabled = end >= lines.length;
    document.querySelector('#pdf-rows').innerHTML = lines.slice(start, end).map((item, offset) => {
      const index = start + offset;
      return `<label class="import-row"><input type="checkbox" name="line" value="${index}" ${chosenLines.has(index) ? 'checked' : ''}><span><strong>Page ${item.page}</strong> ${text(item.line.slice(0, 300))}</span></label>`;
    }).join('');
  };
  document.querySelector('#pdf-rows').addEventListener('change', event => {
    if (event.target.name !== 'line') return;
    const index = Number(event.target.value);
    if (event.target.checked) chosenLines.add(index); else chosenLines.delete(index);
    document.querySelector('#pdf-count').textContent = `${chosenLines.size} selected`;
  });
  document.querySelector('#pdf-prev').addEventListener('click', () => { pageNumber--; drawLines(); });
  document.querySelector('#pdf-next').addEventListener('click', () => { pageNumber++; drawLines(); });
  drawLines();
  document.querySelector('#pdf-form').addEventListener('submit', event => {
    event.preventDefault();
    const chosen = [...chosenLines].sort((a, b) => a - b);
    if (!chosen.length) { document.querySelector('#pdf-error').textContent = 'Select at least one line to import.'; return; }
    current().stories.push(...chosen.map(index => blankStory({ headline: lines[index].line, sourceTitle: lines[index].line, source: `${filename} · page ${lines[index].page}`, inBento: false })));
    notice = `${chosen.length} draft ${chosen.length === 1 ? 'candidate was' : 'candidates were'} imported with status not reviewed. Review the extracted text.`;
    persist(); render();
  });
}

function exportFigmaHtml() {
  const q = current();
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${text(quarterTitle(q))}</title><style>
    ${studioStyles}
    body{padding:48px;background:#000}.export-header h1{font-size:32px;margin:24px 0 8px}.export-header p{color:#aaa;margin:0 0 32px}.story-tile{cursor:default}
    </style></head><body><header class="export-header"><div>V O L V O</div><h1>${text(quarterTitle(q))}</h1><p>${text(q.label)} · ${q.draft ? 'Draft' : e(statusLabel(q.status))}${q.date ? ` · Target: ${text(q.date)}` : ''}${q.illustrative ? ' · Illustrative example' : ''}</p></header><main class="bento-artboard">${bentoMarkup(q, 'view')}</main></body></html>`;
  download(`bento-${q.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.html`, html, 'text/html');
}

async function printBento() {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: '1920px', height: '1080px', border: '0' });
  const printStyles = studioStyles.replace('@media print', '@media all');
  frame.srcdoc = `<!doctype html><html><head><style>${printStyles}</style></head><body><main><div class="workspace-grid"><section class="bento-section">${document.querySelector('#print-area').outerHTML}</section></div></main></body></html>`;
  try {
    await new Promise((resolve, reject) => {
      frame.onload = resolve;
      frame.onerror = () => reject(new Error('The export preview could not be opened.'));
      document.body.append(frame);
    });
    const doc = frame.contentDocument;
    await doc.fonts.ready;
    const area = doc.querySelector('#print-area');
    const clipped = [...doc.querySelectorAll('.story-tile__content')].filter(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    if (area.scrollHeight > area.clientHeight + 1 || clipped.length) {
      notice = 'This bento does not fit the 16:9 PDF. Shorten the copy, change tile sizes, or remove candidates before exporting.';
      render();
      return;
    }
    window.print();
  } catch (error) {
    notice = `Could not prepare the PDF: ${error.message}`;
    render();
  } finally {
    frame.remove();
  }
}

app.addEventListener('click', event => {
  const dialogButton = event.target.closest('[data-dialog-action]');
  if (dialogButton) {
    if (dialogButton.dataset.dialogAction === 'close') document.querySelector('#dialog').close();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id: itemId } = button.dataset;
  if (mode === 'edit' && draftDirty && ['home', 'mode', 'select-quarter', 'new-bento', 'add-story', 'cancel-story', 'edit-quarter', 'import', 'restore', 'print', 'figma-html', 'move-story', 'toggle-bento', 'review-reference'].includes(action)) {
    if (!confirm('Discard unsaved candidate changes?')) return;
    draftDirty = false;
    draftStory = draftIsNew ? null : structuredClone(storyFor(draftStory.id));
    draftIsNew = false;
    render();
  }
  if (action === 'home') { mode = 'view'; draftStory = null; draftIsNew = false; render(); window.scrollTo(0, 0); }
  if (action === 'review-reference') referenceDialog();
  if (action === 'resolve-reference') {
    const decision = button.dataset.decision;
    if ((decision === 'remove-copy' || decision === 'use-incoming' && referenceConflicts(current()).find(note => note.id === itemId)?.kind === 'removed-upstream') && !confirm('This will permanently remove the selected item from this workspace. Continue?')) return;
    try {
      workspace = applyReferenceConflict(workspace, current().id, itemId, decision, { confirmQuarterId: decision === 'remove-copy' ? current().id : undefined }).workspace;
      draftStory = null; draftIsNew = false;
      persist(); render();
      if (referenceConflicts(current()).length) referenceDialog();
    } catch (error) {
      notice = error.message; render();
    }
  }
  if (action === 'mode') { mode = button.dataset.mode; draftStory = null; draftIsNew = false; render(); }
  if (action === 'select-quarter') { workspace.selectedQuarter = itemId; mode = 'view'; draftStory = null; persist(); render(); }
  if (action === 'add-quarter') quarterDialog();
  if (action === 'new-bento') {
    const label = nextQuarter(workspace.quarters.at(-1)?.label || '');
    if (!label) {
      notice = 'The latest quarter label is not recognized. Select that release, choose Edit bento, and update its release name first.';
      render();
    } else {
      const quarter = blankQuarter(label);
      workspace.quarters.push(quarter);
      workspace.selectedQuarter = quarter.id;
      mode = 'edit';
      draftStory = null;
      draftIsNew = false;
      persist(); render();
    }
  }
  if (action === 'edit-quarter') quarterDialog(current());
  if (action === 'add-story') { draftStory = blankStory({ inBento: bentoStories(current()).length < BENTO_LIMIT }); draftIsNew = true; draftDirty = false; render(); document.querySelector('#story-form input[name="headline"]').focus(); }
  if (action === 'cancel-story') { draftStory = null; draftIsNew = false; draftDirty = false; render(); }
  if (action === 'delete-story') {
    if (!confirm('Delete this bento candidate from the current release?')) return;
    current().stories = current().stories.filter(item => item.id !== draftStory.id);
    draftStory = null; draftDirty = false; draftIsNew = false;
    persist(); render();
  }
  if (action === 'move-story') {
    const stories = current().stories;
    const from = stories.findIndex(s => s.id === itemId);
    const direction = Number(button.dataset.direction);
    let to = from + direction;
    while (to >= 0 && to < stories.length && stories[to].tier !== stories[from].tier) to += direction;
    if (from >= 0 && to >= 0 && to < stories.length) {
      [stories[from], stories[to]] = [stories[to], stories[from]];
      persist(); render();
    }
  }
  if (action === 'story-detail') {
    if (mode === 'view') detailDialog(storyFor(itemId));
    else if (draftStory?.id !== itemId) {
      if (draftDirty && !confirm('Discard unsaved candidate changes?')) return;
      draftStory = structuredClone(storyFor(itemId));
      draftIsNew = false; draftDirty = false; render();
    }
  }
  if (action === 'toggle-bento') {
    const story = storyFor(itemId);
    if (!isInBento(story) && bentoStories(current()).length >= BENTO_LIMIT) {
      notice = `A bento can contain up to ${BENTO_LIMIT} stories. Remove one before adding another.`;
      render();
      return;
    }
    story.inBento = !isInBento(story);
    if (draftStory?.id === itemId) draftStory = structuredClone(story);
    notice = '';
    persist(); render();
  }
  if (action === 'import') importDialog();
  if (action === 'dismiss') { notice = ''; render(); }
  if (action === 'backup') download('bento-workspace-backup.json', JSON.stringify(workspace, null, 2), 'application/json');
  if (action === 'restore') document.querySelector('#restore-file').click();
  if (action === 'print' || action === 'figma-html') {
    const menu = button.closest('details');
    if (menu) menu.open = false;
    if (bentoStories(current()).length > BENTO_LIMIT) {
      notice = `Choose at most ${BENTO_LIMIT} stories before exporting this bento.`;
      render();
    } else if (action === 'print') void printBento();
    else exportFigmaHtml();
  }
});

window.addEventListener('beforeunload', event => {
  if (!draftDirty) return;
  event.preventDefault();
  event.returnValue = '';
});

app.addEventListener('change', async event => {
  if (event.target.id !== 'restore-file' || !event.target.files[0]) return;
  try {
    const restored = validateWorkspace(JSON.parse(await event.target.files[0].text()));
    if (!confirm('Replace the current workspace with this backup? Export a backup first if you need to keep current work.')) return;
    workspace = restored;
    notice = 'Backup restored on this device.';
    persist(); render();
  } catch (error) {
    notice = `Backup could not be restored: ${error.message}`;
    render();
  }
});

async function start() {
  try {
    const saved = await loadWorkspace();
    workspace = saved ? validateWorkspace(saved) : exampleWorkspace();
    let updated = false;
    const referenceBaseline = import.meta.env.VITE_DISABLE_LOCAL_REFERENCES === '1' ? null : (await import('./reference-baseline-v2.json')).default;
    for (const bundle of localReferenceBundles) {
      const result = reconcileReferences(workspace, bundle, { baseline: referenceBaseline });
      workspace = result.workspace;
      updated ||= result.changed;
    }
    if (localReferenceBundles.length) {
      const examples = exampleWorkspace().quarters;
      for (const quarter of [...workspace.quarters]) {
        const example = examples.find(item => item.label === quarter.label);
        const reference = workspace.quarters.find(item => item.referenceSource && item.label === quarter.label);
        if (!quarter.illustrative || !example || !reference || !sameReferenceContent(quarter, example)) continue;
        if (workspace.selectedQuarter === quarter.id) workspace.selectedQuarter = reference.id;
        workspace.quarters.splice(workspace.quarters.indexOf(quarter), 1);
        updated = true;
      }
    }
    if (updated) {
      workspace.quarters.sort((a, b) => formatQuarterLabel(a.label).localeCompare(formatQuarterLabel(b.label)));
      const latest = [...workspace.quarters].reverse().find(quarter => quarter.referenceSource);
      if (latest && !saved) workspace.selectedQuarter = latest.id;
    }
    if (!saved || updated) persist();
    else saveState = 'saved';
    render();
  } catch (error) {
    app.innerHTML = `<main class="startup-error"><h1>Local workspace unavailable</h1><p>${text(error.message)}</p><p>Enable browser storage and reload. Your existing data has not been replaced.</p></main>`;
  }
}

start();
