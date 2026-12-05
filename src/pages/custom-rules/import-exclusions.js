/*
 * Linkumori — src/pages/custom-rules/import-exclusions.js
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
 * Providers excluded from a rule source (the bundled rules, or the
 * provider rule ids): an excluded provider is left out when the rules load
 * and is not offered for import. A provider is named by its signature, its
 * URL pattern or its sorted domain patterns.
 */

import { loadProvidersForSource, updateSelectionCount, updateSourceCounts } from './provider-import.js';
import { updateProviderCount } from './provider-list.js';
import { toDomainPatternArray } from './rule-syntax.js';
import { updateRulesStatus } from './rules-status.js';
import { state } from './state.js';
import { saveCustomRules } from './store.js';
import {
  IMPORT_EXCLUSIONS_KEY,
  askBackground,
  byId,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  isPlainObject,
  modalAlert,
  modalConfirm,
  setHTMLContent
} from './utils.js';

// "url:<pattern>" or "domain:<a>||<b>", or '' for a provider with neither.
function getProviderSignature(provider) {
  if (!provider || typeof provider !== 'object') return '';
  const regexPattern = typeof provider.regexPattern === 'string' ? provider.regexPattern.trim() : '';
  if (regexPattern) return `url:${regexPattern}`;
  const domains = [...new Set(toDomainPatternArray(provider.domainPatterns))].sort((a, b) => a.localeCompare(b));
  return domains.length > 0 ? `domain:${domains.join('||')}` : '';
}

// What a signature shows: the pattern without its kind.
export function getSignatureLabel(signature) {
  if (typeof signature !== 'string') return '';
  const prefix = ['url:', 'regexPattern:', 'domain:', 'domainPattern:'].find(p => signature.startsWith(p));
  return prefix ? signature.slice(prefix.length) : signature;
}

export function getRuleSourceLabel(source) {
  if (source === 'bundled') return i18n('linkumori_providerImport_activeProviderRules');
  if (source === 'clearurls-rule-ids') return i18n('linkumori_providerImport_providerRuleIds');
  return source;
}

export async function loadImportExclusions() {
  const exclusions = {};
  try {
    const stored = (await browser.storage.local.get([IMPORT_EXCLUSIONS_KEY]))?.[IMPORT_EXCLUSIONS_KEY];
    if (isPlainObject(stored)) {
      for (const [source, signatures] of Object.entries(stored)) {
        if (!Array.isArray(signatures)) continue;
        const cleaned = signatures
          .filter(sig => typeof sig === 'string' && sig.trim().length > 0)
          .map(sig => sig.trim());
        if (cleaned.length > 0) exclusions[source] = [...new Set(cleaned)];
      }
    }
  } catch (_) {}
  state.importExclusionsBySource = exclusions;
}

export async function saveImportExclusions() {
  await browser.storage.local.set({ [IMPORT_EXCLUSIONS_KEY]: state.importExclusionsBySource });
}

const excludedSignatures = source => new Set(state.importExclusionsBySource[source] || []);

function storeExcludedSignatures(source, signatures) {
  if (signatures.size === 0) delete state.importExclusionsBySource[source];
  else state.importExclusionsBySource[source] = Array.from(signatures);
}

export function isProviderExcluded(source, provider) {
  const signature = getProviderSignature(provider);
  return !!signature && excludedSignatures(source).has(signature);
}

export async function removeExcludedSignature(source, signature) {
  const signatures = excludedSignatures(source);
  if (!signatures.delete(signature)) return;
  storeExcludedSignatures(source, signatures);
  await saveImportExclusions();
}

export async function clearExcludedSignatures(source) {
  if (!state.importExclusionsBySource[source]) return;
  delete state.importExclusionsBySource[source];
  await saveImportExclusions();
}

export async function reloadRulesAfterExclusionChange() {
  try {
    await askBackground('reloadCustomRules');
  } catch (_) {}
  await updateRulesStatus();
}

// The excluded providers of the source shown in the import dialog.
export function renderImportDisabledList() {
  const list = byId('provider-import-disabled-list');
  const empty = byId('provider-import-disabled-empty');
  const clearButton = byId('provider-import-disabled-clear-btn');
  if (!list || !empty || !clearButton) return;

  const signatures = Array.from(excludedSignatures(state.currentRuleSource)).sort((a, b) => a.localeCompare(b));
  list.replaceChildren();
  empty.style.display = signatures.length > 0 ? 'none' : '';
  clearButton.disabled = signatures.length === 0;
  for (const signature of signatures) {
    const item = document.createElement('li');
    item.className = 'provider-disabled-item';
    item.dataset.signature = signature;
    setHTMLContent(
      item,
      `
            <span class="provider-disabled-signature" title="${escapeHtml(signature)}">${escapeHtml(getSignatureLabel(signature))}</span>
            <button type="button" class="btn btn-sm btn-secondary provider-disabled-restore-btn">${i18n('linkumori_providerImport_disabledRestore')}</button>
        `
    );
    item.querySelector('.provider-disabled-restore-btn')?.addEventListener('click', async () => {
      await removeExcludedSignature(state.currentRuleSource, signature);
      await reloadRulesAfterExclusionChange();
      renderImportDisabledList();
      loadProvidersForSource(state.currentRuleSource);
      updateSourceCounts();
    });
    list.appendChild(item);
  }
}

// Excludes one provider of a source, and removes the custom providers with
// the same signature (saving the custom rules when it does).
// Returns { excluded, removedFromCustom }.
async function excludeProvider(source, providerName) {
  const provider = state.availableRuleSources[source]?.providers?.[providerName];
  const signature = provider ? getProviderSignature(provider) : '';
  const signatures = excludedSignatures(source);
  if (!signature || signatures.has(signature)) return { excluded: false, removedFromCustom: 0 };

  signatures.add(signature);
  storeExcludedSignatures(source, signatures);
  await saveImportExclusions();
  state.selectedProviders.delete(providerName);

  let removedFromCustom = 0;
  for (const name of Object.keys(state.customRules.providers || {})) {
    if (getProviderSignature(state.customRules.providers[name]) !== signature) continue;
    delete state.customRules.providers[name];
    removedFromCustom++;
    state.selectedProviders.delete(name);
    if (state.currentProvider === name) {
      state.currentProvider = null;
      state.isEditing = false;
      state.hasUnsavedChanges = false;
    }
  }
  if (removedFromCustom > 0) await saveCustomRules();
  return { excluded: true, removedFromCustom };
}

// "Disable selected" in the import dialog.
export async function disableSelectedProviders() {
  const names = Array.from(state.selectedProviders);
  if (names.length === 0) return;
  if (
    !(await modalConfirm(i18n('linkumori_providerImport_disableSelectedConfirm', getLocalizedNumber(names.length))))
  ) {
    return;
  }

  let excluded = 0;
  let removed = 0;
  for (const name of names) {
    const result = await excludeProvider(state.currentRuleSource, name);
    if (result.excluded) {
      excluded++;
      removed += result.removedFromCustom;
    }
  }

  state.selectedProviders.clear();
  updateProviderCount();
  updateSelectionCount();
  renderImportDisabledList();
  loadProvidersForSource(state.currentRuleSource);
  updateSourceCounts();
  if (excluded > 0) {
    if (removed > 0) await saveCustomRules();
    else await reloadRulesAfterExclusionChange();
  }
  await modalAlert(
    i18n('linkumori_providerImport_disableSelectedResult', getLocalizedNumber(excluded), getLocalizedNumber(removed))
  );
}
