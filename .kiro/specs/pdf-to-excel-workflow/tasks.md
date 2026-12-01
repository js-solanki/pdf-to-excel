# Implementation Plan: Multi-Step PDF-to-Excel Workflow with SEO

## Overview

Extend the existing single-page Angular 19 PDF-to-Excel app into a multi-step workflow (Upload → Select Pages → Adjust → Export) with SEO metadata, three new standalone components, service API additions, and optional Angular SSR scaffolding. All work is in TypeScript/Angular 19 using signals and standalone components.

## Tasks

- [x] 1. SEO foundations — static meta layer
  - [x] 1.1 Update `src/index.html` with full SEO head tags
    - Replace the existing `<title>` with `Free PDF to Excel Converter — Extract Tables Online`
    - Add `<meta name="description">` (≤160 chars, mentions browser-only, private, multi-page, xlsx)
    - Add `<meta name="keywords">`
    - Add `<link rel="canonical" href="https://pdf-to-excel.netlify.app/">`
    - Add Open Graph tags: `og:title`, `og:description`, `og:type=website`, `og:url`, `og:image`
    - Add Twitter Card tags: `twitter:card=summary_large_image`, `twitter:title`, `twitter:description`, `twitter:image`
    - Add `<meta name="robots" content="index, follow">`
    - Add `<meta name="theme-color" content="#2563eb">`
    - Add `<meta http-equiv="X-UA-Compatible" content="IE=edge">`
    - Confirm `<meta name="viewport" content="width=device-width, initial-scale=1">` is present (it already exists — keep it)
    - Add a `<script type="application/ld+json">` block with a JSON-LD `SoftwareApplication` schema: name, description, applicationCategory, operatingSystem, offers (price 0), url
    - _Requirements: SEO meta layer_

  - [x] 1.2 Create `public/robots.txt` and `public/sitemap.xml`
    - `public/robots.txt`: `User-agent: *` / `Allow: /` / `Sitemap: https://pdf-to-excel.netlify.app/sitemap.xml`
    - `public/sitemap.xml`: single-URL sitemap for `https://pdf-to-excel.netlify.app/` with `<changefreq>monthly</changefreq>` and `<priority>1.0</priority>`
    - _Requirements: SEO crawlability_

  - [x] 1.3 Create `public/og-image.svg` placeholder
    - 1200×630 SVG with blue (`#2563eb`) background rectangle and white text "PDF → Excel" centered
    - Referenced in the og:image and twitter:image meta tags added in task 1.1
    - _Requirements: SEO social sharing image_

  - [x] 1.4 Update `angular.json` assets array
    - Add three asset entries under `options.assets` in the build target:
      - `{ "glob": "robots.txt", "input": "public", "output": "/" }`
      - `{ "glob": "sitemap.xml", "input": "public", "output": "/" }`
      - `{ "glob": "og-image.svg", "input": "public", "output": "/" }`
    - Existing `src/favicon.ico`, `src/assets`, and the pdfjs worker entry must remain unchanged
    - _Requirements: SEO static file serving_

