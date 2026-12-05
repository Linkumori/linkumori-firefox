/*
 * Linkumori — src/background/linkumori_rule_pipeline.js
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
 * CLN 1.0 ordered rule resolution and duplicate handling.
 */
(function (root) {
  'use strict';
  const sections = ['rawRules', 'rules', 'referral'];
  const asRule = entry =>
    typeof entry === 'string' ? { matchPattern: entry } : entry && typeof entry === 'object' ? entry : {};
  function isFilter(text) {
    return /\$removeparam(?:=|,|$)/i.test(String(text || ''));
  }
  function isRawException(text) {
    return String(text || '').startsWith('@@') && !!root.LinkumoriRemoveParam?.splitScopedRawRule(String(text || ''));
  }
  function getId(provider, section, index, rule) {
    if (rule.id) return rule.id;
    try {
      return root.LinkumoriRuleIds.assignProviderRuleIds(provider)[section]?.[index]?.id || '';
    } catch (_) {
      return '';
    }
  }
  function identity(section, text) {
    return `${section === 'rawRules' ? 'raw' : 'field'}\u0000${text}`;
  }
  function resolve(group) {
    const active = group.filter(item => item.rule.active !== false);
    if (!active.length) return null;
    const winner = active[active.length - 1];
    const first = active[0];
    let order = null,
      position = first;
    if (Object.prototype.hasOwnProperty.call(winner.rule, 'order')) {
      order = Number.isFinite(winner.rule.order) ? winner.rule.order : null;
      if (order !== null) position = winner;
    } else {
      for (let index = active.length - 2; index >= 0; index--) {
        if (Object.prototype.hasOwnProperty.call(active[index].rule, 'order')) {
          order = Number.isFinite(active[index].rule.order) ? active[index].rule.order : null;
          break;
        }
      }
    }
    const activationIds = [];
    for (const item of active) {
      for (const id of [item.id, ...(Array.isArray(item.rule.aliases) ? item.rule.aliases : [])])
        if (id && !activationIds.includes(id)) activationIds.push(id);
    }
    return {
      ...winner,
      order,
      rank: position.rank,
      index: position.index,
      activationIds,
      replacedIds: activationIds.filter(id => id !== winner.id),
      winnerIndex: winner.index
    };
  }
  function compare(a, b) {
    const aGroup = Number.isFinite(a.order) ? 0 : 1;
    const bGroup = Number.isFinite(b.order) ? 0 : 1;
    return (
      a.stage - b.stage ||
      aGroup - bGroup ||
      (aGroup === 0 ? a.order - b.order : 0) ||
      a.rank - b.rank ||
      a.index - b.index
    );
  }
  function entries(provider = {}, includeReferral = true) {
    const definitions = { raw: new Map(), plain: new Map(), referral: new Map() };
    const add = (section, rank, groupName) => {
      (Array.isArray(provider[section]) ? provider[section] : []).forEach((entry, index) => {
        const rule = asRule(entry),
          text = String(rule.matchPattern || '');
        if (!text || isFilter(text) || (section === 'rawRules' && isRawException(text))) return;
        const key = identity(section, text);
        const bucket = definitions[groupName];
        if (!bucket.has(key)) bucket.set(key, []);
        bucket.get(key).push({
          section,
          rule,
          text,
          rank,
          index,
          id: getId(provider, section, index, rule),
          stage: section === 'rawRules' ? 0 : 1
        });
      });
    };
    add('rawRules', 0, 'raw');
    (Array.isArray(provider.rules) ? provider.rules : []).forEach((entry, index) => {
      const rule = asRule(entry),
        text = String(rule.matchPattern || '');
      if (!text || isFilter(text)) return;
      const groupName = rule.referral === true ? 'referral' : 'plain';
      const key = identity('rules', text),
        bucket = definitions[groupName];
      if (!bucket.has(key)) bucket.set(key, []);
      bucket.get(key).push({
        section: 'rules',
        rule,
        text,
        rank: groupName === 'plain' ? 0 : 1,
        index,
        id: getId(provider, 'rules', index, rule),
        stage: 1
      });
    });
    (Array.isArray(provider.referral) ? provider.referral : []).forEach((entry, index) => {
      const rule = asRule(entry),
        text = String(rule.matchPattern || '');
      if (!text || isFilter(text)) return;
      const key = identity('rules', text),
        bucket = definitions.referral;
      if (!bucket.has(key)) bucket.set(key, []);
      bucket.get(key).push({
        section: 'referral',
        rule,
        text,
        rank: 2,
        index,
        id: getId(provider, 'referral', index, rule),
        stage: 1
      });
    });
    const output = [];
    const appendGroups = (groups, type) =>
      groups.forEach(group => {
        const resolved = resolve(group);
        if (!resolved) return;
        if (!includeReferral && type === 'referral') return;
        if (includeReferral && type === 'field') {
          const referral = definitions.referral.get(group[0] && identity('rules', group[0].text));
          if (referral?.some(item => item.rule.active !== false)) return;
        }
        output.push({ ...resolved, stage: type === 'raw' ? 0 : 1, referral: type === 'referral' });
      });
    appendGroups(definitions.raw.values(), 'raw');
    appendGroups(definitions.plain.values(), 'field');
    if (includeReferral) {
      for (const [key, group] of definitions.referral) {
        const plain = definitions.plain.get(key) || [];
        const merged = plain.concat(group);
        const resolved = resolve(merged);
        if (resolved) output.push({ ...resolved, stage: 1, referral: true });
      }
    }
    return output.sort(compare).map((entry, position) => ({
      ...entry,
      sortKey: [
        entry.stage,
        Number.isFinite(entry.order) ? 0 : 1,
        Number.isFinite(entry.order) ? entry.order : null,
        entry.rank,
        entry.index
      ],
      position
    }));
  }
  function removeParamEntries(provider = {}) {
    const entries = [];
    for (const section of ['rules', 'referral'])
      for (const [index, raw] of (Array.isArray(provider[section]) ? provider[section] : []).entries()) {
        const rule = asRule(raw),
          text = String(rule.matchPattern || '');
        if (isFilter(text))
          entries.push({
            section,
            rule,
            text,
            referral: section === 'referral' || rule.referral === true,
            index
          });
      }
    return entries;
  }
  root.LinkumoriRulePipeline = Object.freeze({
    entries,
    removeParamEntries,
    compare,
    resolve,
    isFilter,
    isRawException
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
