/*
 * Linkumori — src/pages/custom-rules/rule-defaults-modal.js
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
 * The rule defaults dialog: the defaults every rule of a source gets
 * (the user's own, the custom rules' block, and the user's edits of the
 * built-in and remote files' own), how they apply (mode), and the merge
 * dialog that combines several sets into one.
 */

import { describeRuleDefaults, updateRulesStatus } from './rules-status.js';
import { state } from './state.js';
import { askBackground, byId, getLocalizedNumber, i18n } from './utils.js';

const RULE_DEFAULTS_REQUEST_TYPES = Object.freeze([
  'font',
  'image',
  'imageset',
  'main_frame',
  'media',
  'object',
  'object_subrequest',
  'other',
  'script',
  'stylesheet',
  'sub_frame',
  'websocket',
  'xml_dtd',
  'xmlhttprequest',
  'xslt'
]);

const ruleDefaultsDraft = { mode: 'source', sets: {}, baselines: {}, overrides: {}, active: 'user' };
const ruleDefaultsMerge = { plan: null, choices: {} };

function el(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function labelledOption(value, label) {
  const option = el('option', { value, textContent: label });
  option.dataset.label = label;
  return option;
}

const setOptions = () => [...document.querySelectorAll('#rule-defaults-set option')];

function isFileDefaultsSet(key) {
  return key === 'builtIn' || key.startsWith('remote:');
}

function sameRuleDefaults(a, b) {
  const canonical = block => {
    const normalized = LinkumoriRuleDefaults.normalizeRuleDefaults(block);
    if (Array.isArray(normalized.resourceTypes)) normalized.resourceTypes = [...normalized.resourceTypes].sort();
    return JSON.stringify(normalized);
  };
  return canonical(a) === canonical(b);
}

function isRuleDefaultsSetEdited(key) {
  return isFileDefaultsSet(key) && !sameRuleDefaults(ruleDefaultsDraft.sets[key], ruleDefaultsDraft.baselines[key]);
}

const defaultsModal = () => byId('rule-defaults-modal');
const mergeModal = () => byId('rule-defaults-merge-modal');

export function setupRuleDefaultsModal() {
  const modal = defaultsModal();
  const openBtn = byId('open-rule-defaults-btn');
  const form = byId('rule-defaults-form');
  if (!modal || !form) return;

  if (openBtn) openBtn.addEventListener('click', openRuleDefaultsModal);
  byId('rule-defaults-modal-close')?.addEventListener('click', closeRuleDefaultsModal);
  byId('rule-defaults-cancel')?.addEventListener('click', closeRuleDefaultsModal);
  modal.addEventListener('click', event => {
    if (event.target === modal) closeRuleDefaultsModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (mergeModal()?.classList.contains('show')) closeRuleDefaultsMerge();
    else if (modal.classList.contains('show')) closeRuleDefaultsModal();
  });

  byId('rule-defaults-merge-open')?.addEventListener('click', openRuleDefaultsMerge);
  byId('rule-defaults-copy-btn')?.addEventListener('click', copyRuleDefaultsSet);
  byId('rule-defaults-copy-target')?.addEventListener('change', event => event.stopPropagation());
  byId('rule-defaults-merge-close')?.addEventListener('click', closeRuleDefaultsMerge);
  byId('rule-defaults-merge-cancel')?.addEventListener('click', closeRuleDefaultsMerge);
  byId('rule-defaults-merge-apply')?.addEventListener('click', applyRuleDefaultsMerge);
  const merge = mergeModal();
  merge?.addEventListener('click', event => {
    if (event.target === merge) closeRuleDefaultsMerge();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    saveRuleDefaults();
  });
  form.addEventListener('input', refreshRuleDefaultsPreview);
  form.addEventListener('change', event => {
    if (event.target.name === 'rule-defaults-mode') {
      ruleDefaultsDraft.mode = LinkumoriRuleDefaults.normalizeRuleDefaultsMode(event.target.value);
    }
    if (event.target.name === 'rule-defaults-types-mode') {
      byId('rule-defaults-types')?.classList.toggle('u-hidden', event.target.value !== 'some');
    }
    refreshRuleDefaultsPreview();
  });

  const setSelect = byId('rule-defaults-set');
  setSelect?.addEventListener('change', event => {
    event.stopPropagation();
    switchRuleDefaultsSet(setSelect.value);
  });
  byId('rule-defaults-reset')?.addEventListener('click', () => {
    const key = ruleDefaultsDraft.active;
    if (!isFileDefaultsSet(key)) return;
    ruleDefaultsDraft.sets[key] = JSON.parse(JSON.stringify(ruleDefaultsDraft.baselines[key] || {}));
    setRuleDefaultsErrors([]);
    fillRuleDefaultsForm(ruleDefaultsDraft.sets[key]);
    refreshRuleDefaultsPreview();
  });

  byId('rule-defaults-add-preprocessor')?.addEventListener('click', () => {
    addRuleDefaultsPreprocessorRow({ type: LinkumoriRuleDefaults.PREPROCESSOR_TYPES[0] });
    refreshRuleDefaultsPreview();
  });
}

async function openRuleDefaultsModal() {
  let mode = 'source';
  let userDefaults = {};
  let status = null;
  try {
    const [modeResponse, defaultsResponse, statusResponse] = await Promise.all([
      askBackground('getSetting', 'ruleDefaultsMode'),
      askBackground('getSetting', 'userRuleDefaults'),
      askBackground('getRuleDefaultsStatus')
    ]);
    mode = LinkumoriRuleDefaults.normalizeRuleDefaultsMode(modeResponse);
    const stored = defaultsResponse;
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) userDefaults = stored;
    status = statusResponse || null;
  } catch (error) {
  }

  const normalize = LinkumoriRuleDefaults.normalizeRuleDefaults;
  const overrides = status && status.sourceOverrides ? status.sourceOverrides : {};
  ruleDefaultsDraft.mode = mode;
  ruleDefaultsDraft.overrides = JSON.parse(JSON.stringify(overrides));
  ruleDefaultsDraft.sets = { user: normalize(userDefaults) };
  ruleDefaultsDraft.baselines = {};
  const options = [['user', i18n('custom_rules_editor_defaults_tab_user')]];
  if (status && status.builtIn) {
    ruleDefaultsDraft.baselines.builtIn = normalize(status.builtIn);
    ruleDefaultsDraft.sets.builtIn = normalize(overrides.builtIn !== undefined ? overrides.builtIn : status.builtIn);
    options.push(['builtIn', i18n('custom_rules_editor_defaults_set_built_in')]);
  }
  (status && Array.isArray(status.remote) ? status.remote : []).forEach(source => {
    if (!source || !source.ruleURL) return;
    const key = `remote:${source.ruleURL}`;
    const override = overrides.remote ? overrides.remote[source.ruleURL] : undefined;
    ruleDefaultsDraft.baselines[key] = normalize(source.defaults);
    ruleDefaultsDraft.sets[key] = normalize(override !== undefined ? override : source.defaults);
    options.push([key, i18n('custom_rules_editor_defaults_remote', source.ruleURL)]);
  });
  ruleDefaultsDraft.sets.custom = normalize(state.customRules.defaults);
  options.push(['custom', i18n('custom_rules_editor_defaults_tab_custom')]);

  const setSelect = byId('rule-defaults-set');
  setSelect.replaceChildren(...options.map(([key, label]) => labelledOption(key, label)));
  ruleDefaultsDraft.active = mode !== 'source' ? 'user' : ruleDefaultsDraft.sets.builtIn ? 'builtIn' : 'custom';

  const modeInput = document.querySelector(`input[name="rule-defaults-mode"][value="${mode}"]`);
  if (modeInput) modeInput.checked = true;
  setRuleDefaultsErrors([]);
  switchRuleDefaultsSet(ruleDefaultsDraft.active, false);

  defaultsModal().classList.add('show');
  setTimeout(() => (document.querySelector('input[name="rule-defaults-mode"]:checked') || modeInput)?.focus(), 0);
}