- [x] 2. Service extensions
  - [x] 2.1 Add `PageMargin` and `PageConfig` interfaces and `scanPageCount` method to `pdf-to-excel.service.ts`
    - Export `interface PageMargin { top: number; bottom: number; left: number; right: number }`
    - Export `interface PageConfig { pageNumber: number; dividers: number[]; margin: PageMargin; rows: string[][]; gapMultiplier: number }`
    - Add `public async scanPageCount(file: File): Promise<number>` — opens the PDF with `pdfjsLib.getDocument` and returns `pdf.numPages`; reuses the same worker setup as `loadAndDetect`
    - _Requirements: multi-page workflow_

  - [x] 2.2 Extend `renderPagePreview` signature to support arbitrary page numbers
    - Change signature from `renderPagePreview(file, canvas, targetWidth = 880)` to `renderPagePreview(file, canvas, targetWidth = 640, pageNumber = 1)`
    - Replace the hard-coded `pdf.getPage(1)` call inside with `pdf.getPage(pageNumber)`
    - Update the existing call in `app.component.ts` to pass `880` as `targetWidth` and `1` as `pageNumber` explicitly so its behavior is unchanged
    - _Requirements: per-page preview_

  - [x] 2.3 Add optional `margin` parameter and `filterByMargin` helper to `buildTableFromDividers`
    - Add an optional `margin?: PageMargin` fourth parameter to `buildTableFromDividers`
    - Add a private `filterByMargin(lines: TextCell[], margin: PageMargin, pageWidth: number, pageHeight: number): TextCell[]` method that excludes `TextCell` items outside the margin boundaries (using PDF coordinate space where y=0 is the bottom)
    - When `margin` is provided, call `filterByMargin` on each line's cells before column assignment
    - `pageWidth` and `pageHeight` can be obtained from the existing `ParsedDocument` fields; pass them into `buildTableFromDividers` or derive them inside the method
    - _Requirements: margin-based text filtering_

  - [x] 2.4 Extract `buildWorksheet` helper and refactor `exportExcel`
    - Add a `private buildWorksheet(rows: string[][]): XLSX.WorkSheet` method that contains the existing empty-column-stripping and column-width logic currently in `exportExcel`
    - Refactor `exportExcel` to call `buildWorksheet` instead of repeating that logic
    - _Requirements: shared worksheet building_

  - [x] 2.5 Add `exportExcelMultiSheet` public method
    - Signature: `exportExcelMultiSheet(sheets: { name: string; rows: string[][] }[], pdfFileName: string, mode: 'single' | 'multi'): void`
    - `mode === 'multi'`: call `buildWorksheet` for each entry, add each as a named sheet (truncate name to 31 chars), then write the workbook and trigger download
    - `mode === 'single'`: concatenate all `rows` arrays with one empty separator row between them, call `buildWorksheet` once, name the sheet `'All Pages'`, write and trigger download
    - Output filename: `pdfFileName` with `.pdf` extension replaced by `.xlsx`
    - _Requirements: multi-sheet export_

- [x] 3. Checkpoint — service layer complete
  - Ensure the service compiles without TypeScript errors (`npx tsc --noEmit`). Ask the user if anything looks unexpected before proceeding.

- [x] 4. PageSelectorComponent
  - [x] 4.1 Create `src/app/components/page-selector/page-selector.component.ts`
    - Standalone component; import `FormsModule` in the `imports` array
    - `@Input() totalPages: number` and `@Input() fileName: string`
    - `@Output() pagesConfirmed = new EventEmitter<number[]>()`
    - `@Output() cancelled = new EventEmitter<void>()`
    - State: `selectedPages = new Set<number>()` and `rangeInput = ''`
    - `parseRange()`: parses strings like `"1-3, 5, 7"` — split on commas, expand `a-b` ranges, deduplicate, clamp all values to `[1, totalPages]`, then add all results to `selectedPages`
    - `togglePage(n: number)`: adds or removes `n` from `selectedPages`
    - `selectAll()`: fills `selectedPages` with all numbers 1 through `totalPages`
    - `clearAll()`: clears `selectedPages`
    - `confirmSelection()`: emits `pagesConfirmed` with `Array.from(selectedPages).sort((a,b) => a-b)`; disabled when `selectedPages.size === 0`
    - `@HostListener('document:keydown.escape')` emits `cancelled`
    - _Requirements: page selection step_

  - [x] 4.2 Create `src/app/components/page-selector/page-selector.component.html`
    - Modal overlay: fixed fullscreen div with semi-transparent dark backdrop
    - Card (max-width 560 px, centered): header row with "Select Pages to Export" title, `fileName` chip, and × close button (calls `cancelled.emit()`)
    - Range input row: `<input type="text">` bound to `rangeInput` with placeholder `"e.g. 1-3, 5, 7"` + "Apply" button that calls `parseRange()`
    - Quick buttons row: "Select All" and "Clear All"
    - Page grid: `@for` over `1..totalPages`, each a chip button — blue with checkmark when `selectedPages.has(n)`, grey otherwise; `(click)="togglePage(n)"`
    - Selected summary row: `@for` over `selectedPages` values as blue chips, each with a × that calls `togglePage(n)` to remove
    - Footer: "X pages selected" count label + green "Confirm Selection" button, disabled when `selectedPages.size === 0`, calls `confirmSelection()`
    - _Requirements: page selection step_

  - [x] 4.3 Create `src/app/components/page-selector/page-selector.component.css`
    - Backdrop: `position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 200`
    - Card: `background: white; border-radius: 12px; padding: 1.5rem; max-width: 560px; width: 90%; box-shadow: 0 20px 60px rgba(0,0,0,0.3)`
    - Card header: flex row, space-between, align-items center
    - File name chip: `background: #f3f4f6; border-radius: 999px; padding: 0.2rem 0.75rem; font-size: 0.8rem`
    - Page grid: `display: grid; grid-template-columns: repeat(auto-fill, minmax(48px, 1fr)); gap: 0.4rem`
    - Page chip: `border-radius: 8px; border: 1.5px solid #e5e7eb; background: white; cursor: pointer; padding: 0.4rem; font-size: 0.85rem; text-align: center`
    - Page chip selected: `border-color: #2563eb; background: #eff6ff; color: #2563eb; font-weight: 600`
    - Selected chips row: flex wrap, gap 0.4rem
    - Footer: flex row, space-between, align-items center, margin-top 1rem
    - _Requirements: page selector UI_

