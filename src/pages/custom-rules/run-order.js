/*
 * Linkumori — src/pages/custom-rules/run-order.js
 * Copyright (c) 2025 Subham Mahesh
 * License-Identifier: Open-Permissive-1.0
 *
 * Licensed under the Open Permissive License, Version 1.0
 * (the "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License in the
 * license file accompanying this work.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * The run-order panel under the JSON editor: the provider's rawRules, rules
 * and referral entries in the order the engine runs them (CLN 1.0
 * §Processing order), worked out by the engine itself from the unsaved
 * editor text. Shown with referral-marketing rules or without, starting
 * from the person's setting. Steps can be moved within their stage (arrows
 * or drag and drop), which writes "order" numbers into the editor; the move
 * can be undone, and the numbers restored to what they were on opening.
 */

import { validateAndUpdateJSON } from './json-fields.js';
import { updateJsonTextMateHighlighting } from './json-highlight.js';
import { syncPatternEditorFromJson } from './pattern-editor.js';
import { renderProviderRuleIdControlsFromEditor } from './rule-ids.js';
import { providerForBackground, providerHasOrderableIncludes } from './rule-sets.js';
import { ORDERABLE_RULE_LISTS } from './rule-syntax.js';
import {
  handleSimulationClick,
  handleSimulationInput,
  handleSimulationSubmit,
  renderRunOrderSimulation,
  rerunRunOrderSimulation,
  resetRunOrderSimulation,
  simulationKey
} from './run-order-sim.js';
import { state } from './state.js';
import {
  RUN_ORDER_COLLAPSED_STORAGE_KEY,
  askBackground,
  byId,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  isPlainObject,
  readStoredFlag,
  setHTMLContent,
  storeFlag
} from './utils.js';

const ORDER_STEP = 10;

let panelCollapsed = readStoredFlag(RUN_ORDER_COLLAPSED_STORAGE_KEY);
let referralView = null;
let hasIncludes = false;
let lastOrder = null;
let requestCounter = 0;
let refreshTimer = null;
let undoText = null;
let baseline = null;
let pendingFocus = null;
let dragIndex = null;
let previewTarget = null;

export const currentReferralView = () => referralView || (lastOrder?.referralAllowed ? 'allowed' : 'removed');

export function readEditorProvider() {
  let provider;
  try {
    provider = JSON.parse(byId('json-editor').value);
  } catch (_) {
    return null;
  }
  return isPlainObject(provider) ? providerForBackground(provider) : null;
}

export function openRunOrderForProvider() {
  referralView = null;
  undoText = null;
  baseline = readRunOrderBaseline();
  resetRunOrderSimulation();
  updateProviderRunOrder();
}

export function forgetRunOrderUndo() {
  undoText = null;
}

export function scheduleProviderRunOrder() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(updateProviderRunOrder, 250);
}

function bindPanel(container) {
  container.addEventListener('click', handleRunOrderClick);
  container.addEventListener('submit', handleSimulationSubmit);
  container.addEventListener('input', handleSimulationInput);
  bindDragging(container);
  container.dataset.runOrderBound = 'true';
}

async function updateProviderRunOrder() {
  const container = byId('json-run-order');
  const jsonEditor = byId('json-editor');
  if (!container || !jsonEditor) return;
  if (!container.dataset.runOrderBound) bindPanel(container);

  let provider;
  try {
    provider = JSON.parse(jsonEditor.value);
  } catch (_) {
    provider = null;
  }
  hasIncludes = providerHasOrderableIncludes(provider);
  if (isPlainObject(provider)) provider = providerForBackground(provider);
  if (!isPlainObject(provider)) {
    lastOrder = null;
    container.hidden = true;
    return;
  }
  const request = ++requestCounter;
  let result = null;
  try {
    result =
      (await askBackground(
        'getProviderRunOrder',
        state.currentProvider || '',
        provider,
        state.customRules.defaults || null
      )) || null;
  } catch (_) {}
  if (request !== requestCounter) return;
  lastOrder = result;
  renderProviderRunOrder();
  rerunRunOrderSimulation();
}

const moveGroup = step => (step && step.source ? step.stage : null);

const formatSortKey = key => '(' + key.map(part => (part === null ? '–' : getLocalizedNumber(part))).join(', ') + ')';

function orderLabel(order) {
  return order === null
    ? i18n('custom_rules_editor_run_order_no_order')
    : i18n('custom_rules_editor_run_order_order', getLocalizedNumber(order));
}