function closeRuleDefaultsModal() {
  if (!defaultsModal()) return;
  defaultsModal().classList.remove('show');
  byId('open-rule-defaults-btn')?.focus();
}

function switchRuleDefaultsSet(key, keepCurrent = true) {
  const setSelect = byId('rule-defaults-set');
  const target = key in ruleDefaultsDraft.sets ? key : 'user';
  if (keepCurrent) {
    if (target === ruleDefaultsDraft.active) return true;
    const { defaults, problems } = readRuleDefaultsForm();
    if (problems.length > 0) {
      setRuleDefaultsErrors(problems);
      if (setSelect) setSelect.value = ruleDefaultsDraft.active;
      return false;
    }
    ruleDefaultsDraft.sets[ruleDefaultsDraft.active] = defaults;
  }
  setRuleDefaultsErrors([]);
  ruleDefaultsDraft.active = target;
  if (setSelect) setSelect.value = target;
  fillRuleDefaultsForm(ruleDefaultsDraft.sets[target]);
  refreshRuleDefaultsPreview();
  return true;
}

function updateRuleDefaultsSetState() {
  const key = ruleDefaultsDraft.active;
  const fileSet = isFileDefaultsSet(key);
  const edited = isRuleDefaultsSetEdited(key);
  let noteKey = '';
  if (key === 'merged') noteKey = 'custom_rules_editor_defaults_merged_unused';
  else if (key === 'user' && ruleDefaultsDraft.mode === 'source')
    noteKey = 'custom_rules_editor_defaults_unused_user';
  else if (key === 'custom' && ruleDefaultsDraft.mode === 'unified')
    noteKey = 'custom_rules_editor_defaults_unused_custom';
  else if (fileSet && ruleDefaultsDraft.mode !== 'source') noteKey = 'custom_rules_editor_defaults_unused_source';
  else if (edited) noteKey = 'custom_rules_editor_defaults_edited_source';
  const note = byId('rule-defaults-unused');
  if (note) {
    note.textContent = noteKey ? i18n(noteKey) : '';
    note.classList.toggle('u-hidden', !noteKey);
  }
  byId('rule-defaults-reset')?.classList.toggle('u-hidden', !edited);
  updateRuleDefaultsCopyRow();
  setOptions().forEach(option => {
    option.textContent = isRuleDefaultsSetEdited(option.value)
      ? `${option.dataset.label} ${i18n('custom_rules_editor_defaults_edited_suffix')}`
      : option.dataset.label;
  });
}

