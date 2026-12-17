# Linkumori — Makefile
# Copyright (c) 2026 Subham Mahesh
# License-Identifier: Apache-2.0
#
# Licensed under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License. You may obtain a copy of the License at
#
#     licenses/Apache-2.0.txt
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on
# an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied. See the License for the
# specific language governing permissions and limitations
# under the License.

NODE ?= node
BUN ?= bun

.DEFAULT_GOAL := help

.PHONY: help start make build rules lint-rules update-psl package \
	license license-html license-check icons test benchmark format format-check \
	gh changelog changelog\:auto commit-history

help: ## Show this list
	@grep -E '^[a-zA-Z].*:.*## ' $(MAKEFILE_LIST) | \
		sed -e 's/\\:/@/g' -e 's/:[^:]*## /\t/' -e 's/@/:/g' | \
		awk -F '\t' '{ printf "  %-28s %s\n", $$1, $$2 }'

start: ## Run the rules tool with Bun
	$(BUN) run linkumori.js

make build: ## Update the PSL, then build the rule JSON and LZ4 bundle
	$(NODE) ./linkumori.js build

rules: ## Build the rule JSON from YAML without updating the PSL
	$(NODE) ./linkumori.js yaml-to-json

lint-rules: ## Check data/linkumori-rules.yaml
	$(NODE) ./linkumori.js lint-rules

update-psl: ## Download the latest Public Suffix List into data/
	$(NODE) ./linkumori.js update-psl

package: ## Build the rules, then the unsigned zip in web-ext-artifacts/
	$(NODE) ./scripts/build-extension.js

license: ## Build License.txt from Template.txt
	$(NODE) ./scripts/build-license.js

license-html: ## Write the HTML copies of the licence files
	$(NODE) ./scripts/build-license-html.js

license-check: ## Check the HTML licence copies are up to date
	$(NODE) ./scripts/build-license-html.js --check

ICON_SIZES := 16 19 20 24 30 32 38 48 64 96 128

icons: ## Render the PNG icons in ui/img/ from their SVG sources (needs rsvg-convert)
	@command -v rsvg-convert >/dev/null || { echo "rsvg-convert not found (librsvg)"; exit 1; }
	@for size in $(ICON_SIZES); do \
		rsvg-convert -w $$size -h $$size ui/img/linkumori_icons.svg -o ui/img/icon$$size.png; \
	done
	rsvg-convert -w 128 -h 128 ui/img/linkumori_icon_disabled.svg -o ui/img/icon128_gray.png

test: ## Run all tests
	$(NODE) tests/run-all.cjs

benchmark: ## Run the URL-cleaning benchmark
	$(NODE) --experimental-vm-modules tests/benchmark-cleaning.cjs

format: ## Format JS files with Prettier 3.6.2
	npx --yes prettier@3.6.2 --write "**/*.{js,cjs,mjs}"

format-check: ## Check JS formatting with Prettier 3.6.2
	npx --yes prettier@3.6.2 --check "**/*.{js,cjs,mjs}"

gh: ## Run the git workflow script
	$(BUN) ./scripts/git-workflow.js

changelog changelog\:auto: ## Update CHANGELOG.md from commits
	$(BUN) ./scripts/update-changelog-from-commits.js

commit-history: ## Write COMMIT_HISTORY.md from the git log
	$(NODE) ./linkumori.js commit-history
