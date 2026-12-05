/*
 * Linkumori — complete local regression checks
 * Copyright (c) 2026 Subham Mahesh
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
 */
'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const requested = process.argv.slice(2);
const commands = requested.length
  ? [['--experimental-vm-modules', 'tests/run-regression-suite.cjs', ...requested]]
  : [
      ['--test', 'tests/public-suffix-regressions.cjs'],
      ['--experimental-vm-modules', 'tests/run-regression-suite.cjs'],
      ['--experimental-vm-modules', 'tests/run-regression-suite.cjs', '--suite', 'tests/engine-bug-regressions.json'],
      ['--experimental-vm-modules', 'tests/runtime-bug-regressions.cjs'],
      ['tests/ui-bug-regressions.cjs'],
      ['--test', 'tests/tooling-bug-regressions.cjs']
    ];
for (const args of commands) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status || 1);
}
