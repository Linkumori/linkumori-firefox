/*
 * Linkumori — tools/rules-editor/yaml-src/entry.mjs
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
 */
// The `yaml` package (https://github.com/eemeli/yaml, ISC license) as one browser file,
// for the rules editor's YAML parsing, error positions and output. Exposes window.LinkumoriYAML.
// The editor itself is our own (code-editor.js); this is its only third-party code.
import * as YAML from 'yaml';
window.LinkumoriYAML = YAML;