const stageClass = step => (step.stage === 'raw' ? 'raw' : step.referral ? 'referral' : 'field');
const stageLabel = step =>
  i18n(
    {
      raw: 'custom_rules_editor_run_order_stage_raw',
      referral: 'custom_rules_editor_run_order_stage_referral',
      field: 'custom_rules_editor_run_order_stage_field'
    }[stageClass(step)]
  );

function renderMoveControls(step, index, steps, movable) {
  const group = moveGroup(step);
  if (!movable || group === null) return '';
  const canUp = index > 0 && moveGroup(steps[index - 1]) === group;
  const canDown = index < steps.length - 1 && moveGroup(steps[index + 1]) === group;
  const label = key => escapeHtml(i18n(key, step.matchPattern));
  const button = (direction, key, enabled, arrow) =>
    `<button type="button" class="run-order-move-btn" data-run-order-move="${direction}" data-step-index="${index}" aria-label="${label(key)}" title="${label(key)}"${enabled ? '' : ' disabled'}>${arrow}</button>`;
  return `
                <span class="run-order-move">
                    <span class="run-order-handle" aria-hidden="true" title="${escapeHtml(i18n('custom_rules_editor_run_order_drag'))}">⠿</span>
                    ${button('up', 'custom_rules_editor_run_order_move_up', canUp, '↑')}
                    ${button('down', 'custom_rules_editor_run_order_move_down', canDown, '↓')}
                </span>`;
}

function renderStepMeta(step) {
  const meta = [];
  if (step.list === null) {
    meta.push(i18n('custom_rules_editor_run_order_block'));
  } else if (step.id) {
    const generated = step.idGenerated ? ` ${i18n('custom_rules_editor_run_order_id_generated')}` : '';
    meta.push(`${i18n('custom_rules_editor_run_order_id')} <code>${escapeHtml(step.id)}</code>${generated}`);
  }
  if (step.rewrite) meta.push(i18n('custom_rules_editor_run_order_rewrite'));
  if (step.replacedIds.length > 0) {
    meta.push(i18n('custom_rules_editor_run_order_replaces', getLocalizedNumber(step.replacedIds.length)));
  }
  return meta.length ? `<span class="run-order-meta">${meta.join(' · ')}</span>` : '';
}

function renderStep(step, index, steps, movable) {
  const controls = renderMoveControls(step, index, steps, movable);
  const offKey = {
    all: 'custom_rules_editor_run_order_off',
    some: 'custom_rules_editor_run_order_off_some'
  }[step.off];
  const off = offKey ? `<span class="run-order-off">${i18n(offKey)}</span>` : '';
  const number =
    controls || step.order !== null
      ? `<span class="run-order-number${step.order === null ? ' is-none' : ''}" data-order-for="${index}">${escapeHtml(orderLabel(step.order))}</span>`
      : '';
  return `
            <li class="run-order-step${step.off === 'all' ? ' is-off' : ''}${controls ? ' is-movable' : ''}" data-step-index="${index}" data-sim-key="${escapeHtml(simulationKey(step.stage, step.matchPattern))}"${controls ? ' draggable="true"' : ''}>
                <span class="run-order-pos">${getLocalizedNumber(index + 1)}</span>
                <span class="run-order-stage run-order-stage-${stageClass(step)}">${stageLabel(step)}</span>
                <span class="run-order-body">
                    <code class="run-order-pattern">${escapeHtml(step.matchPattern)}</code>${off}
                    ${number}
                    ${renderStepMeta(step)}
                </span>
                <span class="run-order-key" title="${escapeHtml(i18n('custom_rules_editor_run_order_key_title'))}">${formatSortKey(step.sortKey)}</span>${controls}
            </li>`;
}

function renderNotes(filters, filterExceptions, rawRuleExceptions) {
  const notes = [];
  if (filters.length + filterExceptions.length > 0) {
    const list = filters
      .concat(filterExceptions)
      .map(
        filter => `
        <li><code>${escapeHtml(filter.text)}</code>${filter.referral ? ` <span class="run-order-meta">${i18n('custom_rules_editor_run_order_stage_referral')}</span>` : ''}</li>`
      )
      .join('');
    notes.push(`
            <details class="run-order-filters">
                <summary>${i18n('custom_rules_editor_run_order_filters', getLocalizedNumber(filters.length), getLocalizedNumber(filterExceptions.length))}</summary>
                <ul>${list}</ul>
            </details>`);
  }
  if (rawRuleExceptions > 0) {
    notes.push(
      `<p class="run-order-note">${i18n('custom_rules_editor_run_order_raw_exceptions', getLocalizedNumber(rawRuleExceptions))}</p>`
    );
  }
  return notes.join('');
}

