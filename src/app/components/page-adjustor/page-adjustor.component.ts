import {
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { PageMargin, PdfToExcelService } from '../../services/pdf-to-excel.service';

@Component({
  selector: 'app-page-adjustor',
  standalone: true,
  imports: [],
  templateUrl: './page-adjustor.component.html',
  styleUrl: './page-adjustor.component.css',
})
export class PageAdjustorComponent implements OnChanges {
  private converter = inject(PdfToExcelService);

  // ─── Inputs ────────────────────────────────────────────────────────────────
  @Input() file: File | null = null;
  @Input() pageNumber = 1;
  @Input() pageWidth = 600;
  @Input() pageHeight = 800;
  @Input() dividers: number[] = [];
  @Input() margin: PageMargin = { top: 0, bottom: 0, left: 0, right: 0 };
  @Input() isAddingDivider = false;

  // ─── Outputs ───────────────────────────────────────────────────────────────
  @Output() dividersChange = new EventEmitter<number[]>();
  @Output() marginChange = new EventEmitter<PageMargin>();
  @Output() scaleReady = new EventEmitter<number>();

  // ─── Canvas reference ──────────────────────────────────────────────────────
  @ViewChild('adjCanvas') adjCanvas?: ElementRef<HTMLCanvasElement>;

  // ─── Internal state ────────────────────────────────────────────────────────
  renderScale = 1;
  draggingDividerIdx: number | null = null;
  draggingMarginEdge: 'top' | 'bottom' | 'left' | 'right' | null = null;
  isRendering = false;

  // ─── Lifecycle ─────────────────────────────────────────────────────────────
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['file'] || changes['pageNumber']) {
      // Defer to give Angular time to update the DOM (ViewChild needs to be ready)
      setTimeout(() => this.renderPage());
    }
  }

  private async renderPage(): Promise<void> {
    if (!this.file || !this.adjCanvas?.nativeElement || this.isRendering) return;
    this.isRendering = true;
    try {
      const scale = await this.converter.renderPagePreview(
        this.file,
        this.adjCanvas.nativeElement,
        640,
        this.pageNumber
      );
      this.renderScale = scale;
      this.scaleReady.emit(scale);
    } finally {
      this.isRendering = false;
    }
  }

  // ─── Divider drag ──────────────────────────────────────────────────────────
  startDragDivider(event: MouseEvent, idx: number): void {
    event.stopPropagation();
    this.draggingDividerIdx = idx;
  }

  addDividerAtClick(event: MouseEvent): void {
    if (!this.isAddingDivider || !this.adjCanvas?.nativeElement) return;
    const rect = this.adjCanvas.nativeElement.getBoundingClientRect();
    const pdfX = Math.round((event.clientX - rect.left) / this.renderScale);
    const updated = [...this.dividers, pdfX].sort((a, b) => a - b);
    this.dividersChange.emit(updated);
  }

  removeDivider(event: MouseEvent, idx: number): void {
    event.stopPropagation();
    const updated = this.dividers.filter((_, i) => i !== idx);
    this.dividersChange.emit(updated);
  }

  // ─── Margin drag ───────────────────────────────────────────────────────────
  startDragMargin(event: MouseEvent, edge: 'top' | 'bottom' | 'left' | 'right'): void {
    event.stopPropagation();
    this.draggingMarginEdge = edge;
  }

  // ─── Mouse move — handles both divider and margin dragging ─────────────────
  onMouseMove(event: MouseEvent): void {
    if (!this.adjCanvas?.nativeElement) return;
    const rect = this.adjCanvas.nativeElement.getBoundingClientRect();

    if (this.draggingDividerIdx !== null) {
      const pdfX = Math.max(5, (event.clientX - rect.left) / this.renderScale);
      const updated = [...this.dividers];
      updated[this.draggingDividerIdx] = Math.round(pdfX);
      this.dividersChange.emit(updated);
    }

    if (this.draggingMarginEdge) {
      const updated = { ...this.margin };
      const relX = (event.clientX - rect.left) / this.renderScale;
      const relY = (event.clientY - rect.top) / this.renderScale;
      // PDF Y is bottom-up; canvas Y is top-down
      const pdfY = this.pageHeight - relY;

      switch (this.draggingMarginEdge) {
        case 'top':
          updated.top = Math.max(0, Math.round(this.pageHeight - pdfY));
          break;
        case 'bottom':
          updated.bottom = Math.max(0, Math.round(pdfY));
          break;
        case 'left':
          updated.left = Math.max(0, Math.round(relX));
          break;
        case 'right':
          updated.right = Math.max(0, Math.round(this.pageWidth - relX));
          break;
      }
      this.marginChange.emit(updated);
    }
  }

  onMouseUp(): void {
    this.draggingDividerIdx = null;
    this.draggingMarginEdge = null;
  }

  onMouseLeave(): void {
    this.draggingDividerIdx = null;
    this.draggingMarginEdge = null;
  }

  // ─── Computed positions for margin lines (in canvas pixels) ───────────────
  get marginTopPx(): number {
    return (this.margin.top / this.pageHeight) * (this.adjCanvas?.nativeElement?.height ?? 0);
  }

  get marginBottomPx(): number {
    const h = this.adjCanvas?.nativeElement?.height ?? 0;
    return h - (this.margin.bottom / this.pageHeight) * h;
  }

  get marginLeftPx(): number {
    return this.margin.left * this.renderScale;
  }

  get marginRightPx(): number {
    return (this.pageWidth - this.margin.right) * this.renderScale;
  }
}
