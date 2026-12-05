/*
 * Linkumori — src/pages/custom-rules/rule-defaults-modal.js
 * Copyright (c) 2025 Subham Mahesh
 * SPDX-License-Identifier: MPL-2.0 OR LicenseRef-21st-Century-Liberation-License-1.0
 *
 * Licensed under The 21st Century Liberation License, Version 1.0 (the
 * "License"), with Contributor Variations "MPL-2.0 Grant". You may copy
 * and distribute this work, with or without changes, only in compliance
 * with the License. You may obtain a copy of the License in the license
 * file accompanying this work.
 * Unless required by applicable law or agreed to in writing, this work
 * is distributed under the License on an "AS IS" BASIS, WITHOUT
 * WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See
 * the License for the specific language governing permissions and
 * limitations under the License.
 *
 * The "MPL-2.0 Grant" Contributor Variation is set out in
 * CONTRIBUTOR_VARIATIONS.txt at the root of this distribution.
 * If You use this work under the License alone, without this
 * Contributor Variation and its MPL-2.0 grant, remove these two reference
 * lines and this instruction. Also remove 'with Contributor Variations
 * "MPL-2.0 Grant"' above and change any SPDX line to match.
 *
 * The rule defaults dialog: the defaults every rule of a source gets
 * (the user's own, the custom rules' block, and the user's edits of the
 * built-in and remote files' own), how they apply (mode), and the merge
 * dialog that combines several sets into one.
 */

import { describeRuleDefaults, updateRulesStatus } from './rules-status.js';
import { state } from './state.js';
import { askBackground, byId, getLocalizedNumber, i18n } from './utils.js';

// Firefox webRequest.ResourceType values offered as checkboxes in the
// custom rules editor's defaults modal.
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

// Every editable set while the modal is open, by key: 'user' (the user's
// own defaults), 'custom' (the custom rules' block), 'builtIn' and
// 'remote:<ruleURL>' (the user's version of a file's own). `baselines`
// holds those files' own defaults, `overrides` the stored edits of every
// source (loaded or not) and `active` the set on screen.
const ruleDefaultsDraft = { mode: 'source', sets: {}, baselines: {}, overrides: {}, active: 'user' };
// The merge modal: the plan for the chosen sources and the option picked
// for each conflict.
const ruleDefaultsMerge = { plan: null, choices: {} };

// An element with properties (className, textContent, …) and children.
function el(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

// An <option> whose label is kept in data-label (the text may get a suffix).
function labelledOption(value, label) {
  const option = el('option', { value, textContent: label });
  option.dataset.label = label;
  return option;
}

const setOptions = () => [...document.querySelectorAll('#rule-defaults-set option')];

function isFileDefaultsSet(key) {
  return key === 'builtIn' || key.startsWith('remote:');
}

// Whether two blocks mean the same; the order of request types does not
// matter (the form lists them in checkbox order).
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
    // The merge modal opens over this one and closes first.
    if (mergeModal()?.classList.contains('show')) closeRuleDefaultsMerge();
    else if (modal.classList.contains('show')) closeRuleDefaultsModal();
  });

  byId('rule-defaults-merge-open')?.addEventListener('click', openRuleDefaultsMerge);
  byId('rule-defaults-copy-btn')?.addEventListener('click', copyMergedRuleDefaults);
  // Picking a copy target is not a change to the defaults on screen.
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
  // Not part of the form's own change handling: it swaps the form.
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
    // Open with the built-in values.
  }

  const normalize = LinkumoriRuleDefaults.normalizeRuleDefaults;
  const overrides = status && status.sourceOverrides ? status.sourceOverrides : {};
  ruleDefaultsDraft.mode = mode;
  ruleDefaultsDraft.overrides = JSON.parse(JSON.stringify(overrides));
  ruleDefaultsDraft.sets = { user: normalize(userDefaults) };
  ruleDefaultsDraft.baselines = {};
  const options = [['user', i18n('linkumori_customRulesEditor_defaultsTabUser')]];
  // Built-in and remote files can only be edited once loaded, so their
  // own defaults are known.
  if (status && status.builtIn) {
    ruleDefaultsDraft.baselines.builtIn = normalize(status.builtIn);
    ruleDefaultsDraft.sets.builtIn = normalize(overrides.builtIn !== undefined ? overrides.builtIn : status.builtIn);
    options.push(['builtIn', i18n('linkumori_customRulesEditor_defaultsSetBuiltIn')]);
  }
  (status && Array.isArray(status.remote) ? status.remote : []).forEach(source => {
    if (!source || !source.ruleURL) return;
    const key = `remote:${source.ruleURL}`;
    const override = overrides.remote ? overrides.remote[source.ruleURL] : undefined;
    ruleDefaultsDraft.baselines[key] = normalize(source.defaults);
    ruleDefaultsDraft.sets[key] = normalize(override !== undefined ? override : source.defaults);
    options.push([key, i18n('linkumori_customRulesEditor_defaultsRemote', source.ruleURL)]);
  });
  ruleDefaultsDraft.sets.custom = normalize(state.customRules.defaults);
  options.push(['custom', i18n('linkumori_customRulesEditor_defaultsTabCustom')]);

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

