# CLN 1.0 syntax summary

A one-page summary of the Linkumori rule format (CLN 1.0) as the extension
reads it. Every detail, with examples, is in the
[rules guide and CLN 1.0 reference](filter-syntax.md).

## The written form

The extension reads a rule file exactly as written and converts nothing. A
file in any other shape is rejected as a whole
([§Written form](filter-syntax.md#written-form)).

| Must | Not |
| --- | --- |
| `"cln": "1.0"` in every rule file | leaving it out, or any other value |
| Lists stay lists, even for one entry: `domainPatterns`, `hostHints`, `methods`, `resourceTypes` and every rule list | `"domainPatterns": "\|\|shop.example^"` |
| Only the provider fields listed below | any other field |
| Every request type: leave `resourceTypes` out | `"resourceTypes": "all"` or `["all"]` |
| A preprocessor step on every value: leave `inputs` out | `"inputs": "all"` |
| A remote file arrives written out | `defaults` or `ruleSets` in a remote file |

`defaults`, `ruleSets` and YAML are for writing a source file. The CLI writes
it out (`node linkumori.js yaml-to-json`, or `build` for the built-in rules),
and that output is what a remote server publishes. Custom rules saved by the
custom rules editor are not a file: they have no `cln` and may keep `defaults`
and `ruleSets`.

```json
{
  "cln": "1.0",
  "providers": {
    "shop": {
      "domainPatterns": ["||shop.example^"],
      "rules": ["utm_source", "fbclid"]
    }
  }
}
```

## Top-level keys

| Key | |
| --- | --- |
| `cln` | Required: `"1.0"` |
| `providers` | Required, except in a remote file of only `patches` |
| `metadata` | Optional notes about the file |
| `defaults` | Values every rule gets unless it sets its own. Source files and custom rules only |
| `ruleSets` | Named lists that providers use with `{ "include": "<name>" }`. Source files and custom rules only |
| `patches` | Remote replacements for loaded rules, by id ([§Rule patches](filter-syntax.md#rule-patches)) |

## Provider fields

| Field | Shape | Does |
| --- | --- | --- |
| `domainPatterns` | list | The URLs this provider handles ([§Patterns](filter-syntax.md#patterns)). Use this or `regexPattern` |
| `regexPattern` | text | One regex against the full URL, instead of `domainPatterns` |
| `hostHints` | list | `\|\|host^` hints for a `regexPattern` provider, so it is only tried on those hosts |
| `rules` | list | Parameters to remove |
| `referral` | list | Parameters to remove unless referral marketing is allowed |
| `rawRules` | list | Regexes run on the whole URL; matches are deleted (or rewritten) |
| `exceptions` | list | URLs the provider leaves alone |
| `redirections` | list | A capture, or a fixed `$redirect=` URL, to send the request to |
| `paramRedirects` | list | A parameter whose value becomes the new URL |
| `block` | true/false | Block every request the provider matches |
| `redirectTab` | true/false | A redirect on a page load moves the whole tab |
| `methods` | list | Only these HTTP methods |
| `resourceTypes` | list | Only these request types (the same names as a rule's `resourceTypes`) |
| `cleanHistory` | true/false | `false`: skip History API URL changes (default `true`) |
| `active` | true/false | `false` switches the provider off |

## Rule entries

An entry in any rule list is a string, or an object with these keys
([§Rule objects](filter-syntax.md#rule-objects)):

| Key | Does |
| --- | --- |
| `matchPattern` | Required: the text a plain string entry would hold |
| `id`, `aliases` | Stable id for its on/off switch, and its earlier ids |
| `replacePattern` | Rewrite instead of delete; `§1§`, `§2§`… are capture groups |
| `preprocessors` | Up to 16 steps on captured values (below) |
| `defaultScheme` | `"https"` or `"http"`: completes a redirect target with no scheme. Redirect lists only |
| `decodeTarget` | `false`: use the redirect target as assembled, with no automatic decoding. Redirect lists only |
| `resourceTypes` | Only these request types (a list) |
| `exceptions` | URLs this one rule skips |
| `order` | Runs earlier or later within its stage; `null` for no order |
| `referral` | `true`: also treated as a referral-marketing rule |
| `active` | `false` switches the rule off |
| `flags` | Regex flags; default `i` (raw rules `gi`); `""` is case-sensitive |
| `cleanHistory` | Per-rule History API switch |
| `description` | A note; ignored by the engine |
| `targetId` | On an `@@…$rawrule=` exception: stop only the raw rule with this id |

## Preprocessors

`{ "type": "<step>", "inputs": [1, 2] }`, or without `inputs` for every value.
At most 16 per rule ([§Preprocessors](filter-syntax.md#preprocessors)).

| Step | Does |
| --- | --- |
| `urlEncode` / `urlDecode` | Percent-encode / decode (`+` stays a plus) |
| `formDecode` | Form-decode: `+` is a space, then percent-decode |
| `doubleUrlEncode` / `doubleUrlDecode` | The same, twice |
| `base64Encode` / `base64Decode` | Standard base64 to and from UTF-8 |
| `base64UrlDecode` | Base64url (`-` and `_`, padding optional) to UTF-8 |

## Redirect targets

A redirect only goes to an absolute `http` or `https` URL with a host, with no
control characters (U+0000–U+001F, U+007F). Anything else counts as no match,
and the provider's later stages run on the unchanged URL
([§Redirect targets](filter-syntax.md#redirect-targets)).

- A query value is form-decoded once, text in the path or fragment
  percent-decoded once; after that, decoding repeats only while the target is
  not yet an absolute URL. `"decodeTarget": false` turns all of this off.
- `"defaultScheme": "https"` turns `//real.example/page` or
  `real.example/page` into `https://real.example/page`.

## Checking a file

```sh
node linkumori.js lint-rules rules.yaml           # a source file
node linkumori.js yaml-to-json rules.yaml out.json # write it out
node linkumori.js lint-rules out.json --remote     # check it as a remote file
```

The custom rules editor and the standalone rules editor apply the same
checks.
