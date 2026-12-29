# AI UX skills

## Software Bento Studio

A local-first prototype for reviewing quarterly software releases and creating value-led bentos. It builds on the existing `bento-web.html` and `bento-slide.html` mockups.

```sh
npm install
npm run dev
```

Open the local address printed by Vite. Choose a quarter to view its bento, or select **Edit bento** and a tile to compose it in the inspector. **Make a new bento** creates the next quarter. The included reference bundle populates five releases; without a bundle, initial content is illustrative.

- Import `.xlsx` workbooks, text-based PDFs, or an earlier `bento-data.json` locally; choose the rows or stories to add and review the resulting drafts. Imported candidates stay outside the bento until selected in **Candidates**. The original source title and spreadsheet row fields are retained for review; delivery status and copy approval are separate. Spreadsheet mapping assumes the first non-empty row contains column headings; PDF layout is not reliably structured. Scanned PDFs and screenshots require OCR before import. Long previews are paginated, with selections retained across pages.
- A bento can contain up to 14 selected stories; additional candidates remain available for review. Existing workspaces with more than 14 selected items retain all their content and must be curated before viewing or exporting.
- The adaptive collage uses L (horizontal editorial), M (square or cropped imagery) and S (icon and text) stories. Images can fill a tile or fit as illustrations; an optional artwork overlay is a separate editable layer. The editor offers a small local selection of Volvo Cars Global Icon Library icons, editable regional country codes and user-supplied images. Additional library coverage requires review.
- Impact and effort are independent S/M/L/XL assessments; neither automatically determines visual size. Platforms, regional flags and release status must be reviewed; missing status is unknown.
- Use **PDF** to open the browser print dialog for a single-page, 16:9 export. The Studio blocks printing when content does not fit; shorten or resize it before exporting. In View mode, **Figma HTML** downloads a self-contained snapshot. If company policy permits, supply that HTML to an authorized Copilot/Figma workflow capable of importing HTML as editable layers; this is not an automatic Figma export and has not been verified against a destination file.
- The checked-in `studio/src/local/references.json` loads editable Figma-derived releases. Reference updates merge against the previous source bundle, preserving local edits, additions and deletions. Review conflicting source updates using **Review reference updates**. Untouched duplicate references are consolidated; separately edited copies remain under **Other versions** until explicitly resolved. The [import notes](studio/reference/FIGMA_IMPORT_NOTES.md) document source ambiguities and remaining visual differences. 2027-Q1 is a draft, not a confirmed shipment.
- **Future inputs:** Additional files in `studio/src/local/` are gitignored, but all local reference bundles are included in Vite development responses and builds unless `VITE_DISABLE_LOCAL_REFERENCES=1` is set at build time. Existing build output can retain older assets even when loading is disabled; use a fresh output directory and verify it before sharing. Review the sensitivity and distribution rights of new input, exports and screenshots before publishing them.
- Changes and selected images are stored in this browser's IndexedDB. Use **Back up** to download a JSON copy, including images, and **Restore** to replace the current workspace. Browser data can be cleared or viewed by others with access to the device; handle backups according to their content.
- The app does not fetch VIRA links, send source content to an AI service, or share workspace edits. AI drafting, authenticated sharing, CDSID SSO, and collaboration are not implemented. Do not deploy this prototype with sensitive data until an approved security architecture exists.

The public Studio is published at <https://rahulsen79.github.io/software-bentos/studio-live/>. Each visitor receives the bundled reference copies and keeps their own changes in their browser; the site does not synchronize edits between people. To publish source changes, run `npm run build:pages`, review the generated `studio-live/` files, and commit and push them to `main`. GitHub Pages serves this path alongside the existing site.

For browser-based verification, start the app and run `CHROME_PATH="/path/to/Chrome" npm run test:browser`. The default browser path is the standard macOS Google Chrome location.

The original Figma-agent skills are retained in `studio/reference/` as historical references. Their fixed slot counts and emoji guidance are superseded by the current L/M/S, 14-story maximum and Volvo icon rules in `PRODUCT.md`. Screenshots in `studio/screenshots/` record earlier iterations and design-gate findings, not necessarily the latest UI.

---

A shared library of reusable skill and instruction files for the AI tools our design team
uses: Figma Make, Notion AI, Copilot, and Lovable.

The job of this repo is simple: store these files in one place so designers reuse them
instead of rewriting the same prompts, and make them easy to add to from a browser.

## How it is organized

One folder per tool. Each tool folder holds that tool's reusable files, in the format that
tool actually reads.

```
design-studio-ai/
├── figma-make/    instructions (Guidelines.md) + skills (SKILL.md)
├── notion-ai/     instructions + skills (.md pages) + agents
└── vibe-coding/   skills for internal vibe-coding tool and repo (ux-playground, vx0)
```

There is no shared folder. A reusable instruction like a house style has to be repackaged
into each tool's own file anyway (a Guidelines.md for Make, a copilot-instructions.md for
Copilot, a Knowledge entry for Lovable), so each tool folder keeps its own copy in the
right format. If you change a rule, update it in each tool folder it applies to.

## Two kinds of file

- **Instructions:** always-on context a tool loads every time (style, naming, the rules
  for trustworthy output). One per tool, usually.
- **Skills / prompts:** one reusable task each, used on demand. Add as many as you like.

## Using a file

Open the tool's folder. Its README tells you exactly where each file goes inside that tool.
Grab the file, drop it in, done.

## Contributing

You do not need an IDE or git. You can add and edit everything from your browser. See
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## Owner

Assign a maintainer before this goes live: `<name>`. They review changes and keep each
tool folder current.

