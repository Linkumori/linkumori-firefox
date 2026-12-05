/*
 * Linkumori — src/pages/custom-rules/whitelist.js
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
 * The whitelist view of the custom rules page: domains and IP addresses
 * the extension leaves alone, either entirely (general) or only for the
 * History API cleaner. Entries can be added, removed, searched, exported
 * and imported.
 */

import {
  askBackground,
  byId,
  domainToUnicode,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  isPlainObject,
  normalizeDomain,
  setHTMLContent
} from './utils.js';

// Background operations for each kind of exception.
const WHITELIST_TYPES = Object.freeze({
  general: { add: 'addToWhitelist', remove: 'removeFromWhitelist' },
  history: { add: 'addToHistoryApiWhitelist', remove: 'removeFromHistoryApiWhitelist' }
});
const SPECIAL_HOSTS = ['localhost', 'broadcasthost'];
const LABELS = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const STATUS_DURATION = 3500;

let generalDomains = [];
let historyDomains = [];
let searchTerm = '';
let statusTimer = null;

// True for a bare IPv4 address or an IPv6 address (with or without [brackets]).
function isValidIpLiteral(value) {
  if (!value || typeof value !== 'string') return false;
  const candidate = value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value;
  return !!candidate && typeof IP !== 'undefined' && IP.isValid(candidate);
}

// Labels of a host name: 1-63 characters, no leading or trailing hyphen,
// and (when `numericTld` is checked) a top-level label that isn't all digits.
function hasValidLabels(host, parts, checkNumericTld) {
  if (parts.length < 2 && !SPECIAL_HOSTS.includes(host.toLowerCase())) return false;
  for (const part of parts) {
    if (part.length === 0 || part.length > 63) return false;
    if (part.startsWith('-') || part.endsWith('-')) return false;
    if (checkNumericTld && parts.indexOf(part) === parts.length - 1 && /^\d+$/.test(part)) return false;
  }
  return true;
}

// A domain ("example.com"), a wildcard domain ("*.example.com"), or an IP
// address. IP addresses are whitelisted by exact address only.
function isValidDomain(domain) {
  if (!domain || typeof domain !== 'string') return false;
  let host = domain.trim().toLowerCase();
  if (!host) return false;
  const wildcard = host.startsWith('*.');
  const withoutWildcard = wildcard ? host.slice(2) : host;
  if (isValidIpLiteral(withoutWildcard)) return !wildcard;
  if (wildcard) {
    host = withoutWildcard;
    if (!host) return false;
  }
  if (host.length > 253) return false;
  try {
    const ascii = punycode.toASCII(host);
    if (!ascii) return false;
    return hasValidLabels(host, ascii.split('.'), true) && LABELS.test(ascii);
  } catch (error) {
    console.warn('Punycode conversion failed for domain:', host, error);
    return hasValidLabels(host, host.split('.'), false) && LABELS.test(host);
  }
}

// A translation, or the English fallback when it is missing.
function text(key, fallback, ...substitutions) {
  try {
    const translated = i18n(key, ...substitutions);
    return translated && translated !== key ? translated : fallback;
  } catch (_) {
    return fallback;
  }
}

function selectedType() {
  const select = byId('customrules-whitelist-mode');
  return select && WHITELIST_TYPES[select.value] ? select.value : 'general';
}

const typeLabel = type =>
  type === 'history'
    ? text('linkumori_whitelist_type_history_api', 'History API only')
    : text('linkumori_whitelist_type_general', 'General');

// Every exception, sorted by domain, then kind.
function allEntries() {
  return [
    ...generalDomains.map(domain => ({ domain, type: 'general' })),
    ...historyDomains.map(domain => ({ domain, type: 'history' }))
  ]
    .filter(entry => typeof entry.domain === 'string')
    .sort((a, b) => a.domain.localeCompare(b.domain) || a.type.localeCompare(b.type));
}

function setStatus(type, message) {
  const status = byId('customrules-whitelist-status');
  if (!status) return;
  clearTimeout(statusTimer);
  statusTimer = null;
  status.classList.remove('success', 'error');
  status.textContent = message || '';
  if (type) status.classList.add(type);
  if (!message) return;
  statusTimer = setTimeout(() => {
    status.classList.remove('success', 'error');
    status.textContent = '';
    statusTimer = null;
  }, STATUS_DURATION);
}