function fillRuleDefaultsForm(defaults) {
  const value = defaults || {};
  byId('rule-defaults-inactive').checked = value.active === false;
  byId('rule-defaults-description').value = value.description || '';
  byId('rule-defaults-history-off').checked = value.cleanHistory === false;
  byId('rule-defaults-exceptions').value = (value.exceptions || []).join('\n');

  const someTypes = Array.isArray(value.resourceTypes);
  const typesModeInput = document.querySelector(
    `input[name="rule-defaults-types-mode"][value="${someTypes ? 'some' : 'all'}"]`
  );
  if (typesModeInput) typesModeInput.checked = true;
  const grid = byId('rule-defaults-types');
  const chosen = new Set(someTypes ? value.resourceTypes : []);
  grid.replaceChildren(
    ...RULE_DEFAULTS_REQUEST_TYPES.map(type =>
      el(
        'label',
        { className: 'form-checkbox' },
        el('input', { type: 'checkbox', value: type, checked: chosen.has(type) }),
        document.createTextNode(type)
      )
    )
  );
  grid.classList.toggle('u-hidden', !someTypes);

  byId('rule-defaults-preprocessors').replaceChildren();
  (value.preprocessors || []).forEach(addRuleDefaultsPreprocessorRow);
}

function addRuleDefaultsPreprocessorRow(preprocessor) {
  const list = byId('rule-defaults-preprocessors');
  if (!list) return;
  const typeSelect = el(
    'select',
    { className: 'form-input rule-defaults-preprocessor-type' },
    ...LinkumoriRuleDefaults.PREPROCESSOR_TYPES.map(type => el('option', { value: type, textContent: type }))
  );
  typeSelect.setAttribute('aria-label', i18n('custom_rules_editor_defaults_preprocessor_type'));
  typeSelect.value = preprocessor.type;
  const inputsField = el('input', {
    type: 'text',
    className: 'form-input rule-defaults-preprocessor-inputs',
    value: Array.isArray(preprocessor.inputs) ? preprocessor.inputs.join(', ') : 'all',
    placeholder: 'all'
  });
  inputsField.setAttribute('aria-label', i18n('custom_rules_editor_defaults_preprocessor_inputs'));
  const removeBtn = el('button', {
    type: 'button',
    className: 'btn btn-danger btn-sm',
    textContent: i18n('custom_rules_editor_defaults_remove')
  });
  const row = el('div', { className: 'rule-defaults-preprocessor-row' }, typeSelect, inputsField, removeBtn);
  removeBtn.addEventListener('click', () => {
    row.remove();
    refreshRuleDefaultsPreview();
  });
  list.appendChild(row);
}

