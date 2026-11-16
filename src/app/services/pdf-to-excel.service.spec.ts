import { TestBed } from '@angular/core/testing';

import { PdfToExcelService } from './pdf-to-excel.service';

describe('PdfToExcelService', () => {
  let service: PdfToExcelService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PdfToExcelService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
