import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PageConfig } from '../../services/pdf-to-excel.service';

@Component({
  selector: 'app-export-dialog',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './export-dialog.component.html',
  styleUrl: './export-dialog.component.css',
})
export class ExportDialogComponent {
  // ─── Inputs ────────────────────────────────────────────────────────────────
  @Input() pageConfigs: PageConfig[] = [];
  @Input() fileName = '';

  // ─── Outputs ───────────────────────────────────────────────────────────────
  @Output() exportConfirmed = new EventEmitter<{ mode: 'single' | 'multi' }>();
  @Output() cancelled = new EventEmitter<void>();

  // ─── Internal state ────────────────────────────────────────────────────────
  exportMode: 'multi' | 'single' = 'multi';

  // ─── Close via Escape key ───────────────────────────────────────────────────
  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cancelled.emit();
  }

  // ─── Sheet preview list ────────────────────────────────────────────────────
  get sheetPreviews(): { name: string; rowCount: number }[] {
    if (this.exportMode === 'multi') {
      return this.pageConfigs.map((c) => ({
        name: 'Page ' + c.pageNumber,
        rowCount: c.rows.length,
      }));
    } else {
      return [
        {
          name: 'All Pages',
          rowCount: this.pageConfigs.reduce((sum, c) => sum + c.rows.length, 0),
        },
      ];
    }
  }

  // ─── Output filename preview ───────────────────────────────────────────────
  get outputFileName(): string {
    return this.fileName.replace(/\.pdf$/i, '') + '.xlsx' || 'output.xlsx';
  }

  // ─── Confirm export ────────────────────────────────────────────────────────
  confirmExport(): void {
    this.exportConfirmed.emit({ mode: this.exportMode });
  }
}
