# Tests

`regression-suite.json` holds URL cleaning cases. Each case gives the rules
to load, an input URL and the URL expected after cleaning (or
`"expectedBlocked": true` when the request should be blocked).

## Run in Node (no browser)

```sh
npm test                                      # or: bun run test
node --experimental-vm-modules tests/run-regression-suite.cjs fragment  # only cases whose id contains "fragment"
node --experimental-vm-modules tests/run-regression-suite.cjs -v        # also list passing cases
```

`npm test` also runs the public suffix, hostname normalization and authority
extraction checks in `public-suffix-regressions.cjs`, `engine-bug-regressions.json`,
the background source/cache/watchdog checks in `runtime-bug-regressions.cjs`, the page-controller
checks in `ui-bug-regressions.cjs`, and CLI/upload-selection/locale checks in
`tooling-bug-regressions.cjs`. The upload tests stop before any network submission.

`helpers/addon.cjs` loads `background.js` and its ES module imports into a Node
`vm` context with a fake `browser` API (in-memory
storage, no network, no tabs). The runner then does what
`ui/html/regression-tests.html` does for each case: it loads the case's rules with
`applyRegressionRuleData`, applies its `storage`, and cleans the input with
`runRuleTestLab` (`provider` cases) or `traceClearURLWebRequestTest`
(`providerWebRequest` cases).

Differences from the browser page:

- No page is loaded. A case that expects the blocked page passes when
  cleaning cancels the request.
- A case's `preferences` are applied for that case, so no case is skipped
  because of your own settings. Built-in rules, remote rules and referral
  marketing stay off, as on the browser page.
- First-run consent is accepted in the harness's in-memory storage only.

The command exits with 1 when any case fails.

## Benchmark the cleaning core

```sh
npm run benchmark -- --output /tmp/linkumori-baseline.json
npm run benchmark -- --compare /tmp/linkumori-baseline.json --output /tmp/linkumori-after.json
npm run benchmark -- --rules /path/to/rules.json --output /tmp/linkumori-shared-rules.json
```

The benchmark runs the registered request handler and the batch cleaner over
clean URLs, tracked navigations, subresources with page context, and 1,024
different hostnames. It reports median time per URL across seven warmed batches.
`--compare` checks every fixture's resulting URL and block decision against a
saved baseline and exits with 1 on differences. Use the same rule file and
machine for before/after comparisons, and run benchmarks sequentially.

DNS, logging, counters and badges are off. Browser APIs are mocked by the test
harness, so these are Node/V8 engine timings, not Firefox page-load timings.

## Run in the browser

In the loaded add-on's Settings, choose **Import**, select
`tests/regression-suite.json`, and confirm **Run regression test**. The report
opens in a new tab and runs automatically. Each input URL loads in a
background tab.
