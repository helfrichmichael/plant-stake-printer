import { Injectable } from '@angular/core';
import { LabelTemplate, LabelElement } from './settings.service';
import * as QRCode from 'qrcode';

export interface RenderResult {
  svgMarkup: string;
  dataUrl: string;
  widthDots: number;
  heightDots: number;
  widthBytes: number;
  bitmapBase64: string;
}

@Injectable({
  providedIn: 'root'
})
export class LabelRendererService {
  private imageCache = new Map<string, HTMLImageElement>();

  /**
   * Formats today's date (e.g. 'Sep 5, 2026')
   */
  getFormattedTodayDate(): string {
    const d = new Date();
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /**
   * Replaces all {VARIABLE_NAME} placeholders with the corresponding value.
   * Auto-resolves {DATE} or {TODAY} if not provided in variables.
   */
  resolveText(templateStr: string, variables: Record<string, string>): string {
    if (!templateStr) return '';
    return templateStr.replace(/\{([A-Za-z0-9_]+)\}/g, (match, varName) => {
      const val = variables[varName];
      if (val !== undefined && val !== null && val !== '') {
        return val;
      }
      if (varName === 'DATE' || varName === 'TODAY') {
        return this.getFormattedTodayDate();
      }
      return match;
    });
  }

  /**
   * Generates a QR Code as a Data URL.
   */
  async generateQrCodeDataUrl(data: string, sizeDots: number, ecc: 'L' | 'M' | 'Q' | 'H' = 'M'): Promise<string> {
    if (!data) return '';
    try {
      return await QRCode.toDataURL(data, {
        errorCorrectionLevel: ecc,
        margin: 1,
        width: Math.max(sizeDots, 64),
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        }
      });
    } catch (e) {
      console.error('QR Code generation failed:', e);
      return '';
    }
  }

