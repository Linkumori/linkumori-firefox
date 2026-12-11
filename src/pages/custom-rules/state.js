/*
 * Linkumori — src/pages/custom-rules/state.js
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
 * The custom rules and the editor state several modules share. Everything
 * else is kept by the module that uses it.
 */

export const state = {
  customRules: { providers: {} },
  currentProvider: null,
  isEditing: false,
  hasUnsavedChanges: false,

  disabledProviderRuleIds: [],
  providerRuleIdPins: [],
  providerSnapshotCache: null,

  importExclusionsBySource: {},
  availableRuleSources: {},
  currentRuleSource: 'bundled',
  selectedProviders: new Set()
};
