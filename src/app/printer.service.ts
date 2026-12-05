import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, from, switchMap, catchError, of, map } from 'rxjs';
import { AppSettings, LabelTemplate } from './settings.service';
import { LabelRendererService, RenderResult } from './label-renderer.service';

export interface PrintResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export interface HostPrinterInfo {
  id: string;
  name: string;
  type: string;
}

@Injectable({
  providedIn: 'root'
})
export class PrinterService {
  private http = inject(HttpClient);
  private renderer = inject(LabelRendererService);

  /**
   * Executes a print job using the configured printing method (Network TSPL/RAW 9100, Host OS Spooler, or Browser Print).
   */
  printLabel(
    template: LabelTemplate,
    variables: Record<string, string>,
    copies: number,
    settings: AppSettings
  ): Observable<PrintResponse> {
    if (settings.printerType === 'browser') {
      return from(this.renderer.renderLabel(template, variables)).pipe(
        map(renderResult => {
          this.triggerBrowserPrint(renderResult.dataUrl, settings.labelWidth, settings.labelHeight);
          return { success: true, message: 'Browser print dialog launched' };
        }),
        catchError(err => of({ success: false, error: String(err) }))
      );
    }

    return from(this.renderer.renderLabel(template, variables)).pipe(
      switchMap(renderResult => {
        const payload = {
          printerType: settings.printerType,
          hostIp: settings.hostIp,
          hostPort: settings.hostPort,
          printerLanguage: settings.printerLanguage,
          hostPrinterName: settings.hostPrinterName,
          copies: copies || 1,
          labelWidth: settings.labelWidth || template.widthInches,
          labelHeight: settings.labelHeight || template.heightInches,
          dpi: settings.dpi || template.dpi,
          gap: settings.gap,
          direction: settings.direction,
          darkness: settings.darkness,
          speed: settings.speed,
          mediaType: settings.mediaType || 'mark',
          printMethod: settings.printMethod || 'transfer',
          markHeight: settings.markHeight ?? 0.12,
          markOffset: settings.markOffset ?? 0.00,
          postPrintAction: settings.postPrintAction || 'tear',
          invertColors: settings.invertColors ?? true,
          bitmapBase64: renderResult.bitmapBase64,
          widthBytes: renderResult.widthBytes,
          heightDots: renderResult.heightDots
        };

        return this.http.post<PrintResponse>('/api/print', payload).pipe(
          catchError(err => {
            const errorMsg = err.error?.message || err.error?.error || err.message || 'Print request failed';
            return of({ success: false, error: errorMsg });
          })
        );
      })
    );
  }

  /**
   * Sends a diagnostic test label to the configured printer.
   */
  testPrint(settings: AppSettings, copies: number = 1): Observable<PrintResponse> {
    const payload = {
      organizationName: settings.organizationName,
      printerModel: settings.printerModel,
      printerType: settings.printerType,
      hostIp: settings.hostIp,
      hostPort: settings.hostPort,
      printerLanguage: settings.printerLanguage,
      hostPrinterName: settings.hostPrinterName,
      copies,
      labelWidth: settings.labelWidth,
      labelHeight: settings.labelHeight,
      dpi: settings.dpi || 300,
      mediaType: settings.mediaType || 'mark',
      printMethod: settings.printMethod || 'transfer',
      markHeight: settings.markHeight ?? 0.12,
      markOffset: settings.markOffset ?? 0.00,
      postPrintAction: settings.postPrintAction || 'tear',
      invertColors: settings.invertColors ?? true
    };

    return this.http.post<PrintResponse>('/api/test-print', payload).pipe(
      catchError(err => {
        const errorMsg = err.error?.message || err.error?.error || err.message || 'Test print request failed';
        return of({ success: false, error: errorMsg });
      })
    );
  }

  /**
   * Discovers available host OS printers.
   */
  getHostPrinters(): Observable<HostPrinterInfo[]> {
    return this.http.get<{ printers: HostPrinterInfo[] }>('/api/printers').pipe(
      map(res => res?.printers || []),
      catchError(err => {
        console.warn('Could not fetch host printers:', err);
        return of([]);
      })
    );
  }

  /**
   * Triggers native browser print with custom @page dimensions.
   */
  private triggerBrowserPrint(dataUrl: string, widthInches: number = 4.0, heightInches: number = 1.0): void {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Please allow popups to use Browser Print');
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Print Plant Stake Label</title>
          <style>
            @page {
              size: ${widthInches}in ${heightInches}in;
              margin: 0;
            }
            body {
              margin: 0;
              padding: 0;
              display: flex;
              justify-content: center;
              align-items: center;
              background: white;
            }
            img {
              width: ${widthInches}in;
              height: ${heightInches}in;
              object-fit: contain;
              image-rendering: pixelated;
            }
          </style>
        </head>
        <body>
          <img src="${dataUrl}" onload="window.print(); window.close();" />
        </body>
      </html>
    `);
    printWindow.document.close();
  }
}
