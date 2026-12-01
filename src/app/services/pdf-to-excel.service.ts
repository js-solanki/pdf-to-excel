/**
 * pdf-to-excel.service.ts
 *
 * This file is the "engine" of the app. It does all the heavy lifting:
 *   1. Opens a PDF file and reads the position of every word on every page.
 *   2. Groups words into lines and figures out where the columns are.
 *   3. Builds a table of rows and cells from those column positions.
 *   4. Draws the first page of the PDF onto a canvas so you can see the layout.
 *   5. Writes the final table to an Excel (.xlsx) file and triggers a download.
 *
 * None of this sends data to a server — everything runs inside the browser.
 */

import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';

// ─── Data shapes ────────────────────────────────────────────────────────────────

/**
 * Represents a single word (or merged phrase) extracted from a PDF page.
 *
 * PDF.js gives us the exact rectangle of each piece of text on the page,
 * so we know precisely where "Invoice No." starts and ends, for example.
 */
export interface TextCell {
  text: string;      // The actual word or phrase, e.g. "Invoice No."
  x1: number;        // Left edge of the text in PDF units
  x2: number;        // Right edge of the text in PDF units
  y: number;         // Vertical position (PDF counts from the bottom of the page)
  height: number;    // Font size in PDF units — used to judge line spacing tolerances
  isNumeric: boolean; // True if this cell looks like a number (e.g. "1,234.56" or "$99")
}

export interface PageMargin {
  top: number;    // PDF units to exclude from the top of the page
  bottom: number; // PDF units to exclude from the bottom of the page
  left: number;   // PDF units to exclude from the left of the page
  right: number;  // PDF units to exclude from the right of the page
}

export interface PageConfig {
  pageNumber: number;      // 1-based page number
  dividers: number[];      // X-coordinates of column dividers (PDF units)
  margin: PageMargin;      // Active margin/crop for this page
  rows: string[][];        // Current table rows for this page
  gapMultiplier: number;   // Word merge gap multiplier for this page
}

/**
 * Everything returned after parsing a PDF file.
 *
 * This object is stored in the app's state and reused every time the user
 * moves a divider — so we don't need to re-read the PDF each time.
 */
export interface ParsedDocument {
  pageLines: TextCell[][][]; // All text, organized as: [page][line][word]
  pageWidth: number;         // Width of the first page in PDF units
  pageHeight: number;        // Height of the first page in PDF units
  dividers: number[];        // X positions of the auto-detected column boundaries
  rows: string[][];          // Final table: array of rows, each row is an array of cell strings
}

// ─── Service ────────────────────────────────────────────────────────────────────

@Injectable({
  providedIn: 'root',   // Angular creates one shared instance for the whole app
})
export class PdfToExcelService {

  private platformId = inject(PLATFORM_ID);

  constructor() {
    // Tell PDF.js where to find its background worker script.
    // The worker runs PDF decoding in a separate thread so the UI stays responsive.
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.min.mjs';
  }

  /**
   * Quickly opens a PDF and returns the total number of pages.
   * Does not read any text content — much faster than loadAndDetect for just
   * finding out how many pages exist.
   *
   * @param file  The PDF File object.
   * @returns     The total page count.
   */
  async scanPageCount(file: File): Promise<number> {
    if (!isPlatformBrowser(this.platformId)) return 0;
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    return pdf.numPages;
  }

  // ─── Step 1: Parse the PDF ───────────────────────────────────────────────────

  /**
   * Opens a PDF file, reads every word's exact position on every page,
   * groups those words into horizontal lines, and auto-detects where the
   * column boundaries (dividers) should go.
   *
   * Think of it like scanning the page with a ruler: we measure where each
   * word starts and ends, then look for natural "gaps" between columns.
   *
   * @param file              The PDF File object the user chose or dropped.
   * @param wordGapMultiplier Controls how aggressively nearby words are merged.
   *                          1.0 = default spacing. Higher = glue more words together.
   * @returns                 A ParsedDocument with all the extracted data.
   */
  async loadAndDetect(file: File, wordGapMultiplier = 1.0): Promise<ParsedDocument> {
    if (!isPlatformBrowser(this.platformId)) {
      return { pageLines: [], pageWidth: 600, pageHeight: 800, dividers: [], rows: [] };
    }
    // Read the file into a raw binary buffer that PDF.js can process
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

    const pageLines: TextCell[][][] = [];
    let pageWidth = 600;
    let pageHeight = 800;

    // Process every page in the PDF, one at a time
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);

