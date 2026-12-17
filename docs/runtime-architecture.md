# Linkumori runtime architecture

This guide describes how the current Firefox extension is assembled and how its
runtime paths interact. The CLN rule language is documented in
[filter-syntax.md](filter-syntax.md); rule authoring and contribution steps are
in [CONTRIBUTING.md](../CONTRIBUTING.md).

File names are included for navigation. Runtime details that belong to the rule
format are linked rather than duplicated here.

## Runtime boundaries

Linkumori is a Firefox Manifest V3 extension with a minimum Firefox version of
140. The main runtime is the background event page. It owns settings, rule
loading, provider compilation, request handling, and messages from extension
pages.

```mermaid
flowchart LR
    subgraph Firefox
        NET[webRequest and webNavigation] --> BG[Background event page]
        BG --> STORE[(browser.storage.local)]
        BG --> SESSION[(browser.storage.session)]
        UI[Popup and extension pages] <-->|runtime messages| BG
        BG -->|scripting API| PAGE[Open web pages]
        CS[Optional search-result scripts] --> PAGE
        DNS[Firefox DNS API] --> BG
    end
    RULES[Bundled rules] --> BG
    REMOTE[Optional configured rule and hash URLs] -. verified fetch .-> BG
    CLI[Node/Bun rule tools] --> RULES
```

The manifest declares HTTP and HTTPS host access, `webRequest` with blocking,
`webNavigation`, `storage`, `alarms`, `contextMenus`, `dns`, `tabs`,
`downloads`, `scripting`, and `activeTab`. The concrete declaration is in
[manifest.json](../manifest.json).

Runtime code has three locations:

| Location | Entry point | Responsibility |
| --- | --- | --- |
| Background event page | `background.js` | Rule sources, settings, provider engine, browser event listeners, and the message router. |
| Extension pages | `ui/html/*.html` and `ui/html/entries/*.js` | Popup, settings and custom-rule editor, activity log, rule guide, report flow, regression tools, and blocked-page UI. |
| Registered content scripts | `src/content/` | Optional Google and Yandex result-link fixes. Registration is controlled by consent, cleaning state, and a setting. |

General URL cleaning runs in the background through `webRequest`; it is not a
page-wide content script. The CLI and build scripts run under Node or Bun and
are not part of the browser runtime.

## Background module model

`background.js` imports the background modules and shared rule modules in a
deliberate order. Most modules are small IIFEs that publish a named API on
`globalThis`, such as `LinkumoriSettings`, `LinkumoriRuleSources`, and
`LinkumoriProviderCleaner`. Import order matters because modules may register
browser listeners during import and later modules consume APIs published by
earlier ones.

The entry module groups the code into these layers:

| Layer | Main files | Purpose |
| --- | --- | --- |
| Runtime and startup | `linkumori_runtime.js`, `linkumori_startup.js`, `linkumori_consent_gate.js` | Browser helpers, startup sequencing, consent checks, and the watchdog. |
| Settings and persistence | `linkumori_storage_state.js`, `linkumori_settings_store.js` | Defaults, normalization, the in-memory settings object, and storage writes. |
| Rule sources | `linkumori_rule_sources.js`, `linkumori_lz4_block.js`, `linkumori_rule_sets.js`, `linkumori_rule_patches.js`, `linkumori_rule_defaults.js` | Reading, validating, expanding, merging, and caching rule files. |
| Rule model and matching | `linkumori_cln.js`, `linkumori_rule_ids.js`, `linkumori_rule_pipeline.js`, `linkumori_url_matcher.js`, `linkumori_url_patterns.js`, `linkumori_provider_registry.js`, `linkumori_provider.js`, `linkumori_provider_cleaner.js` | CLN vocabulary, rule identities, provider selection, and URL transformations. |
| Request coordination | `linkumori_engine.js`, `linkumori_request_context.js`, `linkumori_cleaning_cycles.js`, `linkumori_whitelist.js`, `linkumori_public_suffix.js` | Request lifecycle, page context, cycle bounds, whitelist checks, and domain parsing. |
| Browser integrations and diagnostics | `linkumori_actions.js`, `linkumori_extra_protections.js`, `linkumori_content_script_manager.js`, `linkumori_activity_log.js`, `linkumori_tab_recorder.js`, `linkumori_troubleshooter.js` | Toolbar and menus, optional protections, search scripts, logs, and troubleshooting. |
| Page-side shared code | `src/pages/`, `src/shared/` | Background client, common page behavior, theme, icons, and rule helpers reused by the editor and CLI. |

## Startup and consent

`linkumori_startup.js` calls `LinkumoriStartup.run()` when imported and again
on browser startup. Startup proceeds in this order:

1. Read `browser.storage.local` through `LinkumoriSettings.ready()` and load the
   Public Suffix List. These two operations start together.
2. Consume any queued extension-page URL left for a reload.
3. Load and merge the enabled rule sources.
4. Reconcile the optional search content scripts.
5. Check current privacy-policy and adult-confirmation consent. Start cleaning
   only when the stored acceptance matches the current policy version.
6. Refresh the toolbar, context menu, History API cleaner, and watchdog.

On first install, the settings page opens at its legal section. A consent change
in local storage is handled without an add-on restart. Revoking or invalidating
consent stops the request listener and removes the managed search scripts.

`linkumori_engine.js` exposes `startCleaning()` and `stopCleaning()`. Starting
rebuilds providers, initializes tab/frame context tracking, and attaches the
blocking `webRequest.onBeforeRequest` listener. Completion and error listeners
clear per-request state. Stopping removes those listeners and clears that
state.

`linkumori_runtime.js` keeps the event page active with a periodic platform
API call. Its one-minute alarm watchdog runs a small provider-cleaning
self-check while cleaning is enabled and consent is current. Repeated failures
can trigger an add-on reload; the failure count is stored in settings.

## Settings and state ownership

`linkumori_storage_state.js` defines defaults and normalizes values at the
storage boundary. `linkumori_settings_store.js` initializes
`globalThis.liveSettings` from `browser.storage.local`, ignores unknown stored
keys, and exposes `LinkumoriSettings` for reads, writes, backups, and flushes.

| State | Owner | Lifetime |
| --- | --- | --- |
| Preferences, active rule data, source health, counters, and activity log | `liveSettings` mirrored to `browser.storage.local` | Persists across browser restarts. |
| Per-request rewrite and settled-URL state | `linkumori_engine.js`, keyed by request ID | Removed on request completion or error; bounded to limit retained state. |
| Tab and frame URLs | `linkumori_request_context.js` | In-memory; updated by navigation events and cleared when a tab closes. |
| Temporary tab whitelist | `linkumori_engine.js` | In-memory; removed when its tab closes. |
| Troubleshooter capture | `linkumori_tab_recorder.js` and `browser.storage.session` | Session-scoped, expiring, and bounded. |
| DNS canonical-name cache | `linkumori_extra_protections.js` | In-memory cache with an expiry and entry limit. |

Storage changes are normalized into `liveSettings`. The startup listener then
updates only the affected subsystems: consent starts or stops cleaning, rule
changes rebuild providers, and feature toggles reconcile the toolbar, menu,
History API listener, or content scripts. Counters and log writes can be
batched; shutdown flushes pending settings.

## Rule loading and provider compilation

The built-in source is `data/linkumori-rules-min.json.lz4`. The background
fetches it through the extension URL, decompresses it with
`LinkumoriLZ4`, validates it as CLN, expands rule sets, and applies the
configured defaults.

Remote sources are optional. Each configured source pairs a rule URL with a
hash URL. The loader fetches both without credentials or redirects, verifies
the SHA-256 digest, and then validates the rule file. Verified source data is
cached; the cache can be used when a later request or verification fails.
Remote `redirect` and `block` capabilities are separately accepted per source.

The source selection settings determine whether remote rules replace built-in
rules or use one of the overload strategies (`patch-only`, `merge-only`, or
`patch-and-merge`). Patch-only files can update built-in rules without
providing a full provider list. Custom rules are merged into the selected rule
set last. The result, metadata, hash, load status, source health, and merge
statistics are saved to settings.

Rule files pass shared checks in `linkumori_rule_sources.js` and
`linkumori_cln.js`; invalid CLN versions, keys, defaults, patches, or rule sets
prevent that source from being used. Rule sets are expanded before provider
construction. Rule defaults come from the selected defaults mode and source or
user overrides.

After loading, `linkumori_engine.js` compiles provider definitions into
`Provider` instances. `LinkumoriProviderRegistry` indexes candidates from
provider host patterns and keeps global providers available. The engine asks
the registry for candidates for each URL instead of scanning every provider.
`LinkumoriUrlMatcher` and `linkumori_url_patterns.js` handle URL and domain
pattern matching.

`LinkumoriRulePipeline` resolves duplicate rule definitions and produces the
ordered rule entries consumed by the cleaner. `LinkumoriRuleIds` assigns
explicit or generated IDs shared with the editor and CLI. Disabled IDs and
pins are applied when providers are built; the current snapshot is exposed to
the custom-rule editor.

## Request cleaning

The main request path is driven by `webRequest.onBeforeRequest`:

```mermaid
flowchart TD
    A[HTTP or HTTPS request] --> B{Cleaning started and enabled?}
    B -- no --> Z[Allow unchanged]
    B -- yes --> C{Paused, local network, or whitelisted?}
    C -- yes --> Z
    C -- no --> D{Ping or beacon blocking enabled?}
    D -- yes --> X[Cancel request]
    D -- no --> E[Build request and page context]
    E --> F[cleanUrl calls cleanPass]
    F --> G[Provider registry selects candidates]
    G --> H[Provider cleaner evaluates CLN rules]
    H --> I{Changed, blocked, or unchanged?}
    I -- blocked --> X
    I -- changed --> R[Redirect to final cleaned URL]
    I -- unchanged --> J{CNAME replay enabled?}
    J -- yes --> K[Resolve and replay alias request]
    J -- no --> Z
    K --> R
    K --> Z
```

Before rule evaluation, `evaluateRequest()` in `linkumori_engine.js` checks
that the URL is HTTP(S), cleaning has started, cleaning is enabled, no pause is
active, and the local-network and whitelist settings allow the request. A
whitelisted request is allowed unchanged. If ping/beacon blocking is enabled,
those request types are canceled before provider rules run.

For remaining requests, `requestContextManager` combines browser-supplied
`documentUrl`, `originUrl`, `initiator`, and `referrer` values with tracked tab
and frame URLs. That context is used by page-scoped patterns, exceptions, and
whitelist checks. Request state keyed by `requestId` preserves rewrites and
avoids reprocessing the URL produced by Linkumori's own redirect.

`cleanUrl()` runs provider passes through `cleanPass()`. A pass gets candidates
from the registry and returns on a blocking result or the first applicable
change unless the caller explicitly asks to run all providers. Further passes
process the changed URL. The default maximum is
`LinkumoriCleaningCycles.LIMIT` (10); unbounded mode removes that cap. A
repeated URL stops a cycle loop. Destination whitelist and local-network
checks are applied while the URL changes.

The provider cleaner handles the rule sections and CLN actions for a provider,
including exceptions, raw rules, redirects, field rules, referral rules, and
`$removeparam` filters. It records the match and transformation details used by
the log, troubleshooter, and rule-test tools. See
[filter-syntax.md](filter-syntax.md) for the section order and rule semantics.

A blocked request returns a cancellation. A main-frame block also opens the
extension's blocked page. A normal clean returns a browser redirect to the
final URL; a provider configured to navigate the tab uses the tab-update path.
Successful changes update statistics and the toolbar badge and can be written
to the activity log.

## Request context, allowlists, and pauses

`linkumori_request_context.js` tracks the top-level tab URL and frame URLs from
`webNavigation` and tab events. It seeds open tabs during initialization and
removes their context when they close. This lets a third-party request be
checked against its page and ancestor-frame context when browser request
metadata is incomplete.

`linkumori_whitelist.js` provides normalized host-pattern matching for the
persistent user whitelist and the separate History API whitelist.
`linkumori_engine.js` owns the temporary per-tab whitelist. For subresources,
a whitelist entry can match either the resource host or its page context; a
main-frame navigation checks its own URL. The temporary whitelist is discarded
with the tab.

Pausing can last for a bounded number of minutes or until the next add-on
restart. Pause state is checked in the request engine. `skipLocalNetwork`
prevents cleaning local and private network addresses before provider matching.

## Other browser paths

| Feature | Implementation | Behavior |
| --- | --- | --- |
| Copy clean link | `linkumori_actions.js` | Adds a context-menu action and calls `cleanLink()` for the copied URL. |
| History API cleaning | `linkumori_extra_protections.js` | When enabled, watches `webNavigation.onHistoryStateUpdated`, cleans the page URL, and uses `scripting.executeScript()` to call `history.replaceState()` if the page is still at the original URL. |
| CNAME uncloaking | `linkumori_extra_protections.js` | Uses Firefox DNS canonical-name resolution for eligible non-main-frame requests, rechecks the request against the canonical host, and maps any redirect back to the alias host. |
| ETag replacement | `linkumori_extra_protections.js` | When enabled, replaces an eligible response ETag with a random value that preserves its weak/quoted shape. |
| Search result link fixes | `linkumori_content_script_manager.js` and `src/content/` | Dynamically registers the shared cleaner plus Google or Yandex adapter when the setting, cleaning state, and consent allow it. |
| Rule tester and run-order simulation | `linkumori_engine.js` | Uses the compiled provider cleaner and returns transformation steps to the editor without issuing a network request. |

