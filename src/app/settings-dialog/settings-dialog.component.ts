import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormArray, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatTabsModule } from '@angular/material/tabs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { SettingsService, AppSettings, VariableMapping, LabelTemplate, LabelElement, DEFAULT_TEMPLATE } from '../settings.service';
import { GoogleSheetsService } from '../google-sheets.service';
import { PrinterService, HostPrinterInfo } from '../printer.service';
import { LabelRendererService } from '../label-renderer.service';

@Component({
  selector: 'app-settings-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatTabsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatRadioModule,
    MatSlideToggleModule
  ],
  templateUrl: './settings-dialog.component.html',
  styleUrl: './settings-dialog.component.scss'
})
export class SettingsDialogComponent implements OnInit {
  private fb = inject(FormBuilder);
  private settingsService = inject(SettingsService);
  private googleSheets = inject(GoogleSheetsService);
  private printerService = inject(PrinterService);
  private renderer = inject(LabelRendererService);
  readonly dialogRef = inject(MatDialogRef<SettingsDialogComponent>);

  settingsForm!: FormGroup;
  detectedHeaders: string[] = [];
  hostPrinters: HostPrinterInfo[] = [];
  
  isDetectingHeaders = false;
  detectionSuccess = false;
  detectionError: string | null = null;

  isTestingPrint = false;
  testPrintSuccess = false;
  testPrintMessage: string | null = null;
  testPrintError: string | null = null;

  designerPreviewDataUrl = '';
  isDesignerPreviewLoading = false;

  ngOnInit(): void {
    const current = this.settingsService.currentSettings;
    this.buildForm(current);
    this.fetchHostPrinters();
    this.updateDesignerPreview();
  }

  get variableMappingsArray(): FormArray {
    return this.settingsForm.get('variableMappings') as FormArray;
  }

  get templateElementsArray(): FormArray {
    return this.settingsForm.get('templateElements') as FormArray;
  }

  get printerType(): string {
    return this.settingsForm.get('printerType')?.value || 'network';
  }

  buildForm(settings: AppSettings): void {
    const mappingGroups = (settings.variableMappings || []).map(m =>
      this.fb.group({
        variableName: [m.variableName, Validators.required],
        sheetColumn: [m.sheetColumn, Validators.required],
        fallback: [m.fallback || '']
      })
    );

    const template = settings.labelTemplate || DEFAULT_TEMPLATE;
    const elementGroups = (template.elements || []).map(el =>
      this.fb.group({
        id: [el.id],
        type: [el.type, Validators.required],
        x: [el.x, [Validators.required, Validators.min(0), Validators.max(100)]],
        y: [el.y, [Validators.required, Validators.min(0), Validators.max(100)]],
        width: [el.width || 50],
        height: [el.height || 20],
        size: [el.size || 50],
        text: [el.text || ''],
        data: [el.data || ''],
        src: [el.src || ''],
        fontSize: [el.fontSize || 20],
        fontWeight: [el.fontWeight || 'normal'],
        textAlign: [el.textAlign || 'left'],
        lineHeight: [el.lineHeight || 1.1],
        autoWrap: [el.autoWrap ?? true],
        ecc: [el.ecc || 'M']
      })
    );

    this.settingsForm = this.fb.group({
      dataSourceType: [settings.dataSourceType || 'googleApi'],
      spreadsheetUrl: [settings.spreadsheetUrl || ''],
      spreadsheetId: [settings.spreadsheetId || ''],
      apiKey: [settings.apiKey || ''],
      sheetName: [settings.sheetName || 'Sheet1'],
      searchColumn: [settings.searchColumn || 'Plant Name'],

      printerType: [settings.printerType || 'network'],
      hostIp: [settings.hostIp || '10.0.0.20', Validators.required],
      hostPort: [settings.hostPort || 9100, [Validators.required, Validators.min(1), Validators.max(65535)]],
      printerLanguage: [settings.printerLanguage || 'tspl'],
      hostPrinterName: [settings.hostPrinterName || ''],

      labelWidth: [settings.labelWidth || template.widthInches || 4.0, [Validators.required, Validators.min(0.5)]],
      labelHeight: [settings.labelHeight || template.heightInches || 1.0, [Validators.required, Validators.min(0.2)]],
      dpi: [settings.dpi || template.dpi || 300, Validators.required],
      gap: [settings.gap ?? 0.12],
      direction: [settings.direction ?? 1],
      darkness: [settings.darkness ?? 10],
      speed: [settings.speed ?? 4],

      templateName: [template.name || 'Default Stake Label'],
      templateElements: this.fb.array(elementGroups),
      variableMappings: this.fb.array(mappingGroups)
    });

    this.settingsForm.get('templateElements')?.valueChanges.subscribe(() => {
      this.updateDesignerPreview();
    });
  }

  fetchHostPrinters(): void {
    this.printerService.getHostPrinters().subscribe(printers => {
      this.hostPrinters = printers;
    });
  }