      // On the first page, record the page dimensions so the canvas can be scaled correctly
      if (pageNum === 1) {
        const vp = page.getViewport({ scale: 1.0 });
        pageWidth = vp.width;
        pageHeight = vp.height;
      }

      // getTextContent returns every text fragment PDF.js finds, with its transform matrix.
      // The transform matrix encodes position, rotation, and font size.
      const content = await page.getTextContent();

      // Convert each raw PDF text item into our simpler TextCell shape
      const rawItems: TextCell[] = content.items
        .filter((item: any) => item.str && item.str.trim().length > 0) // Skip blank fragments
        .map((item: any) => {
          // transform[0] and transform[3] are the horizontal/vertical font scale factors
          const fontScaleX = Math.abs(item.transform[0]) || 10;
          const fontScaleY = Math.abs(item.transform[3]) || 10;
          const x1 = item.transform[4]; // Left edge of this text fragment
          // If PDF.js didn't report a width (happens with some fonts), estimate it from character count
          const width = item.width > 0 ? item.width : item.str.length * fontScaleX * 0.52;
          const text = item.str.trim();

          return {
            text,
            x1,
            x2: x1 + width,
            y: item.transform[5],  // Vertical position (PDF Y axis goes bottom-up)
            height: fontScaleY,
            // A cell is "numeric" if it only contains digits, commas, dots, currency symbols, etc.
            isNumeric: /^[\d,.\-$₹€£()+]+$/.test(text.replace(/\s/g, '')),
          };
        });

      // If this page has no text at all (e.g. a blank page or an image page), skip it
      if (rawItems.length === 0) {
        pageLines.push([]);
        continue;
      }

      // Sort all words top-to-bottom (highest Y first in PDF coords), then left-to-right
      rawItems.sort((a, b) => b.y - a.y || a.x1 - b.x1);

      // ── Group words into lines ──────────────────────────────────────────────
      // Words on the same visual line have very similar Y values.
      // We step through the sorted list and start a new line whenever the Y
      // value jumps by more than a small tolerance.
      const lines: TextCell[][] = [];
      let currentLine: TextCell[] = [];
      let currentY = rawItems[0].y;

      for (const item of rawItems) {
        // Allow a tolerance of 42% of the font height — handles slight baseline variations
        const yTol = Math.max(3.5, item.height * 0.42);

        if (Math.abs(item.y - currentY) <= yTol) {
          // This word is on the same line — add it to the current group
          currentLine.push(item);
        } else {
          // This word is on a new line — save the previous line and start fresh
          lines.push(this.mergeSameCellWords(currentLine, wordGapMultiplier));
          currentLine = [item];
          currentY = item.y;
        }
      }
      // Don't forget the last line (the loop ends without saving it)
      if (currentLine.length > 0) {
        lines.push(this.mergeSameCellWords(currentLine, wordGapMultiplier));
      }

