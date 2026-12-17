<div align="center">

<img src="ui/img/linkumori_icons.svg" width="128" height="128" alt="Linkumori logo">

# Linkumori

### Your links, minus the trackers.

**Clean URLs for Firefox.** Built for Manifest V3, with a whitelist, custom rules and multiple remote rule sources.

[![Firefox Add-on](https://img.shields.io/amo/v/linkumori?label=Firefox%20Add-on&logo=firefoxbrowser&logoColor=white&color=FF7139)](https://addons.mozilla.org/en-US/firefox/addon/linkumori/)
[![Users](https://img.shields.io/amo/users/linkumori?logo=firefoxbrowser&logoColor=white&color=2ea44f)](https://addons.mozilla.org/en-US/firefox/addon/linkumori/)
[![License: Apache License 2.0, optional Linkumori Exception](https://img.shields.io/badge/license-Apache%202.0%20%2B%20optional%20exception-blue)](licenses/Apache-2.0.txt)
![Manifest V3](https://img.shields.io/badge/manifest-V3-8A2BE2)
![Telemetry](https://img.shields.io/badge/telemetry-none-success)

[<img src="https://blog.mozilla.org/addons/files/2020/04/get-the-addon-fx-apr-2020.svg" alt="Get the add-on for Firefox" height="60">](https://addons.mozilla.org/en-US/firefox/addon/linkumori/)

[**Install**](#install) · [**Features**](#features) · [**Privacy**](#privacy) · [**Rules**](#rules) · [**Development**](#development) · [**Contribute**](#contribute)

</div>

---

> [!IMPORTANT]
> ## 🌅 Linkumori has ended
>
> Linkumori is no longer developed or maintained. No more updates, rule changes or fixes will be released.
>
> **This release is a final parting gift.** Its code is relicensed under the [Apache License, Version 2.0](licenses/Apache-2.0.txt), so anyone may use, study, change and share it freely, under the terms of that licence.
>
> **And one more gift:** the optional [Linkumori Exception](ADDITIONAL-NOTICE-NOT-SUBJECT-TO-APACHE.txt) waives Section 4(b) of the licence, so you don't have to mark the files you change. Everything else in the licence still applies, including keeping the copyright notices. Linkumori has no NOTICE file: [list.txt](list.txt) lists every file the licence governs, and is not a NOTICE file under Section 4. You may rely on the exception or ignore it, and keep or remove it when you share the code.
>
> ### ➡️ The successor: BreezeURL
>
> Linkumori's work continues in **[BreezeURL](https://github.com/BreezeURL/BreezeURL-Addon)**.
>
> BreezeURL is not meant to be purely open source. It will stay **free of charge**, but under a licence with reasonable restrictions rather than a fully permissive open-source licence.
>
> Thank you to everyone who used, tested, reported issues for and contributed to Linkumori. 💙

---

## ✨ See the difference

Shopping links like this one carry a pile of tracking parameters:

```diff
- https://www.amazon.com/dp/exampleProduct/ref=sxin_0_pb?__mk_de_DE=ÅMÅŽÕÑ&keywords=tea&pd_rd_i=exampleProduct&pd_rd_r=8d39e4cd-1e4f-43db-b6e7-72e969a84aa5&pd_rd_w=1pcKM&pd_rd_wg=hYrNl&pf_rd_p=50bbfd25-5ef7-41a2-68d6-74d854b30e30
+ https://www.amazon.com/dp/exampleProduct
```

> 🧹 **No popup. No setup.** Linkumori cleans the URL in the background before the page loads.

---

<a id="features"></a>

## 🚀 Features

### 🛡️ Cleaning

| Feature | Default |
|---|:---:|
| Remove tracking parameters from every request | On |
| Block requests to domains a rule marks as tracking | On |
| Block link-tracking pings (`ping` and `beacon`, hyperlink auditing) | On |
| Clean URLs a page changes with the History API | On |
| Uncloak CNAME trackers with Firefox's local DNS API | On |
| Skip localhost and private network addresses | On |
| *Copy clean link* in the context menu | On |
| Skip tracking middlemen and go straight to the destination | Off, opt-in |
| Replace ETag headers so they can't identify you | Off, opt-in |
| Stop Google and Yandex rewriting search result links | Off, opt-in |
| Keep referral and affiliate parameters | Off, opt-in |

Plus a **cleaning tool** for pasting many URLs at once, a per-tab **badge** with the number of changes, **statistics**, and an **activity log** with live updates, search, charts and export.

### ⚡ Control

- ✅ **Whitelists.** Exclude a domain everywhere, only from History API cleaning, or only in the current tab, instead of switching the whole extension off when a site breaks.
- ⏸️ **Pause.** Stop cleaning for a while or until the browser restarts.
- ✍️ **Custom rules.** Write your own providers in the custom rules editor, with a test lab and a run-order view; they take priority over built-in and remote rules.
- 🔕 **Disable and restore.** Switch off single rules or whole providers without writing counter-rules, and turn them back on any time.
- 🎛️ **Rule defaults.** Give every rule of a file the same request types, exceptions or preprocessors, and choose whose defaults apply: each file's own, yours for built-in and remote rules, or yours for everything.
- 🌐 **Multiple remote sources.** Load and merge several remote rule files, each verified against its SHA-256 hash file.
- 🔐 **Remote capabilities.** A remote file can only strip, rewrite and except until you accept its redirect and block rules, per source.
- 🧬 **Overload mode.** Merge built-in and remote rules, patch the built-in rules from remote files, or both, before your custom rules apply.
- 🩹 **Remote patches.** A remote file can replace rules by id with a `patches` list.
- 🎯 **`$removeparam` filters** with `@@` exceptions, and `$rawrule` filters for path rules.
- 🩺 **Per-tab troubleshooter.** Record what Linkumori changed in a tab and narrow a broken page down to the rule that caused it.
- 🔎 **Rules audit** and **regression** pages to inspect the loaded rules and check them against a test suite.

### 🎨 Interface

Five themes, accessibility tools on every page, and translations in 55 languages.

---

<a id="privacy"></a>

## 🔒 Privacy

<div align="center">

**No telemetry. No analytics. No usage data.**

</div>

- 🏠 All URL cleaning happens locally, inside the extension.
- 📴 Remote rules are **off by default**. Turning them on, or changing their addresses, asks you to confirm and to read the privacy policy and licence first.
- #️⃣ Every remote rule file must come with a SHA-256 hash file. A download whose hash doesn't match is refused, and the last verified copy stays in use.
- 🗂️ The log is off by default and stays on your device; troubleshooter recordings live in session storage and end with the browser session.

> [!WARNING]
> **Remote rules are for advanced users who run their own infrastructure, physical and virtual, end to end.**
> With remote rules on, your browser sends requests to the endpoint you configure. Whoever controls that server, and the hardware under it, can see your IP address, when you connected and how often.
> If you don't run your own server, leave this feature off. If you do, point Linkumori at your own endpoint: you decide what gets logged, no third party sees the traffic, and you push updates when you choose. A local network address also works, which keeps the rule list entirely inside your own network.

📄 [Extension privacy policy](privacy.md) · [CLI privacy policy](docs/legal/cli-privacy-policy.md) · 🔑 [Permissions](docs/runtime-architecture.md#permissions) · [Security policy](SECURITY.md)

---

<a id="rules"></a>

## 📜 Rules

Linkumori rules use **CLN 1.0**, one format for bundled, remote and custom rules, written as JSON or YAML. The built-in rules are built from [**Linkumori-Rulesets**](https://github.com/Linkumori/Linkumori-Rulesets); see [list.txt](list.txt).

| Guide | What's inside |
|---|---|
| 📄 [CLN 1.0 syntax summary](docs/cln-syntax-summary.md) | The format on one page: the written form, every field, preprocessors and redirect targets |
| 📘 [Rules guide and CLN 1.0 reference](docs/filter-syntax.md) | Beginner examples, every rule field, processing order, JSON/YAML authoring, shared sets, patches and validation |
| 📗 [Runtime and development guide](docs/runtime-architecture.md) | Startup, source loading, cleaning, settings, permissions and accessibility |
| 📙 [CLI privacy policy](docs/legal/cli-privacy-policy.md) | The command-line tool's privacy policy |

The [standalone rules editor](tools/rules-editor/README.md) opens, filters, checks and edits CLN files in the browser, outside the extension.

---

<a id="install"></a>

## 📦 Install

<div align="center">

### [🦊 Get it on Firefox Add-ons →](https://addons.mozilla.org/en-US/firefox/addon/linkumori/)

or download a signed build from [**Releases**](https://github.com/Linkumori/linkumori-firefox/releases/)

</div>

Linkumori needs Firefox 140 or later.

---

<a id="development"></a>

## 🛠️ Development

You need Node.js 18 or later. Bun 1.2 or later runs the maintainer tools.

```
background.js        Background entry module
src/background/      Runs in the background page: engine, rule loading, settings, startup, …
src/pages/           Extension page controllers and page-only helpers
src/shared/          Used by more than one of background, pages and the CLI
src/content/         Scripts that run inside web pages (search link fix, copy helper)
ui/                  Pages (ui/html), stylesheets, images and fonts
data/                Rule source (CLN YAML) and the built JSON and LZ4 bundles
_locales/            Translations
linkumori.js         Rules CLI
```

| Task | Command |
|---|---|
| Run every test (regression suites, runtime, UI and tooling checks) | `npm test` |
| Check the rules source | `node linkumori.js lint-rules data/linkumori-rules.yaml` |
| Build the rule JSON and LZ4 bundle | `node linkumori.js build` |
| List every CLI command | `node linkumori.js help` |
| Package the extension with web-ext | `npm run package` |
| Format the JavaScript | `npm run format` |

To try a change, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and pick `manifest.json`.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. [runtime-architecture.md](docs/runtime-architecture.md) explains startup, rule loading, request cleaning and messaging, and [tests/README.md](tests/README.md) the test harness.

---

<a id="contribute"></a>

## 🤝 Contribute

- 🐛 **Is a site broken? Have a rule to suggest?** [Open an issue](https://github.com/Linkumori/linkumori-firefox/issues/new). Rule suggestions are especially welcome.
- 🌍 **Translate.** Translate the values in [`_locales/en/messages.json`](_locales/en/messages.json) and open a pull request that adds `_locales/{language-code}/messages.json`.
- 🧑‍💻 **Write code.** See [Development](#development).

---

<div align="center">

**[Source](https://github.com/Linkumori/linkumori-firefox)** · **[License](License.txt)** · **[Privacy Policy](privacy.md)** · **[Security](SECURITY.md)** · **[Changelog](CHANGELOG.md)**

<sub>Made with 🧹 for a cleaner web.</sub>

</div>
