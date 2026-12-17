# Linkumori rules guide and CLN 1.0 reference

Linkumori CLN (Clean Link Notation) describes which URLs a provider handles and
which parameters or URL text it removes, rewrites, or redirects. The extension
loads JSON. The CLI also accepts YAML and exports the same data model as JSON
and the compressed runtime bundle.

Use this document for rule authoring, exact matching and processing behavior,
YAML examples, and validation. For source loading, settings, permissions and
accessibility, see the [runtime and development guide](runtime-architecture.md).
The [CLI privacy policy](legal/cli-privacy-policy.md) covers the command-line tool.
For a one-page overview of the format, see the [CLN 1.0 syntax summary](cln-syntax-summary.md).

- [Quick start](#quick-start), [file structure](#file-structure) and [the written form](#written-form)
- [Provider fields](#provider-fields) and [patterns](#patterns)
- [Parameter rules](#rules--referral), [filters](#removeparam-filters),
  [raw rules](#rawrules) and [exceptions](#exceptions)
- [Redirects](#redirects): [`redirections`](#redirections),
  [`paramRedirects`](#paramredirects) and [what a target must be](#redirect-targets)
- [Rule objects](#rule-objects), [preprocessors](#preprocessors), [defaults](#defaults),
  and [shared rule sets](#rulesets)
- [Processing order](#processing-order), [capabilities](#remote-file-capabilities),
  and [patches](#rule-patches)
- [Writing CLN in YAML](#writing-cln-in-yaml) and [validation](#validation-and-testing)

## Quick start

~~~json
{
  "cln": "1.0",
  "providers": {
    "shop": {
      "domainPatterns": ["||shop.example^"],
      "rules": ["utm_source", "utm_medium", "fbclid"]
    }
  }
}
~~~

This example says: “When a URL is for `shop.example` or one of its subdomains,
remove the `utm_source`, `utm_medium` and `fbclid` parameters.”

For example:

~~~text
Before: https://shop.example/item?color=blue&utm_source=email&fbclid=abc
After:  https://shop.example/item?color=blue
~~~

The address still has `color=blue` because the rules do not mention it.

## How to read the file

Think of the file as a set of website groups. Each group is called a
**provider**.

~~~text
Rule file
└── providers
    └── shop                    A name for this group; choose any name
        ├── domainPatterns      Which websites it applies to
        └── rules               Which URL parameters to remove
~~~

| Part | What it means |
| --- | --- |
| `cln` | The Linkumori format version. `"1.0"` is the current value, and every rule file must have it. |
| `providers` | The required object containing the rule groups. |
| `shop` | A label for this provider. You can choose a descriptive name. |
| `domainPatterns` | The websites Linkumori should check. |
| `rules` | The URL parameters Linkumori should remove on those websites. |

## JSON basics

- Put double quotes around property names and text values.
- Separate items with commas, but do not put a comma after the final item.
- Keep `providers` at the top level, and put each provider's options inside its braces.
- The format version key is `cln`, not `version`.

For example, this is a valid rules list:

~~~json
"rules": ["utm_source", "fbclid"]
~~~

This version is missing the comma between its items:

~~~json
"rules": ["utm_source" "fbclid"]
~~~

## File structure

A rule file is one object. Its `cln` marker is required and must be the string
`"1.0"`; a file without it, or with any other value, is rejected. Use `cln` for
the format marker and `metadata.version` for a rule list's own version.

| Top-level field | Meaning |
| --- | --- |
| `cln` | Required format marker: `"1.0"`. |
| `providers` | Object mapping provider names to provider definitions. Required for ordinary bundled and custom rule files. |
| `metadata` | Optional descriptive metadata for the rule file. |
| `defaults` | Optional values inherited by the file's rules. Not allowed in a remote file (§Written form). |
| `ruleSets` | Optional named lists expanded by `include` entries. Not allowed in a remote file (§Written form). |
| `patches` | Optional remote replacements for existing rules; a patch-only remote file can omit `providers`. |

JSON and YAML use the same field names and data types. Rule list order matters;
property order does not replace an explicit rule list or an `order` value.

### Written form

The extension reads a rule file as it is written and converts nothing. Every
field has one spelling and one shape, and a file that uses another is rejected
as a whole, wherever it comes from (built-in, remote, imported in the custom
rules editor), with the same message from `lint-rules`:

| Rule | Instead of |
| --- | --- |
| `cln` is present and `"1.0"` | leaving it out |
| `domainPatterns`, `hostHints`, `methods`, `resourceTypes` and every rule list are lists, even for one entry | `"domainPatterns": "\|\|shop.example^"` |
| A provider has only the fields in §Provider fields; its request types are `resourceTypes`, as on a rule | any other field |
| Every request type is the default: leave `resourceTypes` out | `"resourceTypes": "all"` or `["all"]` |
| A preprocessor step on every value: leave `inputs` out | `"inputs": "all"` |
| A remote file is written out: no `defaults` block and no `ruleSets`, so each rule carries its own values and every `include` is already replaced by its entries | a remote file with `defaults` or `ruleSets` |

`defaults`, `ruleSets` and YAML are for writing a source file. The CLI turns
such a file into the written form (`node linkumori.js yaml-to-json`, or `build`
for the built-in rules), and that output is what a remote server publishes.
`node linkumori.js lint-rules file.json --remote` checks a file as the extension
checks a remote one.

Custom rules are not a file: the custom rules editor saves them without `cln`
and keeps their `defaults` and `ruleSets`, which are applied when they load.
Everything else about them follows the rules above; custom rules in another
shape are not loaded, and an export in another shape is not imported.

## Provider fields

| Field | What it holds |
| --- | --- |
| `domainPatterns` | which URLs this provider handles — an array of patterns, even for one (§Patterns below). Use this or `regexPattern`, never both. Example: `"domainPatterns": ["\|\|amazon.*^"]` |
| `regexPattern` | does the same job as `domainPatterns`, but as one regex string tested against the full URL, case-insensitive. Example: `"regexPattern": "^https?:\\/\\/(?:[a-z0-9-]+\\.)*?google\\."` |
| `hostHints` | only meaningful alongside `regexPattern` — an array of `\|\|host^`-style hints so the engine only checks this provider against matching hosts, instead of testing the regex on every URL. Example: `"hostHints": ["\|\|google.com^"]` |
| `rules` | array of query/fragment parameters to strip. Example: `"rules": ["utm_source", "fbclid"]` |
| `referral` | same entry syntax as `rules`, but this array only runs while the person has *not* turned on "keep referral marketing parameters" in settings. Example: `"referral": ["ref", "tag"]` |
| `rawRules` | array of regexes run against the whole URL string; every match is deleted outright. Example: `"rawRules": ["\\/ref=[^/?]*"]` |
| `exceptions` | array of URLs (regex or domain pattern) this provider leaves completely alone — none of its other fields run when one matches. Example: `"exceptions": ["\|\|accounts.google.com^"]` |
| `redirections` | array sending matching requests to a different URL instead of editing them. Example: `"redirections": ["\|\|go.example.com^$redirect=https://example.com/"]` |
| `paramRedirects` | array naming a parameter whose own value becomes the new URL — used for "click-through" redirect links. Example: `"paramRedirects": ["redirect", "continue_url"]` |
| `block` | boolean; `true` blocks every request this provider matches outright (a full domain/URL block, not just parameter stripping) |
| `redirectTab` | boolean; `true` means a redirect on a page load (`main_frame`) navigates the whole browser tab, not just the underlying network request |
| `methods` | array restricting this provider to specific HTTP methods. Example: `"methods": ["GET"]` |
| `resourceTypes` | array restricting this provider to specific request types, with the same names as a rule's `resourceTypes`. Example: `"resourceTypes": ["main_frame", "xmlhttprequest"]`. Left out, the provider handles every request type |
| `cleanHistory` | boolean, default `true`; `false` makes rules skip same-page URL changes made via the History API (`pushState`/`replaceState`) unless a rule explicitly opts in. Ordinary network requests still apply |
| `active` | boolean; `false` disables the entire provider without deleting it from the file |

## Patterns

Used in `domainPatterns`, and in front of `exceptions`, `redirections`, `$removeparam`, and raw rules.

| Pattern | Matches |
| --- | --- |
| `\|\|example.com^` | `example.com` and every subdomain |
| `\|\|example.*^` | `example` on any suffix — `.de`, `.co.uk`, … |
| `\|\|example.com^/path` | that host when the path starts with `/path` |
| `\|https://example.com/` | URLs starting with exactly this text |
| `\|https://`, `\|http://`, `\|http*://` | every URL with that scheme; `http*` is both `http` and `https` |
| `…\|` | URLs ending with exactly this text |
| `/regex/i` | the full URL as a regex; without `i` the match is case-sensitive |
| `example.com/path` (no leading `\|`) | contains this text anywhere |
| `*` | everything |

`^` means end-of-host or any separator (`/ ? :` or end of URL). `*` is a wildcard. A single `\|` needs a scheme after it (`\|https://…`) — for a domain you always want `\|\|`.

Patterns are matched by Linkumori's own URL matcher (the same syntax as uBlock Origin), with Linkumori's own readings kept:

- After `\|\|host`, the rest of the pattern must follow the host directly: `\|\|example.com^foo/` matches `example.com/foo/` but not `/xfoo/` or `/a/foo/`. A port is not skipped: `\|\|example.com/go` does not match `example.com:8080/go` (a host-only `\|\|example.com^` does).
- `^` right before `/` takes no character: `\|\|example.com^/path` is "that host, path starting with `/path`". (uBlock Origin reads it as a separator and then a `/`.)
- `\|\|example.com` with nothing after the host ends at the host, like `\|\|example.com^`: it does not match `example.com.evil.org`. "Nothing after the host" means only host characters, `*` and maybe a port: text such as `\|\|amazon.*&tag=` is matched as written, with nothing added after it.
- `\|\|www.amazon.` (a trailing dot) is a host that starts with those labels, as in uBlock Origin: it matches `www.amazon.de` and `www.amazon.co.uk` (and `www.amazon.example.com`), not `www.amazonx.de`.
- `\|\|example.*` is `example` on a public suffix, then the rest of the pattern right after it. The suffix comes from Linkumori's Public Suffix List; while it is still loading, the pattern is a plain wildcard (`example.` then anything).
- A `*` elsewhere in the host (`\|\|ipv6.example.com*/search?`) is a plain wildcard.
- Hosts written in Unicode (`\|\|bücher.example^`) are matched in their punycode form.

### Worked example

```
||smile.amazon.*^
```

| Piece | Meaning |
| --- | --- |
| `\|\|` | domain anchor — matches the host and every subdomain |
| `smile.amazon` | the literal label required |
| `.*` | any public suffix — `.com`, `.co.jp`, `.de`, … |
| `^` | end of host — nothing else may follow directly |

## rules / referral

Each entry removes a parameter, from the query (`?a=1`) or fragment (`#a=1`):

| Entry | Removes |
| --- | --- |
| `"utm_source"` | that exact parameter |
| `"utm_[a-z]+"` | any parameter whose whole name matches |
| `"$removeparam=fbclid"` | see below — lets you add domain/method/party limits |

Names are matched after percent-decoding, in the fragment as in the query, so `"utm_source"` also removes `#%75tm_source=x`. The same holds for `$removeparam` filters and their `@@` exceptions; the decoded name is tried first, then the name as written. A fragment name is left as written when it has no `=` (a page anchor such as `#section-2`), starts with `?`, doesn't decode, or still holds an escape after one decode. Only the matching uses the decoded name: the rest of the fragment keeps its original spelling.

To strip a parameter on only *some* of a provider's URLs, put a pattern in front of `$removeparam`:

```json
"rules": ["qid", "||amazon.de^$removeparam=tag"]
```

`referral` uses the exact same syntax, but only runs while the person hasn't turned on "keep referral marketing parameters."

## $removeparam filters

### Syntax

`[@@][pattern]$removeparam[=value][,modifier,modifier,…]`

Five pieces, four of them optional:

- **`@@`** (optional) — turns this into an *exception*: it keeps a parameter instead of removing it, rather than matching anything itself. See "Exceptions" below.
- **`pattern`** (optional) — a domain pattern (§Patterns) narrowing the filter to only some of the provider's URLs, e.g. `||amazon.de^`. Leave it out and the filter applies to every URL the provider already matches — it can only narrow, never widen, what the provider covers.
- **`$removeparam`** — the keyword itself; always required.
- **`=value`** (optional) — which parameter(s) to target. Leave it out entirely (just `$removeparam`) to remove *every* parameter.
- **`,modifier,modifier,…`** (optional) — comma-separated conditions narrowing *when* the filter fires. Every modifier listed must hold; there's no "or" between them.

### Value

The first character after `=` decides what's targeted:

| Value | Removes |
| --- | --- |
| *(nothing after `=`, or no `=` at all)* | every parameter |
| `~name` | every parameter *except* `name` |
| `/regex/i` | any parameter whose name — or `name=value` together — matches; add `i` for case-insensitive |
| `\|prefix` | any parameter whose name starts with `prefix` |
| `name` | just that one parameter, by exact name |
| `\~name`, `\\|name`, `\/name/` | the parameter with that exact name, `~`, `\|` or `/` included |

A backslash makes the next character literal, so any parameter name can be targeted:

| Value | Removes the parameter named |
| --- | --- |
| `\~foo` | `~foo` |
| `\\|foo` | `\|foo` |
| `\/foo/` | `/foo/` |
| `a\,b` | `a,b` — the comma doesn't start the modifier list |
| `\\foo` | `\foo` |

- **Only these five.** `\~`, `\|`, `\/`, `\,` and `\\` are the escapes in a name value; a backslash before any other character is a `lint-rules` error.
- **Regex values** keep the backslash's regex meaning. A comma after a backslash never starts the modifier list, in any value form.
- **Everywhere a value is read:** `rules`, `referral`, `paramRedirects` and `@@` entries.
- **In JSON** each backslash is written twice: `"$removeparam=\\~foo"`.

### Modifiers

Everything after the first comma — one comma-separated condition per modifier. Every modifier listed must hold; there's no "or" between them. `~` in front of a domain, method, or request-type value excludes it instead of requiring it. Opposite `*-party` modifiers can't be combined: `first-party` or `strict-first-party` together with `third-party` or `strict-third-party` is rejected. A plain and a strict modifier of the same side can be combined, and the narrower one decides.

| Modifier | Group | Meaning |
| --- | --- | --- |
| `domain=a.com\|~b.com` | Where from/to | the *page* that made the request must (or, with `~`, must not) be one of these — a `\|`-separated list, regex values allowed |
| `to=a.com\|~b.com` | Where from/to | the request's own *target* must (or must not) be one of these, independent of what page made it |
| `method=get\|~post` | Where from/to | the HTTP method must (or must not) be one of `get`, `head`, `options`, `post`, `put`, `patch`, `delete`, `connect` |
| `first-party` | Party | request target shares the page's *registrable* domain — `a.example.com` and `b.example.com` count as the same party |
| `third-party` | Party | request target has a *different* registrable domain than the page |
| `strict-first-party` | Party | request target is the *exact same hostname* as the page |
| `strict-third-party` | Party | request target is any different hostname than the page — even a subdomain counts as third-party here |
| `document` | Request type | the top-level page load itself |
| `subdocument` | Request type | an iframe's own document |
| `script` | Request type | a JavaScript file |
| `stylesheet` | Request type | a CSS file |
| `image` | Request type | an image file |
| `imageset` | Request type | one candidate of an `<img srcset>` set |
| `media` | Request type | an audio or video file |
| `font` | Request type | a web font file |
| `object` | Request type | embedded plugin content (`<object>`, `<embed>`) |
| `xmlhttprequest` | Request type | an XHR or `fetch()` call made by page script |
| `websocket` | Request type | a WebSocket connection |
| `ping` | Request type | a `navigator.sendBeacon()` or link-ping request |
| `other` | Request type | anything not covered by the types above |
| `match-case` | Misc | parameter-name comparison becomes case-sensitive (default: case-folded) |
| `clean-history=false` | Misc | this filter is skipped on same-page URL changes (`pushState`/`replaceState`), though it still applies to normal network requests. Accepts `true`/`false`, `1`/`0`, or `yes`/`no` |

Any request-type row above can be written with a leading `~` (e.g. `~xmlhttprequest`) to exclude that type instead of requiring it.

### Worked example

```
||example.com^$removeparam=sid,domain=~partner.com,method=get,third-party
```

| Piece | Meaning |
| --- | --- |
| `\|\|example.com^` | pattern — only on `example.com` |
| `$removeparam=sid` | value — strip the `sid` parameter |
| `domain=~partner.com` | modifier — but not when the page making the request is `partner.com` |
| `method=get` | modifier — and only for GET requests |
| `third-party` | modifier — and only when that page is a different registrable domain than `example.com` |

All four conditions must hold at once for `sid` to be stripped.

### Exceptions (`@@`)

A filter beginning with `@@` keeps the parameter instead of removing it — the pattern and modifiers work exactly the same way, they just flip the outcome:

```json
"rules": ["$removeparam=ref", "@@||github.com^$removeparam=ref"]
```

Here every provider-matched URL loses `ref`, except on `github.com`, where it's kept. An `@@` entry also reaches into *other* providers' filters when the request comes from a page this provider matches — handy for carving out one site from a site-wide rule defined elsewhere.

An `@@` entry isn't a step with a place in the run order — where you list it doesn't matter, and it can't carry an `order`. For each parameter, the provider checks its `@@` entries first and its `$removeparam` filters second, and a matching `@@` entry keeps the parameter. It only guards against `$removeparam` filters: a plain `rules` entry such as `"ref"` still removes `ref` (use a rule object's `exceptions` for that), and raw rules have their own `@@…$rawrule=` entries. Its pattern and modifiers are checked against the URL as the provider received it at the start of the current cycle — before the provider's raw rules run — so an `@@` entry scoped to a path that a raw rule deletes still matches:

```json
"rawRules": ["\\/ref=[^/?]*"],
"rules": ["$removeparam=tag", "@@||shop.example^/ref=$removeparam=tag"]
```

For `https://shop.example/ref=abc?tag=1` the raw rule deletes `/ref=abc`, and `tag` is kept: the `@@` pattern is checked against the URL that still has `/ref=abc`.

## rawRules

Regexes run against the whole URL — every match gets deleted:

```json
"rawRules": ["\\/ref=[^/?]*"]
```

They run *before* `rules`, so they can strip things that aren't `name=value` pairs — like Amazon's `/ref=…` path segment. A raw rule can also carry a pattern and `$removeparam`-style options, with `rawrule=` last: `\|\|amazon.*^/dp/$rawrule=\\/ref=[^/?]*`. An `@@…$rawrule=` entry stops raw rules from running instead of matching anything itself. With nothing after `rawrule=` it stops every raw rule of the provider where its pattern matches; with a regex it stops the raw rules with that regex; as a rule object with a `targetId` it stops only the raw rule with that id or alias.

### Worked example

```
||amazon.*^/dp/$rawrule=\/ref=[^/?]*
```

| Piece | Meaning |
| --- | --- |
| `\|\|amazon.*^/dp/` | pattern — only on Amazon URLs whose path starts with `/dp/` |
| `$rawrule=` | switches this from a plain regex into a pattern-scoped one |
| `\/ref=[^/?]*` | the regex — deletes `/ref=` and everything after it, up to the next `/` or `?` |

## exceptions

Each entry is a regex against the full URL, or a domain pattern starting with `\|`:

```json
"exceptions": ["^https?:\\/\\/mail\\.google\\.com\\/mail\\/u\\/", "||accounts.google.com^"]
```

If the URL matches, none of the provider's rules run for that request.

### Worked example

```
^https?:\/\/mail\.google\.com\/mail\/u\/
```

| Piece | Meaning |
| --- | --- |
| `^https?:\/\/` | start of the URL, http or https |
| `mail\.google\.com` | the literal host |
| `\/mail\/u\/` | the literal path prefix that must follow |

Any URL matching this stops the whole provider — Gmail keeps its tracking-looking parameters intact.

## Redirects

A redirect sends the request to another URL instead of cleaning it. A provider has two lists for them:

| List | Target |
| --- | --- |
| [`redirections`](#redirections) | what a regex captures (or its `replacePattern` builds), or a fixed `$redirect=` URL |
| [`paramRedirects`](#paramredirects) | the value of a named parameter |

Both run before any cleaning (§Processing order), and every target they produce passes the same checks (§Redirect targets): an absolute `http` or `https` URL, decoded as described under [Decoding](#decoding), optionally completed by [`defaultScheme`](#targets-without-a-scheme), with no [control characters](#control-characters). A remote file can only redirect once its `redirect` capability is accepted (§Remote file capabilities).

### redirections

Either a regex with exactly one capture group — the request goes to whatever that group captures:

```
^https?:\/\/(?:[a-z0-9-]+\.)*?google(?:\.[a-z]{2,}){1,}\/url\?.*?(?:url|q)=(https?[^&]+)
```

Or a fixed domain redirect:

```json
"||go.example.com^$redirect=https://example.com/"
```

#### Worked example

```
^https?:\/\/(?:[a-z0-9-]+\.)*?google(?:\.[a-z]{2,}){1,}\/url\?.*?(?:url|q)=(https?[^&]+)
```

| Piece | Meaning |
| --- | --- |
| `(?:[a-z0-9-]+\.)*?` | any subdomains in front of `google` |
| `google(?:\.[a-z]{2,}){1,}` | `google` on any public suffix |
| `\/url\?` | the redirect endpoint's path |
| `(?:url\|q)=` | either a `url=` or `q=` parameter introduces the target |
| `(https?[^&]+)` | the one capture group — its contents become the redirect URL |

### paramRedirects

Names a parameter directly — its own value becomes the new URL, no regex needed:

```json
"paramRedirects": ["redirect", "continue_url"]
```

Same entry types as `rules` (name, name regex, or `$removeparam` filter used just to pick the parameter). Whichever matching parameter comes first in the URL wins.

#### Worked example

Given `https://site.example/away?redirect=https://real-destination.example/page`:

| Piece | Meaning |
| --- | --- |
| `redirect` | the parameter name listed in `paramRedirects` |
| `https://real-destination.example/page` | its value — becomes the entire new request URL, verbatim, as long as it is a valid redirect target (§Redirect targets) |

### Redirect targets

A redirect only happens to an absolute `http` or `https` URL with a host. This holds for every kind of target — the capture group (or `replacePattern`) of a `redirections` regex, the fixed target of a `$redirect=` entry, and the parameter value a `paramRedirects` entry picks — and is checked after the entry's preprocessors (and after percent-decoding). An invalid target makes the entry count as not matching: no redirect happens, and the provider's later stages run on the unchanged URL. `lint-rules` rejects a `$redirect=` entry whose fixed target isn't `http` or `https`.

| Target | Redirects? |
| --- | --- |
| `https://real.example/page` | yes |
| `https%3A%2F%2Freal.example%2Fpage` | yes, to `https://real.example/page` |
| `javascript:alert(1)`, `ftp://files.example/x` | no — scheme is not `http` or `https` |
| `//real.example/page`, `real.example/page` | no — not an absolute URL; yes with `"defaultScheme": "https"`, to `https://real.example/page` |
| `/local/page` | no — not an absolute URL, with or without `defaultScheme` |
| `https://real.example/%0Apage` decoded to a raw line feed | no — the target holds a control character |

#### Decoding

An entry with `"decodeTarget": false` skips all of the decoding in this paragraph: its target is used as assembled. Otherwise, percent-decoding stops once the target is an absolute `http` or `https` URL, so escapes that belong to the target stay as they are. Every target gets one standard decode for where it sits: a value in the query string is form-decoded, as browsers read query parameters (`%xx` escapes, and `+` is a space), and text in the path or fragment is percent-decoded (`+` stays a plus). That holds for a `redirections` capture (judged by where its capture group sits) and for a `paramRedirects` value, from the query or the fragment. After that the target is decoded again only while it is not yet an absolute URL (`https%253A%252F%252F…` still unwraps). For example, `?q=https://click.example/CL0/https:%252F%252Fsite.example%252F%253Fa%253D1` redirects to `https://click.example/CL0/https:%2F%2Fsite.example%2F%3Fa%3D1`: the link the tracker carries in its path stays encoded, and its `%3F` does not turn into a query string.

#### Targets without a scheme

Some trackers drop the scheme from the URL they carry. A `redirections` or `paramRedirects` rule object can set `defaultScheme` to `"https"` or `"http"` to complete such a target, after decoding and before the target is checked:

- `//real.example/page` becomes `https://real.example/page`;
- `real.example/page` becomes `https://real.example/page`, when the text before the first `/`, `?` or `#` is a host with a dot (or a bracketed IPv6 address), with or without a port;
- a target with a scheme of its own (`https:`, `javascript:`, `mailto:`) is left as it is, and so is a path such as `/local/page`, so they are still accepted or refused as above.

A target that `defaultScheme` can complete counts as absolute for the decoding rule above, so the escapes inside it stay. `defaultScheme` has no effect anywhere else: `lint-rules` and the custom rules editor reject it on an entry outside `redirections` and `paramRedirects`, and a fixed `$redirect=` target must always be absolute.

#### Control characters

A capture is invalid when it holds a raw control character (U+0000 to U+001F, or U+007F). That covers every capture group of a `redirections` regex, the parameter value a `paramRedirects` entry picks, and the capture groups a raw rule's `replacePattern` uses. An invalid capture makes that match count as not matching: a redirect entry is skipped, and a raw rule leaves that match as it was. A redirect target that holds a raw control character once it is decoded is invalid too, so `%0A` or `%09` decoded into the host or path never reaches the browser, which would otherwise drop those characters silently.

#### Raw rules that change the site

A raw rule whose result has a different scheme, host or port from its input is a redirect too, whether it rewrites with a `replacePattern` or only deletes text (`secure-` deleted from `https://secure-bank.example/` lands on another site): it needs a valid target, and in a remote file the `redirect` capability (§Remote file capabilities). Otherwise the rule leaves the URL as it was.

### Redirect test cases

For a provider matching `site.example` with `"paramRedirects": ["redirect"]`:

| Request URL | Expected result |
| --- | --- |
| `https://site.example/away?redirect=https://real.example/page` | Redirect to `https://real.example/page`. |
| `https://site.example/away?redirect=javascript:alert(1)` | No redirect. |
| `https://site.example/away?redirect=ftp://files.example/x` | No redirect. |
| `https://site.example/away?redirect=//real.example/page` | No redirect; with `"defaultScheme": "https"`, redirect to `https://real.example/page`. |
| `https://site.example/away?redirect=/local/page` | No redirect. |
| `https://site.example/away?redirect=https://real.example/%0Apage` | No redirect: the decoded target holds a line feed. |

For each no-redirect case, later cleaning stages still run. The
[regression test guide](../tests/README.md) explains how to add URL cases and
run them in Node or in the browser. The [contribution guide](../CONTRIBUTING.md)
explains rebuilding and packaging.

## Rule objects

Any entry, in any list above, can be an object instead of a string — for a stable id, a custom run order, or a rewrite instead of a delete:

```json
{
  "id": "token-rewrite",
  "matchPattern": "token",
  "replacePattern": "clean-§1§",
  "resourceTypes": ["main_frame"],
  "exceptions": ["^https:\\/\\/example\\.com\\/keep"],
  "order": 5,
  "active": true
}
```

| Key | Does |
| --- | --- |
| `matchPattern` | required — the exact string that would otherwise be written as a plain entry (a parameter name, a name regex, a `$removeparam` filter, a raw regex, a domain pattern, etc., depending which list this object sits in) |
| `id` | a stable identifier of your choosing (letters, digits, `-`, `_`) that the on/off toggle keys off. Leave it out and one is generated from the list and `matchPattern` text — fine until you edit that text, which changes the generated id and loses anyone's toggle setting |
| `aliases` | array of this rule's previous `id` values. When you rename `id`, add the old one here so a setting someone saved under the old id keeps applying |
| `replacePattern` | present → rewrite the matched text instead of deleting it. Reference capture groups from `matchPattern` (or, for a parameter-based rewrite, the parameter's value) as `§1§`, `§2§`, … Example: `"replacePattern": "clean-§1§"` |
| `preprocessors` | up to 16 steps that transform captured values before a rewrite or redirect uses them, such as `{"type": "base64UrlDecode", "inputs": [1]}`. The steps and limits are under [Preprocessors](#preprocessors) |
| `defaultScheme` | `"https"` or `"http"`, only on a `redirections` or `paramRedirects` entry: completes a redirect target that has no scheme ([Targets without a scheme](#targets-without-a-scheme)) |
| `decodeTarget` | boolean, default `true`, only on a `redirections` or `paramRedirects` entry. `false` uses the redirect target exactly as the capture (or `replacePattern`) assembles it, after the entry's preprocessors: no automatic decoding, so escapes such as `%3D` stay in the target. Decode what you need with `preprocessors` ([Decoding](#decoding)) |
| `resourceTypes` | array restricting this one rule to specific request types (same names as the `$removeparam` request-type option above). Cleaning without a request — *Copy link without tracking*, the link cleaner, a page changing its URL with the History API — counts as `main_frame` |
| `exceptions` | array of URLs (regex) this specific rule skips, independent of the provider's own `exceptions` |
| `order` | number controlling when this entry runs relative to the other entries of its stage — lower numbers run earlier. Raw rules always run before field rules, whatever their `order`; inside a stage, every entry with an `order` runs before every entry without one. `"order": null` means "no order, and don't inherit one" (§Same text twice). `$removeparam` filters and `@@` entries take no `order`, `null` included — `lint-rules` rejects it there. The exact sequence is under §Processing order |
| `referral` | `true`, set on an entry inside `rules`, makes it also behave as a referral-marketing rule without moving it into the separate `referral` array |
| `active` | `false` disables just this one rule, leaving it in the file for later re-enabling |
| `flags` | regex flags for this entry's `matchPattern`, as a string. Left out, an entry uses `i` (case-insensitive); a raw rule uses `gi`, or `g` with `match-case`. A rule's own `flags` always wins, `""` included: `"flags": ""` means no flags, so the match is case-sensitive. Example: `"flags": "g"` |
| `cleanHistory` | boolean; the same switch as the provider key above, for this one rule. It beats the provider's value and the file default |
| `description` | a note for people reading the file; the engine ignores it. It must be a string |
| `targetId` | only on an `@@…$rawrule=` exception: stops just the raw rule whose `id` or one of whose `aliases` equals this value, instead of every raw rule with that regex. Example: `{ "matchPattern": "@@\|\|amazon.*^$rawrule=", "targetId": "strip-ref" }` |

### Worked example

Using the `token-rewrite` object above, against a URL containing `?token=abc123`:

| Piece | Meaning |
| --- | --- |
| `matchPattern: "token"` | selects the `token` parameter, same as a plain entry in `rules` |
| `replacePattern: "clean-§1§"` | `§1§` is the parameter's *current value*; the new value becomes `clean-` followed by it |
| `order: 5` | this rewrite runs after every raw rule, then after any of the provider's `rules`/`referral` entries with a lower `order`, and before every field entry that has no `order` |

Result: `?token=abc123` becomes `?token=clean-abc123`.

## Preprocessors

`preprocessors` run in order on the captured values, before a `replacePattern` uses them or before a capture becomes a redirect target. Leaving `inputs` out runs a step on every value; a list such as `[1, 3]` runs it on those capture groups only. A step that fails, such as invalid base64 or a broken `%` escape, leaves its value as it was.

| Type | Does |
| --- | --- |
| `urlEncode` | percent-encodes the value (`encodeURIComponent`) |
| `urlDecode` | percent-decodes the value; `+` stays a plus |
| `formDecode` | decodes the value as a form or query value: `+` becomes a space, then percent-decoding. The redirect check does this once on its own for a query capture (§Redirect targets); this step lets a chain do it anywhere, for example after `base64UrlDecode` |
| `doubleUrlEncode` | `urlEncode` twice |
| `doubleUrlDecode` | `urlDecode` twice |
| `base64Encode` | encodes the value's UTF-8 bytes as standard base64 |
| `base64Decode` | decodes standard base64 (`+` and `/`) to UTF-8 text. Missing `=` padding is added |
| `base64UrlDecode` | decodes base64url (RFC 4648 §5: `-` and `_` instead of `+` and `/`, padding optional) to UTF-8 text. Use it for targets that `base64Decode` cannot read because they hold `-` or `_` |

A rule may have **at most 16** preprocessors. A longer list makes the rule invalid: it never runs, wherever it comes from, so a broken or hostile remote file cannot chain decodes without limit. `lint-rules` and the custom rules editor reject such a rule, and a `defaults.preprocessors` list longer than 16 makes the whole file invalid (§defaults).

```json
{
  "matchPattern": "^https?:\\/\\/track\\.example\\/r\\/([A-Za-z0-9_-]+)",
  "preprocessors": [{ "type": "base64UrlDecode", "inputs": [1] }],
  "defaultScheme": "https"
}
```

In `redirections`, this decodes `track.example/r/cmVhbC5leGFtcGxlL3BhZ2U_eD0x` to `real.example/page?x=1` and, because the target has no scheme, redirects to `https://real.example/page?x=1`.

## defaults

A top-level `defaults` block, in a source file or in custom rules (§Written form), supplies values that individual rules do not set themselves:

```json
{
  "cln": "1.0",
  "defaults": { "resourceTypes": ["main_frame"], "exceptions": ["^https:\\/\\/example\\.com\\/keep"] },
  "providers": { … }
}
```

| Key | Default for each rule's… |
| --- | --- |
| `active` | `active`; `false` switches every rule of the file off unless it says `"active": true` |
| `description` | `description` |
| `resourceTypes` | `resourceTypes`; leaving it out means every type. `ping` and `beacon` are ignored here: those requests are handled only by the *Block link-tracking pings (hyperlink auditing)* toggle, so a list of only them means every type |
| `preprocessors` | `preprocessors` |
| `exceptions` | `exceptions` |
| `cleanHistory` | `cleanHistory` |

- **A rule's own value always wins**, and a rule's `exceptions` replace the default list rather than adding to it. A provider's own `cleanHistory` beats the file default too.
- **Which lists:** `rules`, `rawRules`, `referral`, `redirections` and `paramRedirects`. A provider's `exceptions` list is left alone, so a default can't switch every exception off. `|`-pattern entries (`$redirect=` redirects) only use `active`.
- **Per file:** a source file's defaults are written into its rules by the CLI, so the built-in rules and remote files arrive with no `defaults` block (§Written form); custom rules' defaults are written into them when they load. The defaults you set below for built-in or a remote file are written into that file's rules when it loads. Each source keeps its own defaults, including when overload mode merges built-in and remote rules. Custom rules' defaults are edited in the custom rules editor, which also shows the defaults each loaded source uses.
- **Your own defaults:** in the custom rules editor, "Manage rule defaults" opens a form where you can fill in one `defaults` block of your own (and the custom rules' own) and choose where yours replaces the files' own:
  - *Each source's own* (the default): custom rules use their own `defaults`, and built-in and remote rules use the ones you set for them below, if any.
  - *Yours for built-in and remote rules*: built-in and every remote file use yours, and ignore their own `defaults`. Custom rules keep their own.
  - *Yours for all rules*: every rule uses yours, and no file's own `defaults` is used.

  A rule's own value still wins, and provider `exceptions` are still left alone.
- **Defaults for a built-in or remote file:** the same form can set defaults for the built-in rules and for each loaded remote file. They are stored in the extension, not in the file, and apply wherever that file's own would be used. "Reset to the file's defaults" drops it. An edit for a remote file is kept while that file is not loaded.
- **Merging defaults:** "Merge from sources…" combines the defaults of any sources you tick (your own, built-in, each remote file, custom). The result appears as "Merged defaults" in the list of sets; copy it into one of them, then save. Keys the sources agree on are taken as they are, and `exceptions` are always added together: the exceptions of the set on screen first, then every other source's, without duplicates. For each other key they disagree on you pick one source's value or, for `resourceTypes` and `preprocessors`, the combined list (a source that leaves `resourceTypes` out keeps every type allowed). Nothing is stored until you save.
- **Blocking providers:** a provider with `block: true` blocks every request it matches before any rule is looked at, so `resourceTypes` and `exceptions` from `defaults` also limit the block. `resourceTypes`, together with its rules' own, become the provider's own `resourceTypes` unless it sets some. `exceptions` are added to the provider's `exceptions`.
- **Checked:** unknown keys and wrong types are errors in `lint-rules` and the editor, and a remote file with any `defaults` block is rejected (§Written form).

## ruleSets

An optional top-level `ruleSets` object, in a source file or in custom rules (§Written form), names lists of entries that several providers share. A provider uses one with an entry `{ "include": "<name>" }` in any of its rule lists (`rules`, `referral`, `rawRules`, `exceptions`, `redirections`, `paramRedirects`):

```json
{
  "cln": "1.0",
  "ruleSets": {
    "affiliate-exceptions": [
      "@@mailinglist$removeparam=/^utm_.*$/i",
      "@@*/aff_c?$removeparam=/^aff_id\\d?=.*$/i"
    ]
  },
  "providers": {
    "shop":  { "domainPatterns": ["||shop.example^"],  "rules": ["utm_source", { "include": "affiliate-exceptions" }] },
    "store": { "domainPatterns": ["||store.example^"], "rules": [{ "include": "affiliate-exceptions" }] }
  }
}
```

- **Written out:** each `include` becomes its own copy of the set's entries, in its place and in their order: by the CLI for a source file, so the built-in rules and remote files arrive written out (§Written form), and when custom rules load. Everything after that sees the file with the entries written out, so run order, rule ids, toggles, pins, `defaults`, overload merges and remote file capabilities are exactly those of the written-out file, and a set cannot hide a capability.
- **Where:** in a source file for the CLI, and in custom rules. A remote file with `ruleSets` is rejected; publish the CLI's `yaml-to-json` output instead.
- **Rules:** a set name uses lowercase letters, digits, `-` and `_`; a set is a non-empty list and cannot include another set; an `include` entry has no other keys. Ids only need to be unique within a provider, as usual.
- **Checked:** an unknown set name, an `include` without `ruleSets` and these shape errors are errors in `lint-rules` and the editors, and custom rules with one are not loaded. `lint-rules` also warns about a set no provider includes.
- **Custom rules:** in the custom rules editor, *Manage shared rule sets* edits the custom rules' sets as JSON, and a provider uses one with an `include` entry in its JSON. The provider's checks, run order and test URLs use it written out; it is saved as written, and import and export keep the sets. The run order can't rearrange steps of a provider with an `include` in `rules`, `rawRules` or `referral`: those are ordered in the set.

YAML sources use the same keys; see [Writing CLN in YAML](#writing-cln-in-yaml).

## Processing order

For each matching provider: `exceptions` (skip if matched) → `redirections` → `paramRedirects` → `block` → `rawRules` → `rules`/`referral` → `$removeparam` filters. A rule's `order` can move it earlier or later within its own stage, never across stages. First provider to change, redirect, or block the URL wins, then the cycle repeats on the new URL (§Termination).

### Run order

Stages 5 and 6 — every `rawRules`, `rules` and `referral` entry of the provider, bare strings and rule objects alike, except `$removeparam` filters and their `@@` exceptions, which always run afterwards (§Exceptions) — run in ascending order of one sort key:

`(stage, orderGroup, order, rank, arrayIndex)`

| Part | Value |
| --- | --- |
| `stage` | `0` for a `rawRules` entry; `1` for a `rules` or `referral` entry |
| `orderGroup` | `0` if the entry is a rule object with a numeric `order`; `1` otherwise |
| `order` | the entry's own `order`. Compared only between two `orderGroup` `0` entries of the same stage. Negative numbers and fractions are allowed |
| `rank` | which array the entry sits in, from the table below |
| `arrayIndex` | the entry's zero-based position in its own array, with no exceptions |

| Array | `stage` | `rank` |
| --- | --- | --- |
| `rawRules` | `0` | `0` |
| `rules` | `1` | `0` |
| `rules`, object with `"referral": true` | `1` | `1` |
| `referral` | `1` | `2` |

Entries that are off (`"active": false`, toggled off, or referral-marketing entries while the person allows referral marketing) are left out, and entries with the same text count once (§Same text twice). Read the key left to right; the first part that differs decides:

- **Stage decides first.** No `order` value moves a field rule ahead of a raw rule. A cleanup that must happen before a raw rule is written as a raw rule — a raw rule is a regex against the whole URL, so it can express any parameter removal.
- **Inside a stage, ordered entries run before unordered ones,** lowest `order` first. `order: 10` doesn't mean "tenth": it means "after the stage's other ordered entries with `order` below 10, and before all of its unordered entries".
- **At equal `order`, or with none,** entries run by `rank`, then by `arrayIndex`: `rules`, then `rules` objects marked `"referral": true`, then `referral`, each in array order. So `"referral": true` moves an unordered entry after the provider's unmarked `rules` entries.
- **Every entry runs at its array position.** An entry written like `"3"` or `"20"` is no exception: it keeps its place like any other entry. (Under the earlier 1.0 text these jumped ahead of their group, because the engine kept its rule lists in plain objects; it now keeps them in order-preserving maps.)
- **The key is total.** Every provider has exactly one sequence.

### Same text twice

Two entries with the same `matchPattern` text in one group are one entry, and only one definition of it takes effect. The groups are:

| Group | Holds |
| --- | --- |
| raw | `rawRules` |
| field | `rules` entries without `"referral": true` |
| referral | `rules` objects with `"referral": true`, then `referral` |

- **The last definition that isn't off wins, whole** — its `id`, its `replacePattern` and every other key. A later definition that's off doesn't remove an earlier one.
- **Its place.** A winning definition with its own numeric `order` sorts by its own `order`, `rank` and `arrayIndex`. One without its own `order` takes its `rank` and `arrayIndex` from the *first* definition that isn't off, and its `order` from the *nearest* earlier definition that has an `order` key.
- **`"order": null`** means "no order, and do not inherit one". It is the explicit way to drop an `order` set by an earlier definition; the definition then takes the first definition's place.
- **Ids.** The `id` and `aliases` of every replaced definition switch the winner on and off too (§Rule ids and toggles).
- **Across field and referral:** while referral-marketing rules run, a referral entry with the same text as a field entry replaces it. Without its own `order` it takes the field entry's place, including that entry's `order`. While the person allows referral marketing, the field entry runs alone.
- Raw and field entries with the same text don't collide — both run.

| First definition | Later definition | What runs |
| --- | --- | --- |
| `token`, `order: 1` | `"token"` | `order: 1`; first definition's index |
| `token`, `order: 1` | `token`, `order: 50` | `order: 50`; own index |
| `token`, `order: 1` | `token`, `"order": null` | no `order`; first definition's index |
| `"token"` | `token` with a `replacePattern` | the rewrite, at the first definition's index |

Inheritance exists for merges across files, not as an authoring feature: `lint-rules` and the editor reject two different entries with the same text in one array, and warn about an exact copy. They also warn about the same text in `rules` and `referral`, and in `rules` with and without `"referral": true`. `$removeparam` filters don't count here — each one runs.

#### Overload mode

In **Patch mode + merge** and **No patch mode + merge**, built-in rules and
remote rule files load together, and one site can have a provider in more
than one of them. Provider merging in either mode follows these rules:

The overload settings offer three strategies: **Patch mode only** applies
remote patches to the built-in rules and omits remote provider rules;
**Patch mode + merge** merges built-in and remote providers, then applies
patches; **No patch mode + merge** merges the providers and skips remote patches.
The optional **Strip rule order while merging** setting is available in both
merge modes. By default, merges keep the current same-text behavior, including
inheriting an earlier definition's `order`; when the setting is on, built-in
and remote provider rules lose their `order` property before merging while the
rest of each rule stays intact. For example,
`{"matchPattern":"pk","order":1}` becomes `{"matchPattern":"pk"}`.
In Patch mode + merge, remote patches still apply after merging, and their
replacement rules keep any `order` they specify. The strategy is used only
while overload mode is enabled. If built-in rules are disabled, patch-only
mode has no built-in rules to patch.

1. **Load order.** Your remote files are merged with each other first, in the order you list them. The result is then merged with the built-in rules: built-in providers first, remote ones after.
2. **Which providers merge.** Only providers with the same `domainPatterns` (or the same `regexPattern`) *and* the same `methods`, `resourceTypes`, `block` and `redirectTab`. Any other provider stays separate and keeps its own rules. A built-in provider that lists several domains counts as one provider per domain here: a remote provider for exactly one of those domains merges with a copy of the built-in provider for that domain, and the other domains keep the built-in provider as it is.
3. **Joining the lists.** Each of `rules`, `rawRules` and `referral` is joined in load order — built-in entries first, then each remote file's.
4. **Exact copies.** Only entries that are exactly alike count once while joining. By default, `order` is part of what makes two entries alike, `"order": null` included. With **Strip rule order while merging** enabled, `order` is removed first, so entries that differ only by `order` count once.

The merged provider then runs like any other, so §Same text twice applies: after a merge the last definition is the remote one — with several remote files, the last-listed file's. By default, a remote copy without an `order` keeps the `order` of the copy it replaces; to drop it, the remote copy sets `"order": null`. With **Strip rule order while merging** enabled, built-in and remote provider `order` values are removed before joining, so no order is inherited. Remote patches run afterward and keep their own `order` values.

| Built-in | Remote | What runs |
| --- | --- | --- |
| `token`, `order: 1` | `token`, `order: 50` | `token` at `order: 50` |
| `token`, `order: 1` | `"token"` | `token` at `order: 1` |
| `token`, `order: 1` | `token`, `"order": null` | `token` with no `order` |
| `token`, `order: 1` | file 1: `token`, `order: 20`; file 2: `token`, `order: 30` | `token` at `order: 30` |
| `token`, `order: 1` | file 1: `token`, `order: 20`; file 2: `"token"` | `token` at `order: 20` |
| `a` `order: 1`, `b` `order: 2` | `b` `order: 1`, `a` `order: 2` | `b`, then `a` |
| `fromBuiltIn`, `order: 5` | `fromRemote`, `order: 5` | both; `fromBuiltIn` first |
| `token` `order: 1` on `\|\|site.example^` | `token` `order: 50` on `\|\|other.example^` | not merged — two providers |
| `rules`: `"tag"` | `referral`: `"tag"` | the `referral` entry replaces the `rules` one while referral-marketing rules run |

Remote Rules Health lists each rule a merge replaces as a **notice** naming the file whose definition won; an **error** is reserved for a file or entry that did not load. It also warns when a merge puts the same text in `rules` from one file and in `referral` (or a `rules` entry with `"referral": true`) from another.

### Custom provider replacement

A custom provider replaces built-in and remote provider definitions with the
**same provider name**, including their original patterns and rules. Other
providers sharing its domain or URL pattern keep running. A custom provider
with a new name adds another provider. Renaming an imported provider therefore
restores its original source definition and adds the renamed custom provider.

Source definitions are removed by name before pattern splitting and overload
merging. Remote patches still apply to the remaining source rules before the
custom rules run. An inactive custom provider (`"active": false`) suppresses
its same-name source definition; deleting it restores that source definition.
Importing one Google provider therefore leaves the other Google providers
active. The import dialog and provider editor describe this replacement rule.

### Worked example

```json
{
  "cln": "1.0",
  "providers": {
    "shop": {
      "domainPatterns": ["||shop.example^"],
      "rawRules": [
        "\\/ref=[^/?]*",
        { "id": "strip-jsessionid", "matchPattern": ";jsessionid=[^/?#]*", "order": 20 }
      ],
      "rules": [
        "utm_source",
        { "id": "token-rewrite", "matchPattern": "token", "replacePattern": "clean-§1§", "order": 5 },
        "fbclid",
        { "id": "aff-id", "matchPattern": "aff_id", "referral": true },
        { "id": "sid", "matchPattern": "sid", "order": 20 },
        "$removeparam=/^pk_/"
      ],
      "referral": ["tag"]
    }
  }
}
```

With "keep referral marketing parameters" off, the provider runs:

| # | Entry | `(stage, orderGroup, order, rank, arrayIndex)` |
| --- | --- | --- |
| 1 | `rawRules[1]` `strip-jsessionid` | `(0, 0, 20, 0, 1)` |
| 2 | `rawRules[0]` `"\\/ref=[^/?]*"` | `(0, 1, –, 0, 0)` |
| 3 | `rules[1]` `token-rewrite` | `(1, 0, 5, 0, 1)` |
| 4 | `rules[4]` `sid` | `(1, 0, 20, 0, 4)` |
| 5 | `rules[0]` `"utm_source"` | `(1, 1, –, 0, 0)` |
| 6 | `rules[2]` `"fbclid"` | `(1, 1, –, 0, 2)` |
| 7 | `rules[3]` `aff-id` | `(1, 1, –, 1, 3)` |
| 8 | `referral[0]` `"tag"` | `(1, 1, –, 2, 0)` |

Then `rules[5]` `"$removeparam=/^pk_/"`, with the provider's other `$removeparam` filters — it's outside the sort. With "keep referral marketing parameters" on, 7 and 8 are left out and the rest keep their order. Both raw rules finish before `token-rewrite` reads the URL.

### Worked example — whole numbers

```json
{
  "cln": "1.0",
  "providers": {
    "numbers": {
      "domainPatterns": ["||numbers.example^"],
      "rawRules": ["r", "3"],
      "rules": ["a", "20", { "matchPattern": "9", "referral": true }, "b"],
      "referral": ["rm", "5"]
    }
  }
}
```

With "keep referral marketing parameters" off:

| # | Entry | `(stage, orderGroup, order, rank, arrayIndex)` |
| --- | --- | --- |
| 1 | `rawRules[0]` `"r"` | `(0, 1, –, 0, 0)` |
| 2 | `rawRules[1]` `"3"` | `(0, 1, –, 0, 1)` |
| 3 | `rules[0]` `"a"` | `(1, 1, –, 0, 0)` |
| 4 | `rules[1]` `"20"` | `(1, 1, –, 0, 1)` |
| 5 | `rules[3]` `"b"` | `(1, 1, –, 0, 3)` |
| 6 | `rules[2]` `"9"` | `(1, 1, –, 1, 2)` |
| 7 | `referral[0]` `"rm"` | `(1, 1, –, 2, 0)` |
| 8 | `referral[1]` `"5"` | `(1, 1, –, 2, 1)` |

Every entry runs where the file lists it. Rows 6 to 8 follow the unmarked `rules` entries because of `rank`, not because of their text.

### Rule ids and toggles

A rule's on/off toggle is keyed by provider and rule together, `providerKey::id` (for example `shop::token-rewrite`), so two providers can use the same rule id without sharing a switch. The custom rules editor may also save it under the provider's match pattern (`domainPattern:||shop.example^::token-rewrite`); both forms work. An `id` can't contain a colon, so a key splits at its last `::`.

- **Unique in a provider.** Within one provider of one file, every `id` and every alias is distinct; a repeat is a `lint-rules` error. Generated ids count.
- **Replaced definitions.** When one definition replaces another (§Same text twice), the `id` and `aliases` of each replaced definition switch the winner. Toggling any of them switches the one rule that runs.
- **No bare ids.** A toggle saved under a bare `id`, without its provider, switches nothing; switch the rule off again in the custom rules editor.
- **Shared keys.** Two providers that share a key but do not merge also share toggles for equal ids. Remote Rules Health warns about each such pair.
- **Generated ids** are unchanged: an id is generated from the list and the `matchPattern` text when left out, and changes when that text is edited.

The built-in rules define `token` with `"id": "token-rewrite"` in provider `shop`, and the person switches `shop::token-rewrite` off. A remote file then replaces that rule with a definition whose `id` is `tok`: the remote definition runs, the saved toggle keeps it off, and both `shop::tok` and `shop::token-rewrite` switch it.

### Termination

Processing a request always ends:

- **Cycle cap.** At most 10 cycles run per request — a cycle being one pass of the providers over the URL, repeated after each change or redirect. At the cap, processing stops and the URL is used as it stands.
- **Unbounded mode.** Settings → *Unbounded cleaning cycles* (off by default) removes the cycle cap, for rule chains that need more than 10 cycles. Rewrites still run once and no-op steps still don't count, so processing ends when a cycle changes nothing. But two rules that redirect to each other then loop until the browser gives up on the redirect chain, and the page doesn't load. Cleaning a copied link, the context menu and the rule tester have no browser redirect limit, so there cleaning also stops when the URL comes back to one it already produced. Turn it on only for rules you trust.
- **Rewrites run once.** An entry with a `replacePattern` applies at most once per request. `token-rewrite` above turns `https://shop.example/?token=abc123` into `https://shop.example/?token=clean-abc123`, and that does not change on any later cycle.
- **No-op steps.** A step whose output equals its input is not a change and does not start a new cycle.

### Remote file capabilities

A remote file's capabilities are derived from its content when it loads; a file does not declare them.

| Capability | A file has it when it contains | Active on load |
| --- | --- | --- |
| `strip` | a `rules`, `rawRules` or `referral` entry, or a `$removeparam` filter | yes |
| `rewrite` | an entry with a `replacePattern` | yes |
| `except` | a provider `exceptions` entry or an `@@` entry | yes |
| `redirect` | a `redirections` or `paramRedirects` entry, or `redirectTab` | after acceptance |
| `block` | a provider with `"block": true` | after acceptance |

- **Built-in and custom rules** hold every capability.
- **Acceptance** is given per remote file and per capability, in Remote Rules Health. Until then that file's redirect or block entries stay inactive — and its raw rules can't take a URL to another origin, by a rewrite or a deletion — while the rest of the file loads.
- **Updates.** When an update gives a file a capability it did not have, the new capability's entries stay inactive until accepted.
- **Old merged cache.** A cached copy of the remote rules saved before files were cached one by one can't be traced to its files. Until the next refresh, its `redirect` and `block` entries stay inactive unless every configured remote file has accepted that capability.
- **No carry-over.** Every remote file starts with only `strip`, `rewrite` and `except`, including files configured before capabilities existed; accept `redirect` and `block` in Remote Rules Health.
- **Visibility.** Remote Rules Health lists each remote file's capabilities.

### Rule patches

A remote rule file can replace rules that are already loaded, from the built-in rules or from another remote file, without publishing a whole copy of them. It lists the replacements in a top-level `patches` array:

```json
{
  "cln": "1.0",
  "patches": [
    {
      "target": "amazon::field-qid",
      "section": "rules",
      "replace": { "matchPattern": "qid", "resourceTypes": ["main_frame"] },
      "description": "Only strip qid on page loads"
    },
    {
      "target": "domainPattern:||amazon.*^::strip-ref",
      "section": "rawRules",
      "replace": "\\/ref=[^/?#]*"
    }
  ]
}
```

| Key | Does |
| --- | --- |
| `target` | required — the rule to replace, written like its on/off toggle key (§Rule ids and toggles): `providerKey::id`, `domainPattern:<pattern>::id` or `regexPattern:<regex>::id`. The id can be the rule's `id`, one of its `aliases`, or its generated id |
| `section` | required — the list the rule is in: `rules`, `referral`, `rawRules`, `exceptions`, `redirections` or `paramRedirects` |
| `replace` | required — the new rule: a plain entry or a rule object, as it would be written in that list |
| `description` | a note for people reading the file; it must be a string |

- **What it patches.** Patches run after the remote files are merged (and, in overload mode, merged with the built-in rules), and before custom rules, so a custom provider still overrides a patched one. A file of only `patches` needs no `providers`; when every loaded remote file is such a file, the patches apply to the built-in rules. Without overload mode the built-in rules are not loaded next to remote files that have providers, so patches then only reach those remote files' rules. In overload **No patch mode + merge**, patch files are validated and loaded but their patches are not applied; in **Patch mode only**, remote provider rules are omitted and patches target the built-in rules.
- **Matching.** A patch replaces the rule in every loaded provider whose key or match pattern equals the target's provider part. Merging can rename providers (in overload mode, or when two files have the same pattern), so the `domainPattern:` / `regexPattern:` form is the one that always finds them.
- **Ids and toggles.** The replacement keeps the replaced rule's id unless it sets its own `id`; then the old id becomes one of its `aliases`. Either way, an on/off setting saved for the old rule keeps applying.
- **Defaults.** A patch file has no `defaults` of its own (§Written form); the defaults it gets (§defaults) apply to its replacements as they would to its own rules.
- **Capabilities.** A file's patches count toward its capabilities (§Remote file capabilities). A patch for a `redirections` or `paramRedirects` rule is skipped until the file's `redirect` capability is accepted, and a patched raw rule can't take a URL to another origin until then.
- **Order.** Patches run in the order of the configured remote files, then in array order, so a later patch can replace an earlier patch's replacement (it kept the id).
- **Checked.** An invalid `patches` array (unknown keys, a malformed `target`, a missing `section` or `replace`) rejects the whole file; `lint-rules` reports the same problems. A patch whose target matches no loaded rule changes nothing.
- **Visibility.** Remote Rules Health lists each patch as applied, unmatched or skipped.

## User whitelist

Separate from a provider's `exceptions` — this is a site the person has told the extension to leave alone entirely, no rule file involved. Entries look like `example.com`, `*.example.com` (root + subdomains), or `example.*` (any suffix). Whitelisting a page also covers everything it loads.

## Writing CLN in YAML

YAML represents the same maps, lists, strings, numbers, and booleans as JSON.
It changes how the rule source is written, not what the rules do. The canonical
bundled source is `data/linkumori-rules.yaml`.

```sh
node linkumori.js lint-rules data/linkumori-rules.yaml
node linkumori.js yaml-to-json data/linkumori-rules.yaml
node linkumori.js build
```

`yaml-to-json` writes `data/linkumori-rules.json` by default. `build` validates
the source, writes JSON, and rebuilds `data/linkumori-rules-min.json.lz4` without
rewriting the YAML source. Use `npm run package` to also create the extension ZIP.

### YAML basics

- Indent mappings and sequences with spaces, not tabs.
- A mapping is a set of named fields. A sequence is a list introduced by `-`.
- Quote rule strings, regexes, URLs, patterns, IDs, and parameter names. This
  prevents values such as `yes`, `no`, `on`, dates, or number-like names from
  being read as another YAML type.
- Use YAML booleans for boolean fields and numbers for fields such as `order`.
- Single-quoted strings keep backslashes literal. To include a single quote,
  double it. Double-quoted strings interpret escapes, so write backslashes as
  `\\` there.
- Quote any rule containing `#`; otherwise YAML may read the rest as a comment.

### Complete YAML example

This example shows file defaults, provider settings, and the main rule lists. It uses
`domainPatterns`; use `regexPattern` instead when matching by regular expression.
Do not use both. `hostHints` is only available with `regexPattern`.

```yaml
cln: "1.0"
metadata:
  name: "Example Linkumori rules"
  version: "1.0.0"
  description: "Example CLN rules in YAML"
defaults:
  active: true
  description: "Default note for rules"
  resourceTypes:
    - main_frame
    - xmlhttprequest
  preprocessors:
    - type: urlDecode
  exceptions:
    - '^https://shop\.example/keep'
  cleanHistory: true
providers:
  shop:
    domainPatterns:
      - "||shop.example^"
    rules:
      - "utm_source"
      - id: "token-rewrite"
        aliases:
          - "old-token-rule"
        matchPattern: "token"
        replacePattern: "clean-§1§"
        preprocessors:
          - type: urlDecode
        resourceTypes:
          - main_frame
        exceptions:
          - '^https://shop\.example/keep-token'
        order: 10
        active: true
        flags: "i"
        cleanHistory: true
        description: "Rewrite the token parameter value"
      - matchPattern: "aff_id"
        referral: true
    rawRules:
      - '\/ref=[^/?#]*'
      - id: "strip-session-path"
        matchPattern: ';jsessionid=[^/?#]*'
        flags: "gi"
    referral:
      - "tag"
    exceptions:
      - "||accounts.shop.example^"
    redirections:
      - "||go.shop.example^$redirect=https://shop.example/"
      - '^https://redirect\.shop\.example/\?url=(https?[^&]+)'
    paramRedirects:
      - "redirect"
      - "continue_url"
    block: false
    redirectTab: false
    methods:
      - GET
      - POST
    resourceTypes:
      - main_frame
      - xmlhttprequest
    cleanHistory: true
    active: true
```

### Shared rule sets in YAML

```yaml
cln: "1.0"
ruleSets:
  tracking:
    - "utm_source"
    - "fbclid"
providers:
  shop:
    domainPatterns: ["||shop.example^"]
    rules:
      - include: tracking
```

The `include` expands to the two entries in place when the CLI writes the file
out, so the published JSON has no `ruleSets`. Sets cannot include other sets. The [shared rule set reference](#rulesets) describes IDs, defaults,
activation, and import/export behavior after expansion.

### Remote patches in YAML

```yaml
cln: "1.0"
providers: {}
patches:
  - target: "shop::token-rewrite"
    section: rules
    replace:
      matchPattern: "token"
      replacePattern: "safe-§1§"
```

A patch targets an existing rule and keeps its identity and saved toggle. See
[Rule patches](#rule-patches) for target syntax, defaults, capabilities, and order.

## Validation and testing

Run commands from the repository root:

```sh
node linkumori.js lint-rules path/to/rules.yaml
node linkumori.js yaml-to-json path/to/rules.yaml path/to/rules.json
node linkumori.js lint-rules path/to/rules.json
npm test
```

Before publishing a source, check its provider fields, rule types, regexes,
identifiers and aliases, fixed redirect targets, defaults, shared sets, patches,
and rules with the same text. The linter reports errors and warnings; use the
editor's rule tester and regression suites to verify the resulting behavior.
`lint-rules` and the custom rules editor's linter share one provider check
(`src/shared/linkumori_cln.js`). It also catches what the engine reads but
never applies:

- **Errors:**
  - `block`, `redirectTab`, `cleanHistory` or `active` that is not `true`/`false`.
  - Empty entries.
  - `"resourceTypes": ["all"]`.
  - A name expression in `rules`/`referral`/`paramRedirects` that does not
    compile.
  - An invalid `$removeparam` value, `exceptions` regex or `/regex/` domain
    pattern.
- **Warnings:**
  - A method or request type that matches no request.
  - `hostHints` without `regexPattern`, or a hint with no `||host`.
  - A provider that changes nothing.
  - Rules on a `block` provider.
  - `redirectTab` without redirects.
An invalid remote source is rejected rather than partially loaded.

### Required behavior

An implementation of CLN 1.0 must behave as these sections describe; the regression suites test each of them:

| Behavior | Defined in |
| --- | --- |
| Raw rules run before parameter rules; `order` only sorts inside one stage; whole-number names keep their place | [Run order](#run-order), [Same text twice](#same-text-twice) |
| `@@` exceptions are checked against the provider's input URL, before raw rules change it | [Exceptions (`@@`)](#exceptions-) |
| Redirects need an absolute `http` or `https` target; an invalid one leaves later stages to run on the unchanged URL | [Redirect targets](#redirect-targets), [Redirect test cases](#redirect-test-cases) |
| A rewrite runs once per request, within the cleaning limit and loop detection | [Termination](#termination) |
| A remote file cannot redirect or block until that capability is accepted | [Remote file capabilities](#remote-file-capabilities) |
| A file is read as written; one in another shape is rejected | [Written form](#written-form) |
| An included set keeps its entries' order, ids and toggles | [ruleSets](#rulesets) |
| A patch keeps the replaced rule's identity; an unmatched patch changes nothing | [Rule patches](#rule-patches) |