function renderCount() {
  const count = byId('customrules-whitelist-count');
  if (!count) return;
  const number = getLocalizedNumber(allEntries().length);
  count.textContent = text('linkumori_whitelist_exception_count', `${number} exception(s)`).replace('%d', number);
}

const emptyItem = () =>
  `<li class="whitelist-empty">${text('linkumori_whitelist_exception_empty', 'No whitelist exceptions')}</li>`;

function renderEntry({ domain, type }, removeLabel) {
  return `
        <li class="whitelist-item">
            <div class="whitelist-entry">
                <span class="whitelist-domain" title="${escapeHtml(domain)}">${escapeHtml(domain)}</span>
                <span class="whitelist-type whitelist-type-${escapeHtml(type)}">${escapeHtml(typeLabel(type))}</span>
            </div>
            <button type="button" class="btn btn-danger btn-sm whitelist-remove" data-domain="${escapeHtml(domain)}" data-whitelist-type="${escapeHtml(type)}" title="${escapeHtml(removeLabel)}">${escapeHtml(removeLabel)}</button>
        </li>
    `;
}

function renderList() {
  const list = byId('customrules-whitelist-list');
  if (!list) return;
  const entries = allEntries();
  if (entries.length === 0) {
    setHTMLContent(list, emptyItem());
    const count = byId('customrules-whitelist-count');
    if (count) count.textContent = '';
    return;
  }
  const term = searchTerm.trim().toLowerCase();
  const shown = term
    ? entries.filter(
        entry => entry.domain.toLowerCase().includes(term) || typeLabel(entry.type).toLowerCase().includes(term)
      )
    : entries;
  const removeLabel = text('linkumori_whitelist_remove_button', 'Remove');
  setHTMLContent(list, shown.length === 0 ? emptyItem() : shown.map(entry => renderEntry(entry, removeLabel)).join(''));
  renderCount();
  bindRemoveButtons();
}

// One delegated listener on the list (adding it again is a no-op).
function bindRemoveButtons() {
  const list = byId('customrules-whitelist-list');
  list?.removeEventListener('click', handleRemoveClick);
  list?.addEventListener('click', handleRemoveClick);
}

function handleRemoveClick(event) {
  const button = event.target;
  if (!button.classList.contains('whitelist-remove')) return;
  const domain = button.getAttribute('data-domain');
  const type = button.getAttribute('data-whitelist-type');
  if (domain && WHITELIST_TYPES[type]) removeDomain(domain, type);
}

export async function loadWhitelist() {
  try {
    const [generalList, historyList] = await Promise.all([
      askBackground('getSetting', 'userWhitelist'),
      askBackground('getSetting', 'historyApiWhitelist')
    ]);
    generalDomains = Array.isArray(generalList) ? generalList : [];
    historyDomains = Array.isArray(historyList) ? historyList : [];
    renderList();
    setTimeout(bindRemoveButtons, 100);
  } catch (_) {
    generalDomains = [];
    historyDomains = [];
    renderList();
    setStatus('error', i18n('linkumori_whitelist_load_failed'));
  }
}

async function addDomain() {
  const input = byId('customrules-whitelist-input');
  if (!input) return;
  const raw = input.value || '';
  if (!raw.trim()) {
    setStatus('error', i18n('linkumori_whitelist_enter_domain'));
    return;
  }
  if (!isValidDomain(raw)) {
    setStatus('error', i18n('linkumori_whitelist_invalid_format'));
    return;
  }
  const domain = normalizeDomain(raw);
  const type = selectedType();
  try {
    if (!(await askBackground(WHITELIST_TYPES[type].add, domain))) {
      setStatus('error', i18n('linkumori_whitelist_already_exists'));
      return;
    }
    input.value = '';
    await loadWhitelist();
    const shown = domainToUnicode(domain);
    const message =
      type === 'history'
        ? text('linkumori_whitelist_added_history_api', `Added ${shown} as a History API exception`)
        : text('linkumori_whitelist_added_general', `Added ${shown} to general whitelist`);
    setStatus('success', message.replace('%s', shown));
  } catch (_) {
    setStatus('error', i18n('linkumori_whitelist_add_failed'));
  }
}

