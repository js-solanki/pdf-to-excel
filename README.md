# PDF → Excel Converter

A browser-based tool that reads a PDF file, visually displays its first page, lets you adjust column boundaries by dragging red divider lines, and exports the extracted table as a ready-to-use `.xlsx` file — all without uploading anything to a server.

---

## How to Use (End Users)

> No installation needed if someone has already deployed the app. Just open the URL in your browser.

1. **Open the app** in any modern browser (Chrome, Edge, Firefox).
2. **Drop your PDF** onto the upload area, or click it to browse for a file.
   - The PDF must contain **selectable text** (i.e. you can highlight words in a PDF reader). Scanned image PDFs will not work.
3. **Review the preview** — the first page of your PDF renders on screen with red vertical divider lines showing the detected column boundaries.
4. **Adjust dividers if needed:**
   - Click **"+ Add Divider"** in the toolbar, then click anywhere on the PDF preview to drop a new line.
   - **Drag** any red line left or right to reposition it.
   - Click the **🗑 trash icon** on a line to delete it.
5. **Tune the Word Merge Gap slider** if words that belong together are being split into separate cells (slide right to merge more aggressively).
6. **Check the preview table** below the PDF — it shows exactly what will appear in Excel.
7. Click **Download .xlsx** to save the file. It will be named after the original PDF.

---

## Screenshots

> 📸 _Drop a screenshot or screen recording GIF here to show the app in action._
>
> Example: `![App screenshot](docs/screenshot.png)`

---

## Tech Stack

| Technology | Version | What it does |
|---|---|---|
| [Angular](https://angular.dev) | 19 | Application framework — handles the UI, events, and state |
| [PDF.js (`pdfjs-dist`)](https://mozilla.github.io/pdf.js/) | 6.x | Reads the PDF file and extracts the position of every word on the page |
| [SheetJS (`xlsx`)](https://sheetjs.com) | 0.18 | Builds the `.xlsx` file and triggers the browser download |
| TypeScript | 5.7 | Typed JavaScript — catches errors at compile time |
| Angular CLI | 19 | Development server, build tooling, and scaffolding |

---

## Developer Setup

### Prerequisites

- **Node.js** 18 or later — [nodejs.org](https://nodejs.org)
- **Angular CLI** — install once globally:
  ```bash
  npm install -g @angular/cli
  ```

### Running locally

```bash
# 1. Clone the repo
git clone <your-repo-url>
cd pdf-to-excel

# 2. Install dependencies
npm install

# 3. Start the development server
ng serve
```

Open **http://localhost:4200** in your browser. The page reloads automatically when you save a file.

### Building for production

```bash
ng build
```

Output goes to `dist/pdf-to-excel/`. Drop that folder on any static hosting service (GitHub Pages, Netlify, Vercel, etc.).

### Running tests

```bash
ng test
```

---

## Project Structure

```
src/
├── app/
│   ├── app.component.ts        # UI state and event handlers (what happens when you click/drag)
│   ├── app.component.html      # The page template — layout, upload zone, canvas, table
│   ├── app.component.css       # All component styles
│   └── services/
│       └── pdf-to-excel.service.ts   # All PDF parsing, column detection, and Excel export logic
├── styles.css                  # Global styles (CSS reset, body background)
└── index.html                  # HTML entry point
```

**Key files explained for non-developers:**

- `app.component.ts` — thinks of this as the "brain" of the page. It listens for user actions (file picked, slider moved, divider dragged) and decides what to do next.
- `pdf-to-excel.service.ts` — the "worker". It opens the PDF, measures where every word sits on the page, figures out the column layout, and writes the Excel file.

---

## Known Limitations

- **Text-based PDFs only.** If the PDF was created by scanning a physical document (a photo of paper), the text positions are not available and the tool will show an error. Use OCR software first to convert a scanned PDF to a text-searchable one.
- **Page 1 preview only.** The canvas shows only the first page of the PDF. The export, however, processes *all* pages and merges them into one worksheet.
- **Column detection is a best guess.** The auto-detected dividers work well for structured tables, but dense or irregular layouts may need manual adjustment.
- **No server.** Everything runs in the browser. Large PDFs (50+ pages) may be slow depending on the device.

---

## Contributing

1. Fork the repository and create a feature branch.
2. Make your changes — keep existing code style and add comments for any new logic.
3. Open a pull request with a clear description of what changed and why.

## License

MIT — free to use, modify, and distribute.