function renderProviderRunOrder() {
  const container = byId('json-run-order');
  if (!container) return;
  const result = lastOrder;
  if (!result) {
    container.hidden = true;
    setHTMLContent(container, '');
    return;
  }
  const view = currentReferralView();
  const steps = (view === 'allowed' ? result.withoutReferral : result.withReferral) || [];
  const shown = filter => view === 'removed' || !filter.referral;
  const filters = (result.removeParam || []).filter(shown);
  const filterExceptions = (result.removeParamExceptions || []).filter(shown);
  const movable = view === 'removed' && !hasIncludes;
  const items = steps.map((step, index) => renderStep(step, index, steps, movable)).join('');
  const summary =
    steps.length > 0
      ? i18n('custom_rules_editor_run_order_summary', getLocalizedNumber(steps.length))
      : i18n('custom_rules_editor_run_order_empty');
  const viewButton = (value, labelKey) =>
    `<button type="button" class="json-lint-action" data-run-order-view="${value}" aria-pressed="${view === value}">${i18n(labelKey)}</button>`;
  const undoButton =
    undoText !== null
      ? `<button type="button" class="json-lint-action" data-run-order-action="undo">${i18n('custom_rules_editor_run_order_undo')}</button>`
      : '';
  const restoreButton =
    restoredOrderText(byId('json-editor')?.value || '') !== null
      ? `<button type="button" class="json-lint-action" data-run-order-action="restore" title="${escapeHtml(i18n('custom_rules_editor_run_order_restore_title'))}">${i18n('custom_rules_editor_run_order_restore')}</button>`
      : '';
  const helpKey = hasIncludes
    ? 'custom_rules_editor_run_order_includes_note'
    : movable
      ? 'custom_rules_editor_run_order_rearrange_help'
      : 'custom_rules_editor_run_order_rearrange_other_view';

  container.hidden = false;
  container.dataset.collapsed = panelCollapsed ? 'true' : 'false';
  setHTMLContent(
    container,
    `
        <div class="json-lint-header">
            <span class="json-lint-title">${i18n('custom_rules_editor_run_order_title')}</span>
            <span class="json-lint-summary">${escapeHtml(summary)}</span>
            <span class="json-lint-actions">
                <span class="run-order-views" role="group" aria-label="${escapeHtml(i18n('custom_rules_editor_run_order_view_label'))}">
                    ${viewButton('removed', 'custom_rules_editor_run_order_view_removed')}${viewButton('allowed', 'custom_rules_editor_run_order_view_allowed')}
                </span>
                ${undoButton}
                ${restoreButton}
                <button type="button" class="json-lint-action" data-run-order-action="toggle" aria-expanded="${panelCollapsed ? 'false' : 'true'}" aria-controls="json-run-order-body">${i18n(panelCollapsed ? 'custom_rules_editor_lint_show' : 'custom_rules_editor_lint_hide')}</button>
            </span>
        </div>
        <div id="json-run-order-body"${panelCollapsed ? ' hidden' : ''}>
            <p class="run-order-help">${i18n('custom_rules_editor_run_order_help')}</p>
            ${steps.length > 1 ? `<p class="run-order-help">${i18n(helpKey)}</p>` : ''}
            ${items ? `<ol class="run-order-list">${items}</ol>` : ''}
            ${renderNotes(filters, filterExceptions, result.rawRuleExceptions)}
            <div class="run-order-sim" id="json-run-order-sim"></div>
        </div>
        <span class="linkumori-a11y-visually-hidden" id="json-run-order-status" aria-live="polite"></span>
    `
  );
  renderRunOrderSimulation();
  restoreFocus(container);
}

export function runOrderRows() {
  return [...(byId('json-run-order')?.querySelectorAll('.run-order-step') || [])];
}