async function removeDomain(domain, type = 'general') {
  if (!domain || !WHITELIST_TYPES[type]) return;
  try {
    if (!(await askBackground(WHITELIST_TYPES[type].remove, domain))) {
      setStatus('error', i18n('linkumori_whitelist_remove_failed'));
      return;
    }
    await loadWhitelist();
    const shown = domainToUnicode(domain);
    const message =
      type === 'history'
        ? text('linkumori_whitelist_removed_history_api', `Removed History API exception for ${shown}`)
        : text('linkumori_whitelist_removed_general', `Removed ${shown} from general whitelist`);
    setStatus('success', message.replace('%s', shown));
  } catch (_) {
    setStatus('error', i18n('linkumori_whitelist_remove_failed'));
  }
}

async function exportDomains() {
  let url = null;
  try {
    if (allEntries().length === 0) {
      setStatus('error', i18n('linkumori_whitelist_export_empty'));
      return;
    }
    const payload = JSON.stringify(
      { formatVersion: 2, userWhitelist: generalDomains, historyApiWhitelist: historyDomains },
      null,
      2
    );
    url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const filename = `Linkumori-Whitelist-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    await browser.downloads.download({ url, filename, saveAs: true });
    setStatus('success', i18n('linkumori_whitelist_export_done'));
  } catch (_) {
    setStatus('error', i18n('linkumori_whitelist_export_failed'));
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

// The domains of an exported whitelist file by kind, or null when the file
// is not one.
function readWhitelistFile(parsed) {
  if (!isPlainObject(parsed)) return null;
  if (!Array.isArray(parsed.userWhitelist) && !Array.isArray(parsed.historyApiWhitelist)) return null;
  const valid = list =>
    Array.isArray(list)
      ? [
          ...new Set(
            list
              .filter(item => typeof item === 'string')
              .map(item => item.trim())
              .filter(item => item.length > 0 && isValidDomain(item))
              .map(normalizeDomain)
          )
        ]
      : [];
  return { general: valid(parsed.userWhitelist), history: valid(parsed.historyApiWhitelist) };
}

async function importDomainsFromFile(file) {
  if (!file) return;
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch (_) {
    setStatus('error', i18n('linkumori_whitelist_import_parse_failed'));
    return;
  }
  const byType = readWhitelistFile(parsed);
  if (!byType) {
    setStatus('error', i18n('linkumori_whitelist_import_invalid_format'));
    return;
  }
  if (byType.general.length === 0 && byType.history.length === 0) {
    setStatus('error', i18n('linkumori_whitelist_import_no_valid_domain'));
    return;
  }
  let added = 0;
  for (const [type, domains] of Object.entries(byType)) {
    for (const domain of domains) {
      try {
        if (await askBackground(WHITELIST_TYPES[type].add, domain)) added++;
      } catch (_) {}
    }
  }
  await loadWhitelist();
  setStatus('success', i18n('linkumori_whitelist_import_done').replace('%s', getLocalizedNumber(added)));
}

export function setupWhitelistUI() {
  const addButton = byId('customrules-whitelist-add-btn');
  const importButton = byId('customrules-whitelist-import-btn');
  const exportButton = byId('customrules-whitelist-export-btn');
  const importInput = byId('customrules-whitelist-import-input');
  const input = byId('customrules-whitelist-input');
  const search = byId('customrules-whitelist-search');
  if (!addButton || !input || !byId('customrules-whitelist-mode') || !search) return;
  if (!byId('customrules-whitelist-list') || !importButton || !exportButton || !importInput) return;

  addButton.onclick = addDomain;
  importButton.onclick = () => {
    importInput.value = '';
    importInput.click();
  };
  exportButton.onclick = exportDomains;
  input.onkeypress = event => {
    if (event.key === 'Enter') addDomain();
  };
  input.placeholder = i18n('linkumori_whitelist_input_placeholder');
  const examples = byId('whitelist-examples-text');
  if (examples) setHTMLContent(examples, i18n('linkumori_whitelist_examples_text'));

  search.addEventListener('input', () => {
    searchTerm = search.value || '';
    renderList();
  });
  importInput.addEventListener('change', async event => {
    await importDomainsFromFile(event.target.files?.[0]);
    importInput.value = '';
  });
  bindRemoveButtons();
}
