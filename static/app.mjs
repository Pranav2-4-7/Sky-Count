import { applyEdits, manualDetection } from './edits.mjs';

const $ = id => document.getElementById(id);
const state = {
  data: null, raw: null, scope: 'all', view: 'improved', marker: 'cars', mode: null,
  actions: [], nextId: 1, selected: '', reviewId: '', zoom: 1, cursor: [0.5, 0.5], busy: false,
};
const offlineSample = globalThis.skycountOfflineSample;
const sampleCases = {
  default: { path: 'static/sample.json', offline: offlineSample, scope: 'all' },
  india: { path: 'static/india-sample.json', offline: globalThis.skycountOfflineIndia, scope: 'cars' },
};
const viewport = $('viewport');
const photo = $('photo');
const overlay = $('overlay');
const scroll = document.createElement('div');
scroll.className = 'map-scroll';
scroll.append(photo, $('empty'));
viewport.prepend(scroll);

const svgNS = 'http://www.w3.org/2000/svg';
const viewNames = {
  original: 'Original', baseline: 'Baseline', improved: 'Aerial model', compare: 'Compare', manual: 'Manual correction',
};

function svg(tag, attrs = {}) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function status(message = '', error = false) {
  $('status').textContent = message;
  $('status').dataset.error = error;
}

function source(kind, text) {
  $('source').dataset.kind = kind;
  $('source').querySelector('span').textContent = text;
}

function setBusy(value) {
  state.busy = value;
  $('sample').disabled = value;
  $('india-sample').disabled = value;
  $('upload').disabled = value || Boolean(offlineSample);
  if (offlineSample) $('upload').title = 'Start the local server to use live uploads';
}

function fitPhoto(resetScroll = false) {
  if (!state.data) return;
  const { width, height } = state.data;
  const factor = Math.min(viewport.clientWidth / width, viewport.clientHeight / height) * state.zoom;
  photo.style.width = width * factor + 'px';
  photo.style.height = height * factor + 'px';
  if (resetScroll) {
    scroll.scrollLeft = Math.max(0, (photo.offsetWidth - scroll.clientWidth) / 2);
    scroll.scrollTop = Math.max(0, (photo.offsetHeight - scroll.clientHeight) / 2);
  }
  draw();
}

function setZoom(value) {
  state.zoom = Math.min(4, Math.max(1, value));
  $('zoom-out').disabled = state.zoom === 1;
  $('zoom-fit').disabled = state.zoom === 1;
  $('zoom-in').disabled = state.zoom === 4;
  fitPhoto(true);
}

function updateScope(scope) {
  state.scope = scope;
  $('count-scope').value = scope;
  if (scope === 'all') {
    state.data = state.raw;
    return;
  }
  const filtered = {};
  for (const method of ['baseline', 'improved']) {
    const group = state.raw[method];
    const detections = group.detections.filter(d => d.label === 'car');
    filtered[method] = { ...group, detections, count: detections.length };
  }
  for (const [method, other, unmatched] of [
    ['baseline', 'improved', 'baseline-only'], ['improved', 'baseline', 'tile-only'],
  ]) {
    const opposite = new Set(filtered[other].detections.map(d => d.id));
    filtered[method].detections = filtered[method].detections.map(d =>
      opposite.has(d.pair) ? d : { ...d, pair: null, status: unmatched });
  }
  state.data = { ...state.raw, ...filtered };
}

function currentEdits() {
  const actions = state.scope === 'all' ? state.actions : state.actions.filter(action =>
    action.type === 'remove' || action.detection.label === 'car');
  return applyEdits(state.data.improved.detections, actions);
}

