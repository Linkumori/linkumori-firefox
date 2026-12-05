/*
 * Linkumori — src/pages/custom-rules/rule-sets.js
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

// The rule sets a provider's includes refer to: the custom rules' own, or
// an imported file's while it is checked. { present, ruleSets }.
export function getCustomRuleSetsSource() {
  const rules = state.customRules;
  return {
    present: !!rules && Object.prototype.hasOwnProperty.call(rules, 'ruleSets'),
    ruleSets: rules ? rules.ruleSets : undefined
  };
}

// { provider, origins, problems }: the provider with its includes written
// out (or the provider itself when it has none), where each entry of each
// list came from ("rules[2] (ruleSets.name[0])"), and the problems that keep
// it from being written out (then `provider` is null).
export function expandProviderRuleSets(provider, providerName = '', source = getCustomRuleSetsSource()) {
  if (!providerUsesRuleSets(provider)) return { provider, origins: null, problems: [] };
  const label = providerName || 'Provider';
  const data = { providers: { provider } };
  if (source?.present) data.ruleSets = source.ruleSets;
  const ownPrefix = 'providers.provider.';
  const problems = LinkumoriRuleSets.findRuleSetProblems(data).errors.map(message =>
    message.startsWith(ownPrefix)
      ? `${label}: ${message.slice(ownPrefix.length)}`
      : i18n('linkumori_customRulesEditor_ruleSetInvalid', message)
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

// True when one of the lists the run order can rearrange has an include:
// its steps then don't all map to entries of the provider as written.
export function providerHasOrderableIncludes(provider) {
  return (
    ruleSetsLoaded() &&
    isPlainObject(provider) &&
    ORDERABLE_RULE_LISTS.some(
      list => Array.isArray(provider[list]) && provider[list].some(LinkumoriRuleSets.isIncludeEntry)
    )
  );
}

// The provider as the background should see it, or null when its includes
// can't be written out.
export function providerForBackground(provider) {
  const expanded = expandProviderRuleSets(provider, state.currentProvider || '');
  return expanded.problems.length > 0 ? null : expanded.provider;
}