  /**
   * Preloads an image and caches it.
   */
  async loadImage(src: string): Promise<HTMLImageElement | null> {
    if (!src) return null;
    if (this.imageCache.has(src)) {
      const cached = this.imageCache.get(src)!;
      if (cached.complete && cached.naturalWidth > 0) {
        return cached;
      }
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.imageCache.set(src, img);
        resolve(img);
      };
      img.onerror = () => {
        console.warn('Failed to load image asset:', src);
        resolve(null);
      };
      img.src = src;
    });
  }

  /**
   * Renders label to an HTML5 Canvas at full DPI resolution (e.g. 300 DPI).
   */
  async renderToCanvas(template: LabelTemplate, variables: Record<string, string>): Promise<HTMLCanvasElement> {
    const dpi = template.dpi || 300;
    const widthDots = Math.round(template.widthInches * dpi);
    const heightDots = Math.round(template.heightInches * dpi);

    const canvas = document.createElement('canvas');
    canvas.width = widthDots;
    canvas.height = heightDots;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return canvas;

    // Fill pure white background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, widthDots, heightDots);

    await this.ensureMaterialIconsLoaded();

    for (const el of template.elements) {
      await this.drawElementOnCanvas(ctx, el, template, variables, widthDots, heightDots, dpi);
    }

    return canvas;
  }

  private async ensureMaterialIconsLoaded(): Promise<void> {
    try {
      if (typeof document !== 'undefined' && document.fonts) {
        await document.fonts.load("48px 'Material Icons'");
        await document.fonts.ready;
      }
    } catch {
      // Font loader fallback
    }
  }

  private async drawElementOnCanvas(
    ctx: CanvasRenderingContext2D,
    el: LabelElement,
    template: LabelTemplate,
    variables: Record<string, string>,
    widthDots: number,
    heightDots: number,
    dpi: number
  ): Promise<void> {
    const xPos = (el.x / 100) * widthDots;
    const yPos = (el.y / 100) * heightDots;
    const elWidth = el.width ? (el.width / 100) * widthDots : widthDots - xPos;
    const elHeight = el.height ? (el.height / 100) * heightDots : heightDots - yPos;

    const rotation = el.rotation || 0;
    const hasRotation = rotation !== 0;

    if (hasRotation) {
      const centerX = xPos + elWidth / 2;
      const centerY = yPos + elHeight / 2;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.translate(-centerX, -centerY);
    }

    if (el.type === 'text') {
      const rawText = (el.valueMode === 'static')
        ? (el.staticValue !== undefined && el.staticValue !== null ? el.staticValue : (el.text || ''))
        : (el.text || '');
      const text = (el.valueMode === 'static') ? rawText : this.resolveText(rawText, variables);

      const initialFontSizePx = Math.round((el.fontSize || 20) * (dpi / 72));
      const fontWeight = el.fontWeight || 'normal';
      const fontFamily = el.fontFamily || 'Arial, sans-serif';
      const textAlign = el.textAlign || 'left';
      const lineHeightRatio = el.lineHeight || 1.1;

      ctx.fillStyle = '#000000';
      ctx.textAlign = textAlign;
      ctx.textBaseline = 'top';

      let drawX = xPos;
      if (textAlign === 'center') {
        drawX = xPos + elWidth / 2;
      } else if (textAlign === 'right') {
        drawX = xPos + elWidth;
      }

      if (el.autoWrap) {
        this.drawAutoFitWrappedText(
          ctx,
          text,
          drawX,
          yPos,
          elWidth,
          elHeight,
          initialFontSizePx,
          lineHeightRatio,
          fontFamily,
          fontWeight
        );
      } else {
        // Single line auto-scaling if too wide
        let fontSizePx = initialFontSizePx;
        ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        while (fontSizePx > 10 && ctx.measureText(text).width > elWidth) {
          fontSizePx -= 1;
          ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        }
        ctx.fillText(text, drawX, yPos, elWidth);
      }
    } else if (el.type === 'icon') {
      const iconName = el.icon || el.text || 'eco';
      const initialSizePx = el.fontSize 
        ? Math.round(el.fontSize * (dpi / 72)) 
        : Math.min(elWidth, elHeight);
      
      const iconSizePx = Math.max(12, Math.min(initialSizePx, Math.min(elWidth, elHeight) * 1.2));
      ctx.font = `${iconSizePx}px 'Material Icons'`;
      ctx.fillStyle = '#000000';
      ctx.textAlign = (el.textAlign as CanvasTextAlign) || 'center';
      ctx.textBaseline = 'middle';

      const drawX = (el.textAlign === 'left') ? xPos : (el.textAlign === 'right') ? xPos + elWidth : xPos + elWidth / 2;
      const drawY = yPos + elHeight / 2;

      ctx.fillText(iconName, drawX, drawY);
    } else if (el.type === 'qrcode') {
      const rawData = (el.valueMode === 'static')
        ? (el.staticValue !== undefined && el.staticValue !== null ? el.staticValue : (el.data || ''))
        : (el.data || '');
      const qrData = (el.valueMode === 'static') ? rawData : this.resolveText(rawData, variables);

      if (qrData) {
        const qrSize = Math.min(elHeight, (el.size ? (el.size / 100) * heightDots : elHeight));
        const qrDataUrl = await this.generateQrCodeDataUrl(qrData, qrSize, el.ecc || 'M');
        if (qrDataUrl) {
          const qrImg = await this.loadImage(qrDataUrl);
          if (qrImg) {
            ctx.drawImage(qrImg, xPos, yPos, qrSize, qrSize);
          }
        }
      }
    } else if (el.type === 'image' && el.src) {
      const img = await this.loadImage(el.src);
      if (img) {
        ctx.drawImage(img, xPos, yPos, elWidth, elHeight);
      }
    } else if (el.type === 'line') {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(1, Math.round(dpi / 150));
      ctx.beginPath();
      ctx.moveTo(xPos, yPos);
      ctx.lineTo(xPos + elWidth, yPos + elHeight);
      ctx.stroke();
    }

    if (hasRotation) {
      ctx.restore();
    }
  }

  private drawAutoFitWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    maxHeight: number,
    initialFontSizePx: number,
    lineHeightRatio: number,
    fontFamily: string,
    fontWeight: string
  ): void {
    let fontSize = initialFontSizePx;
    const minFontSize = Math.max(14, Math.round(initialFontSizePx * 0.55));
    let bestLines: string[] = [];
    let bestLineSpacing = fontSize * lineHeightRatio;

    while (fontSize >= minFontSize) {
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      const lineSpacing = fontSize * lineHeightRatio;
      const words = text.split(/\s+/);
      const lines: string[] = [];
      let currentLine = '';

      for (let n = 0; n < words.length; n++) {
        const word = words[n];
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        const metrics = ctx.measureText(testLine);

        if (metrics.width > maxWidth && currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine) {
        lines.push(currentLine);
      }

      const totalHeight = (lines.length - 1) * lineSpacing + fontSize;
      bestLines = lines;
      bestLineSpacing = lineSpacing;

      // Check if it fits within maxHeight and no single line severely overflows maxWidth
      const fitsHeight = maxHeight > 0 ? totalHeight <= maxHeight + 4 : true;
      const fitsWidth = lines.every(l => ctx.measureText(l).width <= maxWidth * 1.05);

      if (fitsHeight && fitsWidth) {
        break;
      }
      fontSize -= 2;
    }

    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    let currentY = y;
    for (const line of bestLines) {
      ctx.fillText(line, x, currentY);
      currentY += bestLineSpacing;
    }
  }

  /**
   * Converts Canvas pixels into 1-bit monochrome binary raster for TSPL / ZPL printers.
   * In TSPL mode 0: 0 = White, 1 = Black.
   * Bytes per row = ceil(width / 8).
   */
  canvasTo1BitMonochrome(canvas: HTMLCanvasElement): { bitmapBytes: Uint8Array; widthBytes: number; heightDots: number; base64: string } {
    const width = canvas.width;
    const height = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { bitmapBytes: new Uint8Array(0), widthBytes: 0, heightDots: 0, base64: '' };
    }

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const widthBytes = Math.ceil(width / 8);
    const totalBytes = widthBytes * height;
    const bitmapBytes = new Uint8Array(totalBytes);

    let byteIdx = 0;
    for (let y = 0; y < height; y++) {
      for (let xByte = 0; xByte < widthBytes; xByte++) {
        let currentByte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = xByte * 8 + bit;
          if (x < width) {
            const pixelIdx = (y * width + x) * 4;
            const r = data[pixelIdx];
            const g = data[pixelIdx + 1];
            const b = data[pixelIdx + 2];
            const a = data[pixelIdx + 3];

            // Luminance threshold calculation
            const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
            const isBlack = (a > 128) && (luminance < 160);

            if (isBlack) {
              // Set corresponding bit (MSB first)
              currentByte |= (1 << (7 - bit));
            }
          }
        }
        bitmapBytes[byteIdx++] = currentByte;
      }
    }

    // Convert to base64
    let binary = '';
    const len = bitmapBytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bitmapBytes[i]);
    }
    const base64 = btoa(binary);

    return {
      bitmapBytes,
      widthBytes,
      heightDots: height,
      base64
    };
  }

  /**
   * Generates a complete render result including Canvas, Data URL, and 1-bit monochrome raster.
   */
  async renderLabel(template: LabelTemplate, variables: Record<string, string>): Promise<RenderResult> {
    const canvas = await this.renderToCanvas(template, variables);
    const mono = this.canvasTo1BitMonochrome(canvas);
    const dataUrl = canvas.toDataURL('image/png');

    return {
      svgMarkup: '',
      dataUrl,
      widthDots: canvas.width,
      heightDots: canvas.height,
      widthBytes: mono.widthBytes,
      bitmapBase64: mono.base64
    };
  }
}