- [x] 5. PageAdjustorComponent
  - [x] 5.1 Create `src/app/components/page-adjustor/page-adjustor.component.ts`
    - Standalone component; inject `PdfToExcelService`
    - Inputs: `file: File | null`, `pageNumber: number`, `pageWidth: number`, `pageHeight: number`, `dividers: number[] = []`, `margin: PageMargin`, `isAddingDivider: boolean = false`
    - Outputs: `dividersChange = new EventEmitter<number[]>()`, `marginChange = new EventEmitter<PageMargin>()`, `scaleReady = new EventEmitter<number>()`
    - `@ViewChild('adjCanvas') adjCanvas?: ElementRef<HTMLCanvasElement>`
    - State: `renderScale = 1`, `draggingDividerIdx: number | null = null`, `draggingMarginEdge: 'top'|'bottom'|'left'|'right'|null = null`
    - `ngOnChanges(changes: SimpleChanges)`: when `file` or `pageNumber` changes, call `renderPage()`
    - `renderPage()`: calls `this.converter.renderPagePreview(file, canvas, 640, pageNumber)`, stores returned scale in `renderScale`, emits `scaleReady`
    - Divider drag methods: `startDragDivider(event: MouseEvent, idx: number)` stops propagation and sets `draggingDividerIdx`; `onMouseMove(event: MouseEvent)` converts cursor x to PDF units and emits updated `dividersChange` array when dragging; `onMouseUp()` / `onMouseLeave()` clear drag state
    - `addDividerAtClick(event: MouseEvent)`: only when `isAddingDivider` is true — converts click x to PDF units, inserts into sorted dividers array, emits `dividersChange`
    - `removeDivider(event: MouseEvent, idx: number)`: stops propagation, filters out the index, emits `dividersChange`
    - Margin drag: `startDragMargin(event: MouseEvent, edge: 'top'|'bottom'|'left'|'right')` sets `draggingMarginEdge`; on `mousemove` converts pixel position to PDF units using `renderScale` and emits updated `marginChange`
    - _Requirements: per-page divider and margin adjustment_

  - [x] 5.2 Create `src/app/components/page-adjustor/page-adjustor.component.html`
    - Outer `div.adj-stage` with `(mousemove)`, `(mouseup)`, `(mouseleave)` bound to the component methods
    - `<canvas #adjCanvas>` with `(click)="addDividerAtClick($event)"`; cursor changes to crosshair when `isAddingDivider`
    - `@for dividers`: `div.div-line` absolutely positioned at `[style.left.px]="divX * renderScale"` — 24 px wide transparent hit area with a 2 px red vertical line using `::before`; drag handle badge (↔) at top-center; 🗑 delete button on hover, calls `removeDivider($event, $index)`; `(mousedown)="startDragDivider($event, $index)"`
    - Four margin edge lines: `div.margin-edge-top`, `.margin-edge-bottom`, `.margin-edge-left`, `.margin-edge-right` — absolutely positioned blue dashed divs, each with a 16 px square drag handle; `(mousedown)="startDragMargin($event, 'top')"` etc.
    - _Requirements: visual PDF adjustment canvas_

  - [x] 5.3 Create `src/app/components/page-adjustor/page-adjustor.component.css`
    - `.adj-stage`: `position: relative; display: inline-block; user-select: none`
    - `.div-line`: `position: absolute; top: 0; bottom: 0; width: 24px; cursor: ew-resize; transform: translateX(-12px); z-index: 10`; `::before` pseudo-element is 2 px wide, `background: #ef4444`, centered, `height: 100%`
    - `.div-line:hover .delete-btn { display: flex }` and `.delete-btn { display: none; ... }`
    - `.drag-handle`: small badge at top of line, `background: rgba(239,68,68,0.9); color: white; border-radius: 4px; font-size: 0.75rem; padding: 1px 4px`
    - `.margin-edge-top`, `.margin-edge-bottom`: `position: absolute; left: 0; right: 0; height: 3px; border-top: 2px dashed #2563eb; cursor: ns-resize`
    - `.margin-edge-left`, `.margin-edge-right`: `position: absolute; top: 0; bottom: 0; width: 3px; border-left: 2px dashed #2563eb; cursor: ew-resize`
    - Margin drag handles: 16 px square `background: #2563eb`, `border-radius: 3px`, centered on the edge line
    - _Requirements: visual adjustment CSS_

