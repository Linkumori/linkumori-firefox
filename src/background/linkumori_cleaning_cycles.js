/*
 * Linkumori — src/background/linkumori_cleaning_cycles.js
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