  updateDesignerPreview(): void {
    if (!this.settingsForm) return;
    this.isDesignerPreviewLoading = true;
    const template = this.constructTemplateFromForm();
    const sampleVariables: Record<string, string> = {
      PLANT_NAME: "Monstera Deliciosa 'Thai Constellation'",
      URL: 'https://mikescarnivores.com',
      PRICE: '$24.99',
      CARE: 'Bright indirect light'
    };

    this.renderer.renderLabel(template, sampleVariables).then(res => {
      this.designerPreviewDataUrl = res.dataUrl;
      this.isDesignerPreviewLoading = false;
    }).catch(err => {
      console.warn('Designer preview render error:', err);
      this.isDesignerPreviewLoading = false;
    });
  }

  constructTemplateFromForm(): LabelTemplate {
    const val = this.settingsForm.value;
    return {
      id: 'custom_template',
      name: val.templateName || 'Custom Stake Label',
      widthInches: parseFloat(val.labelWidth) || 4.0,
      heightInches: parseFloat(val.labelHeight) || 1.0,
      dpi: parseInt(val.dpi) || 300,
      elements: (val.templateElements || []).map((el: any) => ({
        id: el.id || `el_${Math.random().toString(36).substring(2, 9)}`,
        type: el.type,
        x: parseFloat(el.x) || 0,
        y: parseFloat(el.y) || 0,
        width: parseFloat(el.width) || undefined,
        height: parseFloat(el.height) || undefined,
        size: parseFloat(el.size) || undefined,
        text: el.text,
        data: el.data,
        src: el.src,
        fontSize: parseInt(el.fontSize) || 20,
        fontWeight: el.fontWeight || 'normal',
        textAlign: el.textAlign || 'left',
        lineHeight: parseFloat(el.lineHeight) || 1.1,
        autoWrap: !!el.autoWrap,
        ecc: el.ecc || 'M'
      }))
    };
  }

