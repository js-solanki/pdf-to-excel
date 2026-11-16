import { Component, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { ParsedDocument, PdfToExcelService } from './services/pdf-to-excel.service';

@Component({
  selector: 'app-root',
  imports: [],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {

  // ─── Dependencies ────────────────────────────────────────────────────────────
  // Angular injects the converter service automatically — no need to call `new`.
  private converter = inject(PdfToExcelService);

  // ─── Reference to the PDF canvas element in the template ─────────────────────
  // This lets us draw the PDF page preview and calculate divider positions.
  @ViewChild('pdfCanvas') pdfCanvas?: ElementRef<HTMLCanvasElement>;

  // ─── State signals ────────────────────────────────────────────────────────────
  // Angular "signals" are reactive variables: whenever one changes, the template
  // updates automatically — no manual refresh needed.

  /** The File object the user selected or dropped. Kept so we can re-parse on slider change. */
  private currentFile: File | null = null;

  /** Display name shown in the upload box after a file is chosen. */
  fileName = signal('');

  /** True while the PDF is being read and the table is being built. Shows the spinner. */
  isLoading = signal(false);

  /** Holds an error message if the PDF could not be parsed. Shown in red on screen. */
  errorMessage = signal('');

  /** The full parsed document (all page lines, dimensions, auto-detected dividers). */
  doc = signal<ParsedDocument | null>(null);

  /** X-coordinates (in PDF units) of each vertical column-divider line. */
  dividers = signal<number[]>([]);

  /** The final table data: an array of rows, each row an array of cell strings. */
  rows = signal<string[][]>([]);

  /** Scale factor used when drawing the PDF preview (PDF units → screen pixels). */
  renderScale = signal(1);

  /** Controls how aggressively nearby words are merged into one cell (slider value). */
  gapMultiplier = signal(1.0);

  /**
   * True when the user is hovering a dragged file over the upload zone.
   * Used to apply a blue highlight to the drop area.
   */
  isDragOver = signal(false);

  /**
   * When true, clicking the PDF canvas will add a new divider line.
   * When false, clicks on the canvas are ignored (safe mode for just viewing/dragging).
   */
  isAddingDivider = signal(false);

  /** Index of the divider line currently being dragged, or null if none. */
  draggingIdx: number | null = null;

  /** Current year — used in the footer. */
  readonly currentYear = new Date().getFullYear();

  // ─── File Loading ─────────────────────────────────────────────────────────────

  /**
   * Core file-loading routine.
   *
   * Called whenever a file arrives — either from the file picker or a drag-and-drop.
   * It parses the PDF, extracts text positions, auto-detects columns, and renders
   * the page preview on the canvas.
   *
   * @param file  The PDF File object to process.
   */
  private async loadFile(file: File): Promise<void> {
    this.currentFile = file;
    this.fileName.set(file.name);
    this.errorMessage.set('');
    this.isLoading.set(true);

    try {
      // Ask the service to open the PDF and return a parsed document with
      // text positions, auto-detected dividers, and a ready-to-preview table.
      const parsed = await this.converter.loadAndDetect(file, this.gapMultiplier());
      this.doc.set(parsed);
      this.dividers.set(parsed.dividers);
      this.rows.set(parsed.rows);

      // Render the first page onto the canvas after Angular has updated the DOM.
      // `setTimeout` with no delay defers to the next browser paint cycle.
      setTimeout(async () => {
        if (this.pdfCanvas?.nativeElement && this.currentFile) {
          const scale = await this.converter.renderPagePreview(
            this.currentFile,
            this.pdfCanvas.nativeElement,
            880   // Target canvas width in pixels
          );
          // Store the scale so divider positions can be converted between
          // PDF units and screen pixels.
          this.renderScale.set(scale);
        }
      });
    } catch (err) {
      // If anything goes wrong (encrypted PDF, image-only scan, etc.), show a
      // friendly message instead of a blank screen.
      console.error('PDF Parse Error:', err);
      this.errorMessage.set('Could not parse this PDF. Make sure it contains selectable text.');
    } finally {
      // Always turn the spinner off, even if parsing failed.
      this.isLoading.set(false);
    }
  }

  /**
   * Triggered when the user selects a file using the hidden `<input type="file">`.
   * Extracts the File object from the browser event and hands it to `loadFile`.
   *
   * @param event  The DOM change event from the file input element.
   */
  async onFileChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    await this.loadFile(file);
  }

  // ─── Drag-and-Drop Upload ─────────────────────────────────────────────────────

  /**
   * Fired when the user drags a file over the upload zone.
   * Prevents the browser's default behaviour (opening the file) and shows the
   * blue highlight on the drop area.
   *
   * @param event  The browser DragEvent.
   */
  onDragOver(event: DragEvent): void {
    event.preventDefault();   // Required — without this, `drop` never fires.
    event.stopPropagation();
    this.isDragOver.set(true);
  }

  /**
   * Fired when the user drags a file out of the upload zone without dropping.
   * Removes the blue highlight.
   */
  onDragLeave(): void {
    this.isDragOver.set(false);
  }

  /**
   * Fired when the user releases (drops) a file onto the upload zone.
   * Picks up the first dropped file and passes it to `loadFile`.
   *
   * @param event  The browser DragEvent containing the dropped file(s).
   */
  async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);

    const file = event.dataTransfer?.files?.[0];
    // Only accept PDF files — ignore anything else dropped accidentally.
    if (!file || file.type !== 'application/pdf') {
      this.errorMessage.set('Please drop a PDF file.');
      return;
    }
    await this.loadFile(file);
  }

  // ─── Gap Slider ───────────────────────────────────────────────────────────────

  /**
   * Re-runs column detection when the user moves the Word Merge Gap slider.
   *
   * A higher gap multiplier merges words that are further apart into the same cell.
   * Useful when the PDF has extra spacing between words in a column heading, for example.
   *
   * @param event  The DOM input event from the range slider.
   */
  async onGapChange(event: Event): Promise<void> {
    const val = parseFloat((event.target as HTMLInputElement).value);
    this.gapMultiplier.set(val);
    if (!this.currentFile) return;

    // Re-parse the already-loaded file with the new gap setting.
    const parsed = await this.converter.loadAndDetect(this.currentFile, val);
    this.doc.set(parsed);
    this.dividers.set(parsed.dividers);
    this.rows.set(parsed.rows);
  }

  // ─── Divider Interaction ──────────────────────────────────────────────────────

  /**
   * Toggles "Add Divider" mode on and off.
   *
   * When active, clicking the PDF canvas places a new divider line at that position.
   * When inactive, canvas clicks do nothing (allowing safe viewing and dragging).
   */
  toggleAddingDivider(): void {
    this.isAddingDivider.set(!this.isAddingDivider());
  }

  /**
   * Begins dragging a divider line.
   *
   * Called on `mousedown` on a divider line. Records which line index is being
   * dragged so `onMouseMove` knows which one to reposition.
   *
   * @param event  The mouse event (stopped from bubbling so canvas doesn't react).
   * @param idx    Index of the divider line in the `dividers` array.
   */
  startDrag(event: MouseEvent, idx: number): void {
    event.stopPropagation();   // Prevents the canvas click handler from firing.
    this.draggingIdx = idx;
  }

  /**
   * Moves the currently-dragged divider line to follow the mouse cursor.
   *
   * Called continuously on `mousemove` over the PDF stage area.
   * Converts the screen pixel position back to PDF-unit coordinates using the
   * stored render scale, then rebuilds the table preview.
   *
   * @param event  The mouse event with the current cursor position.
   */
  onMouseMove(event: MouseEvent): void {
    if (this.draggingIdx === null || !this.pdfCanvas?.nativeElement) return;

    // Get the canvas bounding box so we can calculate the click offset from its left edge.
    const rect = this.pdfCanvas.nativeElement.getBoundingClientRect();

    // Convert screen pixels → PDF units by dividing by the render scale.
    // Math.max(5) keeps the line from going off the left edge.
    const pdfX = Math.max(5, (event.clientX - rect.left) / this.renderScale());

    const updated = [...this.dividers()];
    updated[this.draggingIdx] = Math.round(pdfX);
    this.dividers.set(updated);
    this.recalculateTable(updated);
  }

  /**
   * Adds a new divider line at the position clicked on the PDF canvas.
   *
   * Only fires when "Add Divider" mode is active (isAddingDivider = true).
   * After adding, the mode is turned off automatically so the user doesn't
   * accidentally keep adding lines.
   *
   * @param event  The mouse click event on the canvas.
   */
  addDivider(event: MouseEvent): void {
    // Guard: do nothing if Add mode isn't active.
    if (!this.isAddingDivider()) return;
    if (!this.pdfCanvas?.nativeElement) return;

    const rect = this.pdfCanvas.nativeElement.getBoundingClientRect();
    const pdfX = Math.round((event.clientX - rect.left) / this.renderScale());

    // Insert the new position and keep the array sorted left-to-right.
    const updated = [...this.dividers(), pdfX].sort((a, b) => a - b);
    this.dividers.set(updated);
    this.recalculateTable(updated);

    // Auto-exit add mode after placing one line.
    this.isAddingDivider.set(false);
  }

  /**
   * Removes a divider line by its index.
   *
   * Called when the user clicks the 🗑 trash button on a divider line.
   * Stops the event from bubbling so the canvas doesn't treat it as a click.
   *
   * @param event  The mouse event (stopped to prevent canvas handler from firing).
   * @param idx    Index of the divider line to remove.
   */
  removeDivider(event: MouseEvent, idx: number): void {
    event.stopPropagation();
    const updated = this.dividers().filter((_, i) => i !== idx);
    this.dividers.set(updated);
    this.recalculateTable(updated);
  }

  // ─── Table Helpers ────────────────────────────────────────────────────────────

  /**
   * Rebuilds the table preview after any divider change (add, remove, or drag).
   *
   * Calls the service's `buildTableFromDividers` with the current page lines and
   * the latest divider positions, then updates the `rows` signal so the template
   * re-renders instantly.
   *
   * @param divs  The updated array of divider X-coordinates.
   */
  private recalculateTable(divs: number[]): void {
    const currentDoc = this.doc();
    if (!currentDoc) return;
    this.rows.set(this.converter.buildTableFromDividers(currentDoc.pageLines, divs));
  }

  // ─── Export ───────────────────────────────────────────────────────────────────

  /**
   * Passes the current table rows to the service to build and download the Excel file.
   *
   * The service strips empty columns, sets column widths, and triggers a `.xlsx`
   * download in the browser named after the original PDF.
   */
  download(): void {
    this.converter.exportExcel(this.rows(), this.fileName() || 'output.pdf');
  }
}