- [x] 6. ExportDialogComponent
  - [x] 6.1 Create `src/app/components/export-dialog/export-dialog.component.ts`
    - Standalone component
    - `@Input() pageConfigs: PageConfig[]`
    - `@Input() fileName: string`
    - `@Output() exportConfirmed = new EventEmitter<{ mode: 'single' | 'multi' }>()`
    - `@Output() cancelled = new EventEmitter<void>()`
    - State: `exportMode: 'multi' | 'single' = 'multi'`
    - Getter `get sheetPreviews()`: in `'multi'` mode returns `pageConfigs.map((c, i) => ({ name: 'Page ' + c.pageNumber, rowCount: c.rows.length }))`; in `'single'` mode returns a single entry `{ name: 'All Pages', rowCount: pageConfigs.reduce((s, c) => s + c.rows.length, 0) }`
    - Getter `get outputFileName()`: replaces the last `.pdf` (case-insensitive) in `fileName` with `.xlsx`, or appends `.xlsx` if no `.pdf` extension
    - `@HostListener('document:keydown.escape')` emits `cancelled`
    - _Requirements: export configuration step_

  - [x] 6.2 Create `src/app/components/export-dialog/export-dialog.component.html`
    - Modal overlay with same backdrop style as `PageSelectorComponent`
    - Card header: "Export to Excel" title + × close button
    - Mode radio group: two `<label><input type="radio">` pairs — "One sheet per page" (value `'multi'`) and "All pages in one sheet" (value `'single'`), both two-way bound to `exportMode`
    - Sheet structure preview: `@for` over `sheetPreviews` — each card shows a spreadsheet icon (🗂 or inline SVG), sheet name, and row count badge
    - File name preview row: 📄 icon + `outputFileName`
    - Footer: "Back" button (calls `cancelled.emit()`) + green "Download .xlsx" button (calls `exportConfirmed.emit({ mode: exportMode })`)
    - _Requirements: export dialog UI_

  - [x] 6.3 Create `src/app/components/export-dialog/export-dialog.component.css`
    - Reuse the same backdrop and card dimensions as `page-selector.component.css`; extract shared values as CSS custom properties if helpful, but keep styles scoped to this file
    - Mode radio group: flex row, gap 1rem, margin 1rem 0; radio label: `cursor: pointer; display: flex; align-items: center; gap: 0.4rem`
    - Sheet preview grid: `display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0.75rem; margin: 0.75rem 0`
    - Sheet card: `background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 0.75rem; text-align: center`
    - Row count badge: `background: #dbeafe; color: #1d4ed8; border-radius: 999px; font-size: 0.75rem; padding: 0.1rem 0.5rem`
    - File name preview: `background: #f3f4f6; border-radius: 6px; padding: 0.5rem 0.75rem; font-family: monospace; font-size: 0.875rem; display: flex; align-items: center; gap: 0.4rem`
    - _Requirements: export dialog CSS_

- [x] 7. Checkpoint — components compile
  - Ensure all three new components compile (`npx tsc --noEmit`). Check that imports reference the correct paths. Ask the user before continuing.