function restoreFocus(container) {
  const pending = pendingFocus;
  pendingFocus = null;
  if (!pending) return;
  const status = container.querySelector('#json-run-order-status');
  if (status) status.textContent = pending.announce;
  const row = container.querySelector(`.run-order-step[data-step-index="${pending.index}"]`);
  if (!row) {
    container.querySelector('[data-run-order-action="toggle"]')?.focus();
    return;
  }
  (
    row.querySelector(`[data-run-order-move="${pending.direction}"]:not([disabled])`) ||
    row.querySelector('[data-run-order-move]:not([disabled])') ||
    row
  ).focus();
}

function planMove(from, to) {
  const steps = lastOrder?.withReferral || [];
  const moving = steps[from];
  const group = moveGroup(moving);
  if (!moving || group === null || from === to || !steps[to] || moveGroup(steps[to]) !== group) return null;
  const sequence = steps.filter(step => moveGroup(step) === group);
  const toInGroup = sequence.indexOf(steps[to]);
  sequence.splice(sequence.indexOf(moving), 1);
  sequence.splice(toInGroup, 0, moving);
  return { steps, moving, group, sequence, toInGroup };
}

function previewMove(container, from, to) {
  clearPreview(container);
  const plan = planMove(from, to);
  if (!plan) return;
  plan.sequence.forEach((step, position) => {
    const chip = container.querySelector(`.run-order-number[data-order-for="${plan.steps.indexOf(step)}"]`);
    if (!chip) return;
    const next = (position + 1) * ORDER_STEP;
    chip.classList.add('is-preview');
    chip.classList.toggle('is-changed', next !== step.order);
    chip.textContent =
      step.order === next
        ? orderLabel(next)
        : i18n(
            'custom_rules_editor_run_order_order_change',
            step.order === null ? '–' : getLocalizedNumber(step.order),
            getLocalizedNumber(next)
          );
  });
}

function clearPreview(container) {
  const steps = lastOrder?.withReferral || [];
  for (const chip of container.querySelectorAll('.run-order-number.is-preview')) {
    chip.classList.remove('is-preview', 'is-changed');
    const step = steps[Number(chip.dataset.orderFor)];
    if (step) chip.textContent = orderLabel(step.order);
  }
}

function applyEditorText(text, focus) {
  const jsonEditor = byId('json-editor');
  undoText = focus.undo;
  jsonEditor.value = text;
  pendingFocus = focus.pending;
  updateJsonTextMateHighlighting();
  validateAndUpdateJSON();
  syncPatternEditorFromJson();
  renderProviderRuleIdControlsFromEditor();
  clearTimeout(refreshTimer);
  updateProviderRunOrder();
}

function moveStep(from, to, direction) {
  if (hasIncludes) return;
  const plan = planMove(from, to);
  if (!plan) return;
  const { steps, moving, group, sequence, toInGroup } = plan;
  const jsonEditor = byId('json-editor');
  let provider;
  try {
    provider = JSON.parse(jsonEditor.value);
  } catch (_) {
    return;
  }
  for (const [position, step] of sequence.entries()) {
    const list = provider[step.source.list];
    if (!Array.isArray(list) || list[step.source.index] === undefined) return;
    const entry = list[step.source.index];
    const order = (position + 1) * ORDER_STEP;
    if (typeof entry === 'string') list[step.source.index] = { matchPattern: entry, order };
    else if (isPlainObject(entry)) entry.order = order;
    else return;
  }
  const index = steps.findIndex(step => moveGroup(step) === group) + toInGroup;
  applyEditorText(JSON.stringify(provider, null, 2), {
    undo: jsonEditor.value,
    pending: {
      index,
      direction,
      announce: i18n('custom_rules_editor_run_order_moved', moving.matchPattern, getLocalizedNumber(index + 1))
    }
  });
}

function readRunOrderBaseline() {
  try {
    const provider = JSON.parse(byId('json-editor')?.value || '');
    return Object.fromEntries(
      ORDERABLE_RULE_LISTS.map(name => [name, Array.isArray(provider[name]) ? structuredClone(provider[name]) : null])
    );
  } catch (_) {
    return null;
  }
}

