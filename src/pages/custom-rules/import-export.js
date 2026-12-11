/*
 * Linkumori — src/pages/custom-rules/import-export.js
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
 * Exporting the custom rules to a file, and importing a file: this
 * editor's export, or a plain Linkumori rules file ({ providers }). An
 * export also carries the pinned ids of switched-off rules from the
 * built-in and remote lists, so importing reproduces the same switches.
 */

import { reloadRulesAfterExclusionChange } from './import-exclusions.js';
import { lintProvider } from './lint.js';
import { showEmptyState } from './provider-actions.js';
import { saveDisabledProviderRuleIds, saveProviderRuleIdPins } from './rule-ids.js';
import { expandProviderRuleSets } from './rule-sets.js';
import {
  assertProviderArrayFields,
  assertRuleEntrySyntax,
  normalizeHostHintsValue,
  toDomainPatternArray
} from './rule-syntax.js';
import { updateRuleDefaultsStatus, updateRulesStatus } from './rules-status.js';
import { state } from './state.js';
import { saveCustomRules, updateUI } from './store.js';
import { i18n, isPlainObject, modalAlert, modalConfirm } from './utils.js';

const EXPORT_FILE_NAME = 'linkumori_custom_rules.json';

function exportableRuleIdPins() {
  const disabled = new Set(state.disabledProviderRuleIds);
  return state.providerRuleIdPins
    .map(pin => ({ ...pin, disableKeys: pin.disableKeys.filter(key => disabled.has(key)) }))
    .filter(pin => pin.disableKeys.length > 0);
}

function exportData() {
  const { defaults, ruleSets, providers } = state.customRules;
  return {
    format: 'linkumori-custom-rules-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    linkumoriCustomRules: {
      ...(defaults ? { defaults } : {}),
      ...(isPlainObject(ruleSets) && Object.keys(ruleSets).length > 0 ? { ruleSets } : {}),
      providers: providers || {}
    },
    rulePins: exportableRuleIdPins()
  };
}

export async function exportCustomRules() {
  try {
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' }));
    browser.downloads.download({ url, filename: EXPORT_FILE_NAME, saveAs: true }).catch(() => {
      const link = document.createElement('a');
      link.href = url;
      link.download = EXPORT_FILE_NAME;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    });
  } catch (_) {
    await modalAlert(i18n('custom_rules_editor_export_failed'));
  }
}

async function importRuleIdPins(pins) {
  if (pins.length === 0) return;
  pins.forEach(pin => {
    state.providerRuleIdPins = LinkumoriRulePins.upsertPin(state.providerRuleIdPins, pin);
  });
  state.disabledProviderRuleIds = [
    ...new Set([...state.disabledProviderRuleIds, ...pins.flatMap(pin => pin.disableKeys)])
  ];
  await saveProviderRuleIdPins();
  await saveDisabledProviderRuleIds();
  await reloadRulesAfterExclusionChange();
}

function rulesContainer(imported) {
  if (isPlainObject(imported.linkumoriCustomRules)) return imported.linkumoriCustomRules;
  return imported;
}

function readImportedRules(imported) {
  const container = rulesContainer(imported);
  return {
    providers: isPlainObject(container.providers) ? container.providers : null,
    defaults: container.defaults,
    ruleSets: { present: Object.prototype.hasOwnProperty.call(container, 'ruleSets'), ruleSets: container.ruleSets }
  };
}

function validateImportedProviders(providers, ruleSetsSource) {
  if (!providers || Object.keys(providers).length === 0)
    throw new Error(i18n('custom_rules_editor_no_providers_in_file'));
  for (const [name, provider] of Object.entries(providers)) {
    const expansion = expandProviderRuleSets(provider, name, ruleSetsSource);
    if (expansion.problems.length > 0) throw new Error(expansion.problems[0]);
    assertProviderArrayFields(expansion.provider, name);
    assertRuleEntrySyntax(expansion.provider, name);
    provider.hostHints = normalizeHostHintsValue(provider.hostHints);
    if (!provider.hostHints) delete provider.hostHints;
    const domains = toDomainPatternArray(provider.domainPatterns);
    if (!provider.regexPattern && domains.length === 0) {
      throw new Error(i18n('custom_rules_editor_provider_missing_regex_pattern_or_domain_patterns', name));
    }
    if (provider.regexPattern && domains.length > 0) {
      throw new Error(i18n('custom_rules_editor_provider_has_both_pattern_types', name));
    }
    if (provider.regexPattern) new RegExp(provider.regexPattern);
    if (domains.length > 0) provider.domainPatterns = domains;
    const lintError = lintProvider(provider, name, ruleSetsSource).find(problem => problem.severity === 'error');
    if (lintError) throw new Error(lintError.message);
  }
}

function checkImportedFile(imported) {
  if (!isPlainObject(imported)) throw new Error(i18n('custom_rules_editor_invalid_file_structure'));
  const clnProblem = LinkumoriRuleIds.findClnVersionProblem(imported);
  if (clnProblem) throw new Error(clnProblem);
  const exported = isPlainObject(imported.linkumoriCustomRules);
  const formProblems = LinkumoriCLN.findWrittenFormProblems(exported ? imported.linkumoriCustomRules : imported, {
    file: !exported
  });
  if (formProblems.length > 0) throw new Error(formProblems[0]);

  const { providers, defaults, ruleSets } = readImportedRules(imported);
  const hasProviders = !!providers && Object.keys(providers).length > 0;
  const pins = LinkumoriRulePins.normalizePins(imported.rulePins).filter(pin => pin.disableKeys.length > 0);
  if (!hasProviders && pins.length === 0) throw new Error(i18n('custom_rules_editor_invalid_file_structure'));
  if (hasProviders) {
    if (ruleSets.present) {
      const setProblems = LinkumoriRuleSets.findRuleSetProblems({ ruleSets: ruleSets.ruleSets, providers }).errors;
      if (setProblems.length > 0) throw new Error(setProblems[0]);
    }
    validateImportedProviders(providers, ruleSets);
    const defaultsProblems = LinkumoriRuleDefaults.findRuleDefaultsProblems(defaults);
    if (defaultsProblems.length > 0) throw new Error(defaultsProblems[0]);
  }
  return { hasProviders, providers, defaults, ruleSets, pins };
}

async function applyImport({ hasProviders, providers, defaults, ruleSets, pins }) {
  if (!(await modalConfirm(i18n('custom_rules_editor_import_confirm')))) return;
  if (hasProviders) {
    state.customRules = { providers };
    if (defaults !== undefined && Object.keys(defaults).length > 0) state.customRules.defaults = defaults;
    if (ruleSets.present && isPlainObject(ruleSets.ruleSets) && Object.keys(ruleSets.ruleSets).length > 0) {
      state.customRules.ruleSets = ruleSets.ruleSets;
    }
    await updateRuleDefaultsStatus();
    await saveCustomRules();
  }
  await importRuleIdPins(pins);
  await updateRulesStatus();
  updateUI();
  showEmptyState();
}

export function handleFileImport(event) {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const imported = JSON.parse(String(reader.result || '').replace(/^﻿/, ''));
      await applyImport(checkImportedFile(imported));
    } catch (error) {
      await modalAlert(i18n('custom_rules_editor_import_failed', error.message));
    } finally {
      input.value = '';
    }
  };
  reader.readAsText(file);
}