- [x] 8. Wire AppComponent into multi-step workflow
  - [x] 8.1 Update `src/app/app.component.ts` signals and imports
    - Add imports for `PageSelectorComponent`, `PageAdjustorComponent`, `ExportDialogComponent`, `PageConfig`, `PageMargin`, `FormsModule`
    - Add all three new components and `FormsModule` to the `@Component` `imports` array
    - Add new signals: `workflow = signal<'upload'|'select-pages'|'adjust'|'export'>('upload')`, `totalPages = signal(0)`, `selectedPages = signal<number[]>([])`, `pageConfigs = signal<PageConfig[]>([])`, `activePageIdx = signal(0)`, `currentScale = signal(1)`, `gapMultiplier = signal(1.0)` (already exists — keep it), `isAddingDivider = signal(false)` (already exists)
    - Change `private currentFile: File | null = null` to `currentFile = signal<File | null>(null)` so the template can read it
    - Remove signals that move into child components: `dividers`, `rows`, `renderScale`, `draggingIdx` (the per-page state is now in `PageAdjustorComponent` and `pageConfigs`)
    - _Requirements: workflow state_

  - [x] 8.2 Rewrite `loadFile` and add workflow transition methods in `app.component.ts`
    - `loadFile(file: File)`: set `currentFile.set(file)`, `fileName.set(file.name)`, `errorMessage.set('')`, then call `converter.scanPageCount(file)`, set `totalPages.set(count)`, set `workflow.set('select-pages')`; wrap in try/catch; do NOT call `loadAndDetect` here
    - `onPagesConfirmed(pages: number[])`: set `selectedPages.set(pages)`, call `loadAndDetect` with current `gapMultiplier()`, then initialize `pageConfigs` — for each page number, extract `doc().pageLines` for that page index, run `buildTableFromDividers` with the doc's auto-detected dividers and no margin, store a `PageConfig` per page; set `workflow.set('adjust')`
    - `onPageConfigDividersChange(dividers: number[])`: update `pageConfigs()[activePageIdx()].dividers`, rebuild its `rows` via `buildTableFromDividers`, update the signal
    - `onPageConfigMarginChange(margin: PageMargin)`: update active config's `margin`, rebuild its `rows`, update signal
    - `onMarginInput(edge: 'top'|'bottom'|'left'|'right', event: Event)`: read numeric input value, update active config margin for that edge, rebuild rows
    - `onApplyMarginsToAll()`: copy active config's `margin` to all configs, rebuild all rows
    - `onGapChange(event: Event)`: parse slider value, set `gapMultiplier`, rebuild all `pageConfigs` rows via `buildTableFromDividers` (no re-parse — use existing `doc().pageLines`)
    - `onResetPage()`: reset active config's dividers to `doc().dividers` and margin to `{ top:0, bottom:0, left:0, right:0 }`, rebuild rows
    - `onExport({ mode })`: call `converter.exportExcelMultiSheet(pageConfigs().map((c,i) => ({ name: 'Page ' + selectedPages()[i], rows: c.rows })), fileName(), mode)`; then reset all workflow signals to initial values
    - `get activeConfig()`: returns `this.pageConfigs()[this.activePageIdx()]`
    - Keep all existing drag-and-drop handlers (`onDragOver`, `onDragLeave`, `onDrop`, `onFileChange`) — they still call `loadFile`
    - _Requirements: multi-page workflow logic_

  - [x] 8.3 Rewrite `src/app/app.component.html` with the multi-step template
    - Keep the existing `<div class="top-bar">`, `<main class="wrapper">`, `<header>`, and `<footer>` unchanged
    - Add the step progress bar between header and main content area, shown only when `workflow() !== 'upload'`: three `.step` divs (Select Pages, Adjust, Export) with `.step-connector` between them; active step has `[class.active]`, completed steps have `[class.done]`; active step element has `aria-current="step"`
    - Use `@switch (workflow())` to show the correct panel:
      - `@case ('upload')`: the existing upload zone, error message, and spinner markup (unchanged)
      - `@case ('select-pages')`: show the existing upload zone in read-only appearance (file already chosen), then `<app-page-selector [totalPages]="totalPages()" [fileName]="fileName()" (pagesConfirmed)="onPagesConfirmed($event)" (cancelled)="workflow.set('upload')" />`
      - `@case ('adjust')`: the two-column `.adjust-layout` grid — left `.adj-sidebar` with page list, gap slider, margin inputs, "Apply to all pages" button, "Add Divider" toggle, "Reset page" button, "← Back" and "Proceed to Export →" buttons; right `.adj-main` with `<app-page-adjustor ...>` and the Excel preview table beneath it; include a `⚠ No text found on this page` warning chip when `activeConfig?.rows?.length === 0`
      - `@case ('export')`: `<app-export-dialog [pageConfigs]="pageConfigs()" [fileName]="fileName()" (exportConfirmed)="onExport($event)" (cancelled)="workflow.set('adjust')" />`
    - Remove the old toolbar, PDF stage, and table markup that existed under `@if (doc())` — this content now lives inside the `@case ('adjust')` branch
    - _Requirements: multi-step template_

  - [x] 8.4 Add multi-step and layout CSS to `src/app/app.component.css`
    - Append new rules (do not remove any existing rules):
    - `.step-progress`: `display: flex; align-items: center; gap: 0; margin-bottom: 1.5rem`
    - `.step`: `display: flex; flex-direction: column; align-items: center; font-size: 0.82rem; color: #9ca3af; white-space: nowrap`
    - `.step.active`: `color: #2563eb; font-weight: 700`
    - `.step.done`: `color: #16a34a`
    - `.step-num`: `width: 28px; height: 28px; border-radius: 50%; border: 2px solid currentColor; display: flex; align-items: center; justify-content: center; margin-bottom: 0.25rem`
    - `.step-connector`: `flex: 1; height: 2px; background: #e5e7eb; align-self: flex-start; margin-top: 14px; min-width: 1rem`
    - `.adjust-layout`: `display: grid; grid-template-columns: 25% 1fr; gap: 1.25rem; align-items: start`
    - `.adj-sidebar`: `background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 1rem; position: sticky; top: 1rem`
    - `.page-list`: `display: flex; flex-direction: column; gap: 0.4rem; margin-bottom: 1rem`
    - `.page-card`: `display: flex; justify-content: space-between; padding: 0.5rem 0.75rem; border-radius: 6px; border: 1.5px solid #e5e7eb; background: white; cursor: pointer; font-size: 0.85rem`
    - `.page-card.active`: `border-color: #2563eb; background: #eff6ff`
    - `.sidebar-section`: `margin-top: 1rem; padding-top: 1rem; border-top: 1px solid #e5e7eb`
    - `.section-title`: `font-size: 0.8rem; font-weight: 600; color: #374151; display: block; margin-bottom: 0.4rem`
    - `.margin-inputs`: `display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem`; labels `font-size: 0.8rem`; `input[type=number]` `width: 100%; padding: 0.3rem; border: 1px solid #d1d5db; border-radius: 4px`
    - `.apply-margins-btn`, `.reset-page-btn`: `width: 100%; margin-top: 0.4rem; padding: 0.4rem; border-radius: 6px; cursor: pointer; font-size: 0.8rem`
    - `.apply-margins-btn`: blue outline style; `.reset-page-btn`: grey outline style
    - `.sidebar-actions`: `margin-top: 1.25rem; display: flex; flex-direction: column; gap: 0.5rem`
    - `.back-btn`: grey outline; `.proceed-btn`: same green filled style as existing `.download-btn`
    - `.adj-main`: `min-width: 0`
    - `.warning-chip`: `display: inline-flex; align-items: center; gap: 0.3rem; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; border-radius: 6px; padding: 0.3rem 0.6rem; font-size: 0.8rem; margin-bottom: 0.5rem`
    - _Requirements: multi-step layout CSS_