function ready(data, name, credit = null, scope = state.scope) {
  state.raw = data;
  updateScope(scope);
  $('count-scope').disabled = data.profile === 'nadir';
  const comparison = data.profile === 'nadir' ? 'Top-down model' : 'Aerial model';
  $('improved-label').textContent = comparison;
  document.querySelector('[data-view=improved]').textContent = comparison;
  state.actions = [];
  state.nextId = 1;
  state.cursor = [0.5, 0.5];
  state.mode = null;
  state.selected = '';
  state.reviewId = '';
  state.view = 'improved';
  $('scene').textContent = name;
  $('image').alt = data.alt ?? (credit ? 'Aerial sample of ' + name : 'Uploaded aerial scene');
  $('image').src = data.image;
  const original = data.original ?? data;
  $('scene-info').textContent = original.width + ' × ' + original.height + ' px';
  $('credit').replaceChildren();
  if (credit) {
    const link = document.createElement('a');
    link.href = credit.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = credit.text;
    $('credit').append(link);
    if (credit.licenseUrl) {
      const license = document.createElement('a');
      license.href = credit.licenseUrl;
      license.target = '_blank';
      license.rel = 'noopener noreferrer';
      license.textContent = credit.license;
      $('credit').append(' · ', license);
    }
  }
  overlay.setAttribute('viewBox', '0 0 ' + data.width + ' ' + data.height);
  photo.hidden = false;
  $('empty').hidden = true;
  $('model-name').textContent = data.model;
  setZoom(1);
  render();
}