  // --- Element Management ---
  addTextElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`text_${Date.now()}`],
        type: ['text'],
        x: [18],
        y: [30],
        width: [60],
        height: [30],
        size: [50],
        text: ['{PLANT_NAME}'],
        data: [''],
        src: [''],
        fontSize: [20],
        fontWeight: ['bold'],
        textAlign: ['left'],
        lineHeight: [1.1],
        autoWrap: [true],
        ecc: ['M']
      })
    );
    this.updateDesignerPreview();
  }

  addQrCodeElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`qr_${Date.now()}`],
        type: ['qrcode'],
        x: [82],
        y: [10],
        width: [18],
        height: [80],
        size: [80],
        text: [''],
        data: ['{URL}'],
        src: [''],
        fontSize: [20],
        fontWeight: ['normal'],
        textAlign: ['left'],
        lineHeight: [1.0],
        autoWrap: [false],
        ecc: ['M']
      })
    );
    this.updateDesignerPreview();
  }

  addImageElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`img_${Date.now()}`],
        type: ['image'],
        x: [3],
        y: [12],
        width: [13],
        height: [76],
        size: [50],
        text: [''],
        data: [''],
        src: ['assets/plant_stake_labeler_badge.svg'],
        fontSize: [20],
        fontWeight: ['normal'],
        textAlign: ['left'],
        lineHeight: [1.0],
        autoWrap: [false],
        ecc: ['M']
      })
    );
    this.updateDesignerPreview();
  }

  removeElement(index: number): void {
    this.templateElementsArray.removeAt(index);
    this.updateDesignerPreview();
  }

  resetDefaultTemplate(): void {
    this.templateElementsArray.clear();
    DEFAULT_TEMPLATE.elements.forEach(el => {
      this.templateElementsArray.push(
        this.fb.group({
          id: [el.id],
          type: [el.type],
          x: [el.x],
          y: [el.y],
          width: [el.width || 50],
          height: [el.height || 20],
          size: [el.size || 50],
          text: [el.text || ''],
          data: [el.data || ''],
          src: [el.src || ''],
          fontSize: [el.fontSize || 20],
          fontWeight: [el.fontWeight || 'normal'],
          textAlign: [el.textAlign || 'left'],
          lineHeight: [el.lineHeight || 1.1],
          autoWrap: [el.autoWrap ?? true],
          ecc: [el.ecc || 'M']
        })
      );
    });
    this.updateDesignerPreview();
  }

  // --- Field Mappings ---
  addVariableMapping(variableName = '', sheetColumn = '', fallback = ''): void {
    this.variableMappingsArray.push(
      this.fb.group({
        variableName: [variableName, Validators.required],
        sheetColumn: [sheetColumn, Validators.required],
        fallback: [fallback]
      })
    );
  }

  removeVariableMapping(index: number): void {
    this.variableMappingsArray.removeAt(index);
  }

  autoMatchColumns(): void {
    if (this.detectedHeaders.length === 0) return;
    this.variableMappingsArray.clear();

    const nameCol = this.detectedHeaders.find(h => h.match(/name|title|plant|item/i)) || this.detectedHeaders[0];
    const urlCol = this.detectedHeaders.find(h => h.match(/url|link|qr|web/i)) || '';

    this.addVariableMapping('PLANT_NAME', nameCol, "Monstera Deliciosa 'Thai Constellation'");
    if (urlCol) {
      this.addVariableMapping('URL', urlCol, 'https://mikescarnivores.com');
    }

    this.detectedHeaders.forEach(header => {
      if (header !== nameCol && header !== urlCol) {
        const varName = header.toUpperCase().replace(/[^A-Z0-9]/g, '_');
        this.addVariableMapping(varName, header, '');
      }
    });
  }

  fetchColumns(): void {
    const rawUrl = this.settingsForm.get('spreadsheetUrl')?.value || '';
    const rawId = this.settingsForm.get('spreadsheetId')?.value || '';
    const sheetName = this.settingsForm.get('sheetName')?.value || 'Sheet1';
    const apiKey = this.settingsForm.get('apiKey')?.value || '';

    let extractedId = rawId;
    if (rawUrl) {
      const match = rawUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (match) {
        extractedId = match[1];
        this.settingsForm.patchValue({ spreadsheetId: extractedId });
      }
    }

    if (!extractedId) {
      this.detectionError = 'Please enter a valid Google Sheet URL or ID.';
      return;
    }

    this.isDetectingHeaders = true;
    this.detectionSuccess = false;
    this.detectionError = null;

    const testSettings: AppSettings = {
      ...this.settingsService.currentSettings,
      spreadsheetId: extractedId,
      spreadsheetUrl: rawUrl,
      sheetName,
      apiKey
    };

    this.googleSheets.fetchSheetData(testSettings).subscribe({
      next: (data) => {
        this.isDetectingHeaders = false;
        this.detectedHeaders = data.headers;
        if (data.headers.length > 0) {
          this.detectionSuccess = true;
          if (!this.detectedHeaders.includes(this.settingsForm.get('searchColumn')?.value)) {
            const match = this.detectedHeaders.find(h => h.match(/name|title|plant/i)) || this.detectedHeaders[0];
            this.settingsForm.patchValue({ searchColumn: match });
          }
        } else {
          this.detectionError = 'No column headers detected in worksheet.';
        }
      },
      error: (err) => {
        this.isDetectingHeaders = false;
        this.detectionError = err.message || 'Failed to fetch spreadsheet columns.';
      }
    });
  }

  testPrinterConnection(): void {
    this.isTestingPrint = true;
    this.testPrintSuccess = false;
    this.testPrintMessage = null;
    this.testPrintError = null;

    const currentForm = this.settingsForm.value;
    const testSettings: AppSettings = {
      ...this.settingsService.currentSettings,
      printerType: currentForm.printerType,
      hostIp: currentForm.hostIp,
      hostPort: parseInt(currentForm.hostPort) || 9100,
      printerLanguage: currentForm.printerLanguage,
      hostPrinterName: currentForm.hostPrinterName
    };

    this.printerService.testPrint(testSettings, 1).subscribe({
      next: (res) => {
        this.isTestingPrint = false;
        if (res.success) {
          this.testPrintSuccess = true;
          this.testPrintMessage = res.message || 'Test label sent successfully!';
        } else {
          this.testPrintError = res.error || 'Test print failed.';
        }
      },
      error: (err) => {
        this.isTestingPrint = false;
        this.testPrintError = err.message || 'Connection error to printer.';
      }
    });
  }

  onSave(): void {
    if (this.settingsForm.invalid) return;

    const val = this.settingsForm.value;
    const template = this.constructTemplateFromForm();

    const updatedSettings: AppSettings = {
      dataSourceType: val.dataSourceType,
      spreadsheetUrl: val.spreadsheetUrl,
      spreadsheetId: val.spreadsheetId,
      apiKey: val.apiKey,
      sheetName: val.sheetName,
      searchColumn: val.searchColumn,

      printerType: val.printerType,
      hostIp: val.hostIp,
      hostPort: parseInt(val.hostPort) || 9100,
      printerLanguage: val.printerLanguage,
      hostPrinterName: val.hostPrinterName,

      labelWidth: parseFloat(val.labelWidth) || 4.0,
      labelHeight: parseFloat(val.labelHeight) || 1.0,
      dpi: parseInt(val.dpi) || 300,
      gap: parseFloat(val.gap) ?? 0.12,
      direction: parseInt(val.direction) ?? 1,
      darkness: parseInt(val.darkness) ?? 10,
      speed: parseInt(val.speed) ?? 4,

      variableMappings: val.variableMappings || [],
      labelTemplate: template
    };

    this.settingsService.updateSettings(updatedSettings).subscribe(() => {
      this.dialogRef.close(true);
    });
  }

  onCancel(): void {
    this.dialogRef.close(false);
  }
}