- [x] 9. Checkpoint — full workflow wired
  - Ensure the app compiles (`npx tsc --noEmit`). Verify all three workflow steps render without console errors. Ask the user if any adjustments are needed before the SSR and polish tasks.

- [x] 10. Angular SSR scaffolding and Meta/Title services
  - [x] 10.1 Create `src/app/app.server.ts`
    - Content:
      ```typescript
      import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
      import { provideServerRendering } from '@angular/platform-server';
      import { appConfig } from './app.config';

      export const serverConfig: ApplicationConfig = mergeApplicationConfig(appConfig, {
        providers: [provideServerRendering()]
      });

      import { bootstrapApplication } from '@angular/platform-browser';
      import { AppComponent } from './app.component';
      export default () => bootstrapApplication(AppComponent, serverConfig);
      ```
    - _Requirements: SSR bootstrap_

  - [x] 10.2 Create `src/server.ts`
    - Implement the Express SSR server entry as specified — imports `CommonEngine` from `@angular/ssr/node`, serves static files from `../browser`, and renders Angular for all other routes
    - Full file content as specified in the plan
    - _Requirements: SSR server_

  - [x] 10.3 Add `isPlatformBrowser` guards to `pdf-to-excel.service.ts`
    - Inject `PLATFORM_ID` using `inject(PLATFORM_ID)` in the constructor
    - Wrap the `pdfjsLib.getDocument(...)` calls and any canvas operations inside `if (isPlatformBrowser(this.platformId))` guards
    - Methods that cannot run server-side should return early or return a default value when not in a browser
    - _Requirements: SSR browser compatibility_

  - [x] 10.4 Add `Meta` and `Title` service usage to `app.component.ts`
    - Inject `Meta` and `Title` from `@angular/platform-browser`
    - Add `ngOnInit()` that sets the default meta title (`Free PDF to Excel Converter — Extract Tables Online`) and description meta tag for the prerendered state
    - On `workflow` changes (using an `effect()`), update the title to reflect the current step (e.g. "Select Pages — PDF to Excel Converter" in the select-pages step)
    - _Requirements: dynamic meta for SSR_

  - [x] 10.5 Update `angular.json` for SSR build target
    - Under the existing `build` architect entry, inside `"configurations" > "production"`, add:
      ```json
      "prerender": true,
      "ssr": {
        "entry": "src/server.ts"
      }
      ```
    - Add a comment block above the entry noting that `@angular/ssr` must be installed (`npm install @angular/ssr`) before building with prerender enabled
    - _Requirements: SSR build configuration_