function restoredOrderText(text) {
  if (baseline === null) return null;
  let provider;
  try {
    provider = JSON.parse(text);
  } catch (_) {
    return null;
  }
  const textOf = value => (typeof value === 'string' ? value : isPlainObject(value) ? value.matchPattern : undefined);
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  let changed = false;
  for (const listName of ORDERABLE_RULE_LISTS) {
    const list = provider[listName];
    const original = baseline[listName];
    if (!Array.isArray(list) || !Array.isArray(original)) continue;
    list.forEach((entry, index) => {
      const before = original[index];
      if (before === undefined || textOf(before) !== textOf(entry) || !isPlainObject(entry)) return;
      if (isPlainObject(before) && has(before, 'order')) {
        if (entry.order !== before.order) {
          entry.order = before.order;
          changed = true;
        }
        return;
      }
      if (!has(entry, 'order')) return;
      delete entry.order;
      changed = true;
      const keys = Object.keys(entry);
      if (typeof before === 'string' && keys.length === 1 && keys[0] === 'matchPattern')
        list[index] = entry.matchPattern;
    });
  }
  return changed ? JSON.stringify(provider, null, 2) : null;
}

function restoreOrderNumbers() {
  const jsonEditor = byId('json-editor');
  const restored = jsonEditor ? restoredOrderText(jsonEditor.value) : null;
  if (restored === null) return;
  applyEditorText(restored, {
    undo: jsonEditor.value,
    pending: { index: -1, direction: 'up', announce: i18n('custom_rules_editor_run_order_restored') }
  });
}

function undoMove() {
  if (undoText === null) return;
  applyEditorText(undoText, {
    undo: null,
    pending: { index: -1, direction: 'up', announce: i18n('custom_rules_editor_run_order_undone') }
  });
}

function bindDragging(container) {
  const movableRow = event => event.target.closest?.('.run-order-step.is-movable');
  const dropRow = event => {
    const row = movableRow(event);
    if (!row || dragIndex === null) return null;
    const steps = lastOrder?.withReferral || [];
    return moveGroup(steps[Number(row.dataset.stepIndex)]) === moveGroup(steps[dragIndex]) ? row : null;
  };
  const clearMarks = () => {
    for (const row of container.querySelectorAll('.drop-before, .drop-after'))
      row.classList.remove('drop-before', 'drop-after');
  };
  const endDrag = () => {
    dragIndex = null;
    previewTarget = null;
  };

  container.addEventListener('dragstart', event => {
    const row = movableRow(event);
    if (!row) return;
    dragIndex = Number(row.dataset.stepIndex);
    row.classList.add('is-dragging');
    event.dataTransfer.effectAllowed = 'move';
    try {
      event.dataTransfer.setData('text/plain', row.dataset.stepIndex);
    } catch (_) {}
  });
  container.addEventListener('dragover', event => {
    const row = dropRow(event);
    clearMarks();
    if (!row) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const index = Number(row.dataset.stepIndex);
    if (index !== dragIndex) row.classList.add(index < dragIndex ? 'drop-before' : 'drop-after');
    if (index === previewTarget) return;
    previewTarget = index;
    if (index === dragIndex) clearPreview(container);
    else previewMove(container, dragIndex, index);
  });
  container.addEventListener('drop', event => {
    const row = dropRow(event);
    clearMarks();
    if (!row) return;
    event.preventDefault();
    const from = dragIndex;
    const to = Number(row.dataset.stepIndex);
    endDrag();
    moveStep(from, to, to < from ? 'up' : 'down');
  });
  container.addEventListener('dragend', () => {
    endDrag();
    clearPreview(container);
    clearMarks();
    for (const row of container.querySelectorAll('.is-dragging')) row.classList.remove('is-dragging');
  });
}

function handleRunOrderClick(event) {
  const target = event.target;
  if (target.closest('#json-run-order-sim') && handleSimulationClick(event)) return;
  const moveButton = target.closest('[data-run-order-move]');
  if (moveButton && !moveButton.disabled) {
    const from = Number(moveButton.dataset.stepIndex);
    const direction = moveButton.dataset.runOrderMove;
    moveStep(from, direction === 'up' ? from - 1 : from + 1, direction);
  } else if (target.closest('[data-run-order-action="restore"]')) {
    restoreOrderNumbers();
  } else if (target.closest('[data-run-order-action="undo"]')) {
    undoMove();
  } else if (target.closest('[data-run-order-view]')) {
    referralView = target.closest('[data-run-order-view]').dataset.runOrderView;
    renderProviderRunOrder();
    rerunRunOrderSimulation();
  } else if (target.closest('[data-run-order-action="toggle"]')) {
    panelCollapsed = !panelCollapsed;
    storeFlag(RUN_ORDER_COLLAPSED_STORAGE_KEY, panelCollapsed);
    renderProviderRunOrder();
  }
}
