export const STATUSES = ['unknown', 'proposed', 'confirmed', 'at-risk'];
export const SIZES = ['', 'S', 'M', 'L', 'XL'];
export const TIERS = ['hero', 'medium', 'small'];
export const BENTO_LIMIT = 14;
export const isInBento = story => story.inBento !== false;
export const bentoStories = quarter => quarter.stories.filter(isInBento);

export function id() {
  return crypto.randomUUID();
}

export function suggestedTier(impact) {
  if (impact === 'XL') return 'hero';
  if (impact === 'L') return 'medium';
  if (impact === 'M' || impact === 'S') return 'small';
  return null;
}

export function statusLabel(status) {
  return ({ unknown: 'Not reviewed', proposed: 'Proposed', confirmed: 'Confirmed', 'at-risk': 'At risk' })[status] || 'Not reviewed';
}

export function blankStory(overrides = {}) {
  return {
    id: id(), headline: '', summary: '', detail: '', context: '', category: '',
    status: 'unknown', platform: '', impact: '', effort: '', tier: 'medium',
    source: '', sourceTitle: '', copyStatus: 'draft', inBento: true,
    image: '', imageName: '', symbol: '', icon: '', regions: '', ...overrides
  };
}

export function blankQuarter(label) {
  return { id: id(), label, title: '', code: '', date: '', status: 'unknown', stories: [], illustrative: false };
}

export function exampleWorkspace() {
  const quarters = ['2026-Q2 Release', '2026-Q3 Release', '2026-Q4 Release', '2027-Q1 Release'].map(label => ({ ...blankQuarter(label), illustrative: true }));
  quarters[1].stories = [
    blankStory({ headline: 'A clearer view of your journey', summary: 'An example of describing a release through everyday value.', detail: 'Add a reviewed explanation of the experience here.', category: 'Experience', tier: 'hero', impact: 'XL', effort: 'M', platform: 'Not assessed', status: 'proposed' }),
    blankStory({ headline: 'More confidence when you park', summary: 'Use this space to explain what changes for people, not just what the feature is called.', category: 'Confidence', tier: 'medium', impact: 'L', effort: 'L', platform: 'Not assessed' }),
    blankStory({ headline: 'Make everyday controls easier', summary: 'Replace this illustrative candidate with a reviewed release item.', category: 'Convenience', tier: 'medium', impact: 'M', effort: 'S', platform: 'Not assessed' }),
    blankStory({ headline: 'A smaller improvement', tier: 'small', status: 'at-risk', platform: 'Not assessed' })
  ];
  return { version: 1, example: true, selectedQuarter: quarters[1].id, quarters };
}

export function validateWorkspace(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.quarters) || !value.quarters.length) {
    throw new Error('This is not a supported Bento Studio backup.');
  }
  const ids = new Set();
  for (const q of value.quarters) {
    if (!q || typeof q.id !== 'string' || typeof q.label !== 'string' || !Array.isArray(q.stories) || ids.has(q.id)) {
      throw new Error('The backup contains an invalid quarter.');
    }
    if (typeof q.illustrative !== 'boolean') q.illustrative = value.example === true;
    ids.add(q.id);
    for (const s of q.stories) {
      if (!s || typeof s.id !== 'string' || typeof s.headline !== 'string' || ids.has(s.id)) {
        throw new Error('The backup contains an invalid story.');
      }
      ids.add(s.id);
    }
  }
  if (!value.quarters.some(q => q.id === value.selectedQuarter)) value.selectedQuarter = value.quarters[0].id;
  return value;
}

export function storyFromRow(row, mapping, source) {
  const read = key => String(row[mapping[key]] ?? '').trim();
  return blankStory({
    headline: read('headline'),
    sourceTitle: read('headline'),
    summary: read('summary'),
    detail: read('detail'),
    platform: read('platform'),
    category: read('category'),
    source,
    status: 'unknown',
    inBento: false
  });
}

export function storiesFromLegacy(data, filename) {
  if (!data || !Array.isArray(data.features)) throw new Error('This is not a supported earlier bento JSON file.');
  return data.features.map((feature, index) => {
    if (!feature || typeof feature.headline !== 'string' || !feature.headline.trim()) {
      throw new Error(`Candidate ${index + 1} needs a headline.`);
    }
    return blankStory({
      headline: feature.headline,
      sourceTitle: feature.headline,
      summary: typeof feature.subheadline === 'string' ? feature.subheadline : '',
      tier: TIERS.includes(feature.tier) ? feature.tier : 'medium',
      platform: typeof feature.platform === 'string' ? feature.platform : '',
      category: typeof feature.tag === 'string' ? feature.tag : '',
      symbol: typeof feature.icon === 'string' ? feature.icon : '',
      source: `${filename} · story ${index + 1}`,
      inBento: false
    });
  });
}

function quarterParts(label) {
  const match = /^(\d{2}|\d{4})\s*[- ]?\s*Q([1-4])(?:\s+Release)?$/i.exec(String(label).trim());
  if (!match) return null;
  const year = Number(match[1]) + (match[1].length === 2 ? 2000 : 0);
  return { year, quarter: Number(match[2]) };
}

export function formatQuarterLabel(label) {
  const parsed = quarterParts(label);
  return parsed ? `${parsed.year}-Q${parsed.quarter} Release` : label;
}

export function nextQuarter(label) {
  const parsed = quarterParts(label);
  if (!parsed) return '';
  const year = parsed.year + (parsed.quarter === 4 ? 1 : 0);
  return `${year}-Q${parsed.quarter % 4 + 1} Release`;
}

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