// Shows one set in the form, keeping what was typed into the other.
// Stays put (and returns false) while the set on screen has problems, so
// nothing typed is dropped on the way.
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

// Notes whether the set on screen is used under the chosen mode, or that
// it is the user's edit of a file's own defaults; shows the reset button
// for such an edit; and marks edited files in the set list.
function updateRuleDefaultsSetState() {
  const key = ruleDefaultsDraft.active;
  const fileSet = isFileDefaultsSet(key);
  const edited = isRuleDefaultsSetEdited(key);
  let noteKey = '';
  if (key === 'merged') noteKey = 'linkumori_customRulesEditor_defaultsMergedUnused';
  else if (key === 'user' && ruleDefaultsDraft.mode === 'source')
    noteKey = 'linkumori_customRulesEditor_defaultsUnusedUser';
  else if (key === 'custom' && ruleDefaultsDraft.mode === 'unified')
    noteKey = 'linkumori_customRulesEditor_defaultsUnusedCustom';
  else if (fileSet && ruleDefaultsDraft.mode !== 'source') noteKey = 'linkumori_customRulesEditor_defaultsUnusedSource';
  else if (edited) noteKey = 'linkumori_customRulesEditor_defaultsEditedSource';
  const note = byId('rule-defaults-unused');
  if (note) {
    note.textContent = noteKey ? i18n(noteKey) : '';
    note.classList.toggle('u-hidden', !noteKey);
  }
  byId('rule-defaults-reset')?.classList.toggle('u-hidden', !edited);
  updateRuleDefaultsCopyRow();
  setOptions().forEach(option => {
    option.textContent = isRuleDefaultsSetEdited(option.value)
      ? `${option.dataset.label} ${i18n('linkumori_customRulesEditor_defaultsEditedSuffix')}`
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
  typeSelect.setAttribute('aria-label', i18n('linkumori_customRulesEditor_defaultsPreprocessorType'));
  typeSelect.value = preprocessor.type;
  const inputsField = el('input', {
    type: 'text',
    className: 'form-input rule-defaults-preprocessor-inputs',
    value: Array.isArray(preprocessor.inputs) ? preprocessor.inputs.join(', ') : 'all',
    placeholder: 'all'
  });
  inputsField.setAttribute('aria-label', i18n('linkumori_customRulesEditor_defaultsPreprocessorInputs'));
  const removeBtn = el('button', {
    type: 'button',
    className: 'btn btn-danger btn-sm',
    textContent: i18n('linkumori_customRulesEditor_defaultsRemove')
  });
  const row = el('div', { className: 'rule-defaults-preprocessor-row' }, typeSelect, inputsField, removeBtn);
  removeBtn.addEventListener('click', () => {
    row.remove();
    refreshRuleDefaultsPreview();
  });
  list.appendChild(row);
}

// The form as a "defaults" block, with what is wrong with it.
function readRuleDefaultsForm() {
  const defaults = {};
  const problems = [];
  if (byId('rule-defaults-inactive').checked) defaults.active = false;
  const description = byId('rule-defaults-description').value.trim();
  if (description) defaults.description = description;

  if (document.querySelector('input[name="rule-defaults-types-mode"]:checked')?.value === 'some') {
    const types = [...document.querySelectorAll('#rule-defaults-types input:checked')].map(input => input.value);
    if (types.length === 0) problems.push(i18n('linkumori_customRulesEditor_defaultsTypesNone'));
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
      problems.push(i18n('linkumori_customRulesEditor_defaultsInputsInvalid', text));
      return { type };
    }
    return { type, inputs: parts.map(Number) };
  });
  if (preprocessors.length > 0) defaults.preprocessors = preprocessors;

  if (byId('rule-defaults-history-off').checked) defaults.cleanHistory = false;

  problems.push(...LinkumoriRuleDefaults.findRuleDefaultsProblems(defaults));
  return { defaults, problems };
}

