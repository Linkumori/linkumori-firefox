/*
 * Linkumori — scripts/build-license.js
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
 *
 * Builds License.txt from Template.txt: {{LICENSE:NAME}} inserts licence text
 * from licenses/, and {{CONTRIBUTOR_VARIATIONS}} inserts the text from
 * CONTRIBUTOR_VARIATIONS.txt. Both preserve the source text exactly.
 *
 *   node scripts/build-license.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LICENSE_FILES = {
  ISC: 'ISC.txt',
  'MPL-2.0': 'MPL-2.0.txt',
  'CC0-1.0': 'CC0-1.0.txt',
  '21st-Century-Liberation-License-1.0': '21st-Century-Liberation-License-1.0.txt'
};

const template = fs.readFileSync(path.join(root, 'Template.txt'), 'utf8');
const output = template.replace(
  /\{\{(LICENSE:([A-Za-z0-9.-]+)|CONTRIBUTOR_VARIATIONS)\}\}/g,
  (match, placeholder, name) => {
    if (placeholder === 'CONTRIBUTOR_VARIATIONS') {
      return fs.readFileSync(path.join(root, 'CONTRIBUTOR_VARIATIONS.txt'), 'utf8');
    }
    const file = LICENSE_FILES[name];
    if (!file) throw new Error(`Unknown licence placeholder ${match}`);
    return fs.readFileSync(path.join(root, 'licenses', file), 'utf8');
  }
);
fs.writeFileSync(path.join(root, 'License.txt'), output);
console.log(`Wrote License.txt (${output.split('\n').length} lines)`);
