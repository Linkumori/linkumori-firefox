# Linkumori CLI — Privacy Policy

**Last Updated:** December 2, 2026

This policy describes the data handling of `linkumori.js` and the build, packaging,
documentation, Git, and release scripts supplied with Linkumori 100.110.0. The
[extension privacy policy](../../privacy.md) separately describes the installed
browser extension.

---

## Data Collection and Local Processing

The supplied scripts do not include telemetry, analytics, or background reporting
to a Linkumori-operated service. Local rule and documentation commands read project
files or paths you supply and write their results locally. They do not read your
browser profile, browsing history, or installed extension settings.

Local processing can still involve personal information already present in those
inputs, such as URLs in rule files, contributor names and email addresses in Git
metadata, commit messages, and file paths. Generated documents and console output
can contain information from those inputs. Release uploads, remote Git operations,
and hosted workflows transmit data as described below.

---

## Local Commands and Generated Files

The current commands perform the following local operations:

| Command or script | Information read and output produced |
| --- | --- |
| `node linkumori.js` or `node linkumori.js build` | Validates `data/linkumori-rules.yaml`, expands rule sets and defaults, and writes `data/linkumori-rules.json` and `data/linkumori-rules-min.json.lz4`. |
| `lint-rules [file]` | Reads a local YAML, JSON, or LZ4 rule file and prints validation diagnostics. |
| `yaml-to-json [in] [out]` / `json-to-yaml [in] [out]` | Reads and validates a local rule file, expands rule sets and defaults, and writes the requested output file. |
| `show-rule <text> [file]` | Reads a local rule file and prints matching rule entries. |
| `commit-history` | Reads local Git history and writes `COMMIT_HISTORY.md`, including file paths, author names, commit dates, hashes, and subjects. |
| `npm run changelog:auto` / `bun run changelog:auto` | Reads local Git history, tags, and configuration to generate `CHANGELOG.md`. Author email addresses are processed for bot detection; commit text, dates, and hashes can appear in the output. |
| `node scripts/build-license.js` | Reads `Template.txt` and local licence texts and writes `License.txt`. |
| `npm run package` / `bun run package` | Builds the rule files, then invokes the installed `web-ext build` command to write an extension ZIP under `web-ext-artifacts/`. |
| `npm test` / `bun run test` | Runs the repository's local test suite and prints results and diagnostics. |

The rule CLI and documentation generators do not issue network requests. The
history and changelog generator may read a configured Git remote URL to create
links in the output; reading that local configuration does not contact the remote.