      pageLines.push(lines);
    }

    // Auto-detect column positions by looking at where text edges align across rows
    const dividers = this.autoDetectDividers(pageLines.flat());

    // Build the initial table using the auto-detected dividers
    const rows = this.buildTableFromDividers(pageLines, dividers, pageWidth, pageHeight);

    return { pageLines, pageWidth, pageHeight, dividers, rows };
  }

  // ─── Step 2: Build the table ─────────────────────────────────────────────────

  /**
   * Takes a set of column-divider X positions and sorts every word into the
   * correct column to produce a 2D table of rows and cells.
   *
   * This is called instantly every time the user drags, adds, or removes a
   * divider line — so the table preview stays in sync without re-reading the PDF.
   *
   * @param pageLines  All the extracted text, organized by page then line.
   * @param dividers   X coordinates of the vertical column boundaries (in PDF units).
   * @returns          A 2D array: rows[rowIndex][columnIndex] = cell text.
   */
  buildTableFromDividers(pageLines: TextCell[][][], dividers: number[], pageWidth = 600, pageHeight = 800, margin?: PageMargin): string[][] {
    // Always work with dividers sorted left-to-right
    const sortedDividers = [...dividers].sort((a, b) => a - b);

    // Number of columns = number of divider lines + 1
    // (e.g. 2 dividers create 3 columns: left | middle | right)
    const numCols = sortedDividers.length + 1;

    const combinedRows: string[][] = [];
    let headerSignature = '';       // Fingerprint of the header row on page 1
    let metadataRows: string[][] = []; // Lines above the table (e.g. document title, date)

    pageLines.forEach((lines, pIdx) => {
      const pageNum = pIdx + 1;

      // Find where the actual data table starts on this page
      const headerIdx = this.findHeaderIndex(lines);
      const preTable = headerIdx > 0 ? lines.slice(0, headerIdx) : [];
      const bodyLines = headerIdx >= 0 ? lines.slice(headerIdx) : lines;

      // On page 1, preserve any lines above the table as metadata (shown at the top of the sheet)
      if (pageNum === 1 && preTable.length > 0) {
        metadataRows = preTable.map((l) => [l.map((c) => c.text).join('   ')]);
      }

      // Apply margin filtering when a bounding box is set
      const filteredBodyLines = margin
        ? bodyLines.map(line => this.filterByMargin(line, margin, pageWidth, pageHeight))
            .filter(line => line.length > 0)
        : bodyLines;

      // ── Map each line to a row of cells ──────────────────────────────────────
      let mappedRows: string[][] = filteredBodyLines
        // Skip lines that look like "Page 3 of 12" — these are page-number footers
        .filter((l) => !/page\s+\d+\s+of\s+\d+/i.test(l.map((c) => c.text).join(' ')))
        .map((line) => {
          const row = new Array(numCols).fill('');

          for (const cell of line) {
            // ── Anchor point logic ──────────────────────────────────────────
            // For numeric values (amounts, quantities), we use the RIGHT edge minus
            // a tiny margin. This is because numbers in tables are right-aligned —
            // the right edge is the stable alignment point, not the left.
            //
            // For text (descriptions, names), we use the LEFT edge plus a small
            // nudge, because text is left-aligned and that's the stable anchor.
            const anchorX = cell.isNumeric ? cell.x2 - 2 : cell.x1 + 3;

            // Find which column this anchor falls into by comparing against each divider
            let colIdx = sortedDividers.findIndex((divX) => anchorX < divX);
            // If the anchor is to the right of ALL dividers, it belongs in the last column
            if (colIdx === -1) colIdx = sortedDividers.length;

            // Append to the cell, with a space if something is already there
            row[colIdx] = row[colIdx] ? `${row[colIdx]} ${cell.text}` : cell.text;
          }
          return row;
        });

      // ── Merge rows that are wrapped descriptions ──────────────────────────
      // Some PDFs wrap long description text onto a second line that has no
      // values in numeric columns. We merge those continuation lines upward.
      mappedRows = this.mergeWrappedDescriptions(mappedRows);
      if (mappedRows.length === 0) return;

      // ── Skip duplicate header rows on subsequent pages ────────────────────
      // Multi-page PDFs often repeat the column headings at the top of each page.
      // We fingerprint the first page's header row and skip any identical row
      // found at the top of later pages.
      if (pageNum === 1) {
        headerSignature = this.rowSignature(mappedRows[0]);
      } else if (this.rowSignature(mappedRows[0]) === headerSignature) {
        mappedRows = mappedRows.slice(1); // Remove the duplicate header
      }

      // ── Handle cross-page continuation lines ─────────────────────────────
      // A line at the top of page 2 might be the continuation of the last line
      // of page 1. Detect and merge it.
      if (mappedRows.length > 0 && combinedRows.length > 1 && this.isContinuationLine(mappedRows[0])) {
        const prevRow = combinedRows[combinedRows.length - 1];
        mappedRows[0].forEach((val, idx) => {
          if (val.trim()) {
            prevRow[idx] = prevRow[idx] ? `${prevRow[idx]} ${val}` : val;
          }
        });
        mappedRows = mappedRows.slice(1); // The continuation line is now merged — remove it
      }

      combinedRows.push(...mappedRows);
    });

    // If there were metadata lines (title, date, etc.), add them above the table
    // with an empty row separator for readability
    return metadataRows.length > 0 ? [...metadataRows, [], ...combinedRows] : combinedRows;
  }

  // ─── Step 3: Render the PDF preview ─────────────────────────────────────────

  /**
   * Draws page 1 of the PDF onto the HTML canvas element so the user can
   * see the actual document layout and visually align the divider lines.
   *
   * Returns the scale factor (PDF units → screen pixels) so the app can
   * correctly convert between canvas click positions and PDF coordinates.
   *
   * @param file        The PDF file to render.
   * @param canvas      The HTML canvas element to draw onto.
   * @param targetWidth The desired pixel width of the rendered image.
   * @param pageNumber  The 1-based page number to render (defaults to 1).
   * @returns           The scale factor (screen pixels per PDF unit).
   */
  async renderPagePreview(file: File, canvas: HTMLCanvasElement, targetWidth = 640, pageNumber = 1): Promise<number> {
    if (!isPlatformBrowser(this.platformId)) return 1;
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const page = await pdf.getPage(pageNumber);

    // Calculate the scale so the page exactly fills the target width
    const unscaledViewport = page.getViewport({ scale: 1.0 });
    const scale = targetWidth / unscaledViewport.width;
    const viewport = page.getViewport({ scale });

    // Set the canvas pixel dimensions to match the scaled page
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    const ctx = canvas.getContext('2d')!;
    await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;

    return scale;  // The caller needs this to map click positions back to PDF units
  }

  // ─── Step 4: Export to Excel ─────────────────────────────────────────────────

  /**
   * Writes the table data to a real .xlsx file and triggers a browser download.
   *
   * Before writing, it trims out columns that are entirely empty (these can appear
   * when dividers are placed in gaps where no text exists). It also auto-fits each
   * column's width to the longest value in that column.
   *
   * @param rows        The 2D table: rows[rowIndex][columnIndex] = cell text.
   * @param pdfFileName The original PDF filename — used to name the Excel file.
   */
  exportExcel(rows: string[][], pdfFileName: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const workbook = XLSX.utils.book_new();
    const worksheet = this.buildWorksheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Statement');
    // Replace the .pdf extension with .xlsx for the download filename
    const excelName = pdfFileName.replace(/\.pdf$/i, '') + '.xlsx';
    XLSX.writeFile(workbook, excelName);
  }

  /**
   * Writes multiple pages of table data to a .xlsx file and triggers a browser download.
   *
   * In 'multi' mode, each entry in `sheets` becomes a separate worksheet named after
   * the entry's `name` field. Sheet names are truncated to 31 characters (Excel's limit).
   *
   * In 'single' mode, all rows from all entries are concatenated into one worksheet
   * named 'All Pages', with an empty separator row between each page's data.
   *
   * @param sheets       Array of { name, rows } — one entry per selected page.
   * @param pdfFileName  Original PDF filename — used to derive the .xlsx download name.
   * @param mode         'multi' for one sheet per page, 'single' for all pages merged.
   */
  exportExcelMultiSheet(
    sheets: { name: string; rows: string[][] }[],
    pdfFileName: string,
    mode: 'single' | 'multi'
  ): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const workbook = XLSX.utils.book_new();

    if (mode === 'multi') {
      for (const sheet of sheets) {
        const worksheet = this.buildWorksheet(sheet.rows);
        // Excel sheet names must be ≤ 31 characters
        const safeName = sheet.name.slice(0, 31);
        XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
      }
    } else {
      // 'single' mode: concatenate all rows with one empty separator row between pages
      const combined: string[][] = [];
      sheets.forEach((sheet, idx) => {
        if (idx > 0) combined.push([]); // empty separator row between pages
        combined.push(...sheet.rows);
      });
      const worksheet = this.buildWorksheet(combined);
      XLSX.utils.book_append_sheet(workbook, worksheet, 'All Pages');
    }

    const excelName = pdfFileName.replace(/\.pdf$/i, '') + '.xlsx';
    XLSX.writeFile(workbook, excelName);
  }

  /**
   * Builds an XLSX worksheet from a 2D array of rows.
   * Strips entirely empty columns and auto-fits column widths.
   *
   * @param rows  2D array: rows[rowIndex][colIndex] = cell text.
   * @returns     A configured XLSX WorkSheet.
   */
  private buildWorksheet(rows: string[][]): XLSX.WorkSheet {
    // ── Find non-empty columns ────────────────────────────────────────────────
    // Scan every row to find which column indices have at least one value.
    // Single-cell rows (like metadata lines) are skipped because they span all columns.
    const nonEmptyCols = new Set<number>();
    rows.forEach((r) => {
      if (r.length <= 1) return;
      r.forEach((cell, idx) => {
        if (cell.trim() !== '') nonEmptyCols.add(idx);
      });
    });

    const activeCols = Array.from(nonEmptyCols).sort((a, b) => a - b);

    // Strip the empty columns from every row
    const cleanedRows = rows.map((r) =>
      r.length <= 1 ? r : activeCols.map((idx) => r[idx] ?? '')
    );

    const worksheet = XLSX.utils.aoa_to_sheet(cleanedRows);

    // ── Auto-fit column widths ────────────────────────────────────────────────
    // For each column, find the longest cell value and set the column width to that
    // length plus a little padding. Cap at 55 characters to avoid very wide columns.
    worksheet['!cols'] = activeCols.map((_, colIdx) => {
      const maxLen = cleanedRows.reduce((max, r) => {
        if (r.length <= 1) return max;
        return Math.max(max, (r[colIdx] || '').length);
      }, 12); // Minimum width of 12 characters
      return { wch: Math.min(maxLen + 3, 55) };
    });

    return worksheet;
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Merges words on the same line that are very close together into a single cell.
   *
   * PDF files sometimes split what should be one piece of text into multiple
   * fragments — e.g. "Hello" might be stored as "He" + "llo" with a tiny gap.
   * This function glues them back together if the gap between them is small enough.
   *
   * The `multiplier` parameter (from the gap slider) lets the user control
   * how aggressively words are merged: 1.0 = default, 2.0 = merge wider gaps.
   *
   * @param line        One line of text fragments, unsorted.
   * @param multiplier  Gap tolerance multiplier (from the Word Merge Gap slider).
   * @returns           The same line with nearby fragments joined.
   */
  private mergeSameCellWords(line: TextCell[], multiplier: number): TextCell[] {
    // Sort left-to-right so we always process words in reading order
    line.sort((a, b) => a.x1 - b.x1);
    const merged: TextCell[] = [];

    for (const cell of line) {
      const prev = merged[merged.length - 1];
      // The maximum gap to still consider two words as belonging to the same cell.
      // We use font height as the baseline unit, scaled by the user's multiplier.
      const maxGap = Math.max(7, cell.height * 0.95 * multiplier);

      if (prev && cell.x1 - prev.x2 <= maxGap) {
        // This word is close enough to the previous one — glue them together
        prev.text += ` ${cell.text}`;
        prev.x2 = Math.max(prev.x2, cell.x2); // Extend the right edge
        // Re-evaluate whether the merged text is still numeric
        prev.isNumeric = /^[\d,.\-$₹€£()+]+$/.test(prev.text.replace(/\s/g, ''));
      } else {
        // Gap is too large — this starts a new, separate cell
        merged.push({ ...cell });
      }
    }
    return merged;
  }

  /**
   * Automatically guesses where the column boundaries should go, based on
   * where text edges consistently align across multiple rows.
   *
   * The core idea: in a well-structured table, all the numbers in a "Price" column
   * have their right edges at roughly the same X position (e.g. around X=320).
   * We collect those edge positions, group them into "clusters", and place a divider
   * halfway between each pair of adjacent clusters.
   *
   * A "cluster" is a group of text edges that land within 12 PDF units of each other.
   * "Hits" is how many times an edge landed in that cluster — more hits = more confidence.
   *
   * @param allLines  All text lines from all pages, flattened into one array.
   * @returns         Suggested X positions for column dividers.
   */
  private autoDetectDividers(allLines: TextCell[][]): number[] {
    // Focus on lines that have 3+ cells — these are likely table rows, not titles
    const tableRows = allLines.filter((l) => l.length >= 3);
    const source = tableRows.length > 0 ? tableRows : allLines;

    /**
     * A cluster groups text edges that are very close together on the X axis.
     * - anchor: the average X position of all edges in this cluster
     * - minX/maxX: the full horizontal span of cells in this cluster (for gap calculation)
     * - hits: how many edges have been grouped into this cluster
     * - isNumeric: whether these are right-edges (numbers) or left-edges (text)
     */
    interface EdgeCluster {
      anchor: number;
      minX: number;
      maxX: number;
      hits: number;
      isNumeric: boolean;
    }

    const clusters: EdgeCluster[] = [];

    for (const line of source) {
      for (const cell of line) {
        // Use the right edge for numbers (they're right-aligned) and left edge for text
        const edge = cell.isNumeric ? cell.x2 : cell.x1;

        // Look for an existing cluster close to this edge position
        const match = clusters.find(
          (c) => c.isNumeric === cell.isNumeric && Math.abs(c.anchor - edge) <= 12
        );

        if (match) {
          // Update the cluster's running average position (weighted by hit count)
          match.anchor = (match.anchor * match.hits + edge) / (match.hits + 1);
          match.minX = Math.min(match.minX, cell.x1);
          match.maxX = Math.max(match.maxX, cell.x2);
          match.hits++;
        } else {
          // Start a new cluster at this edge position
          clusters.push({
            anchor: edge,
            minX: cell.x1,
            maxX: cell.x2,
            hits: 1,
            isNumeric: cell.isNumeric,
          });
        }
      }
    }

    // Only keep clusters that appeared in at least 2 rows (to filter out noise).
    // For very short documents (< 5 lines) we're less strict.
    const minHits = source.length >= 5 ? 2 : 1;
    const valid = clusters
      .filter((c) => c.hits >= minHits)
      .sort((a, b) => a.anchor - b.anchor);

    // ── Place dividers between adjacent column clusters ───────────────────────
    // For each pair of neighboring clusters, place the divider at the midpoint
    // of the gap between the rightmost extent of the left cluster and the
    // leftmost extent of the right cluster.
    const dividers: number[] = [];
    for (let i = 0; i < valid.length - 1; i++) {
      const curr = valid[i];
      const next = valid[i + 1];
      const mid = (curr.maxX + next.minX) / 2;

      // Avoid placing two dividers less than 14 units apart — that would be a hair-thin column
      if (dividers.length === 0 || mid - dividers[dividers.length - 1] > 14) {
        dividers.push(Math.round(mid));
      }
    }

    return dividers;
  }

  /**
   * Finds the index of the first "header" line on a page — the line that starts
   * the actual data table.
   *
   * We consider a line to be a header if it has 3 or more cells AND is followed
   * by at least one more line with 2+ cells (i.e. it's not just an isolated heading).
   *
   * @param lines  All lines on a single PDF page.
   * @returns      The index of the header line, or -1 if no table was found.
   */
  private findHeaderIndex(lines: TextCell[][]): number {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length >= 3) {
        const followers = lines.slice(i + 1, i + 6).filter((l) => l.length >= 2);
        if (followers.length >= 1) return i;
      }
    }
    return -1; // No table header found on this page
  }

  /**
   * Merges "continuation" rows upward into the row above them.
   *
   * In some PDFs, a long description is split across two lines:
   *   Row 1: | 001 | Widget A with a very long | 10 | $5.00 |
   *   Row 2: |     | description that wraps    |    |       |
   *
   * Row 2 has no value in the first column and no amounts — it's just the
   * overflow of the description. We append it to Row 1's description cell.
   *
   * @param rows  The mapped table rows for one page.
   * @returns     The same rows with continuation lines merged in.
   */
  private mergeWrappedDescriptions(rows: string[][]): string[][] {
    if (rows.length <= 1) return rows;
    const merged: string[][] = [rows[0]];

    for (let i = 1; i < rows.length; i++) {
      const curr = rows[i];
      const prev = merged[merged.length - 1];

      if (merged.length > 1 && this.isContinuationLine(curr)) {
        // Append each non-empty cell of the continuation row to the matching cell above
        curr.forEach((val, colIdx) => {
          if (val.trim()) {
            prev[colIdx] = prev[colIdx] ? `${prev[colIdx]} ${val}` : val;
          }
        });
      } else {
        merged.push([...curr]);
      }
    }
    return merged;
  }

  /**
   * Decides whether a row is a "continuation" of the row above it.
   *
   * A row is a continuation if:
   *  - The first column is empty (no row number or new entry identifier)
   *  - There are no decimal amounts (no money values like "1,234.56")
   *  - Only 1–2 columns have any content at all
   *
   * @param row  A single row to check.
   * @returns    True if this row is a continuation, false if it's a new data row.
   */
  private isContinuationLine(row: string[]): boolean {
    const populated = row
      .map((val, idx) => (val.trim() !== '' ? idx : -1))
      .filter((idx) => idx !== -1);

    const hasFirstCol = row[0]?.trim() !== '';
    const hasDecimalAmount = row.slice(-2).some((c) => /\d+[.,]\d{2}/.test(c));

    return !hasFirstCol && !hasDecimalAmount && populated.length > 0 && populated.length <= 2;
  }

  /**
   * Creates a compact "fingerprint" of a row for duplicate-header detection.
   *
   * We normalise each cell to lowercase with collapsed whitespace, join them
   * with a pipe, and use that string to compare the headers on different pages.
   *
   * @param row  A single table row.
   * @returns    A lowercase pipe-separated string representing the row's content.
   */
  private rowSignature(row: string[]): string {
    return row
      .map((c) => c.trim().toLowerCase().replace(/\s+/g, ' '))
      .filter((c) => c !== '')
      .join('|');
  }

  /**
   * Filters the TextCell items in a single line to only those that fall
   * within the user-defined margin boundaries.
   *
   * PDF coordinate system has Y=0 at the bottom of the page and Y=pageHeight at the top.
   * - margin.top: pixels to exclude from the top → exclude cells where y > pageHeight - margin.top
   * - margin.bottom: pixels to exclude from the bottom → exclude cells where y < margin.bottom
   * - margin.left: pixels to exclude from the left → exclude cells where x1 < margin.left
   * - margin.right: pixels to exclude from the right → exclude cells where x2 > pageWidth - margin.right
   *
   * @param line        One line of TextCell items (already sorted left-to-right).
   * @param margin      The margin boundaries to apply.
   * @param pageWidth   Width of the page in PDF units.
   * @param pageHeight  Height of the page in PDF units.
   * @returns           Filtered array of TextCell items within the margin.
   */
  private filterByMargin(
    line: TextCell[],
    margin: PageMargin,
    pageWidth: number,
    pageHeight: number
  ): TextCell[] {
    const minY = margin.bottom;
    const maxY = pageHeight - margin.top;
    const minX = margin.left;
    const maxX = pageWidth - margin.right;

    return line.filter(cell =>
      cell.y >= minY &&
      cell.y <= maxY &&
      cell.x1 >= minX &&
      cell.x2 <= maxX
    );
  }
}