- [x] 11. Polish — ESC handlers, warning chips, accessibility, Lighthouse
  - [x] 11.1 Verify ESC key handlers on dialog components
    - Confirm `PageSelectorComponent` has `@HostListener('document:keydown.escape')` emitting `cancelled` (added in task 4.1)
    - Confirm `ExportDialogComponent` has the same `@HostListener` (added in task 6.1)
    - Add `@HostListener('document:keydown.escape')` to `AppComponent` that calls `workflow.set('upload')` when `workflow()` is `'select-pages'` or `'export'`, and `workflow.set('select-pages')` when `workflow()` is `'adjust'`
    - _Requirements: keyboard accessibility_

  - [x] 11.2 Add `aria-current="step"` to the step progress bar
    - In `app.component.html`, add `[attr.aria-current]="workflow()==='select-pages' ? 'step' : null"` to the Select Pages step element, `[attr.aria-current]="workflow()==='adjust' ? 'step' : null"` to Adjust, and `[attr.aria-current]="workflow()==='export' ? 'step' : null"` to Export
    - _Requirements: step progress accessibility_

  - [x] 11.3 Verify component CSS stays within the `anyComponentStyle` 8 kB budget
    - Review `page-selector.component.css`, `page-adjustor.component.css`, and `export-dialog.component.css`
    - If any file approaches or exceeds 4 kB (warning threshold), refactor: extract repeated values to custom properties, remove unused rules, shorten selectors
    - `app.component.css` additions from task 8.4 should also stay within the budget
    - _Requirements: build size budget_

- [x] 12. Final checkpoint — end-to-end verification
  - Ensure `npx tsc --noEmit` passes with zero errors
  - Verify the full workflow compiles and runs: upload → select pages → adjust dividers/margins → export (single and multi mode)
  - Confirm `robots.txt`, `sitemap.xml`, and `og-image.svg` are present in `public/` and listed in `angular.json` assets
  - Ask the user if any refinements are needed before closing the spec

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP; no tasks in this plan are marked optional since all items are core requirements
- Each task references specific requirements for traceability
- Checkpoints (tasks 3, 7, 9, 12) ensure incremental validation and provide natural pause points
- The SSR tasks (10.x) are structured so that `isPlatformBrowser` guards and Meta/Title usage (10.3, 10.4) are independently valuable even if the full SSR build wiring (10.1, 10.2, 10.5) is deferred
- The existing CSS file must not have rules removed — only new rules appended in task 8.4
- `PageAdjustorComponent` owns per-page canvas rendering; `AppComponent` owns workflow state

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "2.1"] },
    { "id": 1, "tasks": ["1.4", "2.2", "2.3"] },
    { "id": 2, "tasks": ["2.4"] },
    { "id": 3, "tasks": ["2.5"] },
    { "id": 4, "tasks": ["4.1", "5.1", "6.1"] },
    { "id": 5, "tasks": ["4.2", "4.3", "5.2", "5.3", "6.2", "6.3"] },
    { "id": 6, "tasks": ["8.1"] },
    { "id": 7, "tasks": ["8.2"] },
    { "id": 8, "tasks": ["8.3", "8.4"] },
    { "id": 9, "tasks": ["10.1", "10.2", "10.3"] },
    { "id": 10, "tasks": ["10.4", "10.5"] },
    { "id": 11, "tasks": ["11.1", "11.2", "11.3"] }
  ]
}
```
