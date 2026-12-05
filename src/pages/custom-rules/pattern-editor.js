/*
 * Linkumori — src/pages/custom-rules/pattern-editor.js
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
 * The pattern fields above the JSON editor (regex pattern and host hints,
 * or domain patterns), kept in step with the JSON both ways.
 */

import { showJsonError, validateAndUpdateJSON } from './json-fields.js';
import { updateJsonTextMateHighlighting } from './json-highlight.js';
import { formatHostHintsValue, normalizeHostHintsValue, toDomainPatternArray } from './rule-syntax.js';
import { scheduleProviderRunOrder } from './run-order.js';
import { byId, i18n, updateEditorStatus } from './utils.js';

const usesRegexPattern = () => !!byId('edit-pattern-type-url')?.checked;

export function setupPatternEditorEvents() {
  const onTypeChange = () => {
    updatePatternEditorDisplay();
    applyPatternEditorToJson();
  };
  byId('edit-pattern-type-url')?.addEventListener('change', onTypeChange);
  byId('edit-pattern-type-domain')?.addEventListener('change', onTypeChange);
  for (const id of ['edit-regex-pattern', 'edit-host-hints', 'edit-domain-patterns']) {
    byId(id)?.addEventListener('input', applyPatternEditorToJson);
  }
}

function updatePatternEditorDisplay() {
  const useUrl = usesRegexPattern();
  const show = (id, visible) => {
    const group = byId(id);
    if (group) group.style.display = visible ? 'block' : 'none';
  };
  show('edit-regex-pattern-group', useUrl);
  show('edit-host-hints-group', useUrl);
  show('edit-domain-patterns-group', !useUrl);
}

// Sets `key` on the provider, or removes it when the value is empty.
function setOrDelete(provider, key, value) {
  if (value) provider[key] = value;
  else delete provider[key];
}

// Writes the pattern fields into the JSON.
function applyPatternEditorToJson() {
  const jsonEditor = byId('json-editor');
  if (!jsonEditor) return;
  let provider;
  try {
    provider = JSON.parse(jsonEditor.value);
  } catch (error) {
    showJsonError(error);
    updateEditorStatus('invalid', i18n('linkumori_status_invalidJson'));
    return;
  }
  if (usesRegexPattern()) {
    delete provider.domainPatterns;
    setOrDelete(provider, 'regexPattern', (byId('edit-regex-pattern')?.value || '').trim());
    setOrDelete(provider, 'hostHints', normalizeHostHintsValue(byId('edit-host-hints')?.value || ''));
  } else {
    delete provider.regexPattern;
    delete provider.hostHints;
    const domains = (byId('edit-domain-patterns')?.value || '')
      .split('\n')
      .map(pattern => pattern.trim())
      .filter(pattern => pattern !== '');
    setOrDelete(provider, 'domainPatterns', domains.length > 0 ? domains : null);
  }
  jsonEditor.value = JSON.stringify(provider, null, 2);
  updateJsonTextMateHighlighting(jsonEditor);
  scheduleProviderRunOrder();
  validateAndUpdateJSON();
}

// Fills the pattern fields from the JSON; left as they are while the JSON
// is not valid.
export function syncPatternEditorFromJson() {
  const jsonEditor = byId('json-editor');
  const urlRadio = byId('edit-pattern-type-url');
  const domainRadio = byId('edit-pattern-type-domain');
  if (!jsonEditor || !urlRadio || !domainRadio) return;
  try {
    const provider = JSON.parse(jsonEditor.value);
    const hasRegexPattern = typeof provider.regexPattern === 'string' && provider.regexPattern.trim() !== '';
    const domains = toDomainPatternArray(provider.domainPatterns);
    urlRadio.checked = hasRegexPattern;
    domainRadio.checked = !hasRegexPattern;
    const fill = (id, value) => {
      const input = byId(id);
      if (input) input.value = value;
    };
    fill('edit-regex-pattern', hasRegexPattern ? provider.regexPattern : '');
    fill('edit-host-hints', hasRegexPattern ? formatHostHintsValue(provider.hostHints) : '');
    fill('edit-domain-patterns', hasRegexPattern ? '' : domains.join('\n'));
    updatePatternEditorDisplay();
  } catch (_) {}
}
