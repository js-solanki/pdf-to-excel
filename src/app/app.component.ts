import { Component, ElementRef, HostListener, inject, OnInit, signal, ViewChild, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { PageConfig, PageMargin, ParsedDocument, PdfToExcelService } from './services/pdf-to-excel.service';
import { PageSelectorComponent } from './components/page-selector/page-selector.component';
import { PageAdjustorComponent } from './components/page-adjustor/page-adjustor.component';
import { ExportDialogComponent } from './components/export-dialog/export-dialog.component';

@Component({
  selector: 'app-root',
  imports: [FormsModule, PageSelectorComponent, PageAdjustorComponent, ExportDialogComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit {

  // ─── Dependencies ─────────────────────────────────────────────────────────
  private converter = inject(PdfToExcelService);
  private meta = inject(Meta);
  private titleService = inject(Title);

  // ─── Canvas reference (kept for backward compat — no longer used directly) ─
  @ViewChild('pdfCanvas') pdfCanvas?: ElementRef<HTMLCanvasElement>;

  // ─── Workflow state ───────────────────────────────────────────────────────
  workflow = signal<'upload' | 'select-pages' | 'adjust' | 'export'>('upload');

  // ─── File state ───────────────────────────────────────────────────────────
  currentFile = signal<File | null>(null);
  fileName = signal('');
  isLoading = signal(false);
  errorMessage = signal('');
  isDragOver = signal(false);

  // ─── Page selection state ─────────────────────────────────────────────────
  totalPages = signal(0);
  selectedPages = signal<number[]>([]);

  // ─── Parsed document (all pages) ──────────────────────────────────────────
  doc = signal<ParsedDocument | null>(null);

  // ─── Per-page adjustment state ────────────────────────────────────────────
  pageConfigs = signal<PageConfig[]>([]);
  activePageIdx = signal(0);
  currentScale = signal(1);
  gapMultiplier = signal(1.0);
  isAddingDivider = signal(false);

  /** Current year — used in the footer. */
  readonly currentYear = new Date().getFullYear();

  // ─── Visitor counter ──────────────────────────────────────────────────────
  /** Live visitor count fetched from CountAPI on page load. Null while loading or on error. */
  visitorCount = signal<number | null>(null);

  // ─── Computed getter for active page config ───────────────────────────────
  get activeConfig(): PageConfig | undefined {
    return this.pageConfigs()[this.activePageIdx()];
  }

  // ─── Reactive title updater (must be in injection context) ────────────────
  private readonly _titleEffect = effect(() => {
    const step = this.workflow();
    switch (step) {
      case 'select-pages':
        this.titleService.setTitle('Select Pages — PDF to Excel Converter');
        break;
      case 'adjust':
        this.titleService.setTitle('Adjust Columns — PDF to Excel Converter');
        break;
      case 'export':
        this.titleService.setTitle('Export — PDF to Excel Converter');
        break;
      default:
        this.titleService.setTitle('Free PDF to Excel Converter — Extract Tables Online');
    }
  });

  // ─── Lifecycle ────────────────────────────────────────────────────────────
  ngOnInit(): void {
    // Set default meta for the initial/prerendered state
    this.titleService.setTitle('Free PDF to Excel Converter — Extract Tables Online');
    this.meta.updateTag({
      name: 'description',
      content: 'Convert PDF tables to Excel (.xlsx) instantly in your browser. No upload, no server — 100% private.'
    });
  }

  // ─── Escape key handler ───────────────────────────────────────────────────
  @HostListener('document:keydown.escape')
  onEscape(): void {
    const step = this.workflow();
    if (step === 'select-pages') this.workflow.set('upload');
    else if (step === 'adjust') this.workflow.set('select-pages');
    else if (step === 'export') this.workflow.set('adjust');
  }

  // ─── File Loading ─────────────────────────────────────────────────────────
  private async loadFile(file: File): Promise<void> {
    this.currentFile.set(file);
    this.fileName.set(file.name);
    this.errorMessage.set('');
    this.isLoading.set(true);

    try {
      const count = await this.converter.scanPageCount(file);
      this.totalPages.set(count);
      this.workflow.set('select-pages');
    } catch (err) {
      console.error('PDF Scan Error:', err);
      this.errorMessage.set('Could not read this PDF. Make sure it contains selectable text.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async onFileChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    await this.loadFile(file);
  }

  // ─── Drag-and-Drop ────────────────────────────────────────────────────────
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(true);
  }

  onDragLeave(): void {
    this.isDragOver.set(false);
  }

  async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file || file.type !== 'application/pdf') {
      this.errorMessage.set('Please drop a PDF file.');
      return;
    }
    await this.loadFile(file);
  }

  // ─── Page selection confirmed ─────────────────────────────────────────────
  async onPagesConfirmed(pages: number[]): Promise<void> {
    this.selectedPages.set(pages);
    this.isLoading.set(true);
    this.errorMessage.set('');

    try {
      const file = this.currentFile();
      if (!file) return;

      const parsed = await this.converter.loadAndDetect(file, this.gapMultiplier());
      this.doc.set(parsed);

      // Build a PageConfig for each selected page
      const configs: PageConfig[] = pages.map(pageNum => {
        const pageIdx = pageNum - 1; // 0-based index into pageLines
        const pageLines = parsed.pageLines[pageIdx] ?? [];
        const defaultMargin: PageMargin = { top: 0, bottom: 0, left: 0, right: 0 };
        const rows = this.converter.buildTableFromDividers(
          [pageLines],
          parsed.dividers,
          parsed.pageWidth,
          parsed.pageHeight,
          defaultMargin
        );
        return {
          pageNumber: pageNum,
          dividers: [...parsed.dividers],
          margin: defaultMargin,
          rows,
          gapMultiplier: this.gapMultiplier()
        };
      });

      this.pageConfigs.set(configs);
      this.activePageIdx.set(0);
      this.workflow.set('adjust');
    } catch (err) {
      console.error('PDF Parse Error:', err);
      this.errorMessage.set('Could not parse this PDF. Make sure it contains selectable text.');
    } finally {
      this.isLoading.set(false);
    }
  }

  // ─── Per-page adjustment handlers ─────────────────────────────────────────
  onPageConfigDividersChange(dividers: number[]): void {
    const configs = [...this.pageConfigs()];
    const idx = this.activePageIdx();
    const config = configs[idx];
    if (!config) return;

    const parsed = this.doc();
    if (!parsed) return;

    const pageLines = parsed.pageLines[config.pageNumber - 1] ?? [];
    const rows = this.converter.buildTableFromDividers(
      [pageLines], dividers, parsed.pageWidth, parsed.pageHeight, config.margin
    );
    configs[idx] = { ...config, dividers, rows };
    this.pageConfigs.set(configs);
  }

  onPageConfigMarginChange(margin: PageMargin): void {
    const configs = [...this.pageConfigs()];
    const idx = this.activePageIdx();
    const config = configs[idx];
    if (!config) return;

    const parsed = this.doc();
    if (!parsed) return;

    const pageLines = parsed.pageLines[config.pageNumber - 1] ?? [];
    const rows = this.converter.buildTableFromDividers(
      [pageLines], config.dividers, parsed.pageWidth, parsed.pageHeight, margin
    );
    configs[idx] = { ...config, margin, rows };
    this.pageConfigs.set(configs);
  }

  onMarginInput(edge: 'top' | 'bottom' | 'left' | 'right', event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value) || 0;
    const config = this.activeConfig;
    if (!config) return;
    const margin = { ...config.margin, [edge]: Math.max(0, val) };
    this.onPageConfigMarginChange(margin);
  }

  onApplyMarginsToAll(): void {
    const config = this.activeConfig;
    if (!config) return;
    const margin = { ...config.margin };
    const parsed = this.doc();
    if (!parsed) return;

    const configs = this.pageConfigs().map(c => {
      const pageLines = parsed.pageLines[c.pageNumber - 1] ?? [];
      const rows = this.converter.buildTableFromDividers(
        [pageLines], c.dividers, parsed.pageWidth, parsed.pageHeight, margin
      );
      return { ...c, margin, rows };
    });
    this.pageConfigs.set(configs);
  }

  onGapChange(event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    this.gapMultiplier.set(val);
    const parsed = this.doc();
    if (!parsed) return;

    const configs = this.pageConfigs().map(c => {
      const pageLines = parsed.pageLines[c.pageNumber - 1] ?? [];
      const rows = this.converter.buildTableFromDividers(
        [pageLines], c.dividers, parsed.pageWidth, parsed.pageHeight, c.margin
      );
      return { ...c, gapMultiplier: val, rows };
    });
    this.pageConfigs.set(configs);
  }

  onResetPage(): void {
    const parsed = this.doc();
    if (!parsed) return;
    const configs = [...this.pageConfigs()];
    const idx = this.activePageIdx();
    const config = configs[idx];
    if (!config) return;

    const defaultMargin: PageMargin = { top: 0, bottom: 0, left: 0, right: 0 };
    const pageLines = parsed.pageLines[config.pageNumber - 1] ?? [];
    const rows = this.converter.buildTableFromDividers(
      [pageLines], parsed.dividers, parsed.pageWidth, parsed.pageHeight, defaultMargin
    );
    configs[idx] = { ...config, dividers: [...parsed.dividers], margin: defaultMargin, rows };
    this.pageConfigs.set(configs);
  }

  // ─── Export ───────────────────────────────────────────────────────────────
  onExport(event: { mode: 'single' | 'multi' }): void {
    const configs = this.pageConfigs();
    const pages = this.selectedPages();
    const sheets = configs.map((c, i) => ({
      name: 'Page ' + (pages[i] ?? c.pageNumber),
      rows: c.rows
    }));

    this.converter.exportExcelMultiSheet(sheets, this.fileName(), event.mode);

    // Reset workflow
    this.workflow.set('upload');
    this.doc.set(null);
    this.pageConfigs.set([]);
    this.selectedPages.set([]);
    this.totalPages.set(0);
    this.fileName.set('');
    this.currentFile.set(null);
    this.activePageIdx.set(0);
    this.isAddingDivider.set(false);
  }
}
