#!/usr/bin/env node
/*
 * Linkumori — scripts/update-changelog-from-commits.js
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
 * Updates CHANGELOG.md from the commit log, and writes COMMIT_HISTORY.md
 * (--commit-history, or option 3 of --interactive).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import readline from 'node:readline';

const TAG_PREFIX = 'linkumori-v';

const DATA_FILE_DESCRIPTIONS = {
  'data/public_suffix_list.dat': 'Downloaded latest public suffix list from upstream',
  'data/linkumori-rules.yaml': 'Updated canonical URL cleaning rules source',
  'data/linkumori-rules.json': 'Generated JSON URL cleaning rules export',
  'data/linkumori-rules-min.json.lz4': 'Generated compressed URL cleaning rules bundle'
};

const args = process.argv.slice(2);

const CLI = {
  maxCommits: 0,
  dryRun: false,
  help: false,
  interactive: false,
  commitHistory: false,
  verbose: false,
  noColor: false,
  changelogPath: null,
  repoUrl: null
};

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--help' || arg === '-h') {
    CLI.help = true;
  } else if (arg === '--dry-run' || arg === '-d') {
    CLI.dryRun = true;
  } else if (arg === '--interactive' || arg === '-i') {
    CLI.interactive = true;
  } else if (arg === '--commit-history') {
    CLI.commitHistory = true;
  } else if (arg === '--verbose' || arg === '-v') {
    CLI.verbose = true;
  } else if (arg === '--no-color') {
    CLI.noColor = true;
  } else if (arg === '--changelog' || arg === '-c') {
    CLI.changelogPath = args[++i] || null;
  } else if (arg === '--repo-url' || arg === '-r') {
    CLI.repoUrl = args[++i] || null;
  } else if (/^\d+$/.test(arg)) {
    CLI.maxCommits = Number.parseInt(arg, 10);
  }
}

const C = CLI.noColor
  ? { reset: '', bold: '', dim: '', red: '', green: '', yellow: '', blue: '', cyan: '', magenta: '' }
  : {
      reset: '\x1b[0m',
      bold: '\x1b[1m',
      dim: '\x1b[2m',
      red: '\x1b[31m',
      green: '\x1b[32m',
      yellow: '\x1b[33m',
      blue: '\x1b[34m',
      cyan: '\x1b[36m',
      magenta: '\x1b[35m'
    };

function log(msg) {
  process.stdout.write(msg + '\n');
}
function info(msg) {
  log(`${C.cyan}ℹ${C.reset}  ${msg}`);
}
function success(msg) {
  log(`${C.green}✔${C.reset}  ${msg}`);
}
function warn(msg) {
  log(`${C.yellow}⚠${C.reset}  ${msg}`);
}
function verbose(msg) {
  if (CLI.verbose) log(`${C.dim}  ${msg}${C.reset}`);
}

if (CLI.help) {
  log(`
${C.bold}linkumori-cli-tool${C.reset} — Intelligent CHANGELOG.md updater

${C.bold}USAGE${C.reset}
  node linkumori.js [options] [maxCommits]

${C.bold}OPTIONS${C.reset}
  -h, --help              Show this help message and exit
  -d, --dry-run           Preview changes without writing CHANGELOG.md
  -i, --interactive       Launch interactive menu (Generate Commit History, etc.)
      --commit-history    Only write COMMIT_HISTORY.md (no CHANGELOG changes)
  -v, --verbose           Print extra debug information
      --no-color          Disable ANSI colour output
  -c, --changelog <path>  Path to changelog file (default: CHANGELOG.md)
  -r, --repo-url  <url>   Repository base URL for commit/compare hyperlinks
                          e.g. https://github.com/owner/repo

  [maxCommits]            Positional integer — how many recent commits to scan
                          (default: full history)

${C.bold}TAG FORMAT${C.reset}
  All Linkumori release tags must use the prefix: ${C.cyan}${TAG_PREFIX}${C.reset}
    e.g.  linkumori-v1.0   linkumori-v2.0   linkumori-v4.0
  Compare URLs are automatically built using this prefix:
    https://github.com/…/compare/linkumori-v3.0...linkumori-v4.0

${C.bold}DATA FILE AUTO-DETECTION${C.reset}
  When any of these files change, a human-readable entry is always
  added to the changelog regardless of the commit subject:
    • data/public_suffix_list.dat       → "Updated public suffix list"
    • data/linkumori-rules.yaml → "Updated URL cleaning rules source"
    • data/linkumori-rules.json → "Generated JSON URL cleaning rules export"
    • data/linkumori-rules-min.json.lz4 → "Generated compressed URL cleaning rules bundle"

${C.bold}CONVENTIONAL COMMITS SUPPORT${C.reset}
  The tool fully parses the Conventional Commits spec:
    feat:, fix:, docs:, style:, refactor:, perf:, test:, build:, ci:, chore:, revert:
  Breaking changes (feat!, fix!, or "BREAKING CHANGE:" footer) are highlighted
  under a dedicated "Breaking Changes" section.

${C.bold}NOISE FILTERING${C.reset}
  The following commits are always excluded from user-facing entries:
    • github-actions[bot], dependabot, renovate (CI bots)
    • chore: update changelog / chore: update commit history
    • release X.Y / version bump commits (used as boundaries only)

${C.bold}CONFIG FILE${C.reset}
  Create a ${C.cyan}.changelogrc.json${C.reset} in your project root to set defaults:
    {
      "maxCommits": 120,
      "repoUrl":    "https://github.com/owner/repo",
      "changelogPath": "CHANGELOG.md"
    }

${C.bold}EXAMPLES${C.reset}
  node linkumori.js                  # fully automatic (zero config)
  node linkumori.js --dry-run        # preview only, nothing written
  node linkumori.js 120              # override scan depth to 120 commits
  node linkumori.js -i               # interactive menu
  node linkumori.js -r https://github.com/foo/bar  # override repo URL

${C.bold}AUTO-INTELLIGENCE (zero-config defaults)${C.reset}
  • Repo URL    — parsed from ${C.cyan}git remote get-url origin${C.reset} (GitHub/GitLab/Bitbucket)
  • Changelog   — searched as CHANGELOG.md › CHANGES.md › HISTORY.md › changelog.md
                  created automatically with a proper header if none exists
  • Scan depth  — set to total commit count so no commit is ever missed
  • Dedup       — short + full hashes both tracked; re-runs never duplicate entries
  • Release IDs — detected via ${C.cyan}${TAG_PREFIX}X.Y${C.reset} git tags AND commit messages
  • Noise       — bot commits and release/version-bump commits excluded
  • Ordering    — release sections sorted by semver, newest first
`);
  process.exit(0);
}

function tagFromVersion(version) {
  return TAG_PREFIX + version.replace(/^v/i, '');
}

function versionFromTag(tag) {
  const bare = tag.replace(new RegExp(`^${TAG_PREFIX}`), '').replace(/^v/i, '');
  return `v${bare}`;
}

function parseRemoteUrl(raw) {
  if (!raw) return null;
  const ssh = raw.match(/^git@([^:]+):([^/]+\/[^.]+?)(?:\.git)?$/);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  const https = raw.match(/^https?:\/\/([^/]+\/[^/]+\/[^/.]+?)(?:\.git)?$/);
  if (https) return `https://${https[1]}`;
  const bare = raw.match(/([a-z0-9.-]+\.[a-z]{2,})\/([^/]+\/[^/.]+?)(?:\.git)?$/i);
  if (bare) return `https://${bare[1]}/${bare[2]}`;
  return null;
}

function autoDetectRepoUrl() {
  for (const remote of ['origin', 'upstream', 'github', 'gitlab']) {
    try {
      const raw = run(`git remote get-url ${remote} 2>/dev/null`);
      const url = parseRemoteUrl(raw);
      if (url) {
        verbose(`Auto-detected repoUrl from remote "${remote}": ${url}`);
        return url;
      }
    } catch {
    }
  }
  return null;
}

function findExistingChangelog() {
  const candidates = [
    'CHANGELOG.md',
    'CHANGES.md',
    'HISTORY.md',
    'changelog.md',
    'changes.md',
    'history.md',
    'CHANGELOG',
    'CHANGES',
    'HISTORY'
  ];
  for (const name of candidates) {
    if (fs.existsSync(path.resolve(name))) {
      verbose(`Found existing changelog: ${name}`);
      return name;
    }
  }
  return null;
}

function bootstrapChangelog(filePath) {
  const projectName = autoDetectProjectName();
  const repoLine = CLI.repoUrl ? `\nProject: ${CLI.repoUrl}\n` : '';
  const content = [
    `# Changelog`,
    ``,
    `All notable changes to ${projectName} will be documented in this file.`,
    ``,
    `The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)`,
    `and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).${repoLine}`,
    ``,
    `## [Unreleased]`,
    ``,
    `### Changed`,
    ``,
    `- No unreleased commit entries.`,
    ``
  ].join('\n');
  fs.writeFileSync(filePath, content);
  info(`Created ${filePath} with Keep a Changelog header`);
}

function autoDetectProjectName() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    if (pkg.name) return pkg.name;
  } catch {
  }
  return path.basename(path.resolve('.'));
}

function getTotalCommitCount() {
  try {
    return Number.parseInt(run('git rev-list --count HEAD'), 10) || 500;
  } catch {
    return 500;
  }
}

function loadConfig() {
  const rcPath = path.resolve('.changelogrc.json');
  if (fs.existsSync(rcPath)) {
    try {
      const rc = JSON.parse(fs.readFileSync(rcPath, 'utf8'));
      if (rc.maxCommits && CLI.maxCommits === 0) CLI.maxCommits = rc.maxCommits;
      if (rc.repoUrl && !CLI.repoUrl) CLI.repoUrl = rc.repoUrl;
      if (rc.changelogPath && !CLI.changelogPath) CLI.changelogPath = rc.changelogPath;
      verbose(`Loaded config from ${rcPath}`);
    } catch {
      warn(`Failed to parse .changelogrc.json — using auto-defaults.`);
    }
  }

  const pkgPath = path.resolve('package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg.changelog) {
        const c = pkg.changelog;
        if (c.maxCommits && CLI.maxCommits === 0) CLI.maxCommits = c.maxCommits;
        if (c.repoUrl && !CLI.repoUrl) CLI.repoUrl = c.repoUrl;
        if (c.changelogPath && !CLI.changelogPath) CLI.changelogPath = c.changelogPath;
        verbose(`Loaded changelog config from package.json`);
      }
      if (!CLI.repoUrl && pkg.repository) {
        const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository.url || '';
        CLI.repoUrl = parseRemoteUrl(repo);
        if (CLI.repoUrl) verbose(`Repo URL from package.json: ${CLI.repoUrl}`);
      }
    } catch {
    }
  }

  if (!CLI.repoUrl) CLI.repoUrl = autoDetectRepoUrl();

  if (!CLI.changelogPath) {
    const found = findExistingChangelog();
    if (found) {
      CLI.changelogPath = found;
    } else {
      CLI.changelogPath = 'CHANGELOG.md';
      bootstrapChangelog(CLI.changelogPath);
    }
  } else if (!fs.existsSync(CLI.changelogPath)) {
    bootstrapChangelog(CLI.changelogPath);
  }

  if (CLI.maxCommits === 0) {
    CLI.maxCommits = getTotalCommitCount();
    verbose(`Auto scan depth: ${CLI.maxCommits} commits (full history)`);
  }

  if (CLI.repoUrl) verbose(`Repo URL: ${CLI.repoUrl}`);
  verbose(`Changelog: ${CLI.changelogPath}`);
  verbose(`Scan depth: ${CLI.maxCommits}`);
}

function run(command) {
  return execSync(command, { encoding: 'utf8' }).trim();
}

function isGitRepo() {
  try {
    run('git rev-parse --is-inside-work-tree');
    return true;
  } catch {
    return false;
  }
}

function shortHash(h) {
  return (h || '').trim().toLowerCase().slice(0, 7);
}

function isBotAuthor(author) {
  return /\[bot\]|github-actions|dependabot|renovate|semantic-release/i.test(author || '');
}

function isReleaseNoise(commit) {
  if (isBotAuthor(commit.author)) return true;

  if (/^push$/i.test(commit.subject)) return true;

  if (commit.type === 'chore' && commit.scope === 'release') return true;

  if (/^(release|version bump|bump version|bump to|prepare release|cut release)\b/i.test(commit.subject)) return true;

  if (/^chore(\([^)]*\))?!?\s*:\s*(release|bump|version)\b/i.test(commit.subject)) return true;

  if (/^chore\s*(\([^)]*\))?\s*:\s*update (changelog|commit history)/i.test(commit.subject)) return true;

  if (/^updated?\s+changelog/i.test(commit.subject)) return true;

  return false;
}

function compareSemver(a, b) {
  const parse = v =>
    (v || '0')
      .replace(/^v/i, '')
      .split('.')
      .map(n => Number.parseInt(n, 10) || 0);
  const [aMaj, aMin, aPat = 0] = parse(a);
  const [bMaj, bMin, bPat = 0] = parse(b);
  return bMaj - aMaj || bMin - aMin || bPat - aPat;
}

function parseCommitLine(line) {
  const [hash, author, subject, body, date, refs] = line.split('\x1f');
  if (!hash || !subject) return null;

  const parsed = parseConventionalCommit(subject.trim());
  const issues = extractIssueRefs(subject + '\n' + (body || ''));
  const breaking = detectBreakingChange(subject.trim(), body || '');
  const isMerge = /^Merge (pull request|branch|remote|tag)/i.test(subject.trim());
  const isRevert = parsed.type === 'revert' || /^Revert "/i.test(subject.trim());

  let revertedHash = null;
  if (isRevert && body) {
    const m = body.match(/This reverts commit ([0-9a-f]{7,40})/i);
    if (m) revertedHash = m[1].slice(0, 7);
  }

  return {
    hash: hash.trim(),
    author: (author || '').trim(),
    subject: subject.trim(),
    body: (body || '').trim(),
    date: (date || '').trim(),
    refs: refs ? refs.trim() : '',
    ...parsed,
    issues,
    breaking,
    isMerge,
    isRevert,
    revertedHash
  };
}

function parseConventionalCommit(subject) {
  const ccRe = /^([a-z]+)(\([^)]*\))?(!)?\s*:\s*(.+)$/i;
  const m = subject.match(ccRe);
  if (m) {
    return {
      type: m[1].toLowerCase(),
      scope: m[2] ? m[2].slice(1, -1) : null,
      breakingMark: !!m[3],
      description: m[4].trim(),
      conventional: true
    };
  }
  return {
    type: inferTypeFromKeyword(subject),
    scope: null,
    breakingMark: false,
    description: subject,
    conventional: false
  };
}

function inferTypeFromKeyword(subject) {
  const s = subject.toLowerCase();
  if (/^(feat|feature|add|introduce|implement|new)\b/.test(s)) return 'feat';
  if (/^(fix|bug|hotfix|patch|resolve|correct|repair)\b/.test(s)) return 'fix';
  if (/^(remove|delete|drop|deprecate)\b/.test(s)) return 'remove';
  if (/^(docs?|document|readme|comment|jsdoc)\b/.test(s)) return 'docs';
  if (/^(refactor|rework|reorganize|restructure|cleanup|clean up)\b/.test(s)) return 'refactor';
  if (/^(perf|performance|optim|speed|faster)\b/.test(s)) return 'perf';
  if (/^(test|spec|coverage)\b/.test(s)) return 'test';
  if (/^(build|bundle|webpack|rollup|compile)\b/.test(s)) return 'build';
  if (/^(ci|pipeline|workflow|action|github action)\b/.test(s)) return 'ci';
  if (/^(style|format|lint|prettier|eslint)\b/.test(s)) return 'style';
  if (/^(revert)\b/.test(s)) return 'revert';
  if (/^(release|version|bump|tag)\b/.test(s)) return 'release';
  return 'chore';
}

function detectBreakingChange(subject, body) {
  if (/^[a-z]+(\([^)]*\))?!\s*:/i.test(subject)) return true;
  if (/^BREAKING[- ]CHANGE\s*:/m.test(body)) return true;
  return false;
}

function extractIssueRefs(text) {
  const refs = new Set();
  for (const m of text.matchAll(/#(\d+)/g)) refs.add(m[1]);
  for (const m of text.matchAll(/GH-(\d+)/gi)) refs.add(m[1]);
  return [...refs];
}

function typeToCategory(type, breaking) {
  if (breaking) return 'Breaking Changes';
  switch (type) {
    case 'feat':
      return 'Added';
    case 'fix':
      return 'Fixed';
    case 'remove':
      return 'Removed';
    case 'docs':
      return 'Documentation';
    case 'perf':
      return 'Performance';
    case 'revert':
      return 'Reverted';
    case 'refactor':
    case 'style':
    case 'test':
    case 'build':
    case 'ci':
    case 'chore':
    default:
      return 'Changed';
  }
}

const CATEGORY_ORDER = [
  'Breaking Changes',
  'Added',
  'Changed',
  'Fixed',
  'Performance',
  'Removed',
  'Reverted',
  'Documentation'
];

function getRecentCommits(limit) {
  const fmt = '%h%x1f%ae%x1f%s%x1f%b%x1f%ad%x1f%D%x1e';
  const output = run(`git log -n ${limit} --date=short --pretty=format:${JSON.stringify(fmt)}`);
  if (!output) return [];
  return output
    .split('\x1e')
    .map(block => parseCommitLine(block.trim()))
    .filter(Boolean);
}

function getCommitRange(fromExclusiveHash, toInclusiveHash) {
  const fmt = '%h%x1f%ae%x1f%s%x1f%b%x1f%ad%x1f%D%x1e';
  const range = fromExclusiveHash ? `${fromExclusiveHash}..${toInclusiveHash}` : toInclusiveHash;
  const output = run(`git log --reverse --date=short --pretty=format:${JSON.stringify(fmt)} ${range}`);
  if (!output) return [];
  return output
    .split('\x1e')
    .map(block => parseCommitLine(block.trim()))
    .filter(Boolean);
}

const _changedFilesCache = new Map();

function getChangedFilesForCommit(hash) {
  const key = shortHash(hash);
  if (_changedFilesCache.has(key)) return _changedFilesCache.get(key);
  try {
    const output = run(`git show --name-only --pretty=format: ${hash}`);
    const files = output
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);
    _changedFilesCache.set(key, files);
    return files;
  } catch {
    _changedFilesCache.set(key, []);
    return [];
  }
}

function getDataFileEntries(commit) {
  const files = getChangedFilesForCommit(commit.hash);
  const entries = [];
  for (const [file, desc] of Object.entries(DATA_FILE_DESCRIPTIONS)) {
    if (files.includes(file)) {
      const hashPart = CLI.repoUrl
        ? `hash: [\`${commit.hash}\`](${CLI.repoUrl}/commit/${commit.hash})`
        : `hash: \`${commit.hash}\``;
      entries.push(`- ${desc} (\`${commit.date}\`, ${hashPart})`);
      verbose(`Data-file entry: "${desc}" from commit ${commit.hash}`);
    }
  }
  return entries;
}

function getVersionTags() {
  try {
    const raw = run(`git tag -l "${TAG_PREFIX}*" --sort=-version:refname`);
    const tags = raw.split('\n').filter(Boolean);
    const result = [];
    for (const tag of tags) {
      if (!new RegExp(`^${TAG_PREFIX}\\d+\\.\\d+`).test(tag)) continue;
      try {
        const hash = run(`git rev-list -n 1 ${tag}`).slice(0, 7);
        const date = run(`git log -1 --format=%ad --date=short ${tag}`);
        const version = versionFromTag(tag);
        result.push({ tag, hash, date, version });
        verbose(`Tag: ${tag} → version ${version} @ ${hash}`);
      } catch {
      }
    }
    return result;
  } catch {
    return [];
  }
}

function extractVersionFromSubject(subject) {
  const patterns = [
    /(?:release|bump(?:\s+(?:to|version)?)?|version(?:\s+to)?)\s+(?:linkumori-)?v?(\d+\.\d+(?:\.\d+)?)/i,
    /^chore(?:\([^)]*\))?!?\s*:\s*(?:release|bump|version[^:]*)\s+(?:linkumori-)?v?(\d+\.\d+(?:\.\d+)?)/i,
    /(?:linkumori-)?v(\d+\.\d+\.\d+)/
  ];
  for (const re of patterns) {
    const m = subject.match(re);
    if (m) return `v${m[1]}`;
  }
  return null;
}

function detectReleaseCommits(allCommits) {
  const taggedVersions = getVersionTags();
  const taggedHashes = new Map(taggedVersions.map(t => [shortHash(t.hash), t]));
  const seen = new Set();
  const releases = [];

  for (const commit of allCommits) {
    const sh = shortHash(commit.hash);

    if (taggedHashes.has(sh)) {
      const tag = taggedHashes.get(sh);
      if (!seen.has(tag.version.toLowerCase())) {
        releases.push({ ...commit, version: tag.version, source: 'tag' });
        seen.add(tag.version.toLowerCase());
      }
      continue;
    }

    const version = extractVersionFromSubject(commit.subject);
    if (version && !seen.has(version.toLowerCase())) {
      releases.push({ ...commit, version, source: 'commit' });
      seen.add(version.toLowerCase());
    }
  }

  releases.sort((a, b) => compareSemver(a.version, b.version));
  return releases;
}

function readChangelog() {
  if (!fs.existsSync(CLI.changelogPath)) {
    throw new Error(`${CLI.changelogPath} not found`);
  }
  return fs.readFileSync(CLI.changelogPath, 'utf8');
}

function collectLoggedHashes(changelog) {
  const hashes = new Set();
  for (const m of changelog.matchAll(/hash:\s*\[?`?([0-9a-f]{7,40})`?\]?/gi)) {
    const h = m[1].toLowerCase();
    hashes.add(h);
    hashes.add(h.slice(0, 7));
  }
  return hashes;
}

function getExistingVersionSet(changelog) {
  const versions = new Set();
  for (const m of changelog.matchAll(/^## \[(v[\d.]+)\]/gm)) {
    versions.add(m[1].toLowerCase());
  }
  return versions;
}

function humanizeDescription(desc, type) {
  if (!desc) return desc;
  let s = desc.trim();

  s = s.charAt(0).toUpperCase() + s.slice(1);

  const ABBREVS = {
    cfg: 'configuration',
    config: 'configuration',
    impl: 'implementation',
    init: 'initialization',
    deps: 'dependencies',
    dep: 'dependency',
    env: 'environment',
    pkg: 'package',
    auth: 'authentication',
    btn: 'button',
    msg: 'message',
    err: 'error',
    param: 'parameter',
    params: 'parameters',
    fn: 'function',
    func: 'function',
    util: 'utility',
    utils: 'utilities',
    ref: 'reference',
    refs: 'references',
    repo: 'repository',
    dir: 'directory',
    tmp: 'temporary',
    num: 'number',
    str: 'string',
    obj: 'object',
    arr: 'array',
    idx: 'index',
    cb: 'callback',
    ctx: 'context',
    req: 'request',
    res: 'response',
    db: 'database',
    regex: 'regular expression',
    regexp: 'regular expression'
  };
  for (const [abbr, full] of Object.entries(ABBREVS)) {
    s = s.replace(new RegExp(`\\b${abbr}\\b`, 'gi'), match => {
      const isCapital = match[0] === match[0].toUpperCase() && match[0] !== match[0].toLowerCase();
      return isCapital ? full.charAt(0).toUpperCase() + full.slice(1) : full;
    });
  }

  const TYPE_VERBS = {
    feat: [
      [/^Add\b/i, 'Introduce'],
      [/^Implement\b/i, 'Implement'],
      [/^Create\b/i, 'Create'],
      [/^New\b/i, 'Introduce new'],
      [/^Support\b/i, 'Add support for']
    ],
    fix: [
      [/^Fix\b/i, 'Resolve'],
      [/^Bug\b/i, 'Fix bug in'],
      [/^Hotfix\b/i, 'Apply hotfix for'],
      [/^Patch\b/i, 'Patch'],
      [/^Correct\b/i, 'Correct'],
      [/^Broken\b/i, 'Repair broken']
    ],
    refactor: [
      [/^Refactor\b/i, 'Restructure'],
      [/^Cleanup\b/i, 'Clean up'],
      [/^Clean up\b/i, 'Clean up'],
      [/^Reorganize\b/i, 'Reorganize'],
      [/^Rework\b/i, 'Overhaul']
    ],
    perf: [
      [/^Optim/i, 'Optimize'],
      [/^Speed/i, 'Speed up'],
      [/^Improve perf/i, 'Improve performance of']
    ],
    docs: [
      [/^Add docs\b/i, 'Document'],
      [/^Update docs\b/i, 'Refresh documentation for'],
      [/^Document\b/i, 'Document']
    ],
    chore: [
      [/^Update\b/i, 'Update'],
      [/^Bump\b/i, 'Bump'],
      [/^Upgrade\b/i, 'Upgrade']
    ]
  };
  const verbs = TYPE_VERBS[type] || [];
  for (const [pattern, replacement] of verbs) {
    if (pattern.test(s)) {
      s = s.replace(pattern, replacement);
      break;
    }
  }

  s = s
    .replace(/^Fixed\b/, 'Resolve')
    .replace(/^Added\b/, 'Add')
    .replace(/^Updated\b/, 'Update')
    .replace(/^Removed\b/, 'Remove')
    .replace(/^Deleted\b/, 'Remove')
    .replace(/^Changed\b/, 'Adjust')
    .replace(/^Rewrote\b/, 'Rewrite')
    .replace(/^Rewrites\b/, 'Rewrite');

  s = s.replace(/\.$/, '');

  return s;
}

function formatEntry(commit) {
  let desc = humanizeDescription(commit.description || commit.subject, commit.type);

  if (commit.isRevert && commit.revertedHash) {
    desc = `${desc} (reverts \`${commit.revertedHash}\`)`;
  }

  const scopePart = commit.scope ? `**${commit.scope}**: ` : '';

  let issuePart = '';
  if (commit.issues.length > 0 && CLI.repoUrl) {
    issuePart = ' ' + commit.issues.map(n => `[#${n}](${CLI.repoUrl}/issues/${n})`).join(' ');
  } else if (commit.issues.length > 0) {
    issuePart = ' ' + commit.issues.map(n => `[#${n}]`).join(' ');
  }

  const hashPart = CLI.repoUrl
    ? `hash: [\`${commit.hash}\`](${CLI.repoUrl}/commit/${commit.hash})`
    : `hash: \`${commit.hash}\``;

  return `- ${scopePart}${desc} (\`${commit.date}\`, ${hashPart})${issuePart}`;
}

function buildGroups(commits) {
  const groups = {};
  for (const cat of CATEGORY_ORDER) groups[cat] = [];

  const addedDataHashes = new Set();

  for (const commit of commits) {
    const noise = isReleaseNoise(commit);

    if (commit.isMerge) {
      verbose(`Skipping merge commit ${commit.hash}`);
    } else if (!noise) {
      const cat = typeToCategory(commit.type, commit.breaking || commit.breakingMark);
      groups[cat].push(formatEntry(commit));
    } else {
      verbose(`Noise commit ${commit.hash}: ${commit.subject}`);
    }

    const key = shortHash(commit.hash);
    if (!addedDataHashes.has(key)) {
      const dataEntries = getDataFileEntries(commit);
      if (dataEntries.length > 0) {
        groups['Changed'].push(...dataEntries);
        addedDataHashes.add(key);
      }
    }
  }

  for (const cat of Object.keys(groups)) groups[cat].sort();

  return groups;
}

function renderGroups(groups) {
  const lines = [];
  for (const heading of CATEGORY_ORDER) {
    if (groups[heading] && groups[heading].length > 0) {
      lines.push(`### ${heading}`);
      lines.push(...groups[heading]);
      lines.push('');
    }
  }
  return lines;
}

function buildUnreleasedSection(commits) {
  const groups = buildGroups(commits);
  const lines = ['## [Unreleased]'];
  const rendered = renderGroups(groups);

  if (rendered.length === 0) {
    lines.push('### Changed');
    lines.push('- No unreleased commit entries.');
    lines.push('');
  } else {
    lines.push(...rendered);
  }

  return lines.join('\n').trimEnd();
}

function buildReleaseSection(releaseCommit, previousReleaseCommit) {
  const rangeCommits = getCommitRange(previousReleaseCommit?.hash || '', releaseCommit.hash);

  const groups = buildGroups(rangeCommits);
  const rendered = renderGroups(groups);

  let compareLink = '';
  if (CLI.repoUrl && previousReleaseCommit) {
    const fromTag = tagFromVersion(previousReleaseCommit.version);
    const toTag = tagFromVersion(releaseCommit.version);
    compareLink = ` ([compare](${CLI.repoUrl}/compare/${fromTag}...${toTag}))`;
  }

  const lines = [`## [${releaseCommit.version}] - ${releaseCommit.date}${compareLink}`];

  if (rendered.length === 0) {
    const files = getChangedFilesForCommit(releaseCommit.hash);
    lines.push('### Changed');
    lines.push(`- Release ${releaseCommit.version} (hash: \`${releaseCommit.hash}\`).`);
    if (files.length > 0) {
      lines.push('- Updated files:');
      for (const file of files) lines.push(`  - \`${file}\``);
    }
    lines.push('');
  } else {
    lines.push(...rendered);
  }

  return lines.join('\n').trimEnd();
}

function replaceUnreleasedSection(changelog, unreleasedSection) {
  const start = changelog.indexOf('## [Unreleased]');
  if (start !== -1) {
    const rest = changelog.slice(start + '## [Unreleased]'.length);
    const nextVersionRel = rest.search(/\n## \[(?!Unreleased\])/);
    const end = nextVersionRel === -1 ? changelog.length : start + '## [Unreleased]'.length + nextVersionRel + 1;
    const before = changelog.slice(0, start).trimEnd();
    const after = changelog.slice(end).trimStart();
    return `${before}\n\n${unreleasedSection}\n\n${after}`;
  }

  const firstVersionIndex = changelog.search(/^## \[/m);
  if (firstVersionIndex === -1) {
    return `${changelog.trimEnd()}\n\n${unreleasedSection}\n`;
  }

  const before = changelog.slice(0, firstVersionIndex).trimEnd();
  const after = changelog.slice(firstVersionIndex).trimStart();
  return `${before}\n\n${unreleasedSection}\n\n${after}`;
}

function insertReleaseSections(changelog, releaseSections) {
  if (releaseSections.length === 0) return changelog;

  const firstReleasedHeading = changelog.search(/^## \[(?!Unreleased\]).+\]/m);
  if (firstReleasedHeading === -1) {
    return `${changelog.trimEnd()}\n\n${releaseSections.join('\n\n')}\n`;
  }

  const before = changelog.slice(0, firstReleasedHeading).trimEnd();
  const after = changelog.slice(firstReleasedHeading).trimStart();
  return `${before}\n\n${releaseSections.join('\n\n')}\n\n${after}`;
}

function generateCommitHistory() {
  info('Generating COMMIT_HISTORY.md …');
  const fmt = '%x1e%h%x1f%an%x1f%ad%x1f%s';
  const raw = run(`git log --date=short --pretty=format:${JSON.stringify(fmt)} --name-only`);
  const blocks = raw
    .split('\x1e')
    .map(b => b.trim())
    .filter(Boolean);

  const byFile = new Map();

  for (const block of blocks) {
    const lines = block.split('\n');
    const header = lines[0];
    const [hash, author, date, subject] = header.split('\x1f');
    if (!hash) continue;
    const files = lines
      .slice(1)
      .map(l => l.trim())
      .filter(l => l && !l.includes('\x1f'));
    for (const file of files) {
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push({ hash: hash.slice(0, 7), author, date, subject });
    }
  }

  const sortedFiles = [...byFile.keys()].sort();
  const mdLines = ['# Commit History', '', `_Generated on ${new Date().toISOString().slice(0, 10)}_`, ''];

  for (const file of sortedFiles) {
    mdLines.push(`## \`${file}\``, '');
    mdLines.push('| Date | Hash | Author | Description |');
    mdLines.push('|------|------|--------|-------------|');
    for (const entry of byFile.get(file)) {
      const hashCell = CLI.repoUrl ? `[\`${entry.hash}\`](${CLI.repoUrl}/commit/${entry.hash})` : `\`${entry.hash}\``;
      mdLines.push(`| ${entry.date} | ${hashCell} | ${entry.author} | ${entry.subject || ''} |`);
    }
    mdLines.push('');
  }

  const outPath = 'COMMIT_HISTORY.md';
  fs.writeFileSync(outPath, mdLines.join('\n'));
  success(`Commit history written to ${outPath} (${sortedFiles.length} files)`);
}

async function interactiveMenu() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = q => new Promise(resolve => rl.question(q, resolve));

  log(`\n${C.bold}linkumori-cli-tool — Interactive Mode${C.reset}\n`);
  log('  1) Update CHANGELOG.md (default)');
  log('  2) Preview CHANGELOG changes (dry run)');
  log('  3) Generate Commit History (COMMIT_HISTORY.md)');
  log('  4) Show recent commits');
  log('  5) Exit\n');

  const choice = (await ask('Select an option [1-5]: ')).trim();
  rl.close();

  switch (choice) {
    case '1':
      await runUpdate(false);
      break;
    case '2':
      await runUpdate(true);
      break;
    case '3':
      generateCommitHistory();
      break;
    case '4':
      showRecentCommits();
      break;
    case '5':
      log('Bye!');
      process.exit(0);
      break;
    default:
      warn(`Unknown choice "${choice}", running default update.`);
      await runUpdate(false);
  }
}

function showRecentCommits() {
  const commits = getRecentCommits(20);
  log(`\n${C.bold}Last ${commits.length} commits:${C.reset}\n`);
  for (const c of commits) {
    const typeLabel = `${C.cyan}[${c.type}]${C.reset}`;
    const scopeLabel = c.scope ? ` ${C.magenta}(${c.scope})${C.reset}` : '';
    const breakLabel = c.breaking || c.breakingMark ? ` ${C.red}BREAKING${C.reset}` : '';
    const botLabel = isBotAuthor(c.author) ? ` ${C.dim}[bot]${C.reset}` : '';
    log(
      `  ${C.dim}${c.hash}${C.reset} ${typeLabel}${scopeLabel}${breakLabel}${botLabel} ${c.description || c.subject}`
    );
  }
  log('');
}

async function runUpdate(dryRun) {
  const changelogOriginal = readChangelog();
  const allCommits = getRecentCommits(CLI.maxCommits);

  if (allCommits.length === 0) {
    warn('No commits found. Is this a git repository with commits?');
    return;
  }

  verbose(`Scanned ${allCommits.length} commits`);

  const releaseCommits = detectReleaseCommits(allCommits);
  const existingVersions = getExistingVersionSet(changelogOriginal);
  const missingReleaseCommits = releaseCommits.filter(r => !existingVersions.has(r.version.toLowerCase()));

  verbose(`Found ${releaseCommits.length} release(s), ${missingReleaseCommits.length} new`);

  const generatedReleaseSections = missingReleaseCommits.map(releaseCommit => {
    const idx = releaseCommits.findIndex(r => shortHash(r.hash) === shortHash(releaseCommit.hash));
    const previousReleaseCommit = idx >= 0 ? releaseCommits[idx + 1] : null;
    return buildReleaseSection(releaseCommit, previousReleaseCommit);
  });

  let changelog = insertReleaseSections(changelogOriginal, generatedReleaseSections);

  const loggedHashes = collectLoggedHashes(changelog);
  const latestReleaseIdx = allCommits.findIndex(c => releaseCommits.some(r => shortHash(r.hash) === shortHash(c.hash)));
  const candidateCommits = latestReleaseIdx === -1 ? allCommits : allCommits.slice(0, latestReleaseIdx);

  const unreleasedCommits = candidateCommits.filter(c => {
    const sh = shortHash(c.hash);
    return !loggedHashes.has(sh) && !loggedHashes.has(c.hash.toLowerCase());
  });

  const unreleasedSection = buildUnreleasedSection(unreleasedCommits);
  const updated = replaceUnreleasedSection(changelog, unreleasedSection);

  const breakingCount = unreleasedCommits.filter(c => c.breaking || c.breakingMark).length;
  const botCount = allCommits.filter(c => isBotAuthor(c.author)).length;
  const mergeCount = allCommits.filter(c => c.isMerge).length;
  const noiseCount = allCommits.filter(c => isReleaseNoise(c)).length;

  if (dryRun) {
    log(`\n${C.bold}--- DRY RUN: CHANGELOG preview ---${C.reset}\n`);
    log(updated);
    log(`\n${C.dim}--- end of preview ---${C.reset}`);
  } else {
    fs.writeFileSync(CLI.changelogPath, updated);
    success(`${CLI.changelogPath} updated`);
  }

  log('');
  info(`Commits scanned:             ${allCommits.length}  (full history)`);
  info(`Bot commits filtered:        ${botCount}`);
  info(`Merge/noise commits skipped: ${mergeCount + noiseCount - botCount}`);
  info(`Release sections added:      ${generatedReleaseSections.length}`);
  info(`Unreleased commits added:    ${unreleasedCommits.length}`);
  if (releaseCommits.length > 0) {
    info(`Latest release:              ${releaseCommits[0].version} (${releaseCommits[0].date})`);
  }
  if (breakingCount > 0) {
    log(`${C.red}${C.bold}⚠  Breaking changes:         ${breakingCount}${C.reset}`);
  }
  if (dryRun) {
    log(`\n${C.yellow}Dry-run mode — ${CLI.changelogPath} was NOT modified.${C.reset}`);
  }
}

async function main() {
  loadConfig();

  if (!isGitRepo()) {
    process.stderr.write(
      `${C.red}Error:${C.reset} Not inside a git repository.\n` +
        `Run ${C.cyan}git clone${C.reset} first, then try again.\n`
    );
    process.exit(1);
  }

  if (CLI.commitHistory) {
    generateCommitHistory();
  } else if (CLI.interactive) {
    await interactiveMenu();
  } else {
    await runUpdate(CLI.dryRun);
  }
}

main().catch(err => {
  process.stderr.write(`${C.red}Fatal:${C.reset} ${err.message}\n`);
  if (CLI.verbose) process.stderr.write(err.stack + '\n');
  process.exit(1);
});
