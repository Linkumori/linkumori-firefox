#!/usr/bin/env node
/*
 * Linkumori — scripts/build-extension.js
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
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const ignoreFiles = fs
  .readFileSync(path.join(root, '.build-ignore'), 'utf8')
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#'));

try {
  execFileSync(process.execPath, [path.join(root, 'linkumori.js'), 'build'], { cwd: root, stdio: 'inherit' });
  execFileSync(
    'web-ext',
    [
      'build',
      '--source-dir',
      root,
      '--artifacts-dir',
      path.join(root, 'web-ext-artifacts'),
      '--filename',
      `linkumori-${manifest.version}.zip`,
      '--overwrite-dest',
      '--no-config-discovery',
      '--ignore-files',
      ...ignoreFiles
    ],
    { cwd: root, stdio: 'inherit' }
  );
} catch (error) {
  if (error.code === 'ENOENT') console.error('Install web-ext first: npm install -g web-ext');
  process.exitCode = 1;
}
