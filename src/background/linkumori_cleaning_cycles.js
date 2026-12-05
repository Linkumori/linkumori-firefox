/*
 * Linkumori — src/background/linkumori_cleaning_cycles.js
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
 * CLN termination policy: ten changed passes by default, or stop on a loop.
 */
(function (root) {
  'use strict';
  const LIMIT = 10;
  function run(initial, pass, unbounded = false) {
    let current = String(initial),
      cycles = 0;
    const seen = new Set([current]);
    while (cycles < LIMIT || unbounded) {
      const next = String(pass(current));
      cycles++;
      if (next === current || seen.has(next)) return current;
      current = next;
      seen.add(current);
      if (!unbounded && cycles >= LIMIT) return current;
    }
    return current;
  }
  function shouldContinue(before, after, cycles, seen, unbounded) {
    if (before === after) return false;
    return unbounded ? !seen.has(after) : cycles < LIMIT;
  }
  root.LinkumoriCleaningCycles = Object.freeze({ LIMIT, run, shouldContinue });
})(typeof globalThis !== 'undefined' ? globalThis : this);
