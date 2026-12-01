/**
 * page-selector.component.ts
 *
 * Step 1 of the export workflow. Modal dialog for selecting which PDF pages
 * to include in the conversion. Supports range input ('1-3, 5') and chip buttons.
 * Presentational component: holds no PDF data, emits sorted page numbers.
 * Keyboard: pressing Escape cancels and emits the cancelled output.
 */
import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-page-selector',
  standalone: true,
  imports: [FormsModule], // Required for [(ngModel)] on the range text input
  templateUrl: './page-selector.component.html',
  styleUrl: './page-selector.component.css',
})
export class PageSelectorComponent {

  // ─── Inputs ──────────────────────────────────────────────────────────────

  /**
   * Total number of pages in the uploaded PDF.
   * Drives the chip grid (1 chip per page) and clamps any range input values
   * so the user cannot select a page that does not exist.
   * Set by AppComponent after scanPageCount() resolves.
   */
  @Input() totalPages = 0;

  /**
   * Original filename of the uploaded PDF, e.g. 'invoice_2024.pdf'.
   * Shown as a chip in the dialog header so the user knows which file
   * they are configuring.
   */
  @Input() fileName = '';

  // ─── Outputs ─────────────────────────────────────────────────────────────

  /**
   * Emitted when the user clicks 'Confirm Selection'.
   * Payload: a sorted ascending array of 1-based page numbers, e.g. [1, 3, 5].
   *
   * Consumed by AppComponent.onPagesConfirmed() which:
   *  1. Stores the selection in the selectedPages signal.
   *  2. Calls loadAndDetect() to fully parse all PDF page text.
   *  3. Builds one PageConfig entry per selected page.
   *  4. Advances the workflow signal from 'select-pages' to 'adjust'.
   */
  @Output() pagesConfirmed = new EventEmitter<number[]>();

  /**
   * Emitted when the user clicks x, clicks the backdrop, or presses Escape.
   * The parent (AppComponent) returns to the 'upload' workflow step.
   * No data is emitted — cancelling simply dismisses the dialog.
   */
  @Output() cancelled = new EventEmitter<void>();

  // ─── Internal state ───────────────────────────────────────────────────────

  /**
   * The set of currently selected page numbers (1-based).
   * A Set is used rather than an array because:
   *   - O(1) membership test via has() for the [class.selected] chip binding
   *   - Automatic deduplication when a range overlaps existing selections
   *
   * Angular does not track Set mutations, so after every change the set is
   * reassigned to a new Set to trigger template re-rendering:
   *   this.selectedPages = new Set(this.selectedPages)
   */
  selectedPages = new Set<number>();

  /**
   * Raw string from the range input field, two-way bound via ngModel.
   * Parsed by parseRange() and cleared to '' after each successful parse.
   * Example values: '1-3', '2, 4, 6', '1-5, 7, 9'
   */
  rangeInput = '';

  // ─── Computed properties ──────────────────────────────────────────────────

  /**
   * Returns [1, 2, 3, ..., totalPages].
   * Used by the template @for loop to render one chip button per page.
   * Pure getter — recomputed on each change-detection cycle, no side effects.
   */
  get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  /**
   * Returns selectedPages as a sorted ascending array.
   * Used to render the Selected summary chips and as the pagesConfirmed payload.
   */
  get selectedArray(): number[] {
    return Array.from(this.selectedPages).sort((a, b) => a - b);
  }

  // ─── Keyboard handler ─────────────────────────────────────────────────────

  /**
   * Closes the dialog when the user presses Escape anywhere on the page.
   * Uses Angular's document:keydown.escape shorthand which attaches a
   * document-level listener filtered to Escape, automatically removed
   * when the component is destroyed.
   */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cancelled.emit();
  }

  // ─── Range parsing ────────────────────────────────────────────────────────

  /**
   * Parses the range input string and adds resulting page numbers to selectedPages.
   * Called when the user clicks 'Apply' or presses Enter in the range input.
   *
   * Algorithm:
   *  1. Split rangeInput on commas to get individual tokens.
   *  2. For each token:
   *     - If it matches 'N-M', expand to all integers from N through M inclusive.
   *     - Otherwise parse as a single integer.
   *  3. Clamp all values to [1, totalPages] — out-of-range entries are ignored.
   *  4. Add each valid number to selectedPages.
   *  5. Reassign selectedPages to a new Set to trigger Angular change detection.
   *  6. Clear rangeInput so the field is ready for the next entry.
   *
   * Example: '1-3, 5, 7' on a 10-page PDF adds pages 1, 2, 3, 5, 7.
   */
  parseRange(): void {
    if (!this.rangeInput.trim()) return;
    const parts = this.rangeInput.split(',');
    for (const part of parts) {
      const trimmed = part.trim();
      const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const start = Math.max(1, parseInt(rangeMatch[1], 10));
        const end = Math.min(this.totalPages, parseInt(rangeMatch[2], 10));
        for (let n = start; n <= end; n++) {
          this.selectedPages.add(n);
        }
      } else {
        const n = parseInt(trimmed, 10);
        if (!isNaN(n) && n >= 1 && n <= this.totalPages) {
          this.selectedPages.add(n);
        }
      }
    }
    this.selectedPages = new Set(this.selectedPages);
    this.rangeInput = '';
  }

  // ─── Chip toggle ──────────────────────────────────────────────────────────

  /**
   * Toggles a single page number in or out of the selection.
   * Called by chip buttons in the page grid and the x remove button on summary pills.
   *
   * @param n  The 1-based page number to toggle.
   */
  togglePage(n: number): void {
    if (this.selectedPages.has(n)) {
      this.selectedPages.delete(n);
    } else {
      this.selectedPages.add(n);
    }
    this.selectedPages = new Set(this.selectedPages);
  }

  // ─── Bulk selection helpers ───────────────────────────────────────────────

  /**
   * Selects every page from 1 to totalPages, replacing any existing selection.
   * Calling selectAll() twice has no extra effect.
   */
  selectAll(): void {
    this.selectedPages = new Set(this.pageNumbers);
  }

  /**
   * Deselects all pages, leaving the selection empty.
   * The Confirm button is disabled when empty, so the user must select
   * at least one page before proceeding to the next step.
   */
  clearAll(): void {
    this.selectedPages = new Set();
  }

  // ─── Confirm ─────────────────────────────────────────────────────────────

  /**
   * Emits the final sorted selection and closes the dialog.
   * Guards against an empty selection (the template button is also disabled,
   * but this is a correctness guard in case the binding is bypassed).
   *
   * The emitted array is consumed by AppComponent.onPagesConfirmed(), which
   * triggers the full PDF parse and builds per-page PageConfig objects.
   */
  confirmSelection(): void {
    if (this.selectedPages.size === 0) return;
    this.pagesConfirmed.emit(this.selectedArray);
  }
}
