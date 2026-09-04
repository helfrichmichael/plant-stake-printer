import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PrinterService, PrintResponse } from './printer.service';
import { LabelRendererService, RenderResult } from './label-renderer.service';
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATE } from './settings.service';

describe('PrinterService', () => {
  let service: PrinterService;
  let httpTestingController: HttpTestingController;
  let mockRendererService: jasmine.SpyObj<LabelRendererService>;

  const mockRenderResult: RenderResult = {
    svgMarkup: '',
    dataUrl: 'data:image/png;base64,mock',
    widthDots: 1200,
    heightDots: 300,
    widthBytes: 150,
    bitmapBase64: 'mock_base64_bitmap'
  };

  beforeEach(() => {
    mockRendererService = jasmine.createSpyObj('LabelRendererService', ['renderLabel']);
    mockRendererService.renderLabel.and.returnValue(Promise.resolve(mockRenderResult));

    TestBed.configureTestingModule({
      providers: [
        PrinterService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LabelRendererService, useValue: mockRendererService }
      ]
    });

    service = TestBed.inject(PrinterService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('getHostPrinters', () => {
    it('should retrieve list of host printers from /api/printers', () => {
      const mockPrinters = [
        { id: 'p1', name: 'TSC TX310 USB', type: 'usb' },
        { id: 'p2', name: 'Brother QL-800', type: 'cups' }
      ];

      service.getHostPrinters().subscribe(printers => {
        expect(printers.length).toBe(2);
        expect(printers[0].name).toBe('TSC TX310 USB');
      });

      const req = httpTestingController.expectOne('/api/printers');
      expect(req.request.method).toBe('GET');
      req.flush({ printers: mockPrinters });
    });

    it('should return empty array on error', () => {
      service.getHostPrinters().subscribe(printers => {
        expect(printers).toEqual([]);
      });

      const req = httpTestingController.expectOne('/api/printers');
      req.error(new ProgressEvent('Network error'));
    });
  });

  describe('printLabel', () => {
    it('should send print payload to /api/print for network printer', (done) => {
      const settings = {
        ...DEFAULT_SETTINGS,
        printerType: 'network' as const,
        hostIp: '10.0.0.31',
        hostPort: 9100
      };

      service.printLabel(DEFAULT_TEMPLATE, { PLANT_NAME: 'Nepenthes Rajah' }, 2, settings).subscribe(res => {
        expect(res.success).toBeTrue();
        expect(res.message).toBe('Printed successfully');
        done();
      });

      setTimeout(() => {
        const req = httpTestingController.expectOne('/api/print');
        expect(req.request.method).toBe('POST');
        expect(req.request.body.copies).toBe(2);
        expect(req.request.body.hostIp).toBe('10.0.0.31');
        expect(req.request.body.bitmapBase64).toBe('mock_base64_bitmap');
        req.flush({ success: true, message: 'Printed successfully' });
      }, 50);
    });

    it('should handle print error gracefully', (done) => {
      const settings = {
        ...DEFAULT_SETTINGS,
        printerType: 'network' as const
      };

      service.printLabel(DEFAULT_TEMPLATE, {}, 1, settings).subscribe(res => {
        expect(res.success).toBeFalse();
        expect(res.error).toBe('Socket connection timed out');
        done();
      });

      setTimeout(() => {
        const req = httpTestingController.expectOne('/api/print');
        req.flush({ success: false, error: 'Socket connection timed out' }, { status: 500, statusText: 'Server Error' });
      }, 50);
    });

    it('should handle browser print mode', (done) => {
      spyOn(window, 'open').and.returnValue({
        document: {
          write: jasmine.createSpy('write'),
          close: jasmine.createSpy('close')
        }
      } as any);

      const settings = {
        ...DEFAULT_SETTINGS,
        printerType: 'browser' as const
      };

      service.printLabel(DEFAULT_TEMPLATE, {}, 1, settings).subscribe(res => {
        expect(res.success).toBeTrue();
        expect(res.message).toBe('Browser print dialog launched');
        expect(window.open).toHaveBeenCalled();
        done();
      });
    });
  });

  describe('testPrint', () => {
    it('should send diagnostic test payload to /api/test-print', () => {
      service.testPrint(DEFAULT_SETTINGS, 1).subscribe(res => {
        expect(res.success).toBeTrue();
      });

      const req = httpTestingController.expectOne('/api/test-print');
      expect(req.request.method).toBe('POST');
      req.flush({ success: true, message: 'Test label sent' });
    });
  });
});
