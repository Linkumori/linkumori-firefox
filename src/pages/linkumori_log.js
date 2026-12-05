/*
 * Linkumori — src/pages/linkumori_log.js
 * Copyright (c) 2025–2026 Subham Mahesh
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
 * Linkumori activity dashboard and live log viewer.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const maxEntries = 5000;
  const state = {
    entries: [],
    filtered: [],
    logging: false,
    autoScroll: true,
    grouped: false,
    query: '',
    tab: 'all',
    action: 'all',
    type: 'all',
    selected: null,
    port: null,
    chartSlices: [],
    toolbarTimer: 0
  };
  const modal = globalThis.LinkumoriModal;
  const t = (key, fallback = '', substitutions) => {
    try {
      const value =
        globalThis.LinkumoriI18n?.getMessage(key, substitutions) || browser.i18n?.getMessage(key, substitutions);
      return value && value !== key ? value : fallback || key;
    } catch (_) {
      return fallback || key;
    }
  };
  const send = (operation, args = []) => globalThis.LinkumoriBackground.call(operation, ...args);
  const translatedNumber = value =>
    globalThis.LinkumoriI18n?.localizeNumbers?.(String(value)) || Number(value || 0).toLocaleString();

  function normalizeEntry(raw = {}) {
    const before = String(raw.before ?? raw.url ?? '');
    const after = String(raw.after ?? raw.cleanedURL ?? raw.cleanedUrl ?? before);
    const provider = String(raw.providerName ?? raw.provider ?? '');
    const pattern = String(raw.patternValue ?? raw.pattern ?? '');
    const type = String(raw.requestType ?? raw.type ?? '');
    const method = String(raw.requestMethod ?? raw.method ?? '');
    let action = String(raw.action || '');
    if (action === 'cleaned') action = 'modified';
    if (!['modified', 'blocked', 'redirected', 'allowed', 'info'].includes(action)) {
      action = raw.blocked ? 'blocked' : raw.redirected ? 'redirected' : before !== after ? 'modified' : 'allowed';
    }
    const parsedTime =
      typeof raw.time === 'number'
        ? raw.time
        : typeof raw.timestamp === 'number'
          ? raw.timestamp
          : Date.parse(raw.time || raw.timestamp || '');
    return {
      ...raw,
      time: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
      before,
      after,
      rule: String(raw.rule || raw.ruleId || ''),
      provider,
      providerName: provider,
      pattern,
      patternValue: pattern,
      type,
      requestType: type,
      method,
      requestMethod: method,
      tabId: Number.isInteger(raw.tabId) ? raw.tabId : -1,
      action
    };
  }
  function entryKey(entry) {
    return [entry.time, entry.tabId, entry.action, entry.rule, entry.before, entry.after].join('\u0001');
  }
  function getEntries(value) {
    return Array.isArray(value) ? value.slice(-maxEntries).map(normalizeEntry) : [];
  }
  function escapeText(value) {
    return String(value ?? '');
  }
  function hostOf(value) {
    try {
      return new URL(value).hostname.toLowerCase();
    } catch (_) {
      return '';
    }
  }
  // Table rows show the time of day; details and the dashboard the date too.
  function formatClock(value) {
    const date = new Date(Number(value));
    if (!Number.isFinite(date.getTime())) return '';
    const text = [date.getHours(), date.getMinutes(), date.getSeconds()]
      .map(part => String(part).padStart(2, '0'))
      .join(':');
    return globalThis.LinkumoriI18n?.localizeNumbers?.(text) || text;
  }
  function formatShortDateTime(value) {
    const time = Number(value);
    if (!Number.isFinite(time)) return '';
    try {
      const i18n = globalThis.LinkumoriI18n;
      if (i18n?.isReady?.() && typeof i18n.formatDateTime === 'function')
        return i18n.formatDateTime(time, { dateStyle: 'short', timeStyle: 'medium' });
    } catch (_) {}
    return new Date(time).toLocaleString();
  }
  const LOGGER_BUTTON_ICONS = Object.freeze({
    record: globalThis.LinkumoriUiIcons.render('logger-record', {
      class: 'icon-svg',
      'aria-hidden': 'true',
      focusable: 'false'
    }),
    stop: globalThis.LinkumoriUiIcons.render('logger-stop', {
      class: 'icon-svg',
      'aria-hidden': 'true',
      focusable: 'false'
    })
  });
  // Messages such as "🗑 Clear" carry a symbol; buttons draw their own icon.
  function stripLeadingSymbol(value) {
    const text = String(value || '').trim();
    const space = text.indexOf(' ');
    return space > 0 && !/[\p{L}\p{N}]/u.test(text.slice(0, space)) ? text.slice(space + 1).trim() : text;
  }
  function formatDate(value) {
    if (!Number.isFinite(Number(value))) return '';
    try {
      return globalThis.LinkumoriI18n?.formatTimestamp?.(Number(value)) || new Date(Number(value)).toLocaleString();
    } catch (_) {
      return new Date(Number(value)).toLocaleString();
    }
  }
  function classify(entry) {
    return entry.action || (entry.before !== entry.after ? 'modified' : 'allowed');
  }
  function textCell(row, value, className = '', title = '') {
    const cell = document.createElement('td');
    if (className) cell.className = className;
    cell.textContent = escapeText(value);
    if (title) cell.title = title;
    row.append(cell);
    return cell;
  }
  function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const value = t(node.dataset.i18n, '');
      if (value) node.textContent = node.classList.contains('btn-label') ? stripLeadingSymbol(value) : value;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(node => {
      node.placeholder = t(node.dataset.i18nPlaceholder, node.placeholder || '');
    });
    document.querySelectorAll('[data-i18n-title]').forEach(node => {
      node.title = t(node.dataset.i18nTitle, node.title || '');
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(node => {
      node.setAttribute('aria-label', t(node.dataset.i18nAria, node.getAttribute('aria-label') || ''));
    });
    document.querySelectorAll('[data-logger-text]').forEach(node => {
      const value = t(node.dataset.loggerText, node.textContent || '');
      node.textContent = node.classList.contains('btn-label') ? stripLeadingSymbol(value) : value;
    });
  }

  function setToolbarStatus(value) {
    const node = $('logger-toolbar-status');
    if (!node) return;
    node.textContent = value;
    clearTimeout(state.toolbarTimer);
    state.toolbarTimer = setTimeout(() => {
      node.textContent = '';
    }, 4500);
  }
  function updateLoggingControls() {
    const button = $('btn-logging'),
      dot = $('live-dot'),
      banner = $('logging-banner');
    if (button) {
      button.setAttribute('aria-pressed', String(state.logging));
      const label = button.querySelector('.btn-label');
      if (label)
        label.textContent = stripLeadingSymbol(
          t(
            state.logging ? 'linkumori_logger_btn_logging_on' : 'linkumori_logger_btn_logging_off',
            state.logging ? 'Logging on' : 'Logging off'
          )
        );
      const icon = button.querySelector('.btn-icon');
      if (icon) globalThis.LinkumoriPageUtils.setHTML(icon, LOGGER_BUTTON_ICONS[state.logging ? 'stop' : 'record']);
      button.title = t(
        state.logging ? 'linkumori_logger_btn_logging_on_title' : 'linkumori_logger_btn_logging_off_title',
        state.logging ? 'Logging is on. Click to switch it off.' : 'Logging is off. Click to switch it on.'
      );
      button.setAttribute('aria-label', button.title);
      button.classList.toggle('btn-primary', state.logging);
      button.classList.toggle('btn-secondary', !state.logging);
    }
    if (dot) {
      // Green while recording, amber while logging is off, red without a
      // connection to the background.
      dot.classList.toggle('paused', !state.logging);
      dot.classList.toggle('disconnected', !state.port);
    }
    if (banner) {
      banner.classList.toggle('visible', !state.logging);
      banner.style.display = !state.logging && $('logger-view')?.classList.contains('active') ? 'block' : 'none';
    }
  }
  function showView(name) {
    const dashboard = name === 'dashboard';
    $('dashboard-view')?.classList.toggle('active', dashboard);
    $('logger-view')?.classList.toggle('active', !dashboard);
    $('nav-dashboard')?.classList.toggle('active', dashboard);
    $('nav-logger')?.classList.toggle('active', !dashboard);
    updateLoggingControls();
    try {
      localStorage.setItem('linkumori-log-view', dashboard ? 'dashboard' : 'logger');
    } catch (_) {}
    if (dashboard) drawChart();
  }
  // The view open last time (the old "logs" view is now the logger).
  function savedView() {
    let value = '';
    try {
      value = localStorage.getItem('linkumori-log-view') || '';
    } catch (_) {}
    return value === 'logger' || value === 'logs' ? 'logger' : 'dashboard';
  }
  function filteredEntries() {
    const q = state.query.trim().toLowerCase();
    return state.entries.filter(entry => {
      if (
        q &&
        ![entry.rule, entry.provider, entry.pattern, entry.before, entry.after, entry.type, entry.method, entry.action]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
        return false;
      if (state.tab !== 'all' && String(entry.tabId) !== state.tab) return false;
      if (state.action !== 'all' && classify(entry) !== state.action) return false;
      if (state.type !== 'all' && entry.type !== state.type) return false;
      return true;
    });
  }
  function updateStatus(count) {
    const total = state.entries.length;
    const label = t('linkumori_logger_status_entries', 'entries');
    const filtered = count !== total;
    let text = filtered
      ? `${translatedNumber(count)} / ${translatedNumber(total)} ${label}`
      : `${translatedNumber(total)} ${label}`;
    if (state.grouped)
      text += ` · ${t('linkumori_logger_status_rules', '$1 rule(s)', [translatedNumber(groupEntries(filteredEntries()).length)])}`;
    if ($('status-bar')) $('status-bar').textContent = text;
    if ($('footer-status')) $('footer-status').textContent = text;
    const empty = $('empty-state');
    if (empty) empty.classList.toggle('visible', count === 0);
  }
  function closeDetails() {
    state.selected = null;
    $('detail-panel')?.classList.remove('open');
    document
      .querySelectorAll('#log-tbody tr.selected, #group-tbody tr.selected')
      .forEach(row => row.classList.remove('selected'));
  }
  function clearDetails() {
    closeDetails();
    $('detail-panel-inner')?.replaceChildren();
    $('detail-actions')?.replaceChildren();
  }
  function applyFilter() {
    state.filtered = filteredEntries();
    renderRows();
    updateStatus(state.filtered.length);
  }
  function makeActionBadge(action) {
    const badge = document.createElement('span');
    badge.className = `badge badge-${action}`;
    badge.textContent = t(`linkumori_logger_action_${action}`, action);
    return badge;
  }
  function makeRow(entry, index) {
    const row = document.createElement('tr');
    const action = classify(entry);
    row.className = `action-${action}`;
    row.dataset.index = String(index);
    textCell(row, formatClock(entry.time), 'cell-time');
    const badgeCell = document.createElement('td');
    badgeCell.append(makeActionBadge(action));
    row.append(badgeCell);
    textCell(row, entry.rule.replace(/^log_/, ''), '', entry.rule);
    textCell(row, entry.provider, '', entry.provider);
    textCell(row, entry.pattern, 'cell-pattern', entry.pattern);
    textCell(row, entry.type);
    textCell(row, entry.method.toUpperCase());
    textCell(row, entry.before || entry.after, 'cell-url', entry.before || entry.after);
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', `${action}: ${entry.rule} ${entry.before}`);
    row.addEventListener('click', () => showEntryDetail(index, row));
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showEntryDetail(index, row);
      }
    });
    return row;
  }
  function makeGroupRow(group) {
    const row = document.createElement('tr');
    row.className = `action-${group.actions[0] || 'info'}`;
    row.tabIndex = 0;
    textCell(row, group.rule.replace(/^log_/, ''), '', group.rule);
    textCell(row, group.provider, '', group.provider);
    textCell(row, translatedNumber(group.entries.length), 'cell-hits');
    const actions = document.createElement('td');
    group.actions.forEach(action => actions.append(makeActionBadge(action)));
    row.append(actions);
    textCell(row, [...group.types].join(', '));
    textCell(row, formatClock(group.lastSeen), 'cell-time');
    row.setAttribute('aria-label', `${group.rule}, ${group.entries.length} hits`);
    row.addEventListener('click', () => showGroupDetail(group, row));
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showGroupDetail(group, row);
      }
    });
    return row;
  }
  function groupEntries(entries) {
    const groups = new Map();
    entries.forEach(entry => {
      const key = `${entry.provider}\u0000${entry.rule}`;
      let group = groups.get(key);
      if (!group)
        groups.set(
          key,
          (group = {
            key,
            rule: entry.rule,
            provider: entry.provider,
            entries: [],
            actions: new Set(),
            types: new Set(),
            tabs: new Set(),
            lastSeen: 0
          })
        );
      group.entries.push(entry);
      group.actions.add(classify(entry));
      if (entry.type) group.types.add(entry.type);
      if (entry.tabId >= 0) group.tabs.add(entry.tabId);
      group.lastSeen = Math.max(group.lastSeen, entry.time);
    });
    return [...groups.values()]
      .map(group => ({ ...group, actions: [...group.actions], types: [...group.types] }))
      .sort((a, b) => b.lastSeen - a.lastSeen);
  }
  function renderRows() {
    clearDetails();
    const live = $('log-tbody'),
      grouped = $('group-tbody');
    if (!live || !grouped) return;
    live.replaceChildren();
    grouped.replaceChildren();
    if (state.grouped) {
      $('log-table').style.display = 'none';
      $('group-table').style.display = '';
      const fragment = document.createDocumentFragment();
      groupEntries(state.filtered).forEach(group => fragment.append(makeGroupRow(group)));
      grouped.append(fragment);
    } else {
      $('log-table').style.display = '';
      $('group-table').style.display = 'none';
      const fragment = document.createDocumentFragment();
      state.filtered.slice(-maxEntries).forEach((entry, index) => fragment.append(makeRow(entry, index)));
      live.append(fragment);
      if (state.autoScroll) scrollToBottom();
    }
    updateStatus(state.filtered.length);
  }
  function detailField(container, labelKey, fallback, value, className = '') {
    if (value === undefined || value === null || value === '') return;
    const field = document.createElement('div');
    field.className = 'detail-field';
    const label = document.createElement('div');
    label.className = 'detail-label';
    label.textContent = t(labelKey, fallback);
    const valueNode = document.createElement('div');
    valueNode.className = `detail-value ${className}`.trim();
    valueNode.textContent = String(value);
    field.append(label, valueNode);
    container.append(field);
  }
  function ruleIdentity(entry) {
    return entry.provider
      ? {
          providerName: entry.provider,
          ruleId: entry.rule,
          matchPattern: entry.matchPattern || entry.rule,
          section: entry.section || ''
        }
      : null;
  }
  async function showRuleActions(entry) {
    const actions = $('detail-actions');
    actions.replaceChildren();
    const report = document.createElement('button');
    report.type = 'button';
    report.className = 'btn btn-secondary';
    report.textContent = t('linkumori_logger_report_rule', 'Report it');
    report.addEventListener('click', () => {
      void openReport(entry);
    });
    const identity = ruleIdentity(entry);
    if (!identity) {
      actions.append(report);
      return;
    }
    let ruleState;
    try {
      ruleState = await send('getTroubleshooterRuleState', [identity]);
    } catch (_) {
      ruleState = null;
    }
    if (!ruleState?.available) {
      const note = document.createElement('span');
      note.className = 'detail-rule-state';
      note.textContent = t('linkumori_logger_rule_unavailable', 'This rule cannot be switched from here.');
      actions.append(note, report);
      return;
    }
    const status = document.createElement('span');
    status.className = `detail-rule-state${ruleState.enabled ? '' : ' state-off'}`;
    status.textContent = t(
      ruleState.enabled ? 'linkumori_logger_rule_on' : 'linkumori_logger_rule_off',
      ruleState.enabled ? 'Rule is on' : 'Rule is switched off'
    );
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = `btn ${ruleState.enabled ? 'btn-danger' : 'btn-success'}`;
    toggle.textContent = t(
      ruleState.enabled ? 'linkumori_logger_rule_disable' : 'linkumori_logger_rule_enable',
      ruleState.enabled ? 'Switch rule off' : 'Switch rule on'
    );
    toggle.addEventListener('click', async () => {
      toggle.disabled = true;
      try {
        const changed = await send('setTroubleshooterRuleEnabled', [identity, !ruleState.enabled]);
        if (!changed?.success) throw new Error(changed?.error || 'Could not update this rule.');
        setToolbarStatus(
          t(
            ruleState.enabled ? 'linkumori_logger_rule_disabled_done' : 'linkumori_logger_rule_enabled_done',
            ruleState.enabled ? 'Rule switched off. Reload the page to check.' : 'Rule switched back on.',
            [ruleState.label || entry.rule]
          )
        );
        await showEntryDetail(
          state.filtered.indexOf(entry),
          document.querySelector(`#log-tbody tr[data-index="${state.filtered.indexOf(entry)}"]`)
        );
      } catch (error) {
        setToolbarStatus(error.message || t('linkumori_logger_rule_failed', 'Could not change the rule.'));
        toggle.disabled = false;
      }
    });
    actions.append(status, toggle, report);
  }
  async function showEntryDetail(index, row) {
    const entry = state.filtered[index];
    if (!entry) return;
    closeDetails();
    state.selected = { kind: 'row', index };
    row?.classList.add('selected');
    const inner = $('detail-panel-inner');
    inner.replaceChildren();
    const changed = entry.before !== entry.after;
    detailField(inner, 'linkumori_logger_detail_before', 'Before', entry.before, changed ? 'url-before' : 'url-same');
    detailField(inner, 'linkumori_logger_detail_after', 'After', entry.after, changed ? 'url-after' : 'url-same');
    detailField(inner, 'linkumori_logger_detail_rule', 'Rule', entry.rule);
    detailField(inner, 'linkumori_logger_detail_provider', 'Provider', entry.provider);
    detailField(inner, 'linkumori_logger_detail_pattern', 'Pattern', entry.pattern);
    detailField(inner, 'linkumori_logger_detail_type', 'Type', entry.type);
    detailField(inner, 'linkumori_logger_detail_method', 'Method', entry.method);
    detailField(inner, 'linkumori_logger_detail_time', 'Time', formatDate(entry.time));
    detailField(inner, 'linkumori_logger_detail_tabs', 'Tab', entry.tabId >= 0 ? String(entry.tabId) : '');
    $('detail-title').textContent = t('linkumori_logger_detail_title', 'Entry detail');
    $('detail-panel').classList.add('open');
    await showRuleActions(entry);
  }
  async function showGroupDetail(group, row) {
    closeDetails();
    state.selected = { kind: 'group', key: group.key };
    row?.classList.add('selected');
    const inner = $('detail-panel-inner');
    inner.replaceChildren();
    detailField(inner, 'linkumori_logger_detail_rule', 'Rule', group.rule);
    detailField(inner, 'linkumori_logger_detail_provider', 'Provider', group.provider);
    detailField(inner, 'linkumori_logger_col_hits', 'Hits', translatedNumber(group.entries.length));
    detailField(inner, 'linkumori_logger_detail_type', 'Types', group.types.join(', '));
    detailField(inner, 'linkumori_logger_detail_tabs', 'Tabs', translatedNumber(group.tabs.size));
    detailField(inner, 'linkumori_logger_col_last_seen', 'Last seen', formatDate(group.lastSeen));
    const listField = document.createElement('div');
    listField.className = 'detail-field detail-wide';
    const label = document.createElement('div');
    label.className = 'detail-label';
    label.textContent = t('linkumori_logger_detail_all_urls', 'URLs ($1)', [translatedNumber(group.entries.length)]);
    const list = document.createElement('ul');
    list.className = 'detail-value detail-changes';
    group.entries
      .slice()
      .reverse()
      .forEach(entry => {
        const item = document.createElement('li');
        const before = document.createElement('span');
        before.className = entry.before !== entry.after ? 'url-before' : 'url-same';
        before.textContent = entry.before;
        item.append(before);
        if (entry.after && entry.after !== entry.before) {
          const after = document.createElement('span');
          after.className = 'url-after';
          after.textContent = ` → ${entry.after}`;
          item.append(document.createElement('br'), after);
        }
        list.append(item);
      });
    listField.append(label, list);
    inner.append(listField);
    $('detail-title').textContent = t('linkumori_logger_detail_group_title', 'Rule detail');
    $('detail-panel').classList.add('open');
    await showRuleActions(group.entries[group.entries.length - 1]);
  }
  async function openReport(entry) {
    const pageUrl = entry.before || '';
    const url = new URL(browser.runtime.getURL('ui/html/report.html'));
    if (pageUrl) url.searchParams.set('url', pageUrl);
    if (entry.rule) url.searchParams.set('affectedRule', entry.rule);
    if (entry.provider) url.searchParams.set('affectedProvider', entry.provider);
    url.searchParams.set(
      'troubleshooterContext',
      `Activity log: ${entry.rule} (${entry.provider}) changed ${pageUrl}`.slice(0, 1500)
    );
    await browser.tabs.create({ url: url.toString() });
  }
  function scrollToBottom() {
    const container = $('log-scroll-container');
    if (container) container.scrollTop = container.scrollHeight;
  }
  function renderStatsTable(id, counts) {
    const body = $(id);
    if (!body) return;
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
    const fragment = document.createDocumentFragment();
    rows.forEach(([name, count]) => {
      const row = document.createElement('tr');
      textCell(row, name || '—', '', name);
      textCell(row, translatedNumber(count));
      fragment.append(row);
    });
    body.replaceChildren(fragment);
  }
  function countsBy(entries, selector) {
    const counts = new Map();
    entries.forEach(entry => {
      const value = selector(entry);
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    });
    return counts;
  }
  function updateDashboard() {
    const entries = state.entries;
    const changed = entries.filter(
      entry => ['modified', 'redirected', 'blocked'].includes(classify(entry)) || entry.before !== entry.after
    );
    const hosts = new Set(entries.map(entry => hostOf(entry.before || entry.after)).filter(Boolean));
    const providers = new Set(entries.map(entry => entry.provider).filter(Boolean));
    const rules = new Set(entries.map(entry => entry.rule).filter(Boolean));
    const methods = new Set(entries.map(entry => entry.method).filter(Boolean));
    const types = new Set(entries.map(entry => entry.type).filter(Boolean));
    const put = (id, value) => {
      if ($(id)) $(id).textContent = typeof value === 'number' ? translatedNumber(value) : value;
    };
    put('stats-total-entries', entries.length);
    put('stats-changed-entries', changed.length);
    put('stats-unique-rules', rules.size);
    put('stats-unique-domains', hosts.size);
    put('stats-unique-providers', providers.size);
    put('stats-unique-methods', methods.size);
    put('stats-unique-resource-types', types.size);
    const times = entries
      .map(entry => entry.time)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    put('stats-earliest', times.length ? formatShortDateTime(times[0]) : '-');
    put('stats-latest', times.length ? formatShortDateTime(times[times.length - 1]) : '-');
    renderStatsTable(
      'stats-top-rules',
      countsBy(entries, entry => entry.rule)
    );
    renderStatsTable(
      'stats-top-domains',
      countsBy(entries, entry => hostOf(entry.before || entry.after))
    );
    renderStatsTable(
      'stats-top-providers',
      countsBy(entries, entry => entry.provider)
    );
    renderStatsTable(
      'stats-top-methods',
      countsBy(entries, entry => entry.method)
    );
    renderStatsTable(
      'stats-top-resource-types',
      countsBy(entries, entry => entry.type)
    );
    drawChart();
  }
  function chartData() {
    const counts = countsBy(state.entries, entry => entry.rule);
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const top = ranked.slice(0, 7);
    if (ranked.length > 7)
      top.push([t('logger_chart_other', 'Other'), ranked.slice(7).reduce((sum, [, count]) => sum + count, 0)]);
    return top;
  }
  function chartColors() {
    return [
      '#2563eb',
      '#16a34a',
      '#dc2626',
      '#f59e0b',
      '#7c3aed',
      '#0ea5e9',
      '#14b8a6',
      '#ef4444',
      '#84cc16',
      '#f97316'
    ];
  }
  function localPercent(value) {
    const text = `${(Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '')}%`;
    return globalThis.LinkumoriI18n?.localizeNumbers?.(text) || text;
  }
  // Pie on the left, legend with shares on the right; a legend row hides or
  // shows its slice.
  function drawChart() {
    const canvas = $('stats-chart-canvas'),
      empty = $('stats-chart-empty');
    if (!canvas || !empty) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const all = chartData();
    state.hiddenSlices ||= new Set();
    const data = all.filter(([label]) => !state.hiddenSlices.has(label));
    const hasValues = all.some(([, value]) => value > 0);
    empty.style.display = hasValues ? 'none' : 'block';
    canvas.closest('.chart-wrap')?.classList.toggle('is-empty', !hasValues);
    state.chartSlices = [];
    state.chartLegend = [];
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width || canvas.clientWidth || 800)),
      height = Math.max(220, Math.floor(rect.height || canvas.clientHeight || 280));
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!hasValues) return;
    const colors = chartColors(),
      colorOf = label => colors[all.findIndex(([name]) => name === label) % colors.length];
    const centerX = width * 0.35,
      centerY = height * 0.5,
      radius = Math.min(width, height) * 0.28;
    const total = data.reduce((sum, [, value]) => sum + value, 0);
    let angle = -Math.PI / 2;
    data.forEach(([label, value]) => {
      const next = angle + (Math.PI * 2 * value) / (total || 1);
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, angle, next);
      ctx.closePath();
      ctx.fillStyle = colorOf(label);
      ctx.fill();
      state.chartSlices.push({
        label,
        value,
        start: angle,
        end: next,
        centerX,
        centerY,
        radius,
        color: colorOf(label)
      });
      angle = next;
    });
    const legendX = width * 0.65;
    let legendY = height * 0.2;
    ctx.font = '12px sans-serif';
    const textColor = getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#f8fafc';
    all.forEach(([label, value]) => {
      const hidden = state.hiddenSlices.has(label);
      ctx.globalAlpha = hidden ? 0.4 : 1;
      ctx.fillStyle = colorOf(label);
      ctx.fillRect(legendX, legendY, 10, 10);
      ctx.fillStyle = textColor;
      const share = hidden || !total ? '—' : localPercent((value * 100) / total);
      ctx.fillText(`${label} (${share})`, legendX + 16, legendY + 9);
      state.chartLegend.push({ label, x: legendX, y: legendY - 2, w: Math.max(120, width - legendX - 8), h: 14 });
      legendY += 18;
    });
    ctx.globalAlpha = 1;
  }
  function legendHit(event) {
    const canvas = $('stats-chart-canvas');
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect(),
      x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    return (
      (state.chartLegend || []).find(
        item => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h
      ) || null
    );
  }
  function chartHit(event) {
    const canvas = $('stats-chart-canvas'),
      rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    for (const slice of state.chartSlices) {
      const dx = x - slice.centerX,
        dy = y - slice.centerY,
        distance = Math.hypot(dx, dy);
      let angle = Math.atan2(dy, dx);
      if (angle < -Math.PI / 2) angle += Math.PI * 2;
      if (distance <= slice.radius && angle >= slice.start && angle <= slice.end) return slice;
    }
    return null;
  }
  function updateChartTooltip(event) {
    const tooltip = $('stats-chart-tooltip'),
      canvas = $('stats-chart-canvas');
    if (!tooltip || !canvas) return;
    const slice = chartHit(event);
    if (!slice) {
      tooltip.style.display = 'none';
      canvas.style.cursor = legendHit(event) ? 'pointer' : '';
      return;
    }
    const total = state.entries.length || 1,
      percent = ((slice.value * 100) / total).toFixed(1);
    tooltip.textContent = `${slice.label}: ${translatedNumber(slice.value)} (${percent}%)`;
    tooltip.style.display = 'block';
    tooltip.style.left = `${event.clientX - canvas.getBoundingClientRect().left + 12}px`;
    tooltip.style.top = `${event.clientY - canvas.getBoundingClientRect().top + 12}px`;
    canvas.style.cursor = 'pointer';
  }
  function addFilterOption(select, value, label = value) {
    if (!select || [...select.options].some(option => option.value === value)) return;
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  function updateDynamicFilters() {
    const type = $('type-filter'),
      tab = $('tab-filter');
    const currentType = state.type;
    [...new Set(state.entries.map(entry => entry.type).filter(Boolean))]
      .sort()
      .forEach(value => addFilterOption(type, value));
    if (type) type.value = [...type.options].some(option => option.value === currentType) ? currentType : 'all';
    const currentTab = state.tab;
    browser.tabs
      .query({})
      .then(tabs => {
        const options = new Map([...tab.options].map(option => [option.value, option]));
        tabs
          .filter(item => Number.isInteger(item.id))
          .sort((a, b) => a.id - b.id)
          .forEach(item => {
            const title = (item.title || hostOf(item.url) || `Tab ${item.id}`).slice(0, 55);
            const value = String(item.id);
            if (!options.has(value)) addFilterOption(tab, value, `[${value}] ${title}`);
            else options.get(value).textContent = `[${value}] ${title}`;
          });
        const seenIds = new Set(tabs.map(item => String(item.id)));
        [...tab.options].slice(1).forEach(option => {
          if (!seenIds.has(option.value)) option.remove();
        });
        state.tab = [...tab.options].some(option => option.value === currentTab) ? currentTab : 'all';
        tab.value = state.tab;
        if (state.tab !== currentTab) applyFilter();
      })
      .catch(() => {});
  }
  function makeExport(entries) {
    const file = new Blob([JSON.stringify({ exportDate: new Date().toISOString(), activityLog: entries }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(file),
      anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `linkumori-log-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copySummary() {
    const summary = [
      `Linkumori activity log (${state.filtered.length} visible / ${state.entries.length} total)`,
      `Logging: ${state.logging ? 'on' : 'off'}`,
      ...state.filtered
        .slice(-100)
        .map(
          entry =>
            `${new Date(entry.time).toISOString()}\t${classify(entry)}\t${entry.provider}\t${entry.rule}\t${entry.before}\t${entry.after}`
        )
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setToolbarStatus(t('linkumori_logger_summary_copied', 'Summary copied.'));
    } catch (_) {
      setToolbarStatus(t('linkumori_logger_summary_copy_failed', 'Could not copy the summary.'));
    }
  }
  async function resetSavedLog() {
    const confirmed = await (modal?.confirm?.(
      t('linkumori_log_html_reset_confirm', 'Delete the saved URL activity log?'),
      {
        title: t('linkumori_log_html_reset_button', 'Reset log')
      }
    ) ?? Promise.resolve(window.confirm('Delete the saved URL activity log?')));
    if (!confirmed) return;
    try {
      await send('setSetting', ['activityLog', []]);
      state.entries = [];
      applyFilter();
      updateDashboard();
      setToolbarStatus(t('logger_status_cleared', 'Log cleared.'));
    } catch (error) {
      showError(error);
    }
  }
  async function importLog(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.activityLog))
        throw new Error(
          t('linkumori_log_html_import_error_invalid_format', 'The file must contain an activityLog array.')
        );
      state.entries = data.activityLog.slice(-maxEntries).map(normalizeEntry);
      await send('setSetting', ['activityLog', state.entries]);
      applyFilter();
      updateDashboard();
      setToolbarStatus(t('logger_imported', 'Log imported.'));
    } catch (error) {
      await modal?.alert?.(`${t('linkumori_log_html_import_error', 'Could not import the log.')}\n${error.message}`, {
        title: t('dialog_error_title', 'Error')
      });
      showError(error);
    } finally {
      if ($('import-log')) $('import-log').value = '';
    }
  }
  function showError(error) {
    const message = error?.message || String(error);
    setToolbarStatus(message);
    console.error('[Linkumori log]', error);
  }
  function listenPort() {
    try {
      state.port = browser.runtime.connect({ name: 'linkumori-logger' });
      state.port.onMessage.addListener(payload => {
        if (!payload?.entry) return;
        const entry = normalizeEntry(payload.entry),
          key = entryKey(entry);
        if (state.entries.some(item => entryKey(item) === key)) return;
        state.entries.push(entry);
        state.entries = state.entries.slice(-maxEntries);
        updateDynamicFilters();
        applyFilter();
        updateDashboard();
      });
      state.port.onDisconnect.addListener(() => {
        state.port = null;
        updateLoggingControls();
        setTimeout(listenPort, 1800);
      });
      updateLoggingControls();
    } catch (_) {
      state.port = null;
      updateLoggingControls();
      setTimeout(listenPort, 1800);
    }
  }
  async function load() {
    try {
      await globalThis.LinkumoriI18n?.ready?.();
      applyTranslations();
      const [log, logging] = await Promise.all([
        send('getSetting', ['activityLog']),
        send('getSetting', ['loggingEnabled'])
      ]);
      state.entries = getEntries(log);
      state.logging = logging === true;
      updateDynamicFilters();
      updateLoggingControls();
      applyFilter();
      updateDashboard();
    } catch (error) {
      showError(error);
    }
  }
  function bind() {
    showView(savedView());
    $('nav-dashboard')?.addEventListener('click', () => showView('dashboard'));
    $('nav-logger')?.addEventListener('click', () => showView('logger'));
    $('btn-logging')?.addEventListener('click', async () => {
      const button = $('btn-logging');
      button.disabled = true;
      try {
        state.logging = !state.logging;
        await send('setSetting', ['loggingEnabled', state.logging]);
        await send('saveAllSettings');
        updateLoggingControls();
      } catch (error) {
        state.logging = !state.logging;
        showError(error);
        setToolbarStatus(t('linkumori_logger_logging_toggle_failed', 'Could not change the logging setting.'));
      } finally {
        button.disabled = false;
      }
    });
    $('btn-clear')?.addEventListener('click', () => {
      state.entries = [];
      applyFilter();
      updateDashboard();
    });
    $('reset-log-btn')?.addEventListener('click', () => {
      void resetSavedLog();
    });
    $('import-log')?.addEventListener('change', event => {
      void importLog(event.target.files?.[0]);
    });
    $('btn-export-live')?.addEventListener('click', () => makeExport(state.entries));
    $('btn-copy-summary')?.addEventListener('click', () => {
      void copySummary();
    });
    $('btn-scroll')?.addEventListener('click', () => {
      state.autoScroll = !state.autoScroll;
      $('btn-scroll').classList.toggle('active', state.autoScroll);
      $('btn-scroll').setAttribute('aria-pressed', String(state.autoScroll));
      if (state.autoScroll) scrollToBottom();
    });
    $('btn-group')?.addEventListener('click', () => {
      state.grouped = !state.grouped;
      $('btn-group').classList.toggle('active', state.grouped);
      $('btn-group').setAttribute('aria-pressed', String(state.grouped));
      renderRows();
    });
    $('filter-input')?.addEventListener('input', event => {
      state.query = event.target.value;
      applyFilter();
    });
    $('tab-filter')?.addEventListener('change', event => {
      state.tab = event.target.value;
      applyFilter();
    });
    $('action-filter')?.addEventListener('change', event => {
      state.action = event.target.value;
      applyFilter();
    });
    $('type-filter')?.addEventListener('change', event => {
      state.type = event.target.value;
      applyFilter();
    });
    $('detail-close')?.addEventListener('click', closeDetails);
    $('stats-chart-type')?.addEventListener('change', drawChart);
    $('stats-chart-reload')?.addEventListener('click', () => {
      updateDashboard();
    });
    $('stats-chart-canvas')?.addEventListener('mousemove', updateChartTooltip);
    $('stats-chart-canvas')?.addEventListener('mouseleave', () => {
      if ($('stats-chart-tooltip')) $('stats-chart-tooltip').style.display = 'none';
    });
    $('stats-chart-canvas')?.addEventListener('click', event => {
      const legend = legendHit(event);
      if (legend) {
        state.hiddenSlices ||= new Set();
        if (state.hiddenSlices.has(legend.label)) state.hiddenSlices.delete(legend.label);
        else state.hiddenSlices.add(legend.label);
        drawChart();
        return;
      }
      const slice = chartHit(event);
      if (!slice || slice.label === t('logger_chart_other', 'Other')) return;
      state.query = slice.label;
      $('filter-input').value = slice.label;
      state.action = 'all';
      state.type = 'all';
      $('action-filter').value = 'all';
      $('type-filter').value = 'all';
      showView('logger');
      applyFilter();
    });
    $('log-scroll-container')?.addEventListener('scroll', event => {
      const node = event.currentTarget,
        atBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 36;
      if (!atBottom && state.autoScroll) {
        state.autoScroll = false;
        $('btn-scroll')?.classList.remove('active');
        $('btn-scroll')?.setAttribute('aria-pressed', 'false');
      }
    });
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.activityLog) {
        state.entries = getEntries(changes.activityLog.newValue);
        updateDynamicFilters();
        applyFilter();
        updateDashboard();
      }
      if (changes.loggingEnabled) {
        state.logging = changes.loggingEnabled.newValue === true;
        updateLoggingControls();
      }
      const theme = changes['linkumori-theme']?.newValue;
      if (theme) {
        document.documentElement.dataset.theme = theme;
        globalThis.LinkumoriTheme?.syncBootstrapTheme?.(theme);
        drawChart();
      }
    });
    browser.tabs.onCreated?.addListener(updateDynamicFilters);
    browser.tabs.onRemoved?.addListener(updateDynamicFilters);
    browser.tabs.onUpdated?.addListener((_id, change) => {
      if (change.title !== undefined || change.url !== undefined) updateDynamicFilters();
    });
    window.addEventListener('resize', drawChart);
  }

  if (document.readyState === 'loading')
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        bind();
        void load().then(listenPort);
      },
      { once: true }
    );
  else {
    bind();
    void load().then(listenPort);
  }
})();