// Updates the JSON preview and, since the form holds the set on screen,
// its draft (only while valid, so the last good value stays).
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

  // The user's edits of the files' own defaults. A file that is not loaded
  // right now keeps its stored edit.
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

  // A failed save can also come back as `false` or { success: false }.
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
      // Only the saved custom rules get the new block. A provider being
      // edited keeps its unsaved changes (saveCustomRules would mark
      // them saved).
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
    // Every source is loaded again with the new defaults.
    await send('reloadCustomRules');
    await updateRulesStatus();
  } catch (error) {
    setRuleDefaultsErrors([i18n('linkumori_status_saveFailed')]);
    return;
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
  closeRuleDefaultsModal();
  // The status panel was redrawn by the reload; say it was saved there.
  const status = byId('rule-defaults-status');
  if (status) {
    status.appendChild(
      el('div', { className: 'rules-status-merge', textContent: i18n('linkumori_customRulesEditor_defaultsSaved') })
    );
  }
}

function ruleDefaultsSetLabel(key) {
  const option = setOptions().find(item => item.value === key);
  return option ? option.dataset.label : key;
}

// One value of a defaults key, for the merge modal: short, with the full
// value returned as `title` when shortened.
function describeRuleDefaultsValue(key, value) {
  if (value === undefined) {
    return {
      text: i18n(
        key === 'resourceTypes'
          ? 'linkumori_customRulesEditor_defaultsMergeAllTypes'
          : 'linkumori_customRulesEditor_defaultsMergeUnset'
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
    resourceTypes: 'linkumori_customRulesEditor_defaultsCountResourceTypes',
    exceptions:
      items.length === 1
        ? 'linkumori_customRulesEditor_defaultsCountExceptionsOne'
        : 'linkumori_customRulesEditor_defaultsCountExceptions',
    preprocessors: 'linkumori_customRulesEditor_defaultsCountPreprocessors'
  }[key];
  return { text: i18n(countKey, getLocalizedNumber(items.length)), title: full };
}

// Opens the merge modal for the set on screen, which gets the result.
function openRuleDefaultsMerge() {
  if (!mergeModal()) return;
  const { defaults, problems } = readRuleDefaultsForm();
  if (problems.length > 0) {
    setRuleDefaultsErrors(problems);
    return;
  }
  ruleDefaultsDraft.sets[ruleDefaultsDraft.active] = defaults;

  byId('rule-defaults-merge-target').textContent = i18n('linkumori_customRulesEditor_defaultsMergeTarget');
  const sources = byId('rule-defaults-merge-sources');
  // "Merged defaults" is a result, not a source.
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

// Plans the merge of the ticked sources and lists its conflicts.
function refreshRuleDefaultsMerge() {
  const keys = [...document.querySelectorAll('#rule-defaults-merge-sources input:checked')].map(input => input.value);
  const conflictsBox = byId('rule-defaults-merge-conflicts');
  const applyBtn = byId('rule-defaults-merge-apply');
  const note = text => el('p', { className: 'rule-defaults-merge-none', textContent: text });

  if (keys.length < 2) {
    ruleDefaultsMerge.plan = null;
    conflictsBox.replaceChildren(note(i18n('linkumori_customRulesEditor_defaultsMergeNeedTwo')));
    if (applyBtn) applyBtn.disabled = true;
    updateRuleDefaultsMergePreview();
    return;
  }
  if (applyBtn) applyBtn.disabled = false;

  // The set being edited goes first, so its own exceptions stay first.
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
  // Lists added together without asking, such as exceptions.
  const combinedNotes = (plan.combined || []).map(item =>
    note(
      item.key === 'exceptions'
        ? i18n('linkumori_customRulesEditor_defaultsMergeExceptionsAdded', getLocalizedNumber(item.count))
        : item.key
    )
  );
  if (plan.conflicts.length === 0) {
    conflictsBox.replaceChildren(...combinedNotes, note(i18n('linkumori_customRulesEditor_defaultsMergeNoConflicts')));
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
        if (option.combined) fromParts.push(i18n('linkumori_customRulesEditor_defaultsMergeCombined'));
        if (option.sources.length > 0) {
          fromParts.push(i18n('linkumori_customRulesEditor_defaultsMergeFrom', option.sources.join(', ')));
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

// Puts the merged block in the list as "Merged defaults" and shows it.
// It is used once copied into one of the other sets and saved.
function applyRuleDefaultsMerge() {
  if (!ruleDefaultsMerge.plan) return;
  const merged = LinkumoriRuleDefaults.resolveRuleDefaultsMerge(ruleDefaultsMerge.plan, ruleDefaultsMerge.choices);
  const setSelect = byId('rule-defaults-set');
  if (setSelect && ![...setSelect.options].some(option => option.value === 'merged')) {
    setSelect.appendChild(labelledOption('merged', i18n('linkumori_customRulesEditor_defaultsSetMerged')));
  }
  ruleDefaultsDraft.sets.merged = merged;
  closeRuleDefaultsMerge();
  // The set on screen was valid when the merge opened, so this switches.
  switchRuleDefaultsSet('merged');
  fillRuleDefaultsForm(merged);
  refreshRuleDefaultsPreview();
}

// While "Merged defaults" is on screen: the sets it can be copied into.
function updateRuleDefaultsCopyRow() {
  const row = byId('rule-defaults-copy-row');
  const target = byId('rule-defaults-copy-target');
  if (!row || !target) return;
  const showing = ruleDefaultsDraft.active === 'merged';
  row.classList.toggle('u-hidden', !showing);
  if (!showing) return;
  const previous = target.value;
  target.replaceChildren(
    ...setOptions()
      .filter(option => option.value !== 'merged')
      .map(option => el('option', { value: option.value, textContent: option.dataset.label }))
  );
  if ([...target.options].some(option => option.value === previous)) target.value = previous;
}

// Copies "Merged defaults" (as edited in the form) into the chosen set and
// shows that set; Save stores it.
function copyMergedRuleDefaults() {
  const target = byId('rule-defaults-copy-target')?.value;
  if (!target || !(target in ruleDefaultsDraft.sets) || target === 'merged') return;
  const { defaults, problems } = readRuleDefaultsForm();
  if (problems.length > 0) {
    setRuleDefaultsErrors(problems);
    return;
  }
  ruleDefaultsDraft.sets.merged = defaults;
  ruleDefaultsDraft.sets[target] = JSON.parse(JSON.stringify(defaults));
  switchRuleDefaultsSet(target, false);
}
