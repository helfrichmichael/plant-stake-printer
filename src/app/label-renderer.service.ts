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
   * Replaces all {VARIABLE_NAME} placeholders with the corresponding value.
   */
  resolveText(templateStr: string, variables: Record<string, string>): string {
    if (!templateStr) return '';
    return templateStr.replace(/\{([A-Za-z0-9_]+)\}/g, (match, varName) => {
      if (variables[varName] !== undefined && variables[varName] !== null) {
        return variables[varName];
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
   * Renders label to an HTML5 Canvas at full 300 DPI resolution.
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

    for (const el of template.elements) {
      await this.drawElementOnCanvas(ctx, el, template, variables, widthDots, heightDots, dpi);
    }

    return canvas;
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

    if (el.type === 'text') {
      const text = this.resolveText(el.text || '', variables);
      const fontSizePx = Math.round((el.fontSize || 20) * (dpi / 72));
      const fontWeight = el.fontWeight || 'normal';
      const fontFamily = el.fontFamily || 'Arial, sans-serif';
      const textAlign = el.textAlign || 'left';
      const lineHeight = el.lineHeight || 1.1;

      ctx.fillStyle = '#000000';
      ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
      ctx.textAlign = textAlign;
      ctx.textBaseline = 'top';

      let drawX = xPos;
      if (textAlign === 'center') {
        drawX = xPos + elWidth / 2;
      } else if (textAlign === 'right') {
        drawX = xPos + elWidth;
      }

      if (el.autoWrap) {
        this.drawWrappedText(ctx, text, drawX, yPos, elWidth, fontSizePx * lineHeight);
      } else {
        ctx.fillText(text, drawX, yPos, elWidth);
      }
    } else if (el.type === 'qrcode') {
      const qrData = this.resolveText(el.data || '', variables);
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
  }

  private drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ): void {
    const words = text.split(' ');
    let line = '';
    let currentY = y;

    for (let n = 0; n < words.length; n++) {
      const testLine = line + (line ? ' ' : '') + words[n];
      const metrics = ctx.measureText(testLine);
      const testWidth = metrics.width;

      if (testWidth > maxWidth && n > 0) {
        ctx.fillText(line, x, currentY);
        line = words[n];
        currentY += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, x, currentY);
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
