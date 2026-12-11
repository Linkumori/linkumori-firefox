#!/usr/bin/env node
/*
 * Linkumori — linkumori.js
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
 * Linkumori rules build and inspection commands.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { execFileSync } from 'node:child_process';

for (const file of [
  'linkumori_cln.js',
  'linkumori_rule_ids.js',
  'linkumori_rule_defaults.js',
  'linkumori_rule_sets.js',
  'linkumori_rule_patches.js',
  'linkumori_removeparam.js',
  'linkumori_lz4_block.js'
])
  await import(new URL(`./src/shared/${file}`, import.meta.url).href);

const root = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SOURCE = path.join(root, 'data/linkumori-rules.yaml');
const DEFAULT_JSON = path.join(root, 'data/linkumori-rules.json');
const DEFAULT_BUNDLE = path.join(root, 'data/linkumori-rules-min.json.lz4');
const CLN = globalThis.LinkumoriCLN;
const ruleFields = new Set(CLN.RULE_KEYS);

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function textOf(entry) {
  return typeof entry === 'string' ? entry : isObject(entry) ? String(entry.matchPattern || '') : '';
}
function readData(filename) {
  if (/\.lz4$/i.test(filename)) {
    return fs
      .readFile(filename)
      .then(bytes => JSON.parse(globalThis.LinkumoriLZ4.decompressToString(new Uint8Array(bytes))));
  }
  return fs.readFile(filename, 'utf8').then(text => (/\.ya?ml$/i.test(filename) ? parseYaml(text) : JSON.parse(text)));
}
function compileRegex(source, flags = '') {
  try {
    new RegExp(source, flags);
    return true;
  } catch (error) {
    return error.message;
  }
}
function validFixedRedirectTarget(value) {
  let target = value;
  try {
    for (let i = 0; i < 10 && !/^https?:\/\//i.test(target) && /%[0-9a-f]{2}/i.test(target); i++)
      target = decodeURIComponent(target);
  } catch (_) {}
  return globalThis.LinkumoriRuleIds.isValidRedirectTarget(target);
}
function preprocessorProblems(preprocessors, where) {
  if (preprocessors === undefined) return [];
  if (!Array.isArray(preprocessors)) return [`${where}.preprocessors must be a list`];
  const { PREPROCESSOR_TYPES, MAX_PREPROCESSORS } = CLN;
  if (preprocessors.length > MAX_PREPROCESSORS)
    return [`${where}.preprocessors may have at most ${MAX_PREPROCESSORS} steps`];
  const problems = [];
  preprocessors.forEach((step, index) => {
    const here = `${where}.preprocessors[${index}]`;
    if (!isObject(step) || !PREPROCESSOR_TYPES.includes(step.type))
      problems.push(`${here} needs a "type": one of ${PREPROCESSOR_TYPES.join(', ')}`);
    else if (
      step.inputs !== undefined &&
      !(Array.isArray(step.inputs) && step.inputs.every(n => Number.isInteger(n) && n >= 1))
    )
      problems.push(`${here}.inputs must be a list of capture group numbers; leave it out for every value`);
  });
  return problems;
}
function lintRules(data, { remote = false } = {}) {
  const errors = [],
    warnings = [];
  if (!isObject(data)) return { errors: ['Rule file must be an object'], warnings };
  // A remote list that only holds patches needs no providers, as in the extension.
  const patchesOnly = !Object.prototype.hasOwnProperty.call(data, 'providers') && Array.isArray(data.patches);
  if (!isObject(data.providers) && !patchesOnly) errors.push('"providers" must be an object');
  const versionProblem = globalThis.LinkumoriRuleIds.findClnVersionProblem(data);
  if (versionProblem) errors.push(versionProblem);
  errors.push(...CLN.findWrittenFormProblems(data, { remote }));
  errors.push(...globalThis.LinkumoriRuleDefaults.findRuleDefaultsProblems(data.defaults));
  errors.push(...globalThis.LinkumoriRulePatches.findRulePatchProblems(data.patches));
  const setProblems = globalThis.LinkumoriRuleSets.findRuleSetProblems(data);
  errors.push(...setProblems.errors);
  warnings.push(...setProblems.warnings);
  if (setProblems.errors.length) return { errors, warnings };
  data = globalThis.LinkumoriRuleSets.expandRuleSets(data);
  for (const [providerName, provider] of Object.entries(data.providers || {})) {
    if (!isObject(provider)) {
      errors.push(`${providerName}: provider must be an object`);
      continue;
    }
    if ('domainPatterns' in provider && ('regexPattern' in provider || 'hostHints' in provider)) {
      if (provider.regexPattern) errors.push(`${providerName}: use domainPatterns or regexPattern, not both`);
    }
    for (const section of CLN.RULE_LISTS) {
      if (provider[section] === undefined) continue;
      if (!Array.isArray(provider[section])) {
        errors.push(`${providerName}.${section} must be a list`);
        continue;
      }
      provider[section].forEach((entry, index) => {
        const where = `${providerName}.${section}[${index}]`,
          text = textOf(entry);
        if (!text) return;
        if (isObject(entry)) {
          for (const key of Object.keys(entry))
            if (!ruleFields.has(key)) errors.push(`${where}: unknown rule key "${key}"`);
          if (entry.order !== undefined && entry.order !== null && !Number.isFinite(entry.order))
            errors.push(`${where}.order must be a number or null`);
          if (entry.flags !== undefined && typeof entry.flags !== 'string') errors.push(`${where}.flags must be text`);
          if (entry.flags && compileRegex('', entry.flags) !== true) errors.push(`${where}.flags are invalid`);
          errors.push(...preprocessorProblems(entry.preprocessors, where));
          if (entry.decodeTarget !== undefined && typeof entry.decodeTarget !== 'boolean')
            errors.push(`${where}.decodeTarget must be true or false`);
          if (entry.defaultScheme !== undefined && !CLN.DEFAULT_SCHEMES.includes(entry.defaultScheme))
            errors.push(`${where}.defaultScheme must be ${CLN.DEFAULT_SCHEMES.map(s => `"${s}"`).join(' or ')}`);
          for (const key of CLN.REDIRECT_RULE_OBJECT_KEYS)
            if (entry[key] !== undefined && !CLN.REDIRECT_LISTS.includes(section))
              errors.push(`${where}.${key} only applies in ${CLN.REDIRECT_LISTS.join(' and ')}`);
        }
        if (section === 'redirections' && text.trim().startsWith('|')) {
          const marker = text.indexOf('$redirect=');
          const target = marker < 0 ? '' : text.slice(marker + '$redirect='.length).trim();
          if (!validFixedRedirectTarget(target))
            errors.push(`${where}: $redirect needs an absolute HTTP or HTTPS target`);
        }
        if (section === 'rawRules') {
          const scoped = globalThis.LinkumoriRemoveParam.splitScopedRawRule(text);
          const regex = scoped ? scoped.regex : text;
          const problem = compileRegex(regex, isObject(entry) && typeof entry.flags === 'string' ? entry.flags : 'gi');
          if (problem !== true) errors.push(`${where}: invalid regular expression (${problem})`);
        }
      });
    }
    if (provider.regexPattern && compileRegex(provider.regexPattern, 'i') !== true)
      errors.push(`${providerName}.regexPattern is invalid`);
    for (const problem of CLN.findProviderProblems(provider, providerName))
      (problem.severity === 'error' ? errors : warnings).push(problem.message);
    const collisions = globalThis.LinkumoriRuleIds.findRuleCollisions(provider, text => text.includes('$removeparam'));
    collisions.forEach(item =>
      (item.severity === 'error' ? errors : warnings).push(`${providerName}: ${item.message}`)
    );
  }
  return { errors, warnings };
}
function expand(data) {
  const expanded = globalThis.LinkumoriRuleSets.expandRuleSets(data);
  return globalThis.LinkumoriRuleDefaults.applyRuleFileDefaults(expanded);
}
async function lintFile(filename, options) {
  const data = await readData(filename),
    result = lintRules(data, options);
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  for (const error of result.errors) console.error(`error: ${error}`);
  console.log(
    result.errors.length
      ? `Invalid rule file (${result.errors.length} error(s))`
      : `Valid rule file${result.warnings.length ? ` with ${result.warnings.length} warning(s)` : ''}`
  );
  return result.errors.length === 0;
}
async function buildRules() {
  const data = await readData(DEFAULT_SOURCE);
  const result = lintRules(data);
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  if (result.errors.length) {
    result.errors.forEach(error => console.error(`error: ${error}`));
    throw new Error('Fix rule errors before building');
  }
  const expanded = expand(data);
  const json = `${JSON.stringify(expanded, null, 2)}\n`;
  const compressed = globalThis.LinkumoriLZ4.compress(json);
  await fs.writeFile(DEFAULT_JSON, json);
  await fs.writeFile(DEFAULT_BUNDLE, compressed);
  console.log(`Wrote ${path.relative(root, DEFAULT_JSON)} (${Buffer.byteLength(json)} bytes)`);
  console.log(`Wrote ${path.relative(root, DEFAULT_BUNDLE)} (${compressed.byteLength} bytes)`);
}
const PSL_FILE = path.join(root, 'data/public_suffix_list.dat');
const PSL_MARKERS = ['BEGIN ICANN DOMAINS', 'END ICANN DOMAINS', 'BEGIN PRIVATE DOMAINS', 'END PRIVATE DOMAINS'];
const PSL_SAMPLE_RULES = ['com', 'co.uk', 'github.io'];
function pslProblem(text) {
  if (text.length < 100000) return `it is only ${text.length} bytes`;
  const lines = new Set(text.split(/\r?\n/).map(line => line.trim()));
  const marker = PSL_MARKERS.find(name => !lines.has(`// ===${name}===`));
  if (marker) return `it has no ${marker} marker`;
  const rule = PSL_SAMPLE_RULES.find(name => !lines.has(name));
  if (rule) return `it has no "${rule}" rule`;
  return null;
}
function pslVersion(text) {
  return /^\/\/ VERSION: (\S+)/m.exec(text)?.[1] || 'unknown version';
}
async function updatePublicSuffixList() {
  const config = JSON.parse(await fs.readFile(path.join(root, 'data/url-config.json'), 'utf8'));
  const url = config.publicSuffixList?.listUrl;
  const keep = reason => console.warn(`warning: Public Suffix List not updated (${reason}); keeping the bundled copy`);
  if (!url) return keep('no listUrl in data/url-config.json');
  let text, lastError;
  for (let attempt = 1; attempt <= 3 && text === undefined; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      text = await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
  if (text === undefined) return keep(`download from ${url} failed: ${lastError?.message || lastError}`);
  const problem = pslProblem(text);
  if (problem) return keep(`the download looks incomplete: ${problem}`);
  const current = await fs.readFile(PSL_FILE, 'utf8').catch(() => '');
  if (current === text) return console.log(`Public Suffix List is up to date (${pslVersion(text)})`);
  await fs.writeFile(PSL_FILE, text);
  console.log(`Updated ${path.relative(root, PSL_FILE)} to ${pslVersion(text)}`);
}
async function convert(input, output, format) {
  const data = await readData(input);
  const result = lintRules(data);
  if (result.errors.length) throw new Error(result.errors.join('\n'));
  const prepared = expand(data);
  const content = format === 'yaml' ? stringifyYaml(prepared) : `${JSON.stringify(prepared, null, 2)}\n`;
  await fs.writeFile(output, content);
  console.log(`Wrote ${path.resolve(output)}`);
}
async function showRule(query, filename = DEFAULT_JSON) {
  const data = await readData(filename),
    needle = String(query || '').toLowerCase();
  for (const [name, provider] of Object.entries(data.providers || {})) {
    for (const section of CLN.RULE_LISTS) {
      for (const entry of provider[section] || []) {
        const text = textOf(entry);
        if (`${name} ${section} ${text} ${entry?.id || ''}`.toLowerCase().includes(needle)) {
          console.log(`${name}.${section}: ${JSON.stringify(entry)}`);
        }
      }
    }
  }
}
function usage() {
  console.log(`Linkumori rules tool

Commands:
  build                     Update the Public Suffix List, then validate YAML and
                            build JSON plus the LZ4 runtime bundle
  lint-rules [file] [--remote]
                            Check a YAML or JSON rule file; --remote checks it
                            as a remote file, which must be written out
  yaml-to-json [in] [out]   Expand rule sets and write JSON
  json-to-yaml [in] [out]   Expand rule sets and write YAML
  show-rule <text> [file]   Find provider rules by provider, id or rule text
  update-psl                Download the latest Public Suffix List into data/
  commit-history            Write COMMIT_HISTORY.md from the git log
  help                      Show this list`);
}

const [command = 'build', ...args] = process.argv.slice(2);
try {
  if (command === 'build') {
    await updatePublicSuffixList();
    await buildRules();
  } else if (command === 'lint-rules') {
    const remote = args.includes('--remote');
    const file = args.find(arg => arg !== '--remote');
    const ok = await lintFile(path.resolve(file || DEFAULT_SOURCE), { remote });
    if (!ok) process.exitCode = 1;
  } else if (command === 'yaml-to-json')
    await convert(path.resolve(args[0] || DEFAULT_SOURCE), path.resolve(args[1] || DEFAULT_JSON), 'json');
  else if (command === 'json-to-yaml')
    await convert(path.resolve(args[0] || DEFAULT_JSON), path.resolve(args[1] || DEFAULT_SOURCE), 'yaml');
  else if (command === 'show-rule') {
    if (!args[0]) throw new Error('Pass text to search for');
    await showRule(args[0], args[1] ? path.resolve(args[1]) : DEFAULT_JSON);
  } else if (command === 'update-psl') await updatePublicSuffixList();
  else if (command === 'commit-history') {
    execFileSync(
      process.execPath,
      [path.join(root, 'scripts', 'update-changelog-from-commits.js'), '--commit-history', '--no-color'],
      { cwd: root, stdio: 'inherit' }
    );
  } else if (command === 'help' || command === '--help' || command === '-h') usage();
  else throw new Error(`Unknown command: ${command}`);
} catch (error) {
  console.error(error?.message || String(error));
  process.exitCode = 1;
}
