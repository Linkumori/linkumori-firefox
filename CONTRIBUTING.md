# Contributing to Linkumori

Thank you for your interest in contributing to Linkumori! This document outlines the guidelines and process for contributing to the project. By participating, you are expected to uphold our [Code of Conduct](CODE_OF_CONDUCT.md).

---

## Table of Contents

1. [Getting Started](#1-getting-started)
2. [Ways to Contribute](#2-ways-to-contribute)
3. [Development Setup](#3-development-setup)
4. [Project Structure](#4-project-structure)
5. [Making Changes](#5-making-changes)
6. [Code Standards](#6-code-standards)
7. [Adding or Updating URL Rules](#7-adding-or-updating-url-rules)
8. [Submitting a Pull Request](#8-submitting-a-pull-request)
9. [Reporting Bugs](#9-reporting-bugs)
10. [Suggesting Features](#10-suggesting-features)
11. [License](#11-license)

---

## 1. Getting Started

Before contributing, please:

- Read this document in full
- Review our [Code of Conduct](CODE_OF_CONDUCT.md)
- Review our [Security Policy](SECURITY.md) — security vulnerabilities must **not** be reported as regular issues
- Familiarise yourself with the [project repository](https://github.com/Linkumori/linkumori-firefox)

---

## 2. Ways to Contribute

There are many ways to contribute beyond writing code:

- **Bug reports** — found something broken? Open an issue
- **Feature suggestions** — have an idea? Open a discussion or issue
- **URL cleaning rules** — suggest new tracking parameters or providers to add to the ruleset
- **Translations** — help localise the extension for other languages via `_locales/`
- **Documentation** — improve README, wiki, or inline code comments
- **Code** — fix bugs, implement features, or improve performance

---

## 3. Development Setup

### Requirements

Install one of the following runtimes before building:

- [Node.js (current version)](https://nodejs.org/en/download/current)
- [Bun](https://bun.com/docs/installation)

A Unix-based system (macOS or Linux) is recommended. Windows is supported but the build scripts are primarily tested on Unix-like environments.

### Clone the Repository

```bash
git clone https://github.com/Linkumori/linkumori-firefox.git
cd linkumori-firefox
```

### Build the Extension (Unsigned)

Install `web-ext`, then package the extension with Node.js:
```bash
npm install -g web-ext
npm run package
```

If Bun is installed:
```bash
bun install -g web-ext
bun run package
```

Output will be in `web-ext-artifacts/linkumori-<version>.zip`. To rebuild only
the JSON and LZ4 rules without packaging, run `node linkumori.js build`.

### Load the Extension in Firefox (Temporary)

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Select `web-ext-artifacts/output.zip` or `output.xpi`

### Build a Signed Version

1. Log in to [addons.mozilla.org](https://addons.mozilla.org) and go to **Tools → Manage API Keys** to generate credentials
2. Run the CLI tool and select **Setup Project** — this creates `.env.template`
3. Paste your API keys into `.env.template` and convert it to `.env` when prompted
4. Run the CLI tool again and select **Build & Sign Extension**

---

## 4. Project Structure

```
linkumori-firefox/
├── background.js          # Background entry module: imports src/background and src/shared
├── src/
│   ├── background/        # Runs in the background page: engine, rules, settings, startup, …
│   ├── pages/             # Extension page controllers and page-only helpers
│   ├── shared/            # Used by more than one of background, pages and the CLI
│   └── content/           # Scripts that run inside web pages (search link fix, copy helper)
├── ui/                    # Everything the extension pages show
│   ├── html/              # Pages (popup, settings, log, …) and their entries/ modules
│   ├── css/               # Stylesheets
│   ├── img/               # Toolbar, theme and page icons (img/ui/)
│   └── fonts/             # MFB Oldstyle font (CC0 1.0)
├── data/                  # Rule data files (custom and official)
├── _locales/en/           # Internationalisation strings
├── manifest.json          # Firefox MV3 extension manifest
└── linkumori.js  # Build and utility CLI
```

Key files to be aware of:

| File | Purpose |
|------|---------|
| `manifest.json` | Extension configuration, permissions, and entry points |
| `src/background/linkumori_engine.js` | Coordinates request decisions and provider lifecycle |
| `src/background/linkumori_provider.js` | Compiles CLN providers and applies provider-level matching and controls |
| `src/background/linkumori_rule_activation.js` | Resolves rule identities, scoped toggles, pins, and provider snapshots |
| `src/background/linkumori_rule_pipeline.js` | Resolves duplicate definitions and orders rules by CLN 1.0 |
| `src/shared/linkumori_removeparam.js` | Shares CLN modifier, `$removeparam`, and scoped `rawrule=` parsing across engine, editor, and CLI |
| `src/background/linkumori_provider_registry.js` | Indexes providers by hostname token |
| `src/background/linkumori_provider_cleaner.js` | Applies one provider's redirects and cleaning rules |
| `src/background/linkumori_request_context.js` | Tracks tab and frame URLs used by page-scoped rules and whitelists |
| `src/background/linkumori_cleaning_cycles.js` | Shares the termination policy across browser and in-process cleaning |
| `src/background/linkumori_settings_store.js` | `LinkumoriSettings`: reads, writes, batches and exports settings |
| `src/background/linkumori_startup.js` | `LinkumoriStartup.run()`: starts the add-on and follows settings changes |
| `src/background/linkumori_message_router.js` | The operations extension pages may ask the background for |
| `src/pages/linkumori_background_client.js` | `LinkumoriBackground.call()`: how pages ask for those operations |
| `src/shared/linkumori_consent_state.js` | Shares consent keys, policy version checks, and localized consent signatures |
| `src/shared/linkumori_privacy_policy_map.js` | Lists the privacy policy versions shown on the legal page and in Settings |
| `src/background/linkumori_consent_gate.js` | Starts cleaning only after current privacy and adult consent |
| `src/background/linkumori_storage_state.js` | Declares storage defaults and normalizes settings as they enter background state |
| `src/background/linkumori_rule_sources.js` | Loads and merges bundled, remote, cached, and custom rule sources |
| `src/pages/linkumori_settings.js` | Settings page |
| `src/background/linkumori_runtime.js` | `LinkumoriRuntime`: translated messages, restart, hashing, keep-awake; the once-a-minute watchdog self-test |
| `src/background/linkumori_activity_log.js` | `LinkumoriActivity`: the log and the checked/cleaned statistics |
| `src/background/linkumori_actions.js` | Browser actions: `LinkumoriToolbar` (toolbar icon and per-tab badge) and the *Copy clean link* context menu |
| `src/background/linkumori_url_facts.js` | `LinkumoriUrlFacts`: local-network addresses and parameter counts |
| `src/background/linkumori_tab_recorder.js` | Per-tab troubleshooter recordings |
| `data/linkumori-rules.yaml` | Canonical bundled rules source (CLN YAML) |
| `data/linkumori-rules.json` | JSON export generated from the YAML source |
| `_locales/en/messages.json` | English UI strings |

How these parts work together at runtime (startup, rule loading, request
cleaning, messaging) is described in
[docs/runtime-architecture.md](docs/runtime-architecture.md).

---

## 5. Making Changes

### Branching

- Always branch off from `main`
- Use descriptive branch names:
  - `fix/issue-description` for bug fixes
  - `feat/feature-description` for new features
  - `docs/what-you-changed` for documentation
  - `rules/provider-name` for new URL cleaning rules

### Commit Messages

Write clear, concise commit messages:

```
fix: correct etag filter false positive on redirect
feat: add support for Yandex tracking parameters
docs: update contributing guidelines
rules: add Amazon affiliate parameter stripping
```

### Generating Commit History

To view full modification history for third-party files, run `node linkumori.js commit-history` from a git clone with full history. This writes `COMMIT_HISTORY.md` with a per-file log of changes.

---

## 6. Code Standards

### General

- Write clean, readable JavaScript — prioritise clarity over cleverness
- Avoid introducing new external dependencies unless absolutely necessary; all third-party code must be reviewed and attributed in `LICENSE.md`
- Do not use inline scripts — the extension enforces `script-src 'self'` via CSP
- Do not make network requests from extension code unless strictly required and clearly documented

### Security & Privacy

- All URL processing must happen **locally** — no data should leave the browser
- Do not add permissions to `manifest.json` without discussion and clear justification
- Be mindful of `host_permissions` scope — the extension already requests broad access and any changes must be carefully considered
- Content scripts should be scoped as narrowly as possible

### Internationalisation (i18n)

- All user-facing strings must use the `linkumori-i18n.js` system and be defined in `_locales/en/messages.json`
- Do not hardcode English strings directly in HTML or JS files

### Third-Party Code

- Any new third-party code must be documented in `LICENSE.md` with copyright holder, license, and any modifications made
- Modified third-party code must include an inline notice referencing the original source
- Licenses must be compatible with MPL-2.0

---

## 7. Adding or Updating URL Rules

URL cleaning rules tell Linkumori which tracking parameters to strip, which domains to apply them to, and how to handle redirects. Bundled rules live in `data/linkumori-rules.yaml`. Use the [rules guide and CLN reference](docs/filter-syntax.md), including its [YAML authoring section](docs/filter-syntax.md#writing-cln-in-yaml).

---

### Rule File Structure

`data/linkumori-rules.yaml` follows this top-level structure:

```yaml
providers:
  providerName:
    # provider fields
  anotherProvider:
    # provider fields
```

Each key inside `providers` is a unique name for that provider (website or service). Provider names are arbitrary but should be lowercase and descriptive.

---

### All Provider Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `regexPattern` | string (regex) | One of `regexPattern` or `domainPatterns` required | Regex matched against the full URL to identify this provider |
| `domainPatterns` | array of strings | One of `regexPattern` or `domainPatterns` required | AdBlock-style domain patterns (see Domain Patterns below) |
| `block` | boolean | Yes | If `true`, blocks all requests to this provider entirely (domain blocking) |
| `redirectTab` | boolean | No | If `true`, forces following redirects even without a matching redirection rule |
| `rules` | array of strings (regex) | No | Query parameter names to strip from the URL |
| `rawRules` | array of strings (regex, `\|\|domain^$option,…,rawrule=regex` or `@@\|\|domain^$rawrule=regex`) | No | Regex patterns applied directly to the raw URL string before parameter parsing, optionally limited by a domain pattern and any `$removeparam` option; `@@` entries switch them off for matching URLs |
| `referral` | array of strings (regex) | No | Affiliate/referral parameters — stripped separately and can be toggled by the user |
| `exceptions` | array of strings (regex or `\|\|domain^` pattern) | No | URLs to skip even if they match `regexPattern` / `domainPatterns` |
| `redirections` | array of strings (regex or `\|\|domain^$redirect=…`) | No | Unwrap redirect URLs (regex capturing the destination) or send a domain to a fixed address |
| `methods` | array of strings | No | HTTP methods to apply rules to (e.g. `"GET"`, `"POST"`). If omitted, applies to all |
| `resourceTypes` | array of strings | No | Browser resource types to apply rules to (e.g. `"main_frame"`, `"sub_frame"`, `"xmlhttprequest"`) |

---

### Choosing: `regexPattern` vs `domainPatterns`

The provider requires **one** of these two fields to identify which URLs it applies to:

**`regexPattern`** — a standard JavaScript regex matched against the full URL string:
```json
"regexPattern": "^https?://([a-z0-9-]+\\.)?example\\.com/"
```

**`domainPatterns`** — an array of AdBlock-style domain patterns (simpler and preferred for most cases):
```json
"domainPatterns": ["||example.com^", "||example.co.uk^"]
```

---

### Domain Patterns Syntax

Domain patterns use AdBlock-style notation. The following formats are supported:

| Pattern | Matches |
|---------|---------|
| `\|\|example.com^` | `example.com` and all subdomains (e.g. `www.example.com`, `sub.example.com`) |
| `\|\|example.*^` | `example.com`, `example.co.uk`, `example.de`, etc. — any TLD. Only matches root domain and `www.` prefix |
| `\|\|*.example.com^` | All subdomains of `example.com` but not `example.com` itself |
| `\|\|*.example.*^` | All subdomains of `example` across any TLD |
| `\|\|example.com/path` | `example.com` and subdomains, but only on URLs starting with `/path` |

Examples:

```json
"domainPatterns": [
  "||example.com^",
  "||example.*^",
  "||cdn.example.com^",
  "||example.com/redirect"
]
```

---

### `rules` — Stripping Query Parameters

Each rule is a regex pattern matched against **query parameter keys** (not values). Parameters whose keys match are removed from the URL.

```json
"rules": [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_[a-z]+",
  "fbclid",
  "gclid",
  "mc_eid",
  "tracking_id"
]
```

Rules use anchored matching (`^rule$`), so `"ref"` will only match a parameter named exactly `ref`, not `referral`. To match both, use `"ref(erral)?"`.

To remove a parameter only on some of the provider's domains, put a domain pattern in front with `$removeparam`. Wildcards work as in `domainPatterns`:

```json
"domainPatterns": ["||amazon.*^"],
"rules": [
  "qid",
  "||amazon.de^$removeparam=tag",
  "||smile.amazon.*^$removeparam=sr"
]
```

See [docs/filter-syntax.md § rules / referral](docs/filter-syntax.md#rules--referral).

---

### `rawRules` — Raw URL String Replacement

Raw rules are regex patterns applied directly to the entire URL string via `String.replace()` **before** query parameters are parsed. Use these for tracking tokens embedded in the URL path rather than as query parameters.

```json
"rawRules": [
  "/ref=[^&]*",
  ";jsessionid=[^?]*"
]
```

To run a raw rule only on some of the provider's URLs, put a domain pattern in front, as with `$removeparam`:

```json
"rawRules": [
  "||amazon.*^/dp/$rawrule=\\/ref=[^/?]*"
]
```

The pattern decides whether the rule runs; the regex after `rawrule=` is what gets removed. Every `$removeparam` option also works, placed between `$` and `rawrule=` (which always comes last):

```json
"rawRules": [
  "||amazon.*^$third-party,method=get,~xmlhttprequest,rawrule=\\/ref=[^/?]*"
]
```

To keep raw rules from running on some URLs, add an `@@` exception. Give the raw rule an `id` and name it with `targetId`, so the exception keeps working when the rule's regex changes. Without `targetId`, nothing after `$rawrule=` stops all of the provider's raw rules there:

```json
"rawRules": [
  { "id": "ref-strip", "matchPattern": "\\/ref=[^/?]*" },
  { "matchPattern": "@@||smile.amazon.com^$rawrule=", "targetId": "ref-strip" },
  "@@||amazon.com^/checkout/$rawrule="
]
```

See [docs/filter-syntax.md § rawRules](docs/filter-syntax.md#rawrules).

> Use `rawRules` sparingly — incorrect patterns can corrupt the URL.

---

### `referral` — Affiliate Parameters

Same syntax as `rules`, but these are treated as a separate category. Users can choose to keep or strip affiliate/referral parameters independently of standard tracking parameters.

```json
"referral": [
  "ref",
  "tag",
  "affiliate_id",
  "partner"
]
```

---

### `exceptions` — Skip Specific URLs

URLs the provider should leave alone, even if they match `regexPattern` or `domainPatterns`. Each entry is either:

- a regex matched against the full URL, or
- a domain pattern starting with `|` (same syntax as `domainPatterns`).

```json
"exceptions": [
  "^https?://example\\.com/checkout",
  "||api.example.com^",
  "||example.com^/login"
]
```


---

### `redirections` — Unwrap Redirect URLs

Each entry is either:

- a regex matched against the full URL, whose **first capture group** is the real destination (it is decoded before navigation), or
- a domain redirect starting with `|`, which sends every matching URL to a fixed address.

```json
"redirections": [
  "^https?://example\\.com/redirect\\?url=([^&]*)",
  "||go.example.com^$redirect=https://example.com/"
]
```


---

### `methods` — Limit by HTTP Method

By default rules apply to all HTTP methods. Use `methods` to restrict to specific ones:

```json
"methods": ["GET"]
```

---

### `resourceTypes` — Limit by Resource Type

By default rules apply to all resource types. Use `resourceTypes` to restrict to specific browser resource types:

```json
"resourceTypes": ["main_frame", "sub_frame"]
```

Common values: `main_frame`, `sub_frame`, `stylesheet`, `script`, `image`, `font`, `object`, `xmlhttprequest`, `ping`, `media`, `websocket`, `other`.

---

### Complete Example

```json
{
  "providers": {
    "example-shop": {
      "domainPatterns": ["||example.com^", "||example.*^"],
      "block": false,
      "redirectTab": false,
      "rules": [
        "utm_[a-z]+",
        "fbclid",
        "gclid",
        "tracking_id",
        "session_id"
      ],
      "rawRules": [
        ";jsessionid=[^?#]*"
      ],
      "referral": [
        "ref",
        "tag",
        "affiliate"
      ],
      "exceptions": [
        "^https?://api\\.example\\.com/",
        "||payments.example.com^"
      ],
      "redirections": [
        "^https?://([a-z0-9-]+\\.)?example\\.com/out\\?url=([^&]*)"
      ],
      "methods": ["GET"],
      "resourceTypes": ["main_frame"]
    }
  }
}
```

---

### Branch Naming for Rule Changes

Use the `rules/` prefix when branching for rule-only contributions:

```bash
git checkout -b rules/amazon-affiliate-params
git checkout -b rules/new-provider-example-com
```

---

### What Not to Add

- Do not add rules that would break legitimate website functionality
- Do not set `block: true` without strong justification and discussion
- Do not use overly broad `regexPattern` or `domainPatterns` that could match unintended sites

---

## 8. Submitting a Pull Request

1. Ensure your branch is up to date with `main`
2. Build the extension and test it in Firefox (minimum version 140.0) before submitting
3. Verify no new permissions have been added without justification
4. Open a pull request against `main` with:
   - A clear title describing the change
   - A description of what was changed and why
   - Reference to any related issue numbers (e.g. `Closes #42`)
5. Be responsive to review feedback — maintainers may request changes before merging

Pull requests will be reviewed for:

- Correctness and functionality
- Security and privacy implications
- Code quality and adherence to project standards
- Proper attribution if third-party code is involved

---

## 9. Reporting Bugs

Before opening a bug report, please:

- Check that the issue has not already been reported
- Verify you are running the latest version of the extension
- Try reproducing the issue in a clean Firefox profile

When opening an issue, include:

- Firefox version
- Extension version (visible in `about:addons`)
- Steps to reproduce the issue
- Expected vs actual behaviour
- Any relevant URLs (you may anonymise sensitive parts)
- Browser console errors if applicable (`about:debugging` → Inspect)

> For security vulnerabilities, do **not** open a public issue. Follow the [Security Policy](SECURITY.md) instead.

---

## 10. Suggesting Features

Feature suggestions are welcome. When opening a feature request, please include:

- A clear description of the problem the feature would solve
- A proposed solution or approach if you have one
- Any privacy or permission implications
- Whether you are willing to implement it yourself

---

## 11. License

By contributing to this repository (https://github.com/Linkumori/linkumori-firefox.git), you agree that your contributions are licensed under **The 21st Century Liberation License, Version 1.0** (`licenses/21st-Century-Liberation-License-1.0.txt`) with the Contributor Variations "MPL-2.0 Grant" set out in [CONTRIBUTOR_VARIATIONS.txt](CONTRIBUTOR_VARIATIONS.txt), which also grants the **Mozilla Public License 2.0 (MPL-2.0)**, the same terms as the rest of the project: anyone may use them under either licence, at their option (`MPL-2.0 OR LicenseRef-21st-Century-Liberation-License-1.0`).

**Submission of Contributions.** Unless you explicitly state otherwise, any Contribution intentionally submitted for inclusion in Linkumori by you shall be under the terms and conditions of both licenses, without any other additional terms or conditions. Notwithstanding the above, nothing herein shall supersede or modify the terms of any separate license agreement you may have executed with Subham Mahesh regarding such Contributions.

---

*Thank you for helping make Linkumori better for everyone.*