function readRuleDefaultsForm() {
  const defaults = {};
  const problems = [];
  if (byId('rule-defaults-inactive').checked) defaults.active = false;
  const description = byId('rule-defaults-description').value.trim();
  if (description) defaults.description = description;

  if (document.querySelector('input[name="rule-defaults-types-mode"]:checked')?.value === 'some') {
    const types = [...document.querySelectorAll('#rule-defaults-types input:checked')].map(input => input.value);
    if (types.length === 0) problems.push(i18n('custom_rules_editor_defaults_types_none'));
    else defaults.resourceTypes = types;
  }

  const exceptions = document
    .getElementById('rule-defaults-exceptions')
    .value.split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  if (exceptions.length > 0) defaults.exceptions = exceptions;

  const preprocessors = [...document.querySelectorAll('.rule-defaults-preprocessor-row')].map(row => {
    const type = row.querySelector('.rule-defaults-preprocessor-type').value;
    const text = row.querySelector('.rule-defaults-preprocessor-inputs').value.trim();
    if (text === '' || text.toLowerCase() === 'all') return { type };
    const parts = text.split(/[\s,]+/).filter(Boolean);
    if (!parts.every(part => /^[1-9]\d*$/.test(part))) {
      problems.push(i18n('custom_rules_editor_defaults_inputs_invalid', text));
      return { type };
    }
    return { type, inputs: parts.map(Number) };
  });
  if (preprocessors.length > 0) defaults.preprocessors = preprocessors;

  if (byId('rule-defaults-history-off').checked) defaults.cleanHistory = false;

  problems.push(...LinkumoriRuleDefaults.findRuleDefaultsProblems(defaults));
  return { defaults, problems };
}

function refreshRuleDefaultsPreview() {
  const { defaults, problems } = readRuleDefaultsForm();
  const preview = byId('rule-defaults-json');
  if (preview) preview.textContent = JSON.stringify(defaults, null, 2);
  if (problems.length === 0) ruleDefaultsDraft.sets[ruleDefaultsDraft.active] = defaults;
  updateRuleDefaultsSetState();
}

function setRuleDefaultsErrors(problems) {
  const errors = byId('rule-defaults-errors');
  if (errors) errors.textContent = problems.join('\n');
}

