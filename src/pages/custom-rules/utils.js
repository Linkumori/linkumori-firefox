/*
 * Linkumori — src/pages/custom-rules/utils.js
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
 * Helpers shared by the custom rules editor modules: element lookup,
 * escaping, translation, background calls, dialogs and stored flags.
 */

const pageUtils = globalThis.LinkumoriPageUtils;

export const byId = id => document.getElementById(id);

export const escapeHtml = pageUtils.escapeHtml;
export const setHTMLContent = pageUtils.setHTML;
export const { domainToUnicode, normalizeDomain } = pageUtils;
export const { THEME_STORAGE_KEY, syncBootstrapTheme, normalizeTheme } = globalThis.LinkumoriTheme;

export const IMPORT_EXCLUSIONS_KEY = 'customrules_import_exclusions';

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

export function updateEditorStatus(type, message) {
  const status = byId('editor-status');
  if (!status) return;
  status.className = `status-indicator status-${type}`;
  status.textContent = message;
}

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
