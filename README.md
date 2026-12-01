# PDF → Excel Converter

> **Free, browser-based PDF table extractor.** Upload a PDF, pick which pages to process, draw column boundaries, crop margins, and download a `.xlsx` file — with one sheet per page or everything merged into one. No data ever leaves your device.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-pdf--to--excel.netlify.app-blue?style=flat-square)](https://pdf-to-excel.netlify.app/)
[![Angular](https://img.shields.io/badge/Angular-19-red?style=flat-square&logo=angular)](https://angular.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

---

## Table of Contents

1. [Features](#features)
2. [How It Works — End User Guide](#how-it-works--end-user-guide)
3. [Tech Stack](#tech-stack)
4. [Project Structure](#project-structure)
5. [Architecture Overview](#architecture-overview)
6. [Developer Setup](#developer-setup)
7. [Build and Deploy](#build-and-deploy)
8. [Enabling SSR / Prerendering](#enabling-ssr--prerendering)
9. [Known Limitations](#known-limitations)
10. [Contributing](#contributing)
11. [License](#license)

---

## Features

| Feature | Detail |
|---|---|
| 🔒 **100% private** | All processing runs in the browser — no server, no upload, no analytics |
| 📄 **Multi-page support** | Select any subset of pages by typing a range (`1-3, 5`) or clicking chips |
| 🔴 **Visual column dividers** | Drag red lines to split columns exactly where you need them |
| 🔵 **Margin cropping** | Set a bounding rectangle per page to ignore headers, footers, and page numbers |
| 🗂 **Multi-sheet export** | Each page can become its own Excel sheet, or all pages can merge into one |
| ⚡ **Auto-detection** | Column positions are detected automatically — usually zero manual adjustment needed |
| ↩️ **Reset per page** | One click restores a page's dividers and margins to their auto-detected defaults |
| ♿ **Accessible** | Step progress bar uses `aria-current="step"`; all dialogs close on Escape |
| 🔍 **SEO-ready** | Full Open Graph, Twitter Card, structured data (`SoftwareApplication`), `robots.txt`, `sitemap.xml` |
| 🚀 **SSR-ready** | Scaffolded for Angular SSR prerendering — activate with one `npm install` |

---

## How It Works — End User Guide

> No installation needed. Open the URL in any modern browser (Chrome, Edge, Firefox).

### Step 1 — Upload

Drop a PDF onto the upload zone, or click to browse. The app does a quick scan to count pages (no text extraction yet, so it is fast even for large files).

> **Important:** The PDF must contain **selectable text**. If you can click and drag to highlight words in a standard PDF reader, the app will work. Scanned image PDFs (photos of paper) are not supported — use OCR software first to make the text selectable.

### Step 2 — Select Pages

A dialog appears listing all pages as numbered chips.

- **Type a range** in the input box — e.g. `1-3, 5, 7` — and click **Apply** to select those pages in one step.
- **Click individual chips** to toggle pages on and off.
- **Select All / Clear All** quick buttons are available.
- Selected pages appear as removable pills at the bottom of the dialog.
- Press **Escape** or click outside the dialog to cancel and go back.

Click **Confirm Selection** when you are happy with your choices.

### Step 3 — Adjust Each Page

A two-panel layout opens:

**Left sidebar:**

| Control | What it does |
|---|---|
| **Page list** | Click any page to switch to it. Shows live row counts. |
| **Word Merge Gap** slider | Higher values glue nearby word fragments into one cell. Useful when a column heading is split across two fragments in the PDF. |
| **Margin inputs** (Top / Bottom / Left / Right) | Excludes text near the page edges — removes headers, footers, and decorative borders. Values are in PDF points (1 pt ≈ 0.35 mm). |
| **Apply to all pages** | Copies the current page margin settings to every other selected page. |
| **Add Divider** | Click to enter Add mode, then click anywhere on the PDF preview to place a new column boundary. |
| **Reset page** | Reverts the current page dividers and margins to auto-detected defaults. |
| **← Back** | Returns to the page-selection dialog. |
| **Proceed to Export →** | Advances to the export dialog. |

**Right main area:**

- The PDF page renders at a comfortable width. Scroll down if the page is tall.
- **Red vertical lines** are column dividers. Drag them left or right to reposition. Hover to reveal the 🗑 delete button.
- **Blue dashed lines** are margin edges. Drag them inward to crop out unwanted content.
- The **Excel Preview table** below the canvas updates live as you adjust anything.
- A ⚠ warning chip appears if a page contains no extractable text.

Each page stores its own independent settings. Adjusting page 1 does not affect page 3.

### Step 4 — Export

The export dialog shows the structure of the file that will be created.

| Option | Result |
|---|---|
| **One sheet per page** | Each selected page becomes a separate tab, named "Page 1", "Page 2", etc. |
| **All pages in one sheet** | All pages are concatenated into a single sheet called "All Pages", separated by empty rows. |

The filename is derived from the original PDF name (e.g. `invoice.pdf` → `invoice.xlsx`).

Click **Download .xlsx** to save the file. The app resets to the upload screen automatically.

---

## Tech Stack

| Technology | Version | Role |
|---|---|---|
| [Angular](https://angular.dev) | 19.2 | Application framework — components, signals, standalone architecture |
| [PDF.js (`pdfjs-dist`)](https://mozilla.github.io/pdf.js/) | 6.x | Reads the PDF binary, extracts every text fragment with its exact X/Y position |
| [SheetJS (`xlsx`)](https://sheetjs.com) | 0.18 | Builds the `.xlsx` workbook in-browser and triggers the file download |
| TypeScript | 5.7 | Static types — catches errors at compile time |
| Angular CLI | 19.2 | Development server, production build, and scaffolding |

---

## Project Structure

```
pdf-to-excel/
├── public/
│   ├── favicon.ico
│   ├── og-image.svg          # 1200×630 Open Graph social preview image
│   ├── robots.txt            # Crawler directives
│   └── sitemap.xml           # Single-URL sitemap for SEO
│
├── src/
│   ├── index.html            # HTML entry point — full SEO head (OG, Twitter Card, JSON-LD)
│   ├── main.ts               # Angular bootstrap
│   ├── styles.css            # Global CSS reset / body background
│   ├── server.ts             # Express SSR server entry (needs @angular/ssr installed)
│   │
│   └── app/
│       ├── app.config.ts         # Angular providers
│       ├── app.server.ts         # SSR bootstrap — merges appConfig + provideServerRendering
│       │
│       ├── app.component.ts      # Root component — workflow state machine + all handlers
│       ├── app.component.html    # Main template — @switch drives the 4-step workflow
│       ├── app.component.css     # Root component styles
│       │
│       ├── services/
│       │   └── pdf-to-excel.service.ts   # Core engine: parse PDF, detect columns, export Excel
│       │
│       └── components/
│           ├── page-selector/
│           │   ├── page-selector.component.ts    # Page selection modal logic
│           │   ├── page-selector.component.html  # Range input + chip grid template
│           │   └── page-selector.component.css
│           │
│           ├── page-adjustor/
│           │   ├── page-adjustor.component.ts    # PDF canvas with dividers + margin lines
│           │   ├── page-adjustor.component.html  # Canvas overlay template
│           │   └── page-adjustor.component.css
│           │
│           └── export-dialog/
│               ├── export-dialog.component.ts    # Export mode selection + sheet preview
│               ├── export-dialog.component.html  # Export modal template
│               └── export-dialog.component.css
│
├── angular.json              # CLI configuration — assets, budgets, SSR wiring
├── package.json
└── tsconfig.json
```

---

## Architecture Overview

### Workflow State Machine

`AppComponent` owns a single `workflow` signal that drives which panel is visible:

```
upload  ──►  select-pages  ──►  adjust  ──►  export
  ▲               │               │             │
  └───────────────┴───── Escape ──┘             │
  └─────────────────────────────────────────────┘  (after download)
```

### Data Flow

```
File dropped / picked
       │
       ▼
PdfToExcelService.scanPageCount()
  → fast: just opens PDF, reads numPages
       │
       ▼
PageSelectorComponent
  → user picks which pages to include
  → emits number[]
       │
       ▼
PdfToExcelService.loadAndDetect()
  → full parse: extracts TextCell positions for all pages
  → returns ParsedDocument
       │
       ▼
AppComponent builds PageConfig[]
  → one entry per selected page:
    { pageNumber, dividers, margin, rows, gapMultiplier }
       │
       ▼
PageAdjustorComponent (per active page)
  → renders PDF canvas via renderPagePreview()
  → emits dividersChange / marginChange
       │
       ▼
AppComponent rebuilds config.rows via
PdfToExcelService.buildTableFromDividers()
  → instant, no PDF re-read
       │
       ▼
ExportDialogComponent
  → emits { mode: 'single' | 'multi' }
       │
       ▼
PdfToExcelService.exportExcelMultiSheet()
  → writes .xlsx, triggers browser download
```

### Key Design Decisions

**Why Angular Signals?**
Signals give fine-grained reactivity without zone.js triggering change detection on every event. The table preview re-renders only when `pageConfigs` changes, not on every mouse move during dragging.

**Why not re-parse the PDF on every divider drag?**
`loadAndDetect` reads the full PDF binary — expensive for large files. The parsed `TextCell` positions are stored once in `ParsedDocument.pageLines`. `buildTableFromDividers` only reassigns those cells to columns, running in microseconds.

**Why anchor numbers to their right edge?**
Right-aligned numeric columns (prices, quantities) have a stable right edge, not a stable left edge. Using the right edge minus 2 px as the anchor ensures numbers land in the correct column even when their width varies between rows.

**Why is `PageAdjustorComponent` a child component?**
It owns a `<canvas>` element that must be re-rendered whenever `pageNumber` changes. Keeping this in a child component with `ngOnChanges` ensures the canvas stays in sync with the active page, and isolates mouse-event handling from the parent workflow logic.

---

## Developer Setup

### Prerequisites

- **Node.js** 18 or later — [nodejs.org](https://nodejs.org)
- **npm** 9 or later (bundled with Node)

### Install and run

```bash
# Clone the repo
git clone <your-repo-url>
cd pdf-to-excel

# Install dependencies
npm install

# Start the dev server
npm start
# → http://localhost:4200
```

The dev server reloads automatically on file save.

### Useful commands

```bash
npm start          # Development server at http://localhost:4200
npm run build      # Production build → dist/pdf-to-excel/browser/
npm test           # Run unit tests (Karma + Jasmine)
npm run watch      # Development build in watch mode
```

---

## Build and Deploy

### Standard (CSR) build

```bash
npm run build
```

Output: `dist/pdf-to-excel/browser/`

Deploy the contents of that folder to any static host:

| Host | How |
|---|---|
| **Netlify** | Drag-and-drop the `browser/` folder, or connect the repo for auto-deploy |
| **GitHub Pages** | Use the `gh-pages` package or the GitHub Actions Angular workflow |
| **Vercel** | Import the repo; set output directory to `dist/pdf-to-excel/browser` |
| **Any CDN / S3** | Upload folder contents; ensure `index.html` is served for all routes |

### Before deploying

Update the domain in these two files to match your actual URL:

```
# public/robots.txt — Sitemap line
# public/sitemap.xml — <loc> element
# src/index.html — canonical, og:url, og:image, twitter:image, JSON-LD url

https://pdf-to-excel.netlify.app/  →  https://your-domain.com/
```

---

## Enabling SSR / Prerendering

The SSR scaffolding (`src/app/app.server.ts`, `src/server.ts`, angular.json `server`/`prerender`/`ssr` entries) is already in place. To activate it:

```bash
# 1. Install the SSR package
npm install @angular/ssr

# 2. Build with prerendering enabled
npm run build
```

The build generates a fully pre-rendered `index.html` containing the app shell HTML, making the page immediately readable by crawlers that do not execute JavaScript (social bots, secondary search crawlers). Browser-only APIs (PDF.js, canvas, XLSX download) are guarded with `isPlatformBrowser()` checks so they silently no-op during the server-side render.

---

## Known Limitations

| Limitation | Detail |
|---|---|
| **Text-only PDFs** | Scanned image PDFs have no text layer. The app shows a "No text found" warning. Use OCR software (`ocrmypdf`, Adobe Acrobat) first. |
| **Column auto-detection** | Works well for structured tables. Dense, multi-column layouts may need manual divider adjustment. |
| **Performance on large PDFs** | PDF.js parses pages sequentially in a web worker. A 100-page PDF may take 5–10 seconds depending on the device. |
| **Page dimensions** | `pageWidth` and `pageHeight` are taken from page 1. Margin values may be slightly off for pages with different dimensions. |
| **Excel formulas** | Only raw text values are exported — no formulas or cell formatting. Numbers are written as text strings. |
| **SSR** | Requires `npm install @angular/ssr` to activate (see above). The standard CSR build works without it. |

---

## Contributing

1. Fork the repository and create a branch: `git checkout -b feature/my-change`
2. Make your changes. Add JSDoc comments for any new methods.
3. Ensure the build passes: `npm run build`
4. Open a pull request describing what changed and why.

Code style: Angular signals for state, `inject()` for dependencies, standalone components, descriptive JSDoc on every public method.

---

## License

MIT — free to use, modify, and distribute.