async function saveRuleDefaults() {
  const { defaults, problems } = readRuleDefaultsForm();
  if (problems.length > 0) {
    setRuleDefaultsErrors(problems);
    return;
  }
  ruleDefaultsDraft.sets[ruleDefaultsDraft.active] = defaults;
  setRuleDefaultsErrors([]);

  const overrides = JSON.parse(JSON.stringify(ruleDefaultsDraft.overrides || {}));
  Object.keys(ruleDefaultsDraft.sets)
    .filter(isFileDefaultsSet)
    .forEach(key => {
      const edited = isRuleDefaultsSetEdited(key);
      if (key === 'builtIn') {
        if (edited) overrides.builtIn = ruleDefaultsDraft.sets[key];
        else delete overrides.builtIn;
        return;
      }
      const ruleURL = key.slice('remote:'.length);
      overrides.remote = overrides.remote || {};
      if (edited) overrides.remote[ruleURL] = ruleDefaultsDraft.sets[key];
      else delete overrides.remote[ruleURL];
    });
  if (overrides.remote && Object.keys(overrides.remote).length === 0) delete overrides.remote;

  const send = async (operation, ...args) => {
    const value = await askBackground(operation, ...args);
    if (value === false || value?.success === false) throw new Error(value?.error || 'failed');
    return value;
  };

  const saveBtn = byId('rule-defaults-save');
  if (saveBtn) saveBtn.disabled = true;
  try {
    await send('setSetting', 'ruleDefaultsMode', ruleDefaultsDraft.mode);
    await send('setSetting', 'userRuleDefaults', JSON.stringify(ruleDefaultsDraft.sets.user));
    await send('setSetting', 'sourceRuleDefaults', JSON.stringify(overrides));
    const customDraft = ruleDefaultsDraft.sets.custom;
    if (!sameRuleDefaults(customDraft, state.customRules.defaults)) {
      const previousDefaults = state.customRules.defaults;
      if (Object.keys(customDraft).length === 0) delete state.customRules.defaults;
      else state.customRules.defaults = customDraft;
      try {
        await send('setSetting', 'custom_rules', JSON.stringify(state.customRules));
      } catch (error) {
        if (previousDefaults === undefined) delete state.customRules.defaults;
        else state.customRules.defaults = previousDefaults;
        throw error;
      }
    }
    await send('reloadCustomRules');
    await updateRulesStatus();
  } catch (error) {
    setRuleDefaultsErrors([i18n('custom_rules_editor_save_failed')]);
    return;
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
  closeRuleDefaultsModal();
  const status = byId('rule-defaults-status');
  if (status) {
    status.appendChild(
      el('div', { className: 'rules-status-merge', textContent: i18n('custom_rules_editor_defaults_saved') })
    );
  }
}

function ruleDefaultsSetLabel(key) {
  const option = setOptions().find(item => item.value === key);
  return option ? option.dataset.label : key;
}

function describeRuleDefaultsValue(key, value) {
  if (value === undefined) {
    return {
      text: i18n(
        key === 'resourceTypes'
          ? 'custom_rules_editor_defaults_merge_all_types'
          : 'custom_rules_editor_defaults_merge_unset'
      )
    };
  }
  if (key === 'description') return { text: `"${value}"` };
  if (!Array.isArray(value)) return { text: String(value) };
  const items =
    key === 'preprocessors'
      ? value.map(item => `${item.type}(${Array.isArray(item.inputs) ? item.inputs.join(', ') : item.inputs})`)
      : value;
  const full = items.join(key === 'exceptions' ? '\n' : ', ');
  if (items.length <= 3 && key !== 'exceptions') return { text: full };
  const countKey = {
    resourceTypes: 'custom_rules_editor_defaults_count_resource_types',
    exceptions:
      items.length === 1
        ? 'custom_rules_editor_defaults_count_exceptions_one'
        : 'custom_rules_editor_defaults_count_exceptions',
    preprocessors: 'custom_rules_editor_defaults_count_preprocessors'
  }[key];
  return { text: i18n(countKey, getLocalizedNumber(items.length)), title: full };
}

function openRuleDefaultsMerge() {
  if (!mergeModal()) return;
  const { defaults, problems } = readRuleDefaultsForm();
  if (problems.length > 0) {
    setRuleDefaultsErrors(problems);
    return;
  }
  ruleDefaultsDraft.sets[ruleDefaultsDraft.active] = defaults;

  byId('rule-defaults-merge-target').textContent = i18n('custom_rules_editor_defaults_merge_target');
  const sources = byId('rule-defaults-merge-sources');
  sources.replaceChildren(
    ...setOptions()
      .filter(option => option.value !== 'merged')
      .map(option => {
        const checkbox = el('input', { type: 'checkbox', value: option.value, checked: true });
        checkbox.addEventListener('change', () => {
          ruleDefaultsMerge.choices = {};
          refreshRuleDefaultsMerge();
        });
        const summary = describeRuleDefaults(ruleDefaultsDraft.sets[option.value], false).replace(/\n/g, ' · ');
        return el(
          'label',
          { className: 'form-checkbox' },
          checkbox,
          el(
            'span',
            { className: 'rule-defaults-merge-option-text' },
            el('span', { textContent: option.dataset.label }),
            el('span', { className: 'rule-defaults-merge-option-from', textContent: summary })
          )
        );
      })
  );
  ruleDefaultsMerge.choices = {};
  refreshRuleDefaultsMerge();
  mergeModal().classList.add('show');
  setTimeout(() => sources.querySelector('input')?.focus(), 0);
}

function closeRuleDefaultsMerge() {
  if (!mergeModal()) return;
  mergeModal().classList.remove('show');
  byId('rule-defaults-merge-open')?.focus();
}

function refreshRuleDefaultsMerge() {
  const keys = [...document.querySelectorAll('#rule-defaults-merge-sources input:checked')].map(input => input.value);
  const conflictsBox = byId('rule-defaults-merge-conflicts');
  const applyBtn = byId('rule-defaults-merge-apply');
  const note = text => el('p', { className: 'rule-defaults-merge-none', textContent: text });

  if (keys.length < 2) {
    ruleDefaultsMerge.plan = null;
    conflictsBox.replaceChildren(note(i18n('custom_rules_editor_defaults_merge_need_two')));
    if (applyBtn) applyBtn.disabled = true;
    updateRuleDefaultsMergePreview();
    return;
  }
  if (applyBtn) applyBtn.disabled = false;

  const ordered = [
    ...keys.filter(key => key === ruleDefaultsDraft.active),
    ...keys.filter(key => key !== ruleDefaultsDraft.active)
  ];
  const plan = LinkumoriRuleDefaults.planRuleDefaultsMerge(
    ordered.map(key => ({
      name: ruleDefaultsSetLabel(key),
      defaults: ruleDefaultsDraft.sets[key]
    }))
  );
  ruleDefaultsMerge.plan = plan;
  const combinedNotes = (plan.combined || []).map(item =>
    note(
      item.key === 'exceptions'
        ? i18n('custom_rules_editor_defaults_merge_exceptions_added', getLocalizedNumber(item.count))
        : item.key
    )
  );
  if (plan.conflicts.length === 0) {
    conflictsBox.replaceChildren(...combinedNotes, note(i18n('custom_rules_editor_defaults_merge_no_conflicts')));
    updateRuleDefaultsMergePreview();
    return;
  }

  conflictsBox.replaceChildren(
    ...combinedNotes,
    ...plan.conflicts.map(conflict => {
      const box = el('div', { className: 'rule-defaults-merge-conflict' });
      box.setAttribute('role', 'radiogroup');
      const heading = el('span', {
        className: 'rule-defaults-merge-key',
        id: `rule-defaults-merge-key-${conflict.key}`,
        textContent: conflict.key
      });
      box.setAttribute('aria-labelledby', heading.id);
      box.appendChild(heading);
      const chosen = Number.isInteger(ruleDefaultsMerge.choices[conflict.key])
        ? ruleDefaultsMerge.choices[conflict.key]
        : conflict.choice;
      conflict.options.forEach((option, index) => {
        const radio = el('input', {
          type: 'radio',
          name: `rule-defaults-merge-${conflict.key}`,
          value: String(index),
          checked: index === chosen
        });
        radio.addEventListener('change', () => {
          ruleDefaultsMerge.choices[conflict.key] = index;
          updateRuleDefaultsMergePreview();
        });
        const described = describeRuleDefaultsValue(conflict.key, option.value);
        const value = el('span', { textContent: described.text });
        if (described.title) value.title = described.title;
        const fromParts = [];
        if (option.combined) fromParts.push(i18n('custom_rules_editor_defaults_merge_combined'));
        if (option.sources.length > 0) {
          fromParts.push(i18n('custom_rules_editor_defaults_merge_from', option.sources.join(', ')));
        }
        const from = el('span', { className: 'rule-defaults-merge-option-from', textContent: fromParts.join(' · ') });
        box.appendChild(
          el(
            'label',
            { className: 'rule-defaults-merge-option' },
            radio,
            el('span', { className: 'rule-defaults-merge-option-text' }, value, from)
          )
        );
      });
      return box;
    })
  );
  updateRuleDefaultsMergePreview();
}

function updateRuleDefaultsMergePreview() {
  const preview = byId('rule-defaults-merge-json');
  if (!preview) return;
  preview.textContent = ruleDefaultsMerge.plan
    ? JSON.stringify(
        LinkumoriRuleDefaults.resolveRuleDefaultsMerge(ruleDefaultsMerge.plan, ruleDefaultsMerge.choices),
        null,
        2
      )
    : '';
}

function applyRuleDefaultsMerge() {
  if (!ruleDefaultsMerge.plan) return;
  const merged = LinkumoriRuleDefaults.resolveRuleDefaultsMerge(ruleDefaultsMerge.plan, ruleDefaultsMerge.choices);
  const setSelect = byId('rule-defaults-set');
  if (setSelect && ![...setSelect.options].some(option => option.value === 'merged')) {
    setSelect.appendChild(labelledOption('merged', i18n('custom_rules_editor_defaults_set_merged')));
  }
  ruleDefaultsDraft.sets.merged = merged;
  closeRuleDefaultsMerge();
  switchRuleDefaultsSet('merged');
  fillRuleDefaultsForm(merged);
  refreshRuleDefaultsPreview();
}

function updateRuleDefaultsCopyRow() {
  const row = byId('rule-defaults-copy-row');
  const target = byId('rule-defaults-copy-target');
  if (!row || !target) return;
  const targets = setOptions().filter(option => option.value !== ruleDefaultsDraft.active);
  row.classList.toggle('u-hidden', targets.length === 0);
  const previous = target.value;
  target.replaceChildren(
    ...targets.map(option => el('option', { value: option.value, textContent: option.dataset.label }))
  );
  if ([...target.options].some(option => option.value === previous)) target.value = previous;
}

function copyRuleDefaultsSet() {
  const source = ruleDefaultsDraft.active;
  const target = byId('rule-defaults-copy-target')?.value;
  if (!target || !(target in ruleDefaultsDraft.sets) || target === source) return;
  const { defaults, problems } = readRuleDefaultsForm();
  if (problems.length > 0) {
    setRuleDefaultsErrors(problems);
    return;
  }
  ruleDefaultsDraft.sets[source] = defaults;
  ruleDefaultsDraft.sets[target] = JSON.parse(JSON.stringify(defaults));
  switchRuleDefaultsSet(target, false);
}
