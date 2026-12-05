/*
 * Linkumori — src/pages/custom-rules/state.js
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
 * The custom rules and the editor state several modules share. Everything
 * else is kept by the module that uses it.
 */

export const state = {
  // The custom rules: { providers, defaults?, ruleSets? }.
  customRules: { providers: {} },
  // The provider open in the editor (its name), and whether the editor
  // holds changes not saved yet.
  currentProvider: null,
  isEditing: false,
  hasUnsavedChanges: false,

  // Rule switches: the disabled rule keys and the pinned ids of rules
  // without an "id" (src/shared/linkumori_rule_pins.js).
  disabledProviderRuleIds: [],
  providerRuleIdPins: [],
  // The background's provider snapshot (every active rule and pin).
  providerSnapshotCache: null,

  // Providers excluded from each rule source, by source.
  importExclusionsBySource: {},
  // The import dialog: the rule sources it offers, the source shown, and
  // the providers ticked.
  availableRuleSources: {},
  currentRuleSource: 'bundled',
  selectedProviders: new Set()
};
