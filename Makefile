.PHONY: start make gh changelog\:auto test

start:
	bun run linkumori.js

make:
	bun ./linkumori.js

gh:
	bun ./scripts/git-workflow.js

changelog\:auto:
	bun ./scripts/update-changelog-from-commits.js

test:
	node tests/run-all.cjs