Packaging uses the exclusions in [`.build-ignore`](../../.build-ignore) and passes
`--no-config-discovery` to `web-ext`. It does not invoke the Mozilla uploader.
`web-ext` is an external dependency; its behavior depends on the installed version
and applicable settings. See the
[`web-ext build` documentation](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/#web-ext-build).

---

## Rules, Public Suffix List, and URL Configuration

The build uses the existing local CLN YAML source. It does not clone or download
the Linkumori-Rulesets repository, convert DNR rules, or download and merge older
rule sources.

The extension package retains the bundled `data/public_suffix_list.dat`. The
current CLI does not offer online/offline PSL prompts or download a replacement
PSL during a build. Although `data/url-config.json` remains in the repository,
the current rule builder and packaging script do not read it or contact its URLs.

---

## Network Actions and Recipients

The following actions can communicate with external services:

| Action | Recipient and information involved |
| --- | --- |
| Installing dependencies or development tools, including commands using `npx` | The configured package registries and download hosts may receive package requests and normal connection information. This is handled by the package manager or installer. |
| Running `scripts/amo-upload.js` | Mozilla Add-ons receives the extension ZIP, channel, add-on identifier, authentication token, release notes, and a separate source archive, as described below. |
| Selecting push, pull, or remote branch deletion in `scripts/git-workflow.js` | The selected Git remote receives the relevant Git requests. Pushes can send committed files and author/committer metadata. Git and its configured credential helpers handle authentication. |
| Running the supplied GitHub Actions workflows | GitHub hosts the checkout, execution, logs, and uploaded artifacts. The release workflow also pushes commits, creates a GitHub release, and invokes the Mozilla uploader. |

Network recipients may receive normal connection information, including the
connecting IP address and request timing. Their handling of submitted data is
governed by their own policies, including
[Mozilla's website privacy notice](https://www.mozilla.org/en-US/privacy/websites/)
and the
[GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

---

## Mozilla Submission and Credentials

The separate [Mozilla uploader](../../scripts/amo-upload.js) uses HTTPS requests
directly to the Mozilla Add-ons v5 API on `addons.mozilla.org`. It does not call
`web-ext sign`.

When invoked with the required environment variables, the uploader:

1. Reads `manifest.json` and selects a prebuilt ZIP in `web-ext-artifacts/` whose
   filename ends with `-<manifest-version>.zip`.
2. Reads that version's release notes from `CHANGELOG.md`, uploads the ZIP and
   selected channel to Mozilla, and polls for validation results.
3. Creates an add-on version using the upload identifier and release notes.
4. Creates `source-code.zip` with `git archive --format=zip HEAD` and uploads it
   separately as source code for that version.

The source archive contains files from the committed `HEAD` tree. The extension
package's `.build-ignore` exclusions do **not** apply to this archive. Review the
committed files and release notes before submission. The script attempts to
remove `source-code.zip` in a `finally` block after the source upload step; the
extension ZIP and other local build outputs remain.

The uploader reads these environment variables:

- `WEB_EXT_API_KEY`: the Mozilla API key, included as the issuer in an
  authentication token.
- `WEB_EXT_API_SECRET`: the secret used locally to sign that token.
- `WEB_EXT_CHANNEL`: the requested distribution channel.

It creates a JWT in memory with a random identifier, issue time, and 60-second
expiry, signs it using HMAC-SHA256, and sends it in the request's `Authorization`
header. The raw API secret is not included in the request. This follows
[Mozilla's API authentication scheme](https://mozilla.github.io/addons-server/topics/api/auth.html).

The script does not write a credential configuration file or explicitly print the
API key or secret. It does print the add-on identifier, version, channel, artifact
path, release notes, upload/version identifiers, progress, and error responses
from Mozilla. Those details can therefore appear in terminal or CI logs. The
release workflow supplies the environment values through GitHub Actions secrets.

Mozilla handles submission processing, review, and signing. Local packaging alone
does not submit the extension. Deleting a local archive does not withdraw data
already sent to Mozilla.

---

## Hosted Workflows and Retention

The release workflow can run on its configured schedule or by manual dispatch on
`main`. It installs tools, builds the package, commits and pushes release files,
generates history and changelog documents, submits to Mozilla, uploads artifacts
to GitHub, and creates a GitHub release. The regression workflow installs
dependencies and runs tests and rule validation. The commit-history workflow
generates and pushes `COMMIT_HISTORY.md` after qualifying pushes or manual runs.

Local rule outputs, generated documents, and extension ZIPs remain until you
replace or delete them. Terminal history, redirected output, and CI logs may
retain command details or diagnostics according to your environment. Remote
submissions, releases, artifacts, and logs follow the recipient's retention rules
and the repository's configured settings; these scripts do not impose a separate
remote deletion schedule.

---

## Your Control

You choose which local inputs to process, which tools to install, which Git remote
to use, and whether to run the uploader or enable hosted workflows. Review
generated documents, extension packages, source archives, and release notes before
sharing them. You can delete local outputs and use the relevant service's controls
to manage credentials, releases, artifacts, or submissions already held there.

---

## Scope and Policy Updates

This policy describes the supplied repository scripts. Modified scripts,
repackaged versions, and external tools may behave differently. The policy may be
updated as those scripts change; the "Last Updated" date records the revision.

---

## Related Documents and Implementation

- [Build and contribution instructions](../../CONTRIBUTING.md)
- [Rule syntax](../filter-syntax.md)
- [Runtime architecture](../runtime-architecture.md)
- [Extension privacy policy](../../privacy.md)
- [Notices](../../NOTICE.txt) and [licences](../../License.txt)
- [Rule CLI](../../linkumori.js), [packaging script](../../scripts/build-extension.js),
  and [Mozilla uploader](../../scripts/amo-upload.js)
- [Release workflow](../../.github/workflows/build-and-sign.yml)

---

## Applicability & Licences

This policy applies to the fullest extent permitted by law and must remain compatible with the software licence. If any conflict exists between this policy and the software licence, the licence prevails.

All first-party and third-party licences applicable to this CLI or its components remain in full effect and are not superseded or waived by this policy.

---

## Disclaimer of Warranty

THIS CLI TOOL IS PROVIDED "AS IS." ALL EXPRESS OR IMPLIED WARRANTIES — INCLUDING MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE — ARE DISCLAIMED. THE DEVELOPER AND CONTRIBUTORS ARE NOT LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING LOSS OF DATA, LOSS OF USE, OR BUSINESS INTERRUPTION) ARISING FROM USE OF THIS TOOL, EVEN IF WARNED OF THE POSSIBILITY.

This disclaimer applies to the fullest extent permitted by law.

---

## Translations

This policy is written in English. If any translation conflicts with the English version, English prevails, subject to local law.
