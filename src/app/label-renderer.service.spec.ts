import { TestBed } from '@angular/core/testing';
import { LabelRendererService } from './label-renderer.service';
import { LabelTemplate } from './settings.service';

describe('LabelRendererService', () => {
  let service: LabelRendererService;

  const mockTemplate: LabelTemplate = {
    id: 'test_template',
    name: 'Test Template',
    widthInches: 4.0,
    heightInches: 1.0,
    dpi: 300,
    elements: [
      {
        id: 'el_text_1',
        type: 'text',
        x: 10,
        y: 10,
        width: 50,
        height: 40,
        text: 'Hello {PLANT_NAME}',
        fontSize: 12,
        fontWeight: 'bold',
        autoWrap: true
      },
      {
        id: 'el_text_nowrap',
        type: 'text',
        x: 10,
        y: 60,
        width: 50,
        height: 30,
        text: '{URL}',
        fontSize: 10,
        autoWrap: false
      },
      {
        id: 'el_qr',
        type: 'qrcode',
        x: 70,
        y: 10,
        width: 25,
        height: 80,
        size: 80,
        data: '{URL}',
        ecc: 'M'
      },
      {
        id: 'el_icon',
        type: 'icon',
        x: 5,
        y: 20,
        width: 10,
        height: 60,
        icon: 'eco',
        fontSize: 24
      }
    ]
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [LabelRendererService]
    });
    service = TestBed.inject(LabelRendererService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('resolveText', () => {
    it('should replace single and multiple variable placeholders', () => {
      const template = 'Plant: {PLANT_NAME} | Site: {URL}';
      const vars = { PLANT_NAME: 'Nepenthes Rajah', URL: 'mikescarnivores.com' };
      const resolved = service.resolveText(template, vars);
      expect(resolved).toBe('Plant: Nepenthes Rajah | Site: mikescarnivores.com');
    });

    it('should leave unknown placeholders untouched', () => {
      const template = '{UNKNOWN_VAR} text';
      const resolved = service.resolveText(template, {});
      expect(resolved).toBe('{UNKNOWN_VAR} text');
    });

    it('should handle empty or null template string', () => {
      expect(service.resolveText('', {})).toBe('');
      expect(service.resolveText(null as any, {})).toBe('');
    });
  });

  describe('generateQrCodeDataUrl', () => {
    it('should generate a base64 data URL for valid text', async () => {
      const qrDataUrl = await service.generateQrCodeDataUrl('https://mikescarnivores.com', 120);
      expect(qrDataUrl).toBeTruthy();
      expect(qrDataUrl.startsWith('data:image/png;base64,')).toBeTrue();
    });

    it('should return empty string when empty data is passed', async () => {
      const qrDataUrl = await service.generateQrCodeDataUrl('', 120);
      expect(qrDataUrl).toBe('');
    });
  });

  describe('canvasTo1BitMonochrome', () => {
    it('should convert canvas into 1-bit monochrome raster and base64 string', () => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 8;
      const ctx = canvas.getContext('2d')!;

      // Draw white background and black rectangle
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 16, 8);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 8, 8);

      const mono = service.canvasTo1BitMonochrome(canvas);
      expect(mono).toBeTruthy();
      expect(mono.widthBytes).toBe(2); // 16 / 8 = 2 bytes per row
      expect(mono.heightDots).toBe(8);
      expect(mono.bitmapBytes.length).toBe(16); // 2 * 8 = 16 bytes
      expect(mono.base64).toBeTruthy();
    });
  });

  describe('renderToCanvas', () => {
    it('should render a label canvas at full 300 DPI resolution', async () => {
      const vars = {
        PLANT_NAME: 'Dionaea Muscipula',
        URL: 'mikescarnivores.com'
      };

      const canvas = await service.renderToCanvas(mockTemplate, vars);
      expect(canvas).toBeTruthy();
      expect(canvas.width).toBe(1200); // 4.0 inches * 300 DPI
      expect(canvas.height).toBe(300); // 1.0 inches * 300 DPI
    });
  });

  describe('renderLabel', () => {
    it('should produce a complete RenderResult with dataUrl and monochrome raster', async () => {
      const vars = {
        PLANT_NAME: 'Heliamphora Minor',
        URL: 'mikescarnivores.com'
      };

      const result = await service.renderLabel(mockTemplate, vars);
      expect(result).toBeTruthy();
      expect(result.dataUrl.startsWith('data:image/png;base64,')).toBeTrue();
      expect(result.widthDots).toBe(1200);
      expect(result.heightDots).toBe(300);
      expect(result.widthBytes).toBe(150); // 1200 / 8 = 150
      expect(result.bitmapBase64).toBeTruthy();
    });
  });
});
