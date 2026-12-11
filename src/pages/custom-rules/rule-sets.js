/*
 * Linkumori — src/pages/custom-rules/rule-sets.js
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
 * Shared rule sets (src/shared/linkumori_rule_sets.js): a provider may use
 * { "include": "<name>" } in its rule lists. The extension writes them out
 * when it loads the custom rules, so the checks, the run order and the
 * tests here use the provider written out the same way, while the provider
 * is saved as written.
 */

import { ORDERABLE_RULE_LISTS } from './rule-syntax.js';
import { state } from './state.js';
import { i18n, isPlainObject } from './utils.js';

const ruleSetsLoaded = () => !!globalThis.LinkumoriRuleSets;

export function providerUsesRuleSets(provider) {
  return ruleSetsLoaded() && isPlainObject(provider) && LinkumoriRuleSets.fileUsesRuleSets({ providers: { provider } });
}

export function getCustomRuleSetsSource() {
  const rules = state.customRules;
  return {
    present: !!rules && Object.prototype.hasOwnProperty.call(rules, 'ruleSets'),
    ruleSets: rules ? rules.ruleSets : undefined
  };
}

export function expandProviderRuleSets(provider, providerName = '', source = getCustomRuleSetsSource()) {
  if (!providerUsesRuleSets(provider)) return { provider, origins: null, problems: [] };
  const label = providerName || 'Provider';
  const data = { providers: { provider } };
  if (source?.present) data.ruleSets = source.ruleSets;
  const ownPrefix = 'providers.provider.';
  const problems = LinkumoriRuleSets.findRuleSetProblems(data).errors.map(message =>
    message.startsWith(ownPrefix)
      ? `${label}: ${message.slice(ownPrefix.length)}`
      : i18n('custom_rules_editor_rule_set_invalid', message)
  );
  if (problems.length > 0) return { provider: null, origins: null, problems };

  const origins = {};
  for (const list of LinkumoriRuleSets.RULE_SET_SECTIONS) {
    if (!Array.isArray(provider[list])) continue;
    origins[list] = provider[list].flatMap((entry, index) =>
      LinkumoriRuleSets.isIncludeEntry(entry)
        ? data.ruleSets[entry.include].map(
            (_, setIndex) => `${list}[${index}] (ruleSets.${entry.include}[${setIndex}])`
          )
        : [`${list}[${index}]`]
    );
  }
  return { provider: LinkumoriRuleSets.expandRuleSets(data).providers.provider, origins, problems: [] };
}

export function providerHasOrderableIncludes(provider) {
  return (
    ruleSetsLoaded() &&
    isPlainObject(provider) &&
    ORDERABLE_RULE_LISTS.some(
      list => Array.isArray(provider[list]) && provider[list].some(LinkumoriRuleSets.isIncludeEntry)
    )
  );
}

export function providerForBackground(provider) {
  const expanded = expandProviderRuleSets(provider, state.currentProvider || '');
  return expanded.problems.length > 0 ? null : expanded.provider;
}