async function loadSample(kind = 'default') {
  if (state.busy) return;
  const example = sampleCases[kind];
  setBusy(true);
  source('busy', 'Opening sample');
  status();
  try {
    let data = example.offline;
    if (!data) {
      const response = await fetch(example.path);
      if (!response.ok) throw new Error('The bundled sample could not open.');
      data = await response.json();
    }
    ready(data, data.name, data.credit, example.scope);
    source('cached', 'Cached sample inference');
    status(offlineSample ? 'Offline preview · local server enables uploads' : 'Public aerial sample');
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

function showError(message) {
  if (state.data) source(state.data.source, state.data.source === 'live' ? 'Live inference' : 'Cached sample inference');
  else {
    source('error', 'No image loaded');
    $('empty').textContent = 'Open the sample or upload an aerial photo.';
  }
  status(message, true);
}

async function upload(file) {
  if (!file || state.busy) return;
  if (file.size > 16 * 1024 * 1024) {
    showError('Choose an image under 16 MiB.');
    return;
  }
  setBusy(true);
  source('busy', 'Running detector');
  status('Analyzing the baseline and aerial models…');
  try {
    const profile = $('upload-profile').value;
    const response = await fetch('api/analyze?profile=' + encodeURIComponent(profile), { method: 'POST', body: file });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'Upload failed.');
    ready(data, file.name, null, data.profile === 'nadir' ? 'cars' : state.scope);
    source('live', 'Live inference');
    status('Completed on this computer');
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

function detectionsForView(corrected) {
  if (state.view === 'original') return [];
  if (state.view === 'manual') return [...corrected.removed, ...corrected.active];
  if (state.view === 'compare') return [...state.data.improved.detections, ...baselineOnly()];
  return state.data[state.view].detections;
}

function draw() {
  if (!state.data) return;
  const corrected = currentEdits();
  const { width, height } = state.data;
  const scale = photo.clientWidth / width || 1;
  const fragment = document.createDocumentFragment();

  for (const d of detectionsForView(corrected)) {
    const [x1, y1, x2, y2] = d.box;
    const [cx, cy] = d.center ?? [(x1 + x2) / 2, (y1 + y2) / 2];
    const boxW = (x2 - x1) * width;
    const boxH = (y2 - y1) * height;
    const size = Math.min(20, Math.max(12, Math.max(boxW, boxH) * scale * 0.7));
    const position = 'translate(' + (cx * width) + ' ' + (cy * height) + ')';
    const group = svg('g', { class: 'detection ' + d.status, 'data-id': d.id });
    if (d.id === state.selected || (state.view === 'compare' && d.id === state.reviewId)) {
      group.classList.add('selected');
    }
    const title = svg('title');
    const label = d.status.replaceAll('-', ' ');
    title.textContent = d.label + ' · ' + label +
      (d.confidence === null ? '' : ' · ' + Math.round(d.confidence * 100) + '% confidence');
    group.append(title);

    if (state.marker === 'boxes') {
      group.append(svg('rect', {
        x: x1 * width, y: y1 * height, width: boxW, height: boxH, class: 'shape box',
      }));
    }

    if (state.marker === 'cars' || d.status.startsWith('manual')) {
      const icon = svg('g', { class: 'shape', transform: position + ' scale(' + size / (24 * scale) + ')' });
      icon.append(svg('circle', { class: 'hit', r: 13 }));
      if (d.status === 'manual-removed') {
        icon.append(svg('circle', { class: 'remove-ring', r: 8 }));
        icon.append(svg('path', { class: 'remove-x', d: 'M-3.4 -3.4 3.4 3.4M3.4 -3.4 -3.4 3.4' }));
      } else if (state.marker === 'cars') {
        const car = svg('g', { transform: boxW > boxH ? 'rotate(90)' : 'rotate(0)' });
        car.append(svg('path', { class: 'body', d: 'M-4-10H4Q6-10 6.3-7L7 6Q7 10 4 10H-4Q-7 10-7 6L-6.3-7Q-6-10-4-10Z' }));
        car.append(svg('path', { class: 'glass', d: 'M-4-4Q0-6 4-4L3-1H-3ZM-3 4H3L4 6Q0 7-4 6Z' }));
        icon.append(car);
      }
      if (d.status === 'tile-only') icon.append(svg('circle', { class: 'badge', cx: 8, cy: -8, r: 3 }));
      if (d.status === 'baseline-only') icon.append(svg('path', { class: 'badge', d: 'M8-12l4 4-4 4-4-4z' }));
      if (d.status === 'manual-add') {
        icon.append(svg('circle', { class: 'badge', cx: 8, cy: -8, r: 5 }));
        icon.append(svg('path', { d: 'M5-8h6m-3-3v6', stroke: '#13251e', 'stroke-width': '1.5' }));
      }
      group.append(icon);
    }
    fragment.append(group);
  }
  overlay.replaceChildren(fragment);
  drawCursor();
}

function drawCursor() {
  const cursor = $('crosshair');
  cursor.hidden = state.mode !== 'add' || document.activeElement !== photo;
  cursor.style.left = state.cursor[0] * 100 + '%';
  cursor.style.top = state.cursor[1] * 100 + '%';
}

function render() {
  for (const b of $('views').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.view === state.view);
  for (const b of $('markers').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', b.dataset.marker === state.marker);
    b.disabled = !state.data || state.view === 'original';
  }
  for (const id of ['add', 'remove']) {
    $(id).setAttribute('aria-pressed', state.mode === id);
    $(id).disabled = !state.data;
  }
  $('view-tag').textContent = viewNames[state.view].toUpperCase();
  photo.dataset.mode = state.mode ?? '';
  if (!state.data) {
    for (const id of ['zoom-out', 'zoom-fit', 'zoom-in']) $(id).disabled = true;
    return;
  }

  const { baseline, improved } = state.data;
  const corrected = currentEdits();
  $('baseline-count').textContent = baseline.count;
  $('improved-count').textContent = improved.count;
  $('corrected-count').textContent = corrected.active.length;
  $('count-title').textContent = state.scope === 'cars' ? 'Car counts' : 'Vehicle counts';
  const fullOnly = baselineOnly().length;
  const tileOnly = improved.detections.filter(d => d.status === 'tile-only').length;
  $('agreement').textContent = (improved.count - tileOnly) + ' shared · ' +
    fullOnly + ' baseline only · ' + tileOnly + ' aerial-only';
  renderReview(corrected);
  $('tile-count').textContent = '· ' + improved.tiles;
  const diff = improved.count - baseline.count;
  $('delta').textContent = (diff > 0 ? '+' : '') + diff + ' vs baseline';
  $('edit-count').textContent = corrected.added || corrected.removed.length
    ? '+' + corrected.added + ' added · −' + corrected.removed.length + ' removed'
    : 'No manual edits';
  $('undo').disabled = !state.actions.length;
  $('edit-help').textContent = {
    add: 'Click a missed car. Keyboard: focus the photo, move with arrows and press Enter.',
    remove: 'Click a marker or choose a detection below.',
  }[state.mode] ?? 'Pick a tool and click the photo. Undo reverses the last edit.';
  $('map-help').textContent = {
    original: 'Unannotated photo',
    baseline: 'Full-image pass · purple marks baseline-only detections',
    improved: (state.raw.profile === 'nadir' ? 'Top-down' : 'Aerial-model') + ' pass · amber marks candidates to check',
    compare: 'Shared detections appear once. Amber and purple show where the passes disagree.',
    manual: 'Cyan marks additions · red marks removals',
  }[state.view];

  $('select-wrap').hidden = state.mode !== 'remove';
  if (state.mode === 'remove') {
    const list = $('detection-select');
    list.replaceChildren(new Option('Select a detection…', ''));
    for (const d of corrected.active) {
      const [x1, y1, x2, y2] = d.box;
      const loc = Math.round((x1 + x2) * 50) + '% across, ' + Math.round((y1 + y2) * 50) + '% down';
      const confidence = d.confidence === null ? '' : ' · ' + Math.round(d.confidence * 100) + '%';
      list.add(new Option(d.label + ' · ' + loc + confidence, d.id));
    }
    list.value = state.selected;
    $('remove-selected').disabled = !list.value;
  }
  draw();
}

function baselineOnly() {
  return state.data.baseline.detections.filter(d => d.status === 'baseline-only');
}

function reviewCandidates(corrected) {
  const addedFromBaseline = new Set(corrected.active.map(d => d.baselineId).filter(Boolean));
  const fromBaseline = baselineOnly().filter(d => !addedFromBaseline.has(d.id));
  const fromTiled = corrected.active.filter(d =>
    d.confidence !== null && (d.status === 'tile-only' || d.confidence < 0.45));
  return [...fromBaseline, ...fromTiled].sort((a, b) => a.confidence - b.confidence);
}

function reviewReason(detection) {
  if (detection.status === 'baseline-only') return 'Baseline only';
  if (detection.status === 'tile-only') return 'Aerial-only';
  return 'Low score';
}

function renderReview(corrected) {
  const candidates = reviewCandidates(corrected);
  const selected = candidates.find(d => d.id === state.reviewId);
  if (!selected) state.reviewId = '';
  const detail = $('review-detail');
  const options = $('review-select');
  options.replaceChildren(new Option('Select a candidate', ''));
  for (const d of candidates) {
    const [x1, y1, x2, y2] = d.box;
    const at = Math.round((x1 + x2) * 50) + '% across, ' + Math.round((y1 + y2) * 50) + '% down';
    options.add(new Option(reviewReason(d) + ' · ' + d.label + ' · ' + at, d.id));
  }
  options.value = state.reviewId;
  options.disabled = !candidates.length;
  $('review-count').textContent = candidates.length;
  $('review-next').disabled = !candidates.length;
  const action = $('review-action');
  action.disabled = !selected;
  action.textContent = !selected ? 'Correct count' :
    selected.status === 'baseline-only' ? 'Add to count' : 'Remove from count';
  detail.textContent = selected
    ? reviewReason(selected) + ' · ' + Math.round(selected.confidence * 100) + '% model score'
    : candidates.length ? 'Select a candidate to locate it in Compare.' : 'No candidates in this view.';
}

function locateReview(id) {
  if (!state.data) return;
  const corrected = currentEdits();
  const target = reviewCandidates(corrected).find(d => d.id === id);
  state.reviewId = target?.id ?? '';
  if (target) {
    state.view = 'compare';
    state.mode = null;
    state.selected = '';
    state.marker = 'boxes';
    setZoom(Math.max(state.zoom, 2.1));
    const [x1, y1, x2, y2] = target.box;
    scroll.scrollLeft = (x1 + x2) * photo.offsetWidth / 2 - scroll.clientWidth / 2;
    scroll.scrollTop = (y1 + y2) * photo.offsetHeight / 2 - scroll.clientHeight / 2;
  }
  render();
}

function applyReviewCorrection() {
  const corrected = currentEdits();
  const target = reviewCandidates(corrected).find(d => d.id === state.reviewId);
  if (!target) return;
  state.reviewId = '';
  state.view = 'manual';
  if (target.status !== 'baseline-only') {
    remove(target.id);
    return;
  }
  const detection = { ...target, id: 'm' + state.nextId++, baselineId: target.id,
    confidence: null, status: 'manual-add', pair: null };
  state.actions.push({ type: 'add', detection });
  status('Baseline box added to the corrected count.');
  render();
}

function setMode(mode) {
  if (!state.data) return;
  state.view = 'manual';
  state.mode = state.mode === mode ? null : mode;
  state.selected = '';
  render();
}

function addAt(x, y) {
  const { width, height } = state.data;
  const detection = manualDetection('m' + state.nextId++, x, y, width, height);
  state.actions.push({ type: 'add', detection });
  status('Car added.');
  render();
}

function remove(id) {
  if (!id) return;
  const active = currentEdits().active;
  if (!active.some(item => item.id === id)) return;
  state.actions.push({ type: 'remove', id });
  state.selected = '';
  status('Detection removed.');
  render();
}

$('sample').addEventListener('click', () => loadSample());
$('india-sample').addEventListener('click', () => loadSample('india'));
$('count-scope').addEventListener('change', event => {
  if (!state.raw) return;
  updateScope(event.target.value);
  state.reviewId = '';
  state.selected = '';
  render();
});
$('upload').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', event => {
  const [file] = event.target.files;
  event.target.value = '';
  upload(file);
});
for (const b of $('views').querySelectorAll('button')) b.addEventListener('click', () => {
  if (!state.data) return;
  state.view = b.dataset.view;
  state.mode = null;
  state.selected = '';
  render();
});
for (const b of $('markers').querySelectorAll('button')) b.addEventListener('click', () => {
  state.marker = b.dataset.marker;
  render();
});
for (const id of ['add', 'remove']) $(id).addEventListener('click', () => setMode(id));
$('detection-select').addEventListener('change', event => {
  state.selected = event.target.value;
  $('remove-selected').disabled = !state.selected;
  draw();
});
$('remove-selected').addEventListener('click', () => {
  remove(state.selected);
  $('detection-select').focus();
});
$('review-select').addEventListener('change', event => locateReview(event.target.value));
$('review-next').addEventListener('click', () => {
  if (!state.data) return;
  const candidates = reviewCandidates(currentEdits());
  if (!candidates.length) return;
  const next = (candidates.findIndex(d => d.id === state.reviewId) + 1) % candidates.length;
  locateReview(candidates[next].id);
});
$('review-action').addEventListener('click', applyReviewCorrection);
$('undo').addEventListener('click', () => {
  if (!state.actions.length) return;
  state.actions.pop();
  state.view = 'manual';
  state.selected = '';
  status('Last correction undone.');
  render();
});
$('zoom-out').addEventListener('click', () => setZoom(state.zoom / 1.45));
$('zoom-fit').addEventListener('click', () => setZoom(1));
$('zoom-in').addEventListener('click', () => setZoom(state.zoom * 1.45));

photo.addEventListener('click', event => {
  if (state.mode === 'remove') {
    remove(event.target.closest('[data-id]')?.dataset.id);
  } else if (state.mode === 'add') {
    const rect = photo.getBoundingClientRect();
    const clamp = value => Math.max(0, Math.min(1, value));
    state.cursor = [clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height)];
    addAt(...state.cursor);
  }
});
photo.addEventListener('focus', drawCursor);
photo.addEventListener('blur', drawCursor);
photo.addEventListener('keydown', event => {
  if (state.mode !== 'add') return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (!event.repeat) addAt(...state.cursor);
    return;
  }
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const direction = directions[event.key];
  if (!direction) return;
  event.preventDefault();
  const step = event.shiftKey ? 24 : 3;
  state.cursor = state.cursor.map((value, index) => Math.max(0, Math.min(1, value +
    direction[index] * step / (index === 0 ? photo.clientWidth : photo.clientHeight))));
  drawCursor();
  const cursor = $('crosshair').getBoundingClientRect();
  const bounds = scroll.getBoundingClientRect();
  if (cursor.right > bounds.right) scroll.scrollLeft += step;
  if (cursor.left < bounds.left) scroll.scrollLeft -= step;
  if (cursor.bottom > bounds.bottom) scroll.scrollTop += step;
  if (cursor.top < bounds.top) scroll.scrollTop -= step;
});
new ResizeObserver(() => fitPhoto()).observe(viewport);
render();
loadSample();
