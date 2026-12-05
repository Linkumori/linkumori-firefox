/*
 * Linkumori — src/pages/custom-rules/utils.js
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
 * Helpers shared by the custom rules editor modules: element lookup,
 * escaping, translation, background calls, dialogs and stored flags.
 */

const pageUtils = globalThis.LinkumoriPageUtils;

export const byId = id => document.getElementById(id);

export const escapeHtml = pageUtils.escapeHtml;
export const setHTMLContent = pageUtils.setHTML;
// Domain and IP helpers shared with the popup's whitelist.
export const { domainToUnicode, normalizeDomain } = pageUtils;
export const { THEME_STORAGE_KEY, syncBootstrapTheme, normalizeTheme } = globalThis.LinkumoriTheme;

// Storage key of the providers excluded from each rule source.
export const IMPORT_EXCLUSIONS_KEY = 'customrules_import_exclusions';

// One background operation (linkumori_message_router.js); rejects when the
// background reports an error.
export const askBackground = (operation, ...args) => globalThis.LinkumoriBackground.call(operation, ...args);

export const i18n = (key, ...substitutions) => pageUtils.translate(key, key, substitutions);

export const getLocalizedNumber = number => pageUtils.formatNumber(number, { maximumFractionDigits: 0 });

export const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

export function editorIcon(name, size = 12) {
  return globalThis.LinkumoriUiIcons.render(name, {
    width: size,
    height: size,
    fill: 'currentColor',
    'aria-hidden': 'true',
    focusable: 'false'
  });
}

// The page's dialogs (linkumori_modal_dialog.js). Without them an alert is
// dropped and a confirmation counts as "no".
export function modalAlert(message) {
  const modal = window.LinkumoriModal;
  if (typeof modal?.alert === 'function') return modal.alert(message);
  console.warn('Modal API missing, alert suppressed:', message);
  return Promise.resolve();
}

export function modalConfirm(message) {
  const modal = window.LinkumoriModal;
  if (typeof modal?.confirm === 'function') return modal.confirm(message);
  console.warn('Modal API missing, confirm defaulted to false:', message);
  return Promise.resolve(false);
}

// The saved/unsaved/error badge next to the editor title.
export function updateEditorStatus(type, message) {
  const status = byId('editor-status');
  if (!status) return;
  status.className = `status-indicator status-${type}`;
  status.textContent = message;
}

// Panel flags remembered across visits (localStorage may be unavailable).
export const LINT_COLLAPSED_STORAGE_KEY = 'linkumori-lint-collapsed';
export const RUN_ORDER_COLLAPSED_STORAGE_KEY = 'linkumori-run-order-collapsed';

export function readStoredFlag(key) {
  try {
    return localStorage.getItem(key) === 'true';
  } catch (_) {
    return false;
  }
}

export function storeFlag(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (_) {}
}
