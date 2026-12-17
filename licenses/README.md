# License Files Directory

This directory contains the full text of various open-source licenses used in this project.

## Required License Files

Place the following license files in this directory:

- **MPL-2.0.txt** - Mozilla Public License 2.0 (the bundled Public Suffix List data)
  - Download from: https://www.mozilla.org/media/MPL/2.0/index.815ca599c9df.txt
  - Or from: https://mozilla.org/MPL/2.0/

- **Apache-2.0.txt** - Apache License, Version 2.0 (the licence of Subham Mahesh's own material in Linkumori, including its rules)
  - Download from: https://www.apache.org/licenses/LICENSE-2.0.txt

- **ISC.txt** - ISC License
  - Download from: https://opensource.org/licenses/ISC
  - Or from: https://choosealicense.com/licenses/isc/

- **CC0-1.0.txt** - Creative Commons CC0 1.0 Universal (the bundled MFB Oldstyle font)
  - Download from: https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt

## How to Use

1. Download each license file from the official sources listed above
2. Save them with the exact filenames shown (.txt extension)
3. Place them in this licenses/ directory
4. Run `node scripts/build-license.js` to generate `License.txt` from `Template.txt`
5. Run `node scripts/build-license-html.js` (or `npm run license:html`) to regenerate
   the HTML copy of `Apache-2.0.txt`, written next to its text file

The template supports `{{LICENSE:NAME}}` for license texts in this directory. It
inserts the source text exactly. Regenerate `License.txt` after changing the
template or any of these source files.

## Note

Most license files are NOT distributed with the build tool. You must download them
yourself from the official sources to ensure you have the most current and accurate
license text.

The build script will read these files and embed them into your project's copyright
documentation when you run the build process.
