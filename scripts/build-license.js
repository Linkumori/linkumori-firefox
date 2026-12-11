/*
 * Linkumori — scripts/build-license.js
 * Copyright (c) 2026 Subham Mahesh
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
 * Builds License.txt from Template.txt: {{LICENSE:NAME}} inserts licence text
 * from licenses/, preserving the source text exactly.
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
  'Open-Permissive-1.0': 'Open-Permissive-1.0.txt'
};

const template = fs.readFileSync(path.join(root, 'Template.txt'), 'utf8');
const output = template.replace(/\{\{LICENSE:([A-Za-z0-9.-]+)\}\}/g, (match, name) => {
  const file = LICENSE_FILES[name];
  if (!file) throw new Error(`Unknown licence placeholder ${match}`);
  return fs.readFileSync(path.join(root, 'licenses', file), 'utf8');
});
fs.writeFileSync(path.join(root, 'License.txt'), output);
console.log(`Wrote License.txt (${output.split('\n').length} lines)`);
