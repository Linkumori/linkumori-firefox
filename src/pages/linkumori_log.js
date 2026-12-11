/*
 * Linkumori — src/pages/linkumori_log.js
 * Copyright (c) 2025–2026 Subham Mahesh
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
 * Linkumori activity dashboard and live log viewer.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MAX_ENTRIES = 5000;
  const ACTIONS = ['modified', 'redirected', 'blocked', 'allowed', 'info'];
  const BUCKETS = 32;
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
    port: null,
    selectedRow: null,
    toastTimer: 0,
    renderQueued: false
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
  const num = value => globalThis.LinkumoriI18n?.localizeNumbers?.(String(value)) || Number(value || 0).toLocaleString();
  const localDigits = text => globalThis.LinkumoriI18n?.localizeNumbers?.(text) || text;

  function el(tag, className = '', text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }
  function stripLeadingSymbol(value) {
    const text = String(value || '').trim();
    const space = text.indexOf(' ');
    return space > 0 && !/[\p{L}\p{N}]/u.test(text.slice(0, space)) ? text.slice(space + 1).trim() : text;
  }

  function normalizeEntry(raw = {}) {
    const before = String(raw.before ?? raw.url ?? '');
    const after = String(raw.after ?? raw.cleanedURL ?? raw.cleanedUrl ?? before);
    const provider = String(raw.providerName ?? raw.provider ?? '');
    const pattern = String(raw.patternValue ?? raw.pattern ?? '');
    const type = String(raw.requestType ?? raw.type ?? '');
    const method = String(raw.requestMethod ?? raw.method ?? '');
    let action = String(raw.action || '');
    if (action === 'cleaned' || action === 'removeparam') action = 'modified';
    if (action === 'redirect') action = 'redirected';
    if (action === 'block') action = 'blocked';
    if (!ACTIONS.includes(action)) {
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
  const entryKey = entry =>
    [entry.time, entry.tabId, entry.action, entry.rule, entry.before, entry.after].join('\u0001');
  const toEntries = value => (Array.isArray(value) ? value.slice(-MAX_ENTRIES).map(normalizeEntry) : []);
  const ruleLabel = rule => String(rule || '').replace(/^log_/, '');

  function parseUrl(value) {
    try {
      return new URL(value);
    } catch (_) {
      return null;
    }
  }
  function hostOf(value) {
    return parseUrl(value)?.hostname.toLowerCase() || '';
  }
  function queryPairs(url) {
    if (!url) return [];
    return url.search
      .replace(/^\?/, '')
      .split('&')
      .filter(Boolean)
      .map(raw => {
        const at = raw.indexOf('=');
        const decode = text => {
          try {
            return decodeURIComponent(text.replace(/\+/g, ' '));
          } catch (_) {
            return text;
          }
        };
        return { raw, key: decode(at < 0 ? raw : raw.slice(0, at)), value: decode(at < 0 ? '' : raw.slice(at + 1)) };
      });
  }
  function removedParts(entry) {
    if (entry.before === entry.after) return [];
    const before = parseUrl(entry.before);
    const after = parseUrl(entry.after);
    if (!before || !after || before.origin + before.pathname !== after.origin + after.pathname) return [];
    const kept = new Set(queryPairs(after).map(pair => `${pair.key}\u0000${pair.value}`));
    const removed = queryPairs(before).filter(pair => !kept.has(`${pair.key}\u0000${pair.value}`));
    const parts = removed.map(pair => (pair.value ? `${pair.key}=${pair.value}` : pair.key));
    if (before.hash && before.hash !== after.hash) parts.push(before.hash);
    return parts;
  }
  function removedRawSet(entry) {
    const after = parseUrl(entry.after);
    const kept = new Set(queryPairs(after).map(pair => `${pair.key}\u0000${pair.value}`));
    return new Set(
      queryPairs(parseUrl(entry.before))
        .filter(pair => !kept.has(`${pair.key}\u0000${pair.value}`))
        .map(pair => pair.raw)
    );
  }

  function clock(value) {
    const date = new Date(Number(value));
    if (!Number.isFinite(date.getTime())) return '';
    return localDigits(
      [date.getHours(), date.getMinutes(), date.getSeconds()].map(part => String(part).padStart(2, '0')).join(':')
    );
  }
  function shortDateTime(value) {
    const time = Number(value);
    if (!Number.isFinite(time)) return '';
    try {
      const i18n = globalThis.LinkumoriI18n;
      if (i18n?.isReady?.() && typeof i18n.formatDateTime === 'function')
        return i18n.formatDateTime(time, { dateStyle: 'short', timeStyle: 'short' });
    } catch (_) {}
    return new Date(time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  }
  function fullDateTime(value) {
    if (!Number.isFinite(Number(value))) return '';
    try {
      return globalThis.LinkumoriI18n?.formatTimestamp?.(Number(value)) || new Date(Number(value)).toLocaleString();
    } catch (_) {
      return new Date(Number(value)).toLocaleString();
    }
  }
  const actionLabel = action => t(`logger_action_${action}`, action);
  function badge(action) {
    return el('span', `badge act-${action}`, actionLabel(action));
  }

  function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const value = t(node.dataset.i18n, '');
      if (value) node.textContent = node.classList.contains('btn-label') ? stripLeadingSymbol(value) : value;
    });
    document.querySelectorAll('[data-logger-text]').forEach(node => {
      const value = t(node.dataset.loggerText, node.textContent || '');
      node.textContent = node.classList.contains('btn-label') ? stripLeadingSymbol(value) : value;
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
    document.querySelectorAll('[data-logger-aria]').forEach(node => {
      node.setAttribute('aria-label', t(node.dataset.loggerAria, node.getAttribute('aria-label') || ''));
    });
  }

  function toast(message) {
    const node = $('logger-toolbar-status');
    if (!node) return;
    node.textContent = message;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      node.textContent = '';
    }, 4500);
  }
  function showError(error) {
    toast(error?.message || String(error));
    console.error('[Linkumori log]', error);
  }

  function renderLogging() {
    const button = $('btn-logging');
    if (button) {
      button.setAttribute('aria-pressed', String(state.logging));
      const label = button.querySelector('.btn-label');
      if (label)
        label.textContent = stripLeadingSymbol(
          t(
            state.logging ? 'logger_btn_logging_on' : 'logger_btn_logging_off',
            state.logging ? 'Logging on' : 'Logging off'
          )
        );
      let title = t(
        state.logging ? 'logger_btn_logging_on_title' : 'logger_btn_logging_off_title',
        state.logging ? 'Logging is on. Click to switch it off.' : 'Logging is off. Click to switch it on.'
      );
      if (!state.port) title += ` ${t('log_status_disconnected', 'Live updates are not connected.')}`;
      button.title = title;
      button.setAttribute('aria-label', title);
    }
    $('live-dot')?.classList.toggle('disconnected', !state.port);
    const banner = $('logging-banner');
    if (banner) banner.hidden = state.logging;
  }

  function showView(name) {
    const dashboard = name === 'dashboard';
    $('dashboard-view')?.classList.toggle('active', dashboard);
    $('logger-view')?.classList.toggle('active', !dashboard);
    $('nav-dashboard')?.classList.toggle('active', dashboard);
    $('nav-logger')?.classList.toggle('active', !dashboard);
    $('nav-dashboard')?.setAttribute('aria-current', dashboard ? 'page' : 'false');
    $('nav-logger')?.setAttribute('aria-current', dashboard ? 'false' : 'page');
    try {
      localStorage.setItem('linkumori-log-view', dashboard ? 'dashboard' : 'logger');
    } catch (_) {}
    if (dashboard) renderTimeline();
    else if (state.autoScroll) scrollToBottom();
  }
  function savedView() {
    let value = '';
    try {
      value = localStorage.getItem('linkumori-log-view') || '';
    } catch (_) {}
    return value === 'logger' || value === 'logs' ? 'logger' : 'dashboard';
  }

  function matches(entry, ignoreAction = false) {
    const q = state.query.trim().toLowerCase();
    if (
      q &&
      ![entry.rule, entry.provider, entry.pattern, entry.before, entry.after, entry.type, entry.method, entry.action]
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (state.tab !== 'all' && String(entry.tabId) !== state.tab) return false;
    if (state.type !== 'all' && entry.type !== state.type) return false;
    if (!ignoreAction && state.action !== 'all' && entry.action !== state.action) return false;
    return true;
  }

  function renderActionChips() {
    const box = $('action-filter');
    if (!box) return;
    const counts = new Map(ACTIONS.map(action => [action, 0]));
    let total = 0;
    state.entries.forEach(entry => {
      if (!matches(entry, true)) return;
      total++;
      counts.set(entry.action, (counts.get(entry.action) || 0) + 1);
    });
    const chip = (value, label, count) => {
      const button = el('button', `chip${value === 'all' ? '' : ` act-${value}`}`);
      button.type = 'button';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(state.action === value));
      button.tabIndex = state.action === value ? 0 : -1;
      button.dataset.value = value;
      if (value !== 'all') button.append(el('span', 'chip-dot'));
      button.append(el('span', '', label), el('span', 'chip-count', num(count)));
      return button;
    };
    const chips = [chip('all', t('logger_filter_all', 'All'), total)];
    ACTIONS.forEach(action => {
      if (counts.get(action) || state.action === action) chips.push(chip(action, actionLabel(action), counts.get(action)));
    });
    const focused = box.contains(document.activeElement) ? document.activeElement.dataset.value : null;
    box.replaceChildren(...chips);
    if (focused) box.querySelector(`[data-value="${focused}"]`)?.focus();
  }

  function updateCount() {
    const total = state.entries.length;
    const shown = state.filtered.length;
    const label = t('logger_status_entries', 'entries');
    let text = shown !== total ? `${num(shown)} / ${num(total)} ${label}` : `${num(total)} ${label}`;
    if (state.grouped)
      text += ` · ${t('logger_status_rules', '$1 rule(s)', [num(groupEntries(state.filtered).length)])}`;
    if ($('status-bar')) $('status-bar').textContent = text;
    if ($('empty-state')) $('empty-state').hidden = shown !== 0;
  }

  function urlCell(entry) {
    const cell = el('td', 'cell-url');
    const shown = entry.before || entry.after;
    const url = parseUrl(shown);
    cell.title = shown;
    if (url) {
      cell.append(
        el('span', 'url-host', url.hostname),
        el('span', 'url-path', `${url.pathname}${url.search}` || '/')
      );
    } else {
      cell.append(el('span', 'url-path', shown));
    }
    const removed = removedParts(entry);
    if (removed.length) {
      const chips = el('div', 'param-chips');
      removed.slice(0, 4).forEach(part => chips.append(el('span', 'param', part)));
      if (removed.length > 4) chips.append(el('span', 'param-more', `+${num(removed.length - 4)}`));
      cell.append(chips);
    } else if (entry.action === 'redirected' && entry.after && entry.after !== entry.before) {
      const target = parseUrl(entry.after);
      cell.append(el('span', 'url-path', `→ ${target ? target.hostname + target.pathname : entry.after}`));
    }
    return cell;
  }
  function makeRow(entry) {
    const row = el('tr');
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', `${actionLabel(entry.action)}: ${ruleLabel(entry.rule)} ${entry.before}`);
    const time = el('td', 'cell-time', clock(entry.time));
    time.title = fullDateTime(entry.time);
    const action = el('td');
    action.append(badge(entry.action));
    const rule = el('td', 'cell-rule');
    rule.title = `${entry.rule}${entry.provider ? ` · ${entry.provider}` : ''}`;
    rule.append(el('span', 'rule-name', ruleLabel(entry.rule) || '—'));
    if (entry.provider) rule.append(el('span', 'rule-provider', entry.provider));
    const type = el('td', 'cell-type');
    if (entry.method) type.append(el('span', 'method', entry.method.toUpperCase()));
    type.append(document.createTextNode(entry.type));
    row.append(time, action, urlCell(entry), rule, type);
    const open = () => void showEntryDetail(entry, row);
    row.addEventListener('click', open);
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
    return row;
  }

  function groupEntries(entries) {
    const groups = new Map();
    entries.forEach(entry => {
      const key = `${entry.provider}\u0000${entry.rule}`;
      let group = groups.get(key);
      if (!group) {
        group = { key, rule: entry.rule, provider: entry.provider, entries: [], actions: new Set(), types: new Set(), tabs: new Set(), lastSeen: 0 };
        groups.set(key, group);
      }
      group.entries.push(entry);
      group.actions.add(entry.action);
      if (entry.type) group.types.add(entry.type);
      if (entry.tabId >= 0) group.tabs.add(entry.tabId);
      group.lastSeen = Math.max(group.lastSeen, entry.time);
    });
    return [...groups.values()]
      .map(group => ({ ...group, actions: [...group.actions], types: [...group.types] }))
      .sort((a, b) => b.entries.length - a.entries.length || b.lastSeen - a.lastSeen);
  }
  function makeGroupRow(group, most) {
    const row = el('tr');
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.setAttribute('aria-label', `${ruleLabel(group.rule)}, ${group.entries.length}`);
    const rule = el('td', 'cell-rule');
    rule.title = group.rule;
    rule.append(el('span', 'rule-name', ruleLabel(group.rule) || '—'));
    if (group.provider) rule.append(el('span', 'rule-provider', group.provider));
    const hits = el('td');
    const wrap = el('div', 'hits');
    const bar = el('span', 'rank-bar');
    const fill = el('span');
    fill.style.width = `${Math.max(4, (group.entries.length / most) * 100)}%`;
    bar.append(fill);
    wrap.append(el('span', '', num(group.entries.length)), bar);
    hits.append(wrap);
    const actions = el('td');
    group.actions.forEach(action => actions.append(badge(action)));
    const types = el('td', 'cell-type', group.types.join(', '));
    const seen = el('td', 'cell-time', clock(group.lastSeen));
    seen.title = fullDateTime(group.lastSeen);
    row.append(rule, hits, actions, types, seen);
    const open = () => void showGroupDetail(group, row);
    row.addEventListener('click', open);
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
    return row;
  }

  function renderRows() {
    const list = $('log-tbody');
    const grouped = $('group-tbody');
    if (!list || !grouped) return;
    $('log-table').hidden = state.grouped;
    $('group-table').hidden = !state.grouped;
    const fragment = document.createDocumentFragment();
    if (state.grouped) {
      const groups = groupEntries(state.filtered);
      const most = groups[0]?.entries.length || 1;
      groups.forEach(group => fragment.append(makeGroupRow(group, most)));
      list.replaceChildren();
      grouped.replaceChildren(fragment);
    } else {
      state.filtered.forEach(entry => fragment.append(makeRow(entry)));
      grouped.replaceChildren();
      list.replaceChildren(fragment);
      if (state.autoScroll) scrollToBottom();
    }
  }

  function applyFilter() {
    state.filtered = state.entries.filter(entry => matches(entry));
    renderActionChips();
    renderRows();
    updateCount();
  }
  function scheduleRender() {
    if (state.renderQueued) return;
    state.renderQueued = true;
    requestAnimationFrame(() => {
      state.renderQueued = false;
      applyFilter();
      renderDashboard();
    });
  }
  function scrollToBottom() {
    const box = $('log-scroll-container');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function countsBy(entries, pick) {
    const counts = new Map();
    entries.forEach(entry => {
      const value = pick(entry);
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  function renderRanking(id, ranked, display = value => value) {
    const list = $(id);
    if (!list) return;
    const top = ranked.slice(0, 8);
    const most = top[0]?.[1] || 1;
    if (!top.length) {
      list.replaceChildren(el('li', 'rank-empty', t(list.dataset.emptyKey, '—')));
      return;
    }
    list.replaceChildren(
      ...top.map(([value, count]) => {
        const item = el('li');
        const button = el('button', 'rank-item');
        button.type = 'button';
        button.title = value;
        const line = el('span', 'rank-row');
        line.append(el('span', 'rank-name', display(value)), el('span', 'rank-count', num(count)));
        const bar = el('span', 'rank-bar');
        const fill = el('span');
        fill.style.width = `${Math.max(3, (count / most) * 100)}%`;
        bar.append(fill);
        button.append(line, bar);
        button.addEventListener('click', () => focusLogsOn(list.dataset.filter, value));
        item.append(button);
        return item;
      })
    );
  }
  function focusLogsOn(kind, value) {
    state.action = 'all';
    if (kind === 'type') {
      state.type = value;
      state.query = '';
    } else {
      state.type = 'all';
      state.query = value;
    }
    if ($('filter-input')) $('filter-input').value = state.query;
    if ($('type-filter')) $('type-filter').value = state.type;
    showView('logger');
    applyFilter();
  }

  function renderDashboard() {
    const entries = state.entries;
    const put = (id, value) => {
      if ($(id)) $(id).textContent = typeof value === 'number' ? num(value) : value;
    };
    const distinct = pick => new Set(entries.map(pick).filter(Boolean)).size;
    put('stats-total-entries', entries.length);
    put('stats-changed-entries', entries.filter(entry => entry.action !== 'allowed' && entry.action !== 'info').length);
    put('stats-unique-domains', distinct(entry => hostOf(entry.before || entry.after)));
    put('stats-unique-rules', distinct(entry => entry.rule));
    put('stats-unique-providers', distinct(entry => entry.provider));
    put('stats-unique-methods', distinct(entry => entry.method));
    put('stats-unique-resource-types', distinct(entry => entry.type));
    const times = entries.map(entry => entry.time).filter(Number.isFinite);
    put('stats-earliest', times.length ? shortDateTime(Math.min(...times)) : '—');
    put('stats-latest', times.length ? shortDateTime(Math.max(...times)) : '—');
    renderRanking('stats-top-rules', countsBy(entries, entry => entry.rule), ruleLabel);
    renderRanking('stats-top-domains', countsBy(entries, entry => hostOf(entry.before || entry.after)));
    renderRanking('stats-top-providers', countsBy(entries, entry => entry.provider));
    renderRanking('stats-top-resource-types', countsBy(entries, entry => entry.type));
    renderRanking('stats-top-methods', countsBy(entries, entry => entry.method.toUpperCase()));
    renderTimeline();
  }

  function svg(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, String(value)));
    return node;
  }
  function renderTimeline() {
    const box = $('timeline-chart');
    const empty = $('timeline-empty');
    const legend = $('timeline-legend');
    if (!box || !empty || !legend) return;
    const entries = state.entries;
    empty.hidden = entries.length > 0;
    box.hidden = entries.length === 0;
    const totals = new Map(ACTIONS.map(action => [action, 0]));
    entries.forEach(entry => totals.set(entry.action, totals.get(entry.action) + 1));
    legend.replaceChildren(
      ...ACTIONS.filter(action => totals.get(action)).map(action => {
        const item = el('li', `act-${action}`);
        item.append(el('span', 'swatch'));
        const text = el('span', '', `${actionLabel(action)} ${num(totals.get(action))}`);
        text.style.color = 'var(--lg-text-2)';
        item.append(text);
        return item;
      })
    );
    if (!entries.length || !$('dashboard-view')?.classList.contains('active')) return;

    const width = Math.max(320, box.clientWidth || 800);
    const height = 200;
    const pad = { left: 36, right: 8, top: 8, bottom: 24 };
    const times = entries.map(entry => entry.time);
    let start = Math.min(...times);
    let end = Math.max(...times);
    if (end - start < 60000) {
      start -= 30000;
      end += 30000;
    }
    const step = (end - start) / BUCKETS;
    const buckets = Array.from({ length: BUCKETS }, (_, index) => ({
      from: start + index * step,
      counts: new Map(ACTIONS.map(action => [action, 0])),
      total: 0
    }));
    entries.forEach(entry => {
      const index = Math.min(BUCKETS - 1, Math.floor((entry.time - start) / step));
      const bucket = buckets[index];
      bucket.counts.set(entry.action, bucket.counts.get(entry.action) + 1);
      bucket.total++;
    });
    const most = Math.max(1, ...buckets.map(bucket => bucket.total));
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const slot = plotW / BUCKETS;
    const barW = Math.max(2, slot * 0.72);
    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img' });
    chart.setAttribute(
      'aria-label',
      `${t('log_activity_over_time', 'Activity over time')}: ${num(entries.length)} ${t('logger_status_entries', 'entries')}, ${shortDateTime(start)} – ${shortDateTime(end)}`
    );
    [0, 0.5, 1].forEach(share => {
      const y = pad.top + plotH * (1 - share);
      chart.append(svg('line', { class: 'grid', x1: pad.left, x2: width - pad.right, y1: y, y2: y }));
      const label = svg('text', { class: 'axis', x: pad.left - 6, y: y + 4, 'text-anchor': 'end' });
      label.textContent = num(Math.round(most * share));
      chart.append(label);
    });
    const span = end - start;
    const stamp = value => (span > 86400000 ? shortDateTime(value) : clock(value).slice(0, 5));
    [
      [start, 'start', pad.left],
      [start + span / 2, 'middle', pad.left + plotW / 2],
      [end, 'end', width - pad.right]
    ].forEach(([value, anchor, x]) => {
      const label = svg('text', { class: 'axis', x, y: height - 6, 'text-anchor': anchor });
      label.textContent = stamp(value);
      chart.append(label);
    });
    buckets.forEach((bucket, index) => {
      if (!bucket.total) return;
      const x = pad.left + index * slot + (slot - barW) / 2;
      let y = pad.top + plotH;
      const group = svg('g');
      const title = svg('title');
      title.textContent = `${stamp(bucket.from)} – ${stamp(bucket.from + step)}: ${num(bucket.total)} (${ACTIONS.filter(
        action => bucket.counts.get(action)
      )
        .map(action => `${actionLabel(action)} ${num(bucket.counts.get(action))}`)
        .join(', ')})`;
      group.append(title);
      ACTIONS.forEach(action => {
        const count = bucket.counts.get(action);
        if (!count) return;
        const h = (count / most) * plotH;
        y -= h;
        group.append(
          svg('rect', { class: `bar act-${action}`, x, y, width: barW, height: Math.max(1, h), rx: 2, fill: 'currentColor' })
        );
      });
      chart.append(group);
    });
    box.replaceChildren(chart);
  }

  function addOption(select, value, label = value) {
    if (!select || [...select.options].some(option => option.value === value)) return;
    const option = el('option', '', label);
    option.value = value;
    select.append(option);
  }
  function updateDynamicFilters() {
    const typeSelect = $('type-filter');
    [...new Set(state.entries.map(entry => entry.type).filter(Boolean))].sort().forEach(value => addOption(typeSelect, value));
    if (typeSelect) typeSelect.value = state.type;
    const tabSelect = $('tab-filter');
    if (!tabSelect || !browser.tabs?.query) return;
    const current = state.tab;
    browser.tabs
      .query({})
      .then(tabs => {
        const options = new Map([...tabSelect.options].map(option => [option.value, option]));
        tabs
          .filter(item => Number.isInteger(item.id))
          .sort((a, b) => a.id - b.id)
          .forEach(item => {
            const label = `[${item.id}] ${(item.title || hostOf(item.url) || `Tab ${item.id}`).slice(0, 55)}`;
            const value = String(item.id);
            if (options.has(value)) options.get(value).textContent = label;
            else addOption(tabSelect, value, label);
          });
        const open = new Set(tabs.map(item => String(item.id)));
        [...tabSelect.options].slice(1).forEach(option => {
          if (!open.has(option.value)) option.remove();
        });
        state.tab = [...tabSelect.options].some(option => option.value === current) ? current : 'all';
        tabSelect.value = state.tab;
        if (state.tab !== current) applyFilter();
      })
      .catch(() => {});
  }

  function openDrawer(title, row) {
    state.selectedRow?.classList.remove('selected');
    state.selectedRow = row || null;
    row?.classList.add('selected');
    $('detail-title').textContent = title;
    $('detail-panel').hidden = false;
    $('detail-scrim').hidden = false;
    $('detail-close')?.focus();
  }
  function closeDrawer() {
    if ($('detail-panel').hidden) return;
    $('detail-panel').hidden = true;
    $('detail-scrim').hidden = true;
    const row = state.selectedRow;
    row?.classList.remove('selected');
    state.selectedRow = null;
    if (row?.isConnected) row.focus();
  }
  function block(title, content) {
    const section = el('section', 'detail-block');
    section.append(el('h3', '', title), content);
    return section;
  }
  function urlBox(entry, which) {
    const box = el('div', `url-box is-${which}`);
    const value = which === 'before' ? entry.before : entry.after;
    const url = which === 'before' ? parseUrl(value) : null;
    const removed = url ? removedRawSet(entry) : new Set();
    if (!url || !removed.size) {
      box.textContent = value;
      return box;
    }
    const queryAt = value.indexOf('?');
    const hashAt = value.indexOf('#', queryAt);
    const head = value.slice(0, queryAt + 1);
    const query = value.slice(queryAt + 1, hashAt < 0 ? undefined : hashAt);
    const tail = hashAt < 0 ? '' : value.slice(hashAt);
    box.append(document.createTextNode(head));
    query.split('&').forEach((part, index) => {
      if (index) box.append(document.createTextNode('&'));
      box.append(removed.has(part) ? el('mark', '', part) : document.createTextNode(part));
    });
    if (tail) box.append(entry.after.includes(tail) ? document.createTextNode(tail) : el('mark', '', tail));
    return box;
  }
  function detailGrid(rows) {
    const list = el('dl', 'detail-grid');
    rows.forEach(([label, value, mono]) => {
      if (value === undefined || value === null || value === '') return;
      list.append(el('dt', '', label), el('dd', mono ? 'mono' : '', value));
    });
    return list;
  }
  async function showEntryDetail(entry, row) {
    const body = $('detail-panel-inner');
    body.replaceChildren();
    const summary = el('div', 'detail-summary');
    summary.append(badge(entry.action), el('span', '', fullDateTime(entry.time)));
    body.append(summary);
    const changed = entry.before !== entry.after;
    body.append(block(t('logger_detail_before', 'Before'), urlBox(entry, 'before')));
    if (changed) body.append(block(t('logger_detail_after', 'After'), urlBox(entry, 'after')));
    const removed = removedParts(entry);
    if (removed.length) {
      const chips = el('div', 'param-chips');
      removed.forEach(part => chips.append(el('span', 'param', part)));
      body.append(block(t('log_removed_params', 'Removed parameters'), chips));
    }
    body.append(
      detailGrid([
        [t('label_rule', 'Rule'), entry.rule, true],
        [t('label_provider', 'Provider'), entry.provider],
        [t('label_pattern', 'Pattern'), entry.pattern, true],
        [t('label_type', 'Type'), entry.type],
        [t('label_method', 'Method'), entry.method.toUpperCase()],
        [t('logger_detail_tabs', 'Tab'), entry.tabId >= 0 ? num(entry.tabId) : ''],
        [t('log_detail_cname', 'CNAME target'), entry.cname || entry.aliasURL || '', true]
      ])
    );
    openDrawer(t('logger_detail_title', 'Entry detail'), row);
    await showRuleActions(entry, () => showEntryDetail(entry, row));
  }
  async function showGroupDetail(group, row) {
    const body = $('detail-panel-inner');
    body.replaceChildren();
    const summary = el('div', 'detail-summary');
    group.actions.forEach(action => summary.append(badge(action)));
    body.append(summary);
    body.append(
      detailGrid([
        [t('label_rule', 'Rule'), group.rule, true],
        [t('label_provider', 'Provider'), group.provider],
        [t('logger_col_hits', 'Hits'), num(group.entries.length)],
        [t('label_type', 'Type'), group.types.join(', ')],
        [t('logger_detail_tabs', 'Tabs'), num(group.tabs.size)],
        [t('logger_col_last_seen', 'Last seen'), fullDateTime(group.lastSeen)]
      ])
    );
    const list = el('ul', 'url-list');
    group.entries
      .slice(-200)
      .reverse()
      .forEach(entry => {
        const item = el('li', '', entry.before);
        if (entry.after && entry.after !== entry.before) item.append(el('span', 'arrow', `→ ${entry.after}`));
        list.append(item);
      });
    body.append(block(t('logger_detail_all_urls', 'URLs ($1)', [num(group.entries.length)]), list));
    openDrawer(t('logger_detail_group_title', 'Rule detail'), row);
    await showRuleActions(group.entries[group.entries.length - 1], () => showGroupDetail(group, row));
  }
  async function showRuleActions(entry, refresh) {
    const actions = $('detail-actions');
    actions.replaceChildren();
    const report = el('button', 'btn', t('logger_report_rule', 'Report it'));
    report.type = 'button';
    report.addEventListener('click', () => void openReport(entry));
    const identity = entry.provider
      ? { providerName: entry.provider, ruleId: entry.rule, matchPattern: entry.matchPattern || entry.rule, section: entry.section || '' }
      : null;
    if (!identity) {
      actions.append(report);
      return;
    }
    let ruleState = null;
    try {
      ruleState = await send('getTroubleshooterRuleState', [identity]);
    } catch (_) {}
    if (!ruleState?.available) {
      actions.append(el('span', 'rule-state', t('logger_rule_unavailable', 'This rule cannot be switched from here.')), report);
      return;
    }
    const status = el(
      'span',
      `rule-state${ruleState.enabled ? '' : ' state-off'}`,
      t(ruleState.enabled ? 'logger_rule_on' : 'logger_rule_off', ruleState.enabled ? 'Rule is on' : 'Rule is switched off')
    );
    const toggle = el(
      'button',
      `btn ${ruleState.enabled ? 'btn-danger' : 'btn-solid'}`,
      t(ruleState.enabled ? 'logger_rule_disable' : 'logger_rule_enable', ruleState.enabled ? 'Switch rule off' : 'Switch rule on')
    );
    toggle.type = 'button';
    toggle.addEventListener('click', async () => {
      toggle.disabled = true;
      try {
        const changed = await send('setTroubleshooterRuleEnabled', [identity, !ruleState.enabled]);
        if (!changed?.success) throw new Error(changed?.error || t('logger_rule_failed', 'Could not change the rule.'));
        toast(
          t(
            ruleState.enabled ? 'logger_rule_disabled_done' : 'logger_rule_enabled_done',
            ruleState.enabled ? 'Rule switched off. Reload the page to check.' : 'Rule switched back on.',
            [ruleState.label || entry.rule]
          )
        );
        await refresh();
      } catch (error) {
        toast(error.message || t('logger_rule_failed', 'Could not change the rule.'));
        toggle.disabled = false;
      }
    });
    actions.append(status, toggle, report);
  }
  async function openReport(entry) {
    const pageUrl = entry.before || '';
    const url = new URL(browser.runtime.getURL('ui/html/report.html'), location.href);
    if (pageUrl) url.searchParams.set('url', pageUrl);
    if (entry.rule) url.searchParams.set('affectedRule', entry.rule);
    if (entry.provider) url.searchParams.set('affectedProvider', entry.provider);
    url.searchParams.set('troubleshooterContext', `Activity log: ${entry.rule} (${entry.provider}) changed ${pageUrl}`.slice(0, 1500));
    await browser.tabs.create({ url: url.toString() });
  }

  function exportLog() {
    const file = new Blob([JSON.stringify({ exportDate: new Date().toISOString(), activityLog: state.entries }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(file);
    const anchor = el('a');
    anchor.href = url;
    anchor.download = `linkumori-log-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t('logger_exported', 'Exported $1 entries.', [num(state.entries.length)]));
  }
  async function copySummary() {
    const summary = [
      `Linkumori activity log (${state.filtered.length} visible / ${state.entries.length} total)`,
      `Logging: ${state.logging ? 'on' : 'off'}`,
      ...state.filtered
        .slice(-100)
        .map(entry => `${new Date(entry.time).toISOString()}\t${entry.action}\t${entry.provider}\t${entry.rule}\t${entry.before}\t${entry.after}`)
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      toast(t('logger_summary_copied', 'Summary copied.'));
    } catch (_) {
      toast(t('logger_summary_copy_failed', 'Could not copy the summary.'));
    }
  }
  async function resetSavedLog() {
    const question = t('log_html_reset_confirm', 'Delete the saved URL activity log?');
    const confirmed = await (modal?.confirm?.(question, { title: t('button_reset', 'Reset') }) ??
      Promise.resolve(window.confirm(question)));
    if (!confirmed) return;
    try {
      await send('setSetting', ['activityLog', []]);
      state.entries = [];
      closeDrawer();
      applyFilter();
      renderDashboard();
      toast(t('logger_status_cleared', 'Log cleared.'));
    } catch (error) {
      showError(error);
    }
  }
  async function importLog(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.activityLog))
        throw new Error(t('log_html_import_error_invalid_format', 'The file must contain an activityLog array.'));
      state.entries = toEntries(data.activityLog);
      await send('setSetting', ['activityLog', state.entries]);
      updateDynamicFilters();
      applyFilter();
      renderDashboard();
      toast(t('logger_imported', 'Log imported.'));
    } catch (error) {
      await modal?.alert?.(`${t('log_html_import_error', 'Could not import the log.')}\n${error.message}`, {
        title: t('dialog_error_title', 'Error')
      });
      showError(error);
    } finally {
      if ($('import-log')) $('import-log').value = '';
    }
  }

  function setAutoScroll(on) {
    state.autoScroll = on;
    $('btn-scroll')?.classList.toggle('active', on);
    $('btn-scroll')?.setAttribute('aria-pressed', String(on));
    if (on) scrollToBottom();
  }

  function listenPort() {
    try {
      state.port = browser.runtime.connect({ name: 'linkumori-logger' });
      state.port.onMessage.addListener(payload => {
        if (!payload?.entry) return;
        const entry = normalizeEntry(payload.entry);
        const key = entryKey(entry);
        if (state.entries.some(item => entryKey(item) === key)) return;
        state.entries.push(entry);
        if (state.entries.length > MAX_ENTRIES) state.entries = state.entries.slice(-MAX_ENTRIES);
        if (entry.type && ![...($('type-filter')?.options || [])].some(option => option.value === entry.type))
          updateDynamicFilters();
        scheduleRender();
      });
      state.port.onDisconnect.addListener(() => {
        state.port = null;
        renderLogging();
        setTimeout(listenPort, 1800);
      });
    } catch (_) {
      state.port = null;
      setTimeout(listenPort, 1800);
    }
    renderLogging();
  }

  async function load() {
    try {
      await globalThis.LinkumoriI18n?.ready?.();
      applyTranslations();
      const [log, logging] = await Promise.all([send('getSetting', ['activityLog']), send('getSetting', ['loggingEnabled'])]);
      state.entries = toEntries(log);
      state.logging = logging === true;
      updateDynamicFilters();
      renderLogging();
      applyFilter();
      renderDashboard();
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
      state.logging = !state.logging;
      try {
        await send('setSetting', ['loggingEnabled', state.logging]);
        await send('saveAllSettings');
      } catch (error) {
        state.logging = !state.logging;
        showError(error);
        toast(t('logger_logging_toggle_failed', 'Could not change the logging setting.'));
      } finally {
        button.disabled = false;
        renderLogging();
      }
    });
    $('action-filter')?.addEventListener('click', event => {
      const chip = event.target.closest('.chip');
      if (!chip) return;
      state.action = chip.dataset.value;
      applyFilter();
    });
    $('action-filter')?.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const chips = [...$('action-filter').querySelectorAll('.chip')];
      const at = chips.indexOf(document.activeElement);
      if (at < 0) return;
      event.preventDefault();
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? chips.length - 1
            : (at + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + chips.length) % chips.length;
      state.action = chips[next].dataset.value;
      applyFilter();
      $('action-filter').querySelector(`[data-value="${state.action}"]`)?.focus();
    });
    $('filter-input')?.addEventListener('input', event => {
      state.query = event.target.value;
      applyFilter();
    });
    $('tab-filter')?.addEventListener('change', event => {
      state.tab = event.target.value;
      applyFilter();
    });
    $('type-filter')?.addEventListener('change', event => {
      state.type = event.target.value;
      applyFilter();
    });
    $('btn-group')?.addEventListener('click', () => {
      state.grouped = !state.grouped;
      $('btn-group').classList.toggle('active', state.grouped);
      $('btn-group').setAttribute('aria-pressed', String(state.grouped));
      closeDrawer();
      applyFilter();
    });
    $('btn-scroll')?.addEventListener('click', () => setAutoScroll(!state.autoScroll));
    $('log-scroll-container')?.addEventListener('scroll', event => {
      const box = event.currentTarget;
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 36;
      if (!atBottom && state.autoScroll) setAutoScroll(false);
    });
    $('btn-copy-summary')?.addEventListener('click', () => void copySummary());
    $('btn-export-live')?.addEventListener('click', exportLog);
    $('import-log')?.addEventListener('change', event => void importLog(event.target.files?.[0]));
    $('btn-clear')?.addEventListener('click', () => {
      state.entries = [];
      closeDrawer();
      applyFilter();
      renderDashboard();
    });
    $('reset-log-btn')?.addEventListener('click', () => void resetSavedLog());
    $('detail-close')?.addEventListener('click', closeDrawer);
    $('detail-scrim')?.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !$('detail-panel').hidden) {
        event.preventDefault();
        closeDrawer();
      }
    });
    browser.storage?.onChanged?.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.activityLog) {
        state.entries = toEntries(changes.activityLog.newValue);
        updateDynamicFilters();
        scheduleRender();
      }
      if (changes.loggingEnabled) {
        state.logging = changes.loggingEnabled.newValue === true;
        renderLogging();
      }
      const theme = changes['linkumori-theme']?.newValue;
      if (theme) {
        document.documentElement.dataset.theme = theme;
        globalThis.LinkumoriTheme?.syncBootstrapTheme?.(theme);
      }
    });
    browser.tabs?.onCreated?.addListener(updateDynamicFilters);
    browser.tabs?.onRemoved?.addListener(updateDynamicFilters);
    browser.tabs?.onUpdated?.addListener((_id, change) => {
      if (change.title !== undefined || change.url !== undefined) updateDynamicFilters();
    });
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(renderTimeline, 120);
    });
  }

  function start() {
    bind();
    void load().then(listenPort);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