The ETag listener is registered with the background modules but checks consent,
cleaning state, pause, whitelist, and its setting before changing a response.
The History API listener is attached or removed as its setting changes. The
content-script manager serializes registration changes and unregisters its
managed scripts before applying the current setting.

## Extension pages and background messages

Each HTML page loads `theme_bootstrap.js` before its module entry so the saved
theme can be applied early. Entry modules import the page-specific code plus
shared utilities such as `linkumori_page_utils.js`,
`linkumori_ui_icons.js`, and `linkumori_page_core.js` where needed.

| Page | Entry point | Role |
| --- | --- | --- |
| `ui/html/popup.html` | `entries/popup.js` | Cleaning toggle, tab status, whitelist controls, and troubleshooter access. |
| `ui/html/settings.html` | `entries/settings.js` | Preferences, consent/legal information, source configuration, tools, and the embedded custom-rule editor. |
| `ui/html/activity-log.html` | `entries/activity-log.js` | Activity and statistics views, with live log updates. |
| `ui/html/rules-guide.html` | `entries/rules-guide.js` | CLN and rule-writing guide. |
| `ui/html/report-issue.html` | `entries/report-issue.js` | User-facing issue report preparation and submission flow. |
| `ui/html/regression-tests.html` | `entries/regression-tests.js` | Regression test runner page. |
| `ui/html/site-blocked.html` | `entries/site-blocked.js` | Main-frame block explanation. |

Pages call `LinkumoriBackground.call(operation, ...args)` from
`linkumori_background_client.js`. The request shape is
`{ linkumori: operation, args }`. `linkumori_message_router.js` accepts only
registered operation names, waits for settings to load, and replies with
`{ value }` or `{ error }`. The router is the page-facing API for cleaning,
settings, rule source state, editor snapshots, whitelists, pauses, and
troubleshooting operations. The activity log also uses a named runtime port to
receive new entries while it is open.

The custom-rule editor lives inside the settings page. Its ES modules under
`src/pages/custom-rules/` own provider editing, import/export, rule IDs,
defaults, rule sets, run-order simulation, and lint/status views. It reads
background-owned runtime state through the message client and reacts to local
storage changes for shared state such as the theme and rule snapshots.

## Activity, statistics, and troubleshooting

`LinkumoriActivity` builds a common entry for provider changes and optional
protections. Logging is stored only when logging is enabled and the configured
limit is nonzero; an active per-tab troubleshooting capture can also receive
entries. Open log pages receive new entries through the
`linkumori-logger` runtime port. The configured log size is capped internally.

Checked-parameter and cleaned-URL counters are maintained in `liveSettings` and
written in batches. Disabling statistics prevents counter updates. The toolbar
badge keeps per-tab cleaning counts and is cleared when a tab is removed.

`linkumori_tab_recorder.js` records failures and cleaning entries for an
explicitly started troubleshooter capture. Captures are per tab, expire, have
entry and failure limits, and use `browser.storage.session` when available.
`linkumori_troubleshooter.js` coordinates pause checks, rule bisection, and
restoring rule state after its diagnostic rounds. The message router exposes
these actions to extension pages.

## Build and change navigation

The browser entry is `background.js`; the manifest and extension pages are in
`manifest.json` and `ui/html/`. Rule source files and the compressed runtime
file are in `data/`. Shared CLN definitions are in `src/shared/` and runtime
matching is in `src/background/`.

`linkumori.js` is the Node/Bun rule build and inspection CLI. The package script
runs its build step and then `web-ext build`, writing the extension archive to
`web-ext-artifacts/`. The npm scripts and their exact commands are listed in
[package.json](../package.json).

| If you are changing… | Start with… |
| --- | --- |
| Rule syntax or validation | `docs/filter-syntax.md`, `src/shared/linkumori_cln.js`, `linkumori.js` |
| Rule loading or source precedence | `src/background/linkumori_rule_sources.js`, `src/shared/linkumori_rule_patches.js` |
| Provider selection or URL matching | `src/background/linkumori_provider_registry.js`, `linkumori_url_matcher.js`, `linkumori_url_patterns.js` |
| How rules transform a URL | `src/background/linkumori_provider_cleaner.js`, `src/background/linkumori_rule_pipeline.js` |
| Request lifecycle and context | `src/background/linkumori_engine.js`, `src/background/linkumori_request_context.js` |
| Settings persistence or startup | `src/background/linkumori_storage_state.js`, `linkumori_settings_store.js`, `linkumori_startup.js` |
| Extension-page behavior | `ui/html/entries/`, `src/pages/`, and `src/pages/custom-rules/` |
| Search, history, CNAME, or ETag integrations | `src/background/linkumori_content_script_manager.js`, `linkumori_extra_protections.js`, `src/content/` |
