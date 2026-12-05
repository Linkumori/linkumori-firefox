# Linkumori runtime and development guide

How Linkumori works inside the browser: what runs where, how rules are
loaded, and what happens to a request. It is written for people changing
the code. The rule format itself is in [filter-syntax.md](filter-syntax.md);
building and linting rules are in [CONTRIBUTING.md](../CONTRIBUTING.md).
This guide also collects [permissions](#permissions) and the
[accessibility checklist](#accessibility-checklist).

File and function names are given so you can jump to the code. Line numbers
are not, because they move.

## 1. Overview

Linkumori is a Manifest V3 Firefox extension for Firefox 140 and later.
It has three kinds of runtime code:

| Part | Where it runs | What it does |
|---|---|---|
| Background page | one event page; [background.js](../background.js) imports the modules | loads rules, holds settings, cleans requests with blocking `webRequest`, answers the pages |
| Extension pages | `ui/html/*.html` with an entry module in `ui/html/entries/` | popup, settings, custom rules editor, log, tools; they talk to the background by messages |
| Content scripts | the shared search link cleaner and the site fix, injected as classic scripts only while *search link fix* is on | Google and Yandex result-link fixes |

There is no server. The only network requests Linkumori makes on its own are
for remote rule lists, and only when the user configures them (§5.2).

Extension page entry modules import `src/pages/linkumori_page_core.js` for shared
accessibility controls and version labels, `src/pages/linkumori_page_utils.js`
for shared translation, number and HTML helpers, and
`src/pages/linkumori_ui_icons.js` for named SVG placeholders and
controller-requested icons. Each page imports only the modules it uses.

```mermaid
flowchart LR
    subgraph Browser
        WR[webRequest events] --> BG
        NAV[webNavigation events] --> BG
        subgraph BG[Background page]
            ST[linkumori_settings_store.js<br/>+ linkumori_startup.js]
            RS[linkumori_rule_sources.js<br/>rule loading + merging]
            EN[src/background/linkumori_engine.js<br/>engine]
            OT[history, context menu,<br/>DNS, whitelist, ETag,<br/>badge, log, watchdog]
            ST --> RS --> EN
        end
        PG[Extension pages<br/>popup, settings, editor, log, …] <-- runtime messages --> BG
        BG -- scripting.executeScript --> TAB[Web page]
        CS[Content scripts<br/>Google / Yandex link fix] --> TAB
    end
    BG <-- browser.storage.local --> DISK[(Storage)]
    BG -. optional .-> REMOTE[Remote rule list + hash]
```

## 2. The background page

`manifest.json` loads `background.js` as an ES module. That entry module imports
the background modules in dependency order. Modules keep their own lexical
scope; APIs that cross module boundaries are published through named
`globalThis` properties while the extension moves away from implicit classic
script globals. Import order still matters for modules that register listeners
or read another module's API while loading.

| Order | Script | Role |
|---|---|---|
| 1 | `src/shared/linkumori-i18n.js` | Loads `_locales/<lang>/messages.json` and provides `LinkumoriI18n` |
| 2 | `src/background/linkumori_message_router.js` | Answers extension pages' `{ linkumori, args }` requests from its list of operations (§10) |
| 3 | `src/shared/IP-Ranger.js` | IP address parsing and classification |
| 4 | `src/background/linkumori_runtime.js` | `LinkumoriRuntime`: translated messages, add-on restart, SHA-256, keeping the event page awake; the watchdog self-test every minute (§9) |
| 5 | `src/background/linkumori_url_facts.js` | `LinkumoriUrlFacts`: local-network addresses and parameter counts |
| 6 | `src/background/linkumori_tab_recorder.js` | Per-tab troubleshooter recordings kept in session storage |
| 7 | `src/background/linkumori_activity_log.js` | `LinkumoriActivity`: log entries, troubleshooter entries and the checked/cleaned statistics (§9) |
| 8–9 | `src/shared/light-punycode.js`, `src/background/linkumori_public_suffix.js` | Punycode and `linkumoriPsl`, which reads public suffixes from the Public Suffix List |
| 10 | `src/background/linkumori_actions.js` | Browser actions: `LinkumoriToolbar` (the toolbar icon and per-tab badge counts) and the *Copy clean link* context menu |
| 11 | `src/background/linkumori_cleaning_cycles.js` | Shared termination policy for request and in-process cleaning (§6.4, §7.1) |
| 12 | `src/background/linkumori_extra_protections.js` | `LinkumoriDNS` CNAME uncloaking (§6.5), History API cleaning (§7.2) and ETag filtering (§7.4) |
| 13 | `src/shared/linkumori_regex_sample.js` | `LinkumoriRegexSample`: example strings a rule's regex matches, for the rule tester |
| 14 | `src/shared/linkumori_cln.js` | `LinkumoriCLN`: the CLN 1.0 vocabulary (keys, lists, preprocessor steps, limits) and the written-form check, shared by engine, lint, editor and rules editor (§12) |
| 15 | `src/shared/linkumori_rule_ids.js` | Generated rule ids shared with the editor and CLI (§6.2) |
| 16 | `src/shared/linkumori_rule_defaults.js` | Shared source-default handling for rules |
| 17 | `src/shared/linkumori_rule_patches.js` | Checks and applies remote rule patches (§5.3) |
| 18 | `src/shared/linkumori_rule_pins.js` | Pinned rule ids shared with the editor and CLI (§6.2) |
| 19 | `src/background/linkumori_url_matcher.js` | Linkumori's URL pattern matcher (`LinkumoriUrlMatcher`: compiles filter-list patterns and matches them against URLs) |
| 20 | `src/background/linkumori_url_patterns.js` | Compiles URL and domain patterns for the engine |
| 21 | `src/shared/linkumori_removeparam.js` | Shared CLN modifier, `$removeparam`, and pattern-scoped raw-rule parser for engine, editor and CLI |
| 22 | `src/background/linkumori_rule_pipeline.js` | Resolves duplicate definitions and sorts steps by the CLN 1.0 order key |
| 23 | `src/background/linkumori_provider_registry.js` | Builds the hostname-token provider index and bounded candidate cache (§6.3) |
| 24 | `src/background/linkumori_provider.js` | Compiles CLN provider rules and exposes matching, redirect and rule-control behavior (§6.2) |
| 25 | `src/background/linkumori_engine.js` | Coordinates request decisions, provider lifecycle and runtime setup (§6) |
| 26 | `src/background/linkumori_rule_activation.js` | Owns runtime rule ids, scoped toggles, pins, alias migration and snapshots (§6.2) |
| 27 | `src/background/linkumori_request_context.js` | Tracks tab and frame URLs for page-scoped rules, exceptions and whitelists (§6.6) |
| 28 | `src/background/linkumori_provider_cleaner.js` | Applies redirects, raw rules, field rules and `$removeparam` filters for one provider pass (§6.4) |
| 29 | `src/background/linkumori_whitelist.js` | Whitelists and the temporary tab whitelist (§8) |
| 30 | `src/background/linkumori_troubleshooter.js` | Per-tab troubleshooting capture |
| 31 | `src/shared/linkumori_lz4_block.js` | Decompresses bundled rules |
| 32 | `src/shared/linkumori_rule_sets.js` | Shared rule-set expansion for editor and CLI |
| 33 | `src/background/linkumori_storage_state.js` | Declares setting defaults and normalizes values at the storage boundary |
| 34 | `src/background/linkumori_settings_store.js` | `LinkumoriSettings`: reads settings once, then writes them now, in batches or all at once; settings backup (§4) |
| 35 | `src/background/linkumori_rule_sources.js` | Loads, validates, merges and refreshes bundled, remote, cached and custom rules (§5) |
| 36 | `src/shared/linkumori_consent_config.js` | Current policy version for the consent gate |
| 37 | `src/shared/linkumori_consent_state.js` | Shares consent keys, policy version checks and text signatures with the popup and legal page |
| 38 | `src/background/linkumori_consent_gate.js` | Enforces policy and adult consent before cleaning starts (§3) |
| 39 | `src/background/linkumori_startup.js` | `LinkumoriStartup.run()`: starts the add-on and follows settings changed elsewhere (§3) |
| 40 | `src/background/linkumori_content_script_manager.js` | Registers search link-fix scripts (§7.3) |

`linkumori_startup.js` starts the add-on while it is imported, but its
first step is an asynchronous settings read, so the modules imported after it
are loaded by the time anything else runs. The shared consent state module
reads the policy versions when its functions run, after imports finish.

### Main globals

| Global | Defined in | Holds |
|---|---|---|
| `liveSettings` | `linkumori_settings_store.js` (`LinkumoriSettings`), normalized by `linkumori_storage_state.js` | in-memory copy of every setting and of the loaded rules (§4) |
| `providers`, `providersByToken`, `globalProviders`, `providerRegistry` | src/background/linkumori_engine.js and `linkumori_provider_registry.js` | the compiled providers and hostname-token lookup index (§6.3) |
| `requestContextManager` | `linkumori_request_context.js` | URLs of each tab and frame, for context checks (§6.6) |
| `providerSnapshotState` | src/background/linkumori_engine.js and `linkumori_rule_activation.js` | every active and disabled rule with its ids, returned to the editor by `getProviderSnapshot` |
| `temporaryTabWhitelist` | linkumori_whitelist.js | per-tab domains allowed for this tab only |

### Keeping the page alive

Firefox can suspend an MV3 background event page when it is idle.
`linkumori_runtime.js` calls `browser.runtime.getPlatformInfo` every 20 seconds
so the page, its in-memory `liveSettings` and its compiled providers stay loaded.

## 3. Startup

`linkumori_startup.js` runs `LinkumoriStartup.run()` while it is imported. It
uses `linkumori_rule_sources.js` to load the selected rule sources:

```mermaid
sequenceDiagram
    participant G as LinkumoriStartup.run()
    participant L as browser.storage.local
    participant P as Public Suffix List
    participant R as loadBundledRules()
    participant E as startCleaning() (src/background/linkumori_engine.js)
    G->>L: LinkumoriSettings.ready(): get(null)
    L-->>G: all saved keys, normalized over the defaults
    G->>P: load the Public Suffix List
    G->>G: consumePostReloadOpenUrl()
    G->>R: load and merge rules (§5)
    R-->>G: liveSettings.LinkumoriRulesData
    G->>E: startCleaning() if consent was given, else stopCleaning()
    G->>G: LinkumoriToolbar.refreshIcon(), syncLinkMenu(), syncHistoryCleaner()
```

If rule loading fails, the same last four steps still run.

### Consent gate

Cleaning only starts once the user has accepted the current privacy policy
and the adult confirmation:

- `linkumori_consent_config.js` sets `Linkumoriversion`.
- `linkumori_consent_state.js` supplies the shared keys, version checks and
  text-signature helper used by the background, popup and legal page.
- `linkumori_consent_gate.js` compares the accepted values and gates startup.
- `hasPopupConsentForStartup()` compares them with the accepted versions in
  storage (`popupConsentPolicyVersionAccepted`, `popupConsentAdultAccepted`).
- Until they match, `startCleaning()` is not called, so there are no providers and
  no `webRequest` listener. The ETag filter and History API cleaning are
  registered at load time, so they check `isCleaningStarted()` and do
  nothing before then. The context menu is also created, but with no
  providers it copies links unchanged.
- Accepting in the popup or on `legal.html` writes those keys. A
  `storage.onChanged` listener in linkumori_startup.js sees them and starts cleaning
  without a restart.
- When the policy version is raised, earlier consent no longer counts:
  cleaning does not start, and `legal.html` opens.

On first install, linkumori_startup.js opens `ui/html/legal.html?source=first_install`.

### `startCleaning()`

`startCleaning()` in src/background/linkumori_engine.js:

1. starts Public Suffix List support (`initPslSupport`) and
   `requestContextManager`;
2. calls `tryInitialize()`, which builds the providers from
   `liveSettings.LinkumoriRulesData` and registers the `webRequest` listener. If no
   rules are loaded yet, it retries every 200 ms, up to 50 times, then
   registers the listener anyway;
3. calls `LinkumoriToolbar.refreshBadge()`.

It also defines `globalThis.updateProviderData()`, which rebuilds the
providers from `liveSettings.LinkumoriRulesData` without a restart (§5.5).

## 4. Settings and persistence

`liveSettings` is an in-memory object holding every setting. It is the source of
truth while the extension runs; `browser.storage.local` is its saved copy.
Only keys declared in `linkumori_storage_state.js` are read; anything else
saved in `browser.storage.local` is ignored.

- **Defaults:** `linkumori_storage_state.js` declares every default. Remote rules, logging,
  ETag filtering, redirect bypass and the search link fix start **off**.
  Built-in rules, CNAME uncloaking, domain blocking, ping blocking, the
  History API listener and the context menu start **on**.
- **Loading and writing:** `LinkumoriSettings.ready()` reads the saved
  settings once, keeps recognized keys normalized through
  `linkumori_storage_state.js`.
  `LinkumoriSettings.get(key)` and `set(key, value)` work on current keys;
  `set` rejects unknown keys, parses JSON strings, coerces booleans and
  validates remote URLs. Settings imports are checked against the current
  Linkumori storage schema.
- **Saving:** `LinkumoriSettings.save(keys)` writes keys now.
  `saveLater(keys)` queues keys and writes them within a minute (a timer,
  and the `linkumori-deferred-storage-save` alarm if the page was unloaded);
  counters and the log use this, because they change on every request.
  `saveEverything()` writes every setting, including queued ones.
- **Backup:** `LinkumoriSettings.exportAll()` is the settings file a user
  downloads: JSON-valued settings as JSON text, device-only values left out.
- **Changes made elsewhere:** some modules also listen to
  `storage.onChanged`, for keys that pages write straight to
  `browser.storage.local`:
  - `cleaningEnabled` and the theme update the toolbar icon;
  - `copyLinkMenuEnabled` rebuilds the context menu;
  - `searchLinkFixEnabled` registers or removes the content scripts;
  - the consent keys start cleaning (§3); `historyCleaningEnabled` attaches or removes the History API listener.

Keys that shape the runtime:

| Key | Meaning |
|---|---|
| `LinkumoriRulesData` | the merged rules the engine runs (§5) |
| `custom_rules` | the user's custom providers, as saved by the editor |
| `customrules_import_exclusions` | providers the user switched off (by provider signature) |
| `linkumori_disabled_rule_ids` | rules the user switched off, as `<scope>::<ruleId>` (§6.2) |
| `userWhitelist`, `historyApiWhitelist` | whitelists (§8) |
| `builtInRulesEnabled`, `remoteRulesEnabled`, `overloadModeEnabled`, `overloadModeStrategy`, `overloadModeStripRuleOrder` | which rule sources to use, how overload mode handles patches, and whether either merge mode removes provider-rule `order` values (§5) |
| `primaryRuleURL` + `primaryHashURL`, `remoteRuleSets` | remote rule sources (each `remoteRuleSets` entry is a `{ ruleURL, hashURL }` pair) |
| `remoteRulescache`, `remoteRulesHealth` | last verified remote rules; fetch history |
| `rulesLoadState`, `hashValidationStatus`, `rulesHash`, `mergeStats`, `rulesMetadata` | what was loaded, from where, and how it merged; shown in settings |
| `cleaningEnabled`, `temporaryPauseUntil` | cleaning on/off; pause end time |
| `redirectionEnabled`, `providerBlockingEnabled`, `pingBlockingEnabled`, `allowReferralMarketing`, `skipLocalNetwork`, `etagReplacementEnabled`, `linkumoriCNAMEUncloakEnabled`, … | feature switches |
| `checkedParameterCount`, `cleanedUrlCount`, `activityLog`, `activityLogLimit`, `loggingEnabled` | statistics and the log (§9) |
| `statisticsEnabled` | counters on/off (default on) |
| `badgeEnabled`, `badgeColor` | the toolbar badge on/off (default on) and its colour (default `#2563eb`) (§9) |
| `historyCleaningEnabled` | History API cleaning on/off (default on) (§7.2) |
| `unboundedCyclesEnabled` | lift the 10-cycle limit on cleaning a request (default off) (§6.4) |
| `ruleDefaultsMode`, `userRuleDefaults`, `sourceRuleDefaults` | rule defaults: where the user's own `defaults` replace the files' (`source`, `final` or `unified`; default `source`), the user's own `defaults` block, and the user's edits of a file's own block, by source ([defaults](filter-syntax.md#defaults)) |
| `remoteRuleCapabilities` | what each remote file can do and what the user accepted, as `{ files: { [ruleURL]: { derived, accepted } } }` (§5.2) |
| `disableGatekeeper` | skip the confirmation for remote rule addresses (default off) (§11.2) |

The interface language is not in `liveSettings`: the language selector in
settings writes `linkumori_language` to `browser.storage.local`, and
`src/shared/linkumori-i18n.js` reads it on every page. Left unset, the
browser's language is used.

## 5. Rule loading

`loadBundledRules()` in `linkumori_rule_sources.js` decides which rule sources to use,
merges them with the custom rules, and stores the result in
`liveSettings.LinkumoriRulesData`.

### 5.1 Sources

| Source | Where it comes from |
|---|---|
| Bundled | `data/linkumori-rules-min.json.lz4`, built by `node linkumori.js build` from `data/linkumori-rules.yaml` and decompressed with `LinkumoriLZ4` |
| Remote | one or more `ruleURL` + `hashURL` pairs set by the user (§5.2) |
| Remote cache | `remoteRulescache`: the last remote rules that passed verification |
| Custom | `custom_rules`, from the custom rules editor |
| Fallback | a small built-in list in `getEnhancedFallbackRules()`, used when nothing else loads |

### 5.2 Remote rules

Remote rules are off by default. Each source is a pair of URLs, and both
must be valid (`areValidRemoteURLsPresent()`, `isValidRuleURL()`).

1. Fetch the hash URL: 32–128 hex characters (`fetchRemoteHash`).
2. Fetch the rule URL, and check that the SHA-256 of the raw text matches
   (`fetchRemoteRules`, `verifyRulesHash`). A mismatch rejects the source.
3. Parse it as Linkumori JSON with a `providers` object, in the written form
   (`LinkumoriCLN.findWrittenFormProblems`): `cln` present, lists as lists, one
   spelling per field, and no `defaults` or `ruleSets`. Anything else rejects the
   source ([CLN 1.0 §Written form](filter-syntax.md#written-form)).

Both requests use `cache: 'no-store'`, so the rules and their hash always
come from the same moment. Sources are fetched in parallel. The ones that
pass are merged (`mergeRemoteRulesSources`): providers with the same
pattern and settings become one provider (`getProviderGroupKey`,
`mergeRemoteProviderGroup`). The result is saved as `remoteRulescache`.

New cache entries also retain the verified source text. Offline reloads parse
that text again and apply the defaults the user currently sets for that file. Older caches containing only
processed rules remain usable offline and gain source text on their next
successful refresh.

Within a merged provider, two rules count as the same when everything that
changes what they do matches, `targetId`, `order` and
`cleanHistory` included (`getStableRuleSignature`). Only one is
kept, and the other's `id` and `aliases` become aliases of it. An inactive
provider adds nothing to its group, and a provider-level
`cleanHistory` is copied onto its rules, since the merged
provider can hold only one.

Each source is checked for rule collisions
(`LinkumoriRuleIds.findRuleCollisions`), and so is each merge, for the
collisions merging creates. A merge is also checked for the same text in
`rules` from one file and `referral` from another
(`LinkumoriRuleIds.findReferralTextCollisions`). They are logged and shown in settings, and the
rules still load.

The outcome of every attempt is recorded in `remoteRulesHealth`, which
settings shows.

**Capabilities.** When a remote file loads, `resolveRemoteFileCapabilities`
records what its entries can do (`LinkumoriRuleIds.deriveRuleFileCapabilities`)
in `remoteRuleCapabilities`. `strip`, `rewrite` and `except` are active at
once; `redirect` and `block` stay off for that file until the user accepts
them in Remote Rules Health, which calls `acceptRemoteRuleCapabilities` and
reloads the remote rules. Entries that need a capability the file lacks are
left out (`restrictRuleFileCapabilities`). Without `redirect`, every raw rule
is kept but tagged `_linkumoriNoRedirect`: a raw rule can take the URL to
another scheme, host or port by a rewrite or just by deleting text, which
only shows when it runs, so `rawRuleMayChangeOrigin()` in src/background/linkumori_engine.js then
leaves such a URL unchanged. The verified cache can't be traced
to one file, so when it loads, `strip`, `rewrite` and `except` are active
and `redirect` and `block` only if every configured file has accepted them
(`getCapabilitiesAcceptedByAllRemoteFiles`). See
[CLN 1.0 §Remote file capabilities](filter-syntax.md#remote-file-capabilities).

### 5.3 Choosing the sources

```mermaid
flowchart TD
    A[loadBundledRules] --> B{built-in off<br/>and remote off?}
    B -- yes --> C[custom rules only]
    B -- no --> D{remote sources<br/>configured and valid?}
    D -- no --> E{built-in on?}
    E -- yes --> F[bundled LZ4]
    E -- no --> C
    D -- yes --> G[fetch + verify every source]
    G -- at least one passed --> H{overload mode?}
    H -- yes --> I{overload strategy}
    I -- patch-only --> I1[bundled rules + remote patches]
    I -- patch-and-merge --> I2[remote merged with bundled,<br/>then patched]
    I -- merge-only --> I3[remote merged with bundled,<br/>patches skipped]
    H -- no --> J[remote]
    G -- all failed --> K{verified cache<br/>for these sources?}
    K -- yes --> L[cached remote<br/>+ bundled in overload mode]
    K -- no --> E2{built-in on?}
    E2 -- yes --> F
    E2 -- no --> C
    F -- LZ4 fails --> M[enabled remote cache,<br/>else fallback list]
    I1 & I2 & I3 & J & L & F & M --> N[mergeCustomRules]
    C --> O[LinkumoriRulesData]
    N --> O
```

**Rule patches.** A remote file's `patches` (see
[filter syntax §Rule patches](filter-syntax.md#rule-patches)) are applied by
`applyRemoteRulePatches()` to the rules chosen above, just before
`mergeCustomRules`, including when the remote cache is used. With overload
mode on, `overloadModeStrategy` selects patch-only (use bundled rules as the
base and omit remote providers), patch-and-merge (merge remote and bundled
providers, then apply patches), or merge-only (merge providers and skip
patches). The `overloadModeStripRuleOrder` option can remove the `order` key
from built-in and remote provider rules before merging in either merge mode.
Remote patches still apply afterward and keep any `order` they specify. With
overload mode off, the strategy and order option are ignored and existing
remote rule behavior applies. When every loaded remote file holds only `patches`,
the base is the bundled rules, unmerged so their provider names stay
(`withPatchOnlyBuiltInRules`). Each patch's result (applied, unmatched or
skipped) is stored in `remoteRulesHealth.rulePatches`.

`rulesLoadState` records which path was taken, for example `bundled_rules_loaded`,
`remote_verified`, `remote_rules_partially_merged`,
`cache_remote_rules_after_remote_failure` or `fallback_rules_used`. When custom
rules are merged in, it gets a `custom` variant, such as `custom_rules_merged`.

### 5.4 Merging custom rules

`mergeCustomRules(baseRules)` builds the final list:

1. Providers the user switched off (`customrules_import_exclusions`) are
   removed from both the base rules and the custom rules.
2. Providers without `regexPattern` or `domainPatterns` are dropped.
3. A custom provider **replaces** every base provider with the same pattern
   (the same `regexPattern`, or the same `domainPatterns` in any order),
   whatever their `methods`, `resourceTypes`, `block` and
   `redirectTab` (`getProviderPatternOnlyGroupKey`). Their rules are not
   combined. Overload mode still merges built-in and remote providers only
   when the pattern and all four settings match (§5.2). Switching a provider
   off (step 1) uses the pattern-only key too (`isProviderSignatureDisabled`),
   so it removes every provider with that pattern.
   A base provider that lists several domains (identical built-in providers
   are kept as one, §6) counts as one provider per domain: a custom provider
   for exactly one of its domains replaces it for that domain only, and
   switching one of its domains off removes that domain only
   (`filterProvidersByDisabledSignatures`). In overload mode a remote provider
   for one of its domains merges with a copy of it for that domain
   (`mergeRemoteWithBundledRules`).
4. Other custom providers are added. A name already in use gets `_1`, `_2`, ….
5. Every provider goes through `attachProviderActivationIds()`: each rule
   gets its activation ids (`_linkumoriActivationIds`) and, if its id
   changed, its old ids (`_linkumoriLegacyRuleIds`); see §6.2.
6. The result is saved as `LinkumoriRulesData`, with `rulesHash` (SHA-256 of a
   key-sorted serialisation) and `mergeStats`.

### 5.5 When rules reload

Rules are loaded at startup, and again only when:

- the custom rules editor saves, or settings asks for a refresh
  (`reloadCustomRules()` / `refreshRemoteRulesNow()`). These call
  `updateProviderData()`, so the new rules apply without a restart;
- the extension restarts (`reload()`, used by some settings and by the
  watchdog).

Nothing refreshes remote rules on a timer.

## 6. The engine (`src/background/linkumori_engine.js` and `src/background/linkumori_provider.js`)

### 6.1 Providers

`buildProviders()` in `src/background/linkumori_engine.js` turns every provider in
`LinkumoriRulesData` into a `Provider` object from
`src/background/linkumori_provider.js`:

- its match pattern (`domainPatterns`, or `regexPattern` plus `hostHints`);
- its compiled rule lists: field rules, raw rules, referral-marketing rules,
  `$removeparam` filters and their `@@` exceptions, exceptions, redirections,
  field redirections;
- its `methods` and `resourceTypes`.

Rules that fail to compile, or use an option the engine does not accept,
are skipped. The custom rules editor and `lint-rules` report such rules
before they are saved.

### 6.2 Rule ids and switched-off rules

Every rule has an id: its own `id`, or one generated by `LinkumoriRuleIds`
from its list and text (see
[filter-syntax.md: Rule objects](filter-syntax.md#rule-objects)). The engine,
the rule loader, the custom rules editor and the CLI all use
`src/shared/linkumori_rule_ids.js`, so they always produce the same ids.

A rule can be switched off in two ways; both are stored in
`linkumori_disabled_rule_ids`:

| Scope | Stored as | Switches the rule off |
|---|---|---|
| Provider | `<provider>::<ruleId>` | everywhere in that provider |
| Pattern | `domainPattern:<pattern>::<ruleId>` or `regexPattern:<pattern>::<ruleId>` | only for URLs that match that one pattern |

While providers are built, `linkumori_rule_activation.js` gives each rule its identity via
`attachCoreRuleIdentity()`, then `filterCoreRuleActivationIds()` drops the
switched-off ones.

`LinkumoriRulePipeline` resolves same-text definitions and builds the two
ordered step lists. The provider and editor both use this pipeline, so the
CLN 1.0 ordering and toggle metadata come from the same implementation.

A setting saved under an old id also counts, and is then moved to the
current id (`migrateCoreRuleAliasActivationIds`). Old ids come from two
places:

- the rule's `aliases` (after a rename);
- its legacy ids, which it gets after its generated id changed.

A generated id changes with the rule's text, so the first switch-off of a
rule without an `id` fixes it (`src/shared/linkumori_rule_pins.js`). The
editor writes the id onto a custom rule; for a rule from a built-in or
remote list it stores a pin in `linkumori_rule_id_pins`:
`{ provider, section, generatedId, sourceListId, fingerprintAtToggle,
disableKeys }`. `buildProviders()` matches each provider's pins to its
current rules (same text, same generated id, or text at least 80% alike,
`resolveProviderPins`) and gives a matched rule the pinned id, activation
ids included (`applyCoreRulePin`). A switched-off rule that has no pin yet
(switched off before pins existed) gets one, and a pin matched to drifted
text remembers it as `lastSeenText`. Pins that match no rule are listed in
`providerSnapshotState.rulePins.orphaned`, which the editor shows as
*Orphaned toggles*.

The result is published as `providerSnapshotState` and returned by the
`getProviderSnapshot` runtime message, which the editor's *Disabled rules*
page lists. It is runtime state rather than a persisted setting.

### 6.3 Finding the providers for a URL

Checking every provider against every URL would be slow, so the engine
indexes providers by hostname token:

- **Providers.** Each provider registers in `providersByToken` under the
  main label of each of its `domainPatterns`. A `regexPattern` provider uses
  its `hostHints` instead. The main label is the one just before the
  public suffix: `||amazon.*^` and `||smile.amazon.co.uk^` both register
  under `amazon` (`getLookupTokens`).
- **Requests.** `getHostnameLookupTokens(host)` returns every label of the
  request host, so `www.amazon.co.uk` looks up `www`, `amazon`, `co` and
  `uk`, and finds the `amazon` providers.
- **Global providers.** Some providers are in `globalProviders` and are
  checked against **every** URL:
  - a `regexPattern` provider without `hostHints` (which is why
    `lint-rules` warns about it);
  - a provider with any domain pattern that can match without a particular
    hostname label. Examples include `*`, `/regex/`, and an unanchored word
    such as `campaign`, which can occur in the path or query.
- **Cache.** `LinkumoriProviderRegistry` keeps each host's candidate list
  (up to 512 hosts). It is dropped when the registry is rebuilt or the
  Public Suffix List finishes loading.
- **URLs without parameters.** A provider whose only actions work on query
  or fragment parameters (no `rawRules`, redirections, `paramRedirects`
  or blocking; `isParamsOnly()`) can't change a URL with no `?` and no `#`,
  so `clearUrl()` skips it for such URLs. Most subresources (scripts,
  styles, images) have no query, so they skip almost every provider.
- **`$removeparam` rules for other sites.** A `||host` URL pattern can
  only match a URL whose hostname has its labels (`LinkumoriUrlPatterns.hostKey`,
  as uBlock Origin buckets filters by hostname), so
  `matchLinkumoriRemoveParamTarget()` answers such a rule for another site
  before any other check. An `@@` rule is also tried on the page URLs. This
  is exact, not a guess: the key follows the engine's own host check.

### 6.4 Cleaning a request

The `webRequest.onBeforeRequest` listener (blocking) covers every `http`
and `https` request of every type: rules limit themselves with
`resourceTypes` (their own, or the `resourceTypes` of their file's
`defaults` or of the user's defaults, per the rule defaults mode),
providers with `resourceTypes` and `methods`, and ping blocking cancels
the fixed `PING_REQUEST_TYPES` (`ping` and `beacon`). There is no stored
list of types. It records tab and
frame URLs for `requestContextManager`, skips `data:` URLs, and calls
`clearUrl(request)`:

```mermaid
flowchart TD
    A[request] --> B{paused?}
    B -- yes --> Z[let it through]
    B -- no --> C{whitelisted?<br/>request or its page}
    C -- yes --> Z
    C -- no --> D{cleaning on?}
    D -- no --> Z
    D -- yes --> E{ping or beacon,<br/>ping blocking on?}
    E -- yes --> X[cancel]
    E -- no --> G[candidates: providers indexed under<br/>the request host + global providers]
    G --> H{next candidate matches<br/>method, type, URL?}
    H -- no more --> Y{CNAME uncloaking?}
    H -- yes --> F[on first use: collect @@ $removeparam<br/>exceptions from providers matching the page]
    F --> I[removeFieldsFormURL]
    I -- redirect --> R[redirect, or navigate the tab<br/>if redirectTab]
    I -- block --> K[cancel; a main frame then opens<br/>the siteBlockedAlert page]
    I -- changed --> M[redirect to the cleaned URL]
    I -- unchanged --> H
    Y -- decision for the CNAME --> R2[same decision,<br/>mapped back to the original host]
    Y -- none --> Z
```

The first provider that redirects, blocks or changes the URL decides the
result of a cycle (`clearUrlCycle()`). `LinkumoriCleaningCycles` runs the
next cycle on a cleaned URL right away, with the
same request details, and returns only the final URL: one redirect instead
of one per cycle, with the same result (and the same statistics) as the
browser's chain of redirects. A provider redirect, a block or a forced
navigation ends it. The browser still requests the final URL; that request
remembers the URL was already found clean, so it is not cleaned again. A
redirect is a new request, so a redirected URL goes through `clearUrl()`
again. The browser keeps the `requestId` across redirects, so
`clearUrl()` counts the cycles of each request and stops after
`LINKUMORI_MAX_CLEANING_CYCLES` (10), unless unbounded mode
(`unboundedCyclesEnabled`) is on, and an entry with a `replacePattern`
rewrites at most once per request
([Termination](filter-syntax.md#termination)). `cleanLink()` (clipboard,
context menu, rule tester) loops the same way, with the same cap
(`shouldRunAnotherCleaningCycle`). In unbounded mode no browser stops a
redirect loop there, so the shared cycle runner also stops when the URL comes
back to one it already produced.

A provider's `exceptions` are checked while matching the URL
(`matchRequestURL`), so an excepted URL never reaches the next step.
`removeFieldsFormURL(provider, url, …)` then applies the provider in the
order described in
[filter-syntax.md: Processing order](filter-syntax.md#processing-order):

1. It skips local hosts (`skipLocalNetwork`).
2. `redirections` and `paramRedirects` apply (only while redirection is on).
   A target that isn't an absolute `http` or `https` URL makes the entry
   not match (`getLinkumoriRedirectTarget()`,
   [Redirect targets](filter-syntax.md#redirect-targets)).
3. `block` blocks the request (only while domain blocking is on).
4. The ordered cleaning steps run (`getOrderedCleaningSteps()`): raw rules
   on the URL text, then field rules and referral-marketing rules on query
   and fragment parameters. Inside each stage, entries with an `order` come
   first, lowest first; then by array (rules, flagged rules,
   referral) and array position
   ([Run order](filter-syntax.md#run-order)). The provider keeps every
   definition by group and text and resolves them once, in
   `finalizeRules()`: the last definition wins and inherits the first one's
   place ([Same text twice](filter-syntax.md#same-text-twice)). Parameters
   already handled by a `$removeparam` filter are left to that filter.
5. `$removeparam` filters run, minus their `@@` exceptions and the
   exceptions collected from the page's providers. `@@` entries are checked
   against the URL the provider received, before its raw rules ran.

It logs each change and updates the badge unless called in quiet mode.

### 6.5 CNAME uncloaking

If no provider made a decision, and CNAME uncloaking is on,
`LinkumoriDNS.replayCNAMEIfNeeded()` (linkumori_extra_protections.js) checks whether the
request host is an alias:

- It asks `browser.dns.resolve(host, ['canonical_name'])`. Answers are
  cached for 10 minutes, up to 512 hosts.
- It skips page loads (`main_frame`), non-HTTP(S) URLs, IP addresses,
  proxied requests, and (by default, `cnameIgnoreRootDocument`) requests to
  the page's own host.
- A CNAME within the same registrable domain (`a.example.com` →
  `b.example.com`) counts as no CNAME.
- It runs `clearUrl()` again on the URL with the canonical host. Unless
  `cnameReplayFullURL` is on, that URL keeps only the host and drops the
  path and query.
- `cnameIgnoreRootDocument` and `cnameReplayFullURL` are exclusive: the
  settings page turns one off when the other is turned on, and if both are
  stored as on, the full URL is not replayed.
- If that produces a block or a redirect, the decision is returned with the
  original hostname put back.

### 6.6 Request context

Some decisions depend on the page a request comes from:

- `@@` exceptions, which also cover requests made by a page the provider
  matches;
- `domain=`, `first-party` and `third-party` options;
- whitelists, which also cover subresources of a whitelisted page.

`requestContextManager.collectContextURLs(request)` in
`linkumori_request_context.js` returns every URL that
can stand for that page:

- the request's `documentUrl`, `originUrl`, `initiator` and `referrer`;
- the tab's URL, kept up to date from `tabs.onUpdated` and
  `webNavigation.onCommitted`;
- the URLs of the frame's ancestor frames.

`getContextURLs(request)` is the cached form (one list per request, kept
until the current synchronous run ends or a tab or frame URL changes); the
whitelist check and `clearUrl()` share it.

The `@@` exceptions that come from the page (`getContextRemoveParamExceptions`)
are collected only when a provider is about to clean the request, and are
cached (up to 512 entries) by page URLs, target hostname, request type,
method and the referral marketing setting. The provider and its exception
pattern must match the same page. Party and `to=` checks use the hostname
of the requested resource. The cache
is dropped when the providers are rebuilt or the Public Suffix List finishes
loading. Providers with no `@@` entries are not checked against the page.

### 6.7 Public Suffix List

`initPslSupport()` loads `data/public_suffix_list.dat` into `linkumoriPsl`.
The engine uses it for:

- hostname tokens (§6.3);
- `||example.*^` patterns, which match any public suffix;
- `first-party` and `third-party`, which compare registrable domains.

If it fails to load, hostname tokens fall back to plain labels, `.*`
patterns (in rules and in the whitelist) stop matching, and
`first-party` / `third-party` compare full hostnames instead of
registrable domains.

## 7. Other cleaning paths

### 7.1 `cleanLink(url)`

`cleanLink()` (src/background/linkumori_engine.js) cleans a URL outside `webRequest`. It
uses `LinkumoriCleaningCycles` to run every provider over the URL until it
stops changing. It does not use
the token index, and there is no request, so options that depend on the
request (party, method) do not apply. For request types the URL counts as
`main_frame` (`getLinkumoriRequestType()`), the page a link opens: a rule or
`$removeparam` filter limited to other types is skipped, and one limited to
`main_frame` applies. It is used by:

- the *Copy clean link* context menu, which injects `linkumori_page_copy.js`
  and copies the result with its `linkumoriCopyText` (linkumori_actions.js);
- History API cleaning (§7.2);
- the Cleaning tool page, through the `cleanLink` operation (§10);
- the watchdog (§9).

`runRuleTestLab()` uses the same loop, but records
which provider and rule changed what. The custom rules editor's test lab
shows this trace. `traceLinkumoriWebRequestTest()` does the same through the
real `clearUrl()` for the regression page.

### 7.2 History API

`webNavigation.onHistoryStateUpdated` (linkumori_extra_protections.js) fires when a
page changes its own URL with `pushState` or `replaceState`. The listener:

1. does nothing before cleaning has started (§3), and skips the URL if it
   is paused or whitelisted, including the History API whitelist and the
   temporary tab whitelist;
2. cleans it with `cleanLink(url, { type: 'history' })`, where rules with
   `cleanHistory: false` do not run;
3. if the URL changed, runs `history.replaceState(null, "", cleanUrl)` in
   the frame with `scripting.executeScript`.

### 7.3 Search link fix (content scripts)

`linkumori_content_script_manager.js` registers two content scripts with
`scripting.registerContentScripts`, and only while `searchLinkFixEnabled`
is on (default off). They run at `document_end` in all frames, each as
`linkumori_search_link_cleaner.js` followed by a site profile:

- `linkumori_google_link_fix.js` on Google search domains stops Google from
  rewriting result links into tracking redirects;
- `linkumori_yandex_link_fix.js` does the same on Yandex.

`linkumori_search_link_cleaner.js` fixes the page's tracking functions, unwraps links
that already point at the redirect and removes tracking attributes, for links
already on the page, links added or changed later, and a link the moment it
is hovered, focused, touched or pressed.

The registration is refreshed on install, on browser start, and when the
setting changes.

### 7.4 ETag filtering

`linkumori_extra_protections.js` registers a blocking `webRequest.onHeadersReceived`
listener with `responseHeaders`. While `etagReplacementEnabled` is on (default off),
it replaces the value of each `ETag` response header with a random value of
the same form, so the ETag cannot be used as a tracking id. It does nothing
before cleaning has started (§3), and skips local hosts, whitelisted
requests, and paused cleaning.

## 8. Whitelists and pausing

| Mechanism | Stored in | Skips |
|---|---|---|
| Whitelist | `userWhitelist` | all cleaning for matching hosts, and for requests made by pages on them |
| History API whitelist | `historyApiWhitelist` | only History API cleaning (§7.2) |
| Temporary tab whitelist | memory only (`temporaryTabWhitelist`), per tab | cleaning for those hosts in that tab until it closes |
| Pause | `temporaryPauseUntil` (time), or memory only until restart | all cleaning, until the time passes or the browser restarts |

Whitelist entries are hostname patterns (`example.com` also covers its
subdomains) or IP addresses (`matchWhitelistHostnamePattern`). The popup
adds and removes entries over messaging.

## 9. Counters, badge, log and watchdog

- **Counters:** `LinkumoriActivity.countChecked(n)` counts parameters seen
  and `countCleaned()` counts cleanings, while statistics are on. Both are
  saved with `LinkumoriSettings.saveLater`.
- **Badge:** `LinkumoriToolbar.countTabCleaning(tabId)` (linkumori_actions.js)
  counts cleanings per tab and shows the number on the toolbar button. The
  count resets when the tab's URL changes. Whitelisted requests never count.
- **Log:** while logging is on, `LinkumoriActivity.record()`
  (linkumori_activity_log.js) appends an entry to the `activityLog` array, and adds
  it to the tab's troubleshooter recording while one runs:
  - the entry holds the URL before and after, the rule, the provider and
    pattern, the request type and method, the tab, and any CNAME;
  - the log keeps at most `activityLogLimit` entries (default 100, never more than
    5000), dropping the oldest;
  - it is saved within a minute (`LinkumoriSettings.saveLater`);
  - each entry also goes straight to every open log page, over a
    `runtime.connect` port named `linkumori-logger`.
- **Watchdog:** every minute (alarm `watchdog`), linkumori_runtime.js cleans
  `https://linkumori.com?utm_source=addon` with an isolated probe provider and
  checks that the result has no `utm_source`, independently of the user's
  chosen rules. It only runs while cleaning is on, consent is given and nothing
  is paused. On failure it increases
  `selfTestFailureCount` and reloads the extension, at most twice in a row. A
  success resets the count.

## 10. Messaging between the pages and the background

Pages load `src/pages/linkumori_background_client.js` and call the background
with:

```js
const enabled = await LinkumoriBackground.call('getSetting', 'cleaningEnabled');
await LinkumoriBackground.call('setSetting', 'activityLogLimit', 200);
```

The client sends `{ linkumori: operation, args }`. The router
(linkumori_message_router.js) answers `{ value }` or `{ error }`, and the
client returns the value or throws an `Error`. Before running an operation
the router waits for `LinkumoriSettings.ready()`, so a page never gets the
defaults; rule loading can still be in progress. Messages without a
`linkumori` operation are left to other listeners. The
custom-rules editor shows a loading state and refreshes its runtime counts
when `mergeStats`, `rulesLoadState` or `LinkumoriRulesData` changes in
`browser.storage.local`.

| Operation | What it does |
|---|---|
| `getSetting(key)` / `setSetting(key, value)` | read or write one known key of `liveSettings`. `setSetting` answers only after the key is saved to disk, so a restart that follows cannot lose it |
| `exportSettingsBackup()`, `saveAllSettings()` | the settings backup file; write every setting now |
| `cleanLink(url, request)` | clean one URL outside `webRequest` (§7.1) |
| `startCleaning()`, `restartAddon()`, `refreshBadge(tabId?)` | start cleaning, reload the extension, redraw the badge |
| `reloadCustomRules`, `getCustomRulesStats`, `getProviderSnapshot`, `getBundledRulesOnly` | rule loading and statistics for the settings page and the editor |
| the operations listed below | the background function of the same name |

`getCustomRulesStats` returns `customProviders`, `builtInProviders`,
`remoteProviders`, `totalProviders`, `runtimeProviders` and `rulesLoadState` from
the loaded runtime snapshot. The editor refreshes those values when the
background writes a new rule snapshot.

The operations that run the background function of the same name cover:

- whitelist changes (`addToWhitelist`, `addToTemporaryTabWhitelist`,
  `addToHistoryApiWhitelist`, the matching `removeFrom…`,
  `getHistoryApiWhitelist`, `getTemporaryTabWhitelistForTab`);
- pausing (`pauseCleaningTemporarily`, `pauseCleaningUntilRestart`,
  `resumeCleaningNow`);
- rule information (`getMergeStatistics`,
  `getRemoteRulesHealth`, `refreshRemoteRulesNow`, `getRuleDefaultsStatus`,
  which returns each source's `defaults`, the mode and the user's own and
  edited blocks);
- remote capabilities (`acceptRemoteRuleCapabilities(ruleURL,
  capabilities)`, §5.2);
- the custom rules editor's run-order panel (`getProviderRunOrder(name,
  provider, defaults)`, `simulateProviderRunOrder(name, provider,
  defaults, url, referralAllowed)` and `generateProviderTestUrl(name,
  provider, defaults)`, §11.1);
- tests (`runRuleTestLab`,
  `traceLinkumoriWebRequestTest`, `applyRegressionRuleData`, and
  `setPendingRegressionSuite` / `getPendingRegressionSuite`, which hand a
  suite from settings to `regression.html` in memory);
- the popup troubleshooter (tab recordings and rule diagnosis).

**To add an operation a page can call:** add it to `OPERATIONS` in
linkumori_message_router.js, or, for a background function a page may call
by its own name, add the name to `BY_NAME`. Anything not listed is refused
with "Unsupported background operation".

Pages also read and write some keys directly with `browser.storage.local`:
the popup's consent keys, and settings that background listeners watch (§4).

## 11. Extension pages

| Page | Script | Purpose | Main background calls |
|---|---|---|---|
| `popup.html` | `linkumori_popup.js`, `linkumori_popup_whitelist.js`, `linkumori_popup_troubleshooter.js`, consent and theme helpers | toolbar controls, counters, pause, site/history/tab whitelists, diagnostics, license view, consent gate | settings, tab and whitelist state, pause/resume, troubleshooting capture |
| `settings.html` | `linkumori_settings.js`, picker, i18n, modal and accessibility helpers | language and theme, rule-source configuration and health, feature switches, badge color, settings and remote-source import/export, regression-suite launch, reset, audit and legal documents | `getSetting`, `setSetting`, `acceptRemoteRuleCapabilities`, `refreshRemoteRulesNow`, `getRemoteRulesHealth`, `exportSettingsBackup`, `setPendingRegressionSuite` |
| `custom-rules.html` | shared rule ID/default/set/pin/filter modules and the ES modules in `src/pages/custom-rules/` (entry `main.js`) | custom providers, rule controls, import, test lab, ordering and simulation | `getSetting`, `setSetting`, `reloadCustomRules`, `getCustomRulesStats`, `getProviderSnapshot`, `getBundledRulesOnly`, `runRuleTestLab`, `getProviderRunOrder`, `simulateProviderRunOrder`, `generateProviderTestUrl` |
| `log.html` | `linkumori_log.js` and shared modal, i18n, accessibility helpers | searchable log, live events, charts, rule grouping and rule controls | log data, `setSetting`, `getTroubleshooterLogs`, port `linkumori-logger` |
| `cleaning-tool.html` | `linkumori_cleaning_tool.js` | batch-clean pasted URLs and copy the result | `cleanLink` |
| `site-blocked-alert.html` | `linkumori_site_blocked_alert.js` | safe explanation and optional visit link after a provider blocks a page | — |
| `legal.html` | `linkumori_consent_state.js` + `linkumori_privacy_policy_map.js` + `linkumori_about.js` | privacy policy and consent | `setSetting`, `saveAllSettings`, `restartAddon` |
| `report.html` | `linkumori_report.js` | validates HTTP(S) issue URLs locally, previews the complete GitHub URL, and opens it only after confirmation | — |
| `audit.html` | `linkumori_audit.js` | shows the bundled, merged, custom and cached remote rules | `getSetting` |
| `regression.html` | `linkumori_regression_page.js` | runs `tests/regression-suite.json` inside the extension | `applyRegressionRuleData`, `traceLinkumoriWebRequestTest`, `runRuleTestLab`, `exportSettingsBackup`, `startCleaning` |
| `guide.html` | `guide.js` | user guide | — |
Extension pages share `linkumori_page_core.js` for accessibility controls and manifest version labels. Every extension page loads `linkumori_ui_icons.js` before its controller; the registry also supplies dynamic icons to the custom-rules, logger, and accessibility controllers. Inline page styles live in `ui/css/page-*.css`, and repeated font faces live in `ui/css/linkumori-fonts.css`.

### 11.1 Run-order panel

The custom rules editor asks the background to describe the provider that is
currently in the editor. `getProviderRunOrder(name, provider, defaults)`
applies the custom rules' defaults, attaches generated or pinned IDs and
activation scopes, and asks `LinkumoriRulePipeline.entries()` for the ordered
raw and field rules. It returns the referral-enabled and referral-disabled
views, `$removeparam` filters, filter exceptions, and disabled-rule markers.
This dry run does not rebuild `providers` or write rule pins, aliases or a
snapshot. It reads the current disabled-rule IDs and user-pinned IDs so the
editor shows the same switches as the runtime.

The list follows `(stage, orderGroup, order, rank, arrayIndex)`. Raw rules
always run before field rules. `$removeparam` filters follow the ordered
rules. The editor allows a user to rearrange entries within one stage by
dragging or with the step buttons; it writes `order` values into the unsaved
provider text. *Undo move* restores the text from before the last move until
the user edits it. *Restore order numbers* restores the original `order`
values for entries whose rule text has not changed.

**Simulate** calls `simulateProviderRunOrder(name, provider, defaults, url,
referralAllowed)`. It validates that the URL is HTTP(S), checks provider
matching and exceptions, then calls the same `LinkumoriProviderCleaner`
used by requests. An optional step recorder captures before/after URLs for
each raw rule, field rule and `$removeparam` stage. The editor can step through
those frames or play them. The simulation applies one provider over repeated
cleaning cycles, and stops when that provider makes no change, the URL cycles,
the cycle limit is reached, or the provider redirects or blocks. It models a
main-frame GET; it does not run the full request pipeline, other providers,
whitelist checks, or browser side effects. The referral view is set only for
the synchronous call and restored immediately afterward. No counters, logs,
network requests or persistent data are changed.

**Generate test URL** calls `generateProviderTestUrl(name, provider, defaults,
referralAllowed)`. It starts with a provider-matching host or a sample URL for
`regexPattern`, uses `LinkumoriRegexSample` where possible to sample raw patterns and
field-rule parameter names, and adds `keep=1`. It checks the final URL against
the provider and its exceptions. The response includes the URL, generated
parts, and rules it could not sample. The generator is best-effort: a custom
regex, URL pattern, exception or broad filter can prevent a complete fixture;
`keep=1` can also be removed by a rule that removes every parameter. Redirect
and blocking-provider rules are omitted because they end the step-by-step
cleaning view.
### 11.2 Settings page safeguards

`linkumori_settings.js` asks before a few risky changes. These checks live in the page
only; the background accepts the keys whatever their value.

- **Gatekeeper for remote rule addresses.** Each of the rule URL, hash URL
  and remote rule sets fields stay editable. Saving changed source addresses,
  or turning on remote rules, opens the security disclaimer and asks for the
  confirmation phrase (*I accept full responsibility* in English). The user
  then reviews the privacy policy and license documents in sequence.
  One confirmation covers the rest of that settings-page session. Remote
  source import and export appear after confirmation; URLs are checked for an
  HTTPS scheme before they are saved or imported. An empty source list can be
  exported as a localized starter template.
- **Disable Gatekeeper** (`disableGatekeeper`) skips that confirmation and
  shows the import and export buttons. Turning it on opens a risk warning and
  requires its own confirmation phrase after the same three-document review.
  Turning it off needs no confirmation.
- **Redirect bypass** (`redirectionEnabled`): turning it on first shows a
  warning to review the redirect rules of every source; *Cancel* leaves it
  off.
- **Settings files.** Imports accept Linkumori backups, but only write keys
  in the current storage schema. The merged rules
  snapshot, consent acceptance and remote capability grants are not imported.
  A regression-suite JSON file opens the regression runner instead of changing
  settings. Remote source pairs from a settings file go through the same HTTPS
  validation and Gatekeeper check as edits in the form.

## 12. Code shared between the background, pages and CLI

Some logic has to agree between the background, the custom rules editor
(which does not load the background scripts) and `linkumori.js`
(Node):

| Logic | Where it lives |
|---|---|
| CLN vocabulary (top-level keys, provider fields, rule keys, preprocessor steps and limits) | `src/shared/linkumori_cln.js`, loaded by the background, the custom rules editor and the standalone rules editor and imported by the CLI; add a new key there once |
| Generated rule ids | one shared module, `src/shared/linkumori_rule_ids.js`, loaded by the background and the editor and imported by the CLI |
| Pinned rule ids | `src/shared/linkumori_rule_pins.js`, loaded and imported in the same places; pins live in `linkumori_rule_id_pins` |
| Rule syntax (`$removeparam`, modifier splitting, scoped `rawrule=`) | shared by the engine, editor and CLI through `src/shared/linkumori_removeparam.js` |
| Provider-shape validation (`targetId`, list placement, etc.) | page and CLI checks remain at their respective entry points and take their key lists from `linkumori_cln.js`; keep the checks aligned with `docs/filter-syntax.md` |
| Runtime pattern matching | `src/background/linkumori_provider.js` and `src/background/linkumori_url_patterns.js`; the CLI validates stored syntax using the shared parser |

## 13. Build time and runtime

| Build time (CLI) | Runtime (extension) |
|---|---|
| `data/linkumori-rules.yaml` is the CLN source; `build` validates it without rewriting it and exports `data/linkumori-rules.json` | never read |
| `node linkumori.js build` builds `data/linkumori-rules-min.json.lz4` with metadata | loaded at startup (§5.1) |
| `lint-rules`, `show-rule` check and inspect rules | the editor shares CLN syntax parsing and validates provider shape on save |
| `data/public_suffix_list.dat` is refreshed by the CLI | loaded by `linkumoriPsl` (§6.7) |
| `tests/regression-suite.json` is maintained in the repo | run by `regression.html` |

## 14. Things to know

Facts that matter when changing the code:

- **Remote rules have no timer.** They are fetched at startup and on a manual
  refresh (§5.5).
- **Listeners registered at load time must check consent.** Code that
  listens to browser events outside `startCleaning()` runs whether or not consent is
  given. Check `isCleaningStarted()` first, as the ETag filter and the
  History API listener do.
- **Any extension page can read or write any known setting.** `getSetting`
  and `setSetting` accept every key the settings declare; other operations
  are limited to the router's list (§10). Web pages cannot send these
  messages.
- **The first provider wins.** For each request, the first provider that
  changes, redirects or blocks it decides the result. Provider order comes
  from the merged `LinkumoriRulesData`.

## Permissions

The requested permissions are declared in [manifest.json](../manifest.json).
The extension operates on HTTP and HTTPS pages; it does not use a server to
clean URLs. Remote rule fetching is optional and starts disabled.

| Permission or host access | Purpose |
| --- | --- |
| `http://*/*` and `https://*/*` | Inspect and clean requests across HTTP and HTTPS sites. |
| `webRequest`, `webRequestBlocking` | Observe requests and remove parameters, redirect, or cancel them before loading. |
| `dns` | Resolve canonical names for CNAME uncloaking. |
| `storage` | Keep settings, rule data, whitelists, and optional logs on the device. Language and accessibility preferences use local storage; recordings use session storage. |
| `unlimitedStorage` | Store large rule lists and optional logs without the default extension-storage quota. |
| `alarms` | Schedule deferred saves, temporary pauses, and watchdog checks. |
| `activeTab` | Act on the tab selected by a user command, including copying a clean link. |
| `tabs` | Read relevant tab URLs, manage extension pages and test tabs, and navigate when a rule requires it. |
| `webNavigation` | Follow navigation and same-page History API changes for context and cleaning. |
| `contextMenus` | Provide the Copy Clean Link Location action. |
| `scripting` | Run supported page actions, including History API cleanup, search-link fixes, and copying a cleaned URL. |
| `downloads` | Export settings, logs, reports, and rule files when requested. |

The [extension privacy policy](../privacy.md) covers browser behavior. The
[CLI privacy policy](legal/cli-privacy-policy.md) covers the command-line tool.

## Accessibility checklist

This project uses WCAG 2.2 Level AA as its accessibility baseline. Level AA includes the Level A and Level AA success criteria listed below.

This section is an implementation checklist, not a conformance claim. A release should only claim WCAG 2.2 AA conformance after human testing with keyboard-only operation, browser zoom/reflow, screen reader checks, color contrast measurement, and user-flow testing across all extension pages.

Sources:

- [WCAG 2.2 recommendation](https://www.w3.org/TR/WCAG22/)
- [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [Level AA conformance](https://www.w3.org/WAI/WCAG2AA-Conformance)

### Project Rules

- Every meaningful icon, image, SVG, canvas, or generated visual needs a text alternative. Decorative visuals must be hidden from assistive technology.
- All controls must work with keyboard only. Custom controls need a correct role, focusability, visible focus, keyboard activation, and current state.
- Labels, visible text, accessible names, and tooltips must describe the same action. Icon buttons need an accessible name.
- Targets must be at least 24 by 24 CSS pixels, or have enough spacing to satisfy WCAG 2.2 target-size minimum.
- Text, controls, focus outlines, borders, and state indicators must meet AA contrast requirements in every supported theme.
- Dynamic status and validation messages must be announced with `role="status"` or another appropriate live region.
- Do not use color alone to communicate state; include text, shape, aria state, or another non-color cue.
- Pages must remain usable at 200% text zoom and in narrow responsive layouts without two-dimensional scrolling for normal reading.

### WCAG 2.2 A and AA Success Criteria

#### 1. Perceivable

- 1.1.1 Non-text Content (A): provide text alternatives or mark decorative content as decorative.
- 1.2.1 Audio-only and Video-only, Prerecorded (A): provide an equivalent alternative for prerecorded audio-only or video-only media.
- 1.2.2 Captions, Prerecorded (A): provide captions for prerecorded synchronized media.
- 1.2.3 Audio Description or Media Alternative, Prerecorded (A): provide audio description or an equivalent media alternative.
- 1.2.4 Captions, Live (AA): provide captions for live synchronized media.
- 1.2.5 Audio Description, Prerecorded (AA): provide audio description for prerecorded synchronized media.
- 1.3.1 Info and Relationships (A): expose structure, labels, relationships, and grouping programmatically.
- 1.3.2 Meaningful Sequence (A): keep reading and focus sequence meaningful.
- 1.3.3 Sensory Characteristics (A): do not rely only on shape, color, size, visual position, orientation, or sound.
- 1.3.4 Orientation (AA): do not lock content to one display orientation unless essential.
- 1.3.5 Identify Input Purpose (AA): use programmatic autocomplete/input-purpose hints where user data is collected.
- 1.4.1 Use of Color (A): do not rely on color alone.
- 1.4.2 Audio Control (A): provide control for audio that starts automatically and lasts more than three seconds.
- 1.4.3 Contrast Minimum (AA): normal text needs at least 4.5:1 contrast; large text needs at least 3:1.
- 1.4.4 Resize Text (AA): support text resize to 200% without loss of content or function.
- 1.4.5 Images of Text (AA): avoid images of text unless essential or user-customizable.
- 1.4.10 Reflow (AA): support 320 CSS px width without loss of content or function except where two-dimensional layout is essential.
- 1.4.11 Non-text Contrast (AA): UI component boundaries and meaningful graphics need at least 3:1 contrast.
- 1.4.12 Text Spacing (AA): content must remain usable when users increase line, paragraph, letter, and word spacing.
- 1.4.13 Content on Hover or Focus (AA): hover/focus content must be dismissible, hoverable, and persistent when needed.

#### 2. Operable

- 2.1.1 Keyboard (A): all functionality must work by keyboard.
- 2.1.2 No Keyboard Trap (A): keyboard focus must not get trapped.
- 2.1.4 Character Key Shortcuts (A): single-character shortcuts must be off, remappable, or active only on focus.
- 2.2.1 Timing Adjustable (A): users need control over time limits unless an exception applies.
- 2.2.2 Pause, Stop, Hide (A): moving, blinking, scrolling, or auto-updating content needs controls.
- 2.3.1 Three Flashes or Below Threshold (A): avoid flashing content above seizure thresholds.
- 2.4.1 Bypass Blocks (A): provide a way to bypass repeated blocks where applicable.
- 2.4.2 Page Titled (A): each page needs a useful title.
- 2.4.3 Focus Order (A): focus order must preserve meaning and operation.
- 2.4.4 Link Purpose, In Context (A): link purpose must be clear from text or context.
- 2.4.5 Multiple Ways (AA): provide more than one way to locate pages in a set, unless exempt.
- 2.4.6 Headings and Labels (AA): headings and labels must describe topic or purpose.
- 2.4.7 Focus Visible (AA): keyboard focus must be visible.
- 2.4.11 Focus Not Obscured, Minimum (AA): focused controls must not be entirely hidden by author-created content.
- 2.5.1 Pointer Gestures (A): multipoint or path-based gestures need a single-pointer alternative unless essential.
- 2.5.2 Pointer Cancellation (A): pointer actions must avoid accidental activation or provide undo/cancel behavior.
- 2.5.3 Label in Name (A): accessible names must include visible label text.
- 2.5.4 Motion Actuation (A): motion-triggered functions need a non-motion alternative and a way to disable motion activation.
- 2.5.7 Dragging Movements (AA): dragging must have a non-dragging alternative unless essential.
- 2.5.8 Target Size Minimum (AA): pointer targets need a 24 by 24 CSS px target or enough spacing unless an exception applies.

#### 3. Understandable

- 3.1.1 Language of Page (A): set the page language.
- 3.1.2 Language of Parts (AA): mark passages in another language when needed.
- 3.2.1 On Focus (A): focusing a control must not unexpectedly change context.
- 3.2.2 On Input (A): changing a form value must not unexpectedly change context.
- 3.2.3 Consistent Navigation (AA): repeated navigation must stay in a consistent order.
- 3.2.4 Consistent Identification (AA): repeated components must be identified consistently.
- 3.2.6 Consistent Help (A): help mechanisms repeated across pages must appear in the same relative order.
- 3.3.1 Error Identification (A): input errors must be identified and described.
- 3.3.2 Labels or Instructions (A): inputs need labels or instructions.
- 3.3.3 Error Suggestion (AA): suggest corrections when known and safe.
- 3.3.4 Error Prevention, Legal, Financial, Data (AA): risky submissions need review, confirmation, reversibility, or validation.
- 3.3.7 Redundant Entry (A): do not require users to re-enter information already provided in the same process unless necessary.
- 3.3.8 Accessible Authentication Minimum (AA): authentication must not rely on a cognitive function test unless an accessible alternative exists.

#### 4. Robust

- 4.1.2 Name, Role, Value (A): custom controls must expose their name, role, value, and state.
- 4.1.3 Status Messages (AA): status messages must be programmatically determinable without moving focus.

### Current Linkumori Implementation Notes

- Settings theme cards are implemented as two radio groups: one for preferred light themes and one for preferred dark themes.
- Settings toggle switches expose `role="switch"`, `aria-checked`, labels, descriptions, and keyboard activation.
- Settings status messages use a polite live region.
- Decorative settings SVGs are hidden from assistive technology.
- The report URL preview uses a labeled modal dialog, keeps keyboard focus inside while open, restores focus when closed, and starts on Cancel.
- A full AA audit still needs contrast measurements for every theme and manual checks across popup, settings, legal, report, audit, log, guide, blocked-site, regression, and custom-rules pages.
