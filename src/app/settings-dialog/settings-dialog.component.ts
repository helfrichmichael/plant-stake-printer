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

  iconCategories = [
    {
      name: 'Plants & Nature',
      icons: [
        { name: 'eco', label: 'Leaf / Eco' },
        { name: 'local_florist', label: 'Flower' },
        { name: 'park', label: 'Tree / Park' },
        { name: 'grass', label: 'Grass' },
        { name: 'forest', label: 'Forest' },
        { name: 'agriculture', label: 'Farming' }
      ]
    },
    {
      name: 'Care, Sun & Water',
      icons: [
        { name: 'wb_sunny', label: 'Sunny / Bright' },
        { name: 'water_drop', label: 'Water Drop' },
        { name: 'thermostat', label: 'Temperature' },
        { name: 'opacity', label: 'Humidity' },
        { name: 'light_mode', label: 'Light' },
        { name: 'cloud', label: 'Shade' },
        { name: 'science', label: 'Fertilizer' },
        { name: 'yard', label: 'Garden' }
      ]
    },
    {
      name: 'Labels & Badges',
      icons: [
        { name: 'verified', label: 'Verified' },
        { name: 'star', label: 'Star / Rare' },
        { name: 'favorite', label: 'Favorite' },
        { name: 'sell', label: 'Price Tag' },
        { name: 'qr_code_2', label: 'QR Badge' },
        { name: 'info', label: 'Info' },
        { name: 'warning', label: 'Caution' }
      ]
    }
  ];

  // WYSIWYG Interactive State
  selectedElementIndex: number | null = 0;
  isInteracting = false;
  interactionType: 'move' | 'resize' | 'rotate' = 'move';
  private resizeHandle = '';
  private startPointer = { x: 0, y: 0 };
  private startElement = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };
  private containerRect: DOMRect | null = null;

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

  get selectedElementForm(): FormGroup | null {
    if (this.selectedElementIndex === null || this.selectedElementIndex < 0 || this.selectedElementIndex >= this.templateElementsArray.length) {
      return null;
    }
    return this.templateElementsArray.at(this.selectedElementIndex) as FormGroup;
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
        icon: [el.icon || ''],
        data: [el.data || ''],
        src: [el.src || ''],
        fontSize: [el.fontSize || 20],
        fontWeight: [el.fontWeight || 'normal'],
        textAlign: [el.textAlign || 'left'],
        lineHeight: [el.lineHeight || 1.1],
        autoWrap: [el.autoWrap ?? true],
        ecc: [el.ecc || 'M'],
        rotation: [el.rotation || 0]
      })
    );

    this.settingsForm = this.fb.group({
      organizationName: [settings.organizationName || "Mike's Carnivores"],
      printerModel: [settings.printerModel || 'Thermal TX310'],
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

      mediaType: [settings.mediaType || 'mark'],
      printMethod: [settings.printMethod || 'transfer'],
      markHeight: [settings.markHeight ?? 0.12],
      markOffset: [settings.markOffset ?? 0.00],
      postPrintAction: [settings.postPrintAction || 'tear'],
      invertColors: [settings.invertColors ?? true],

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
      URL: 'mikescarnivores.com',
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
        ecc: el.ecc || 'M',
        rotation: parseFloat(el.rotation) || 0
      }))
    };
  }

  // ================= WYSIWYG Interactive Canvas Engine =================

  selectElement(index: number, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.selectedElementIndex = index;
  }

  deselectAll(event?: Event): void {
    if (event) {
      const target = event.target as HTMLElement;
      if (target.closest('.interactive-element-box') || target.closest('.wysiwyg-toolbar')) {
        return;
      }
    }
    this.selectedElementIndex = null;
  }

  startMove(event: PointerEvent, index: number, container: HTMLElement): void {
    event.stopPropagation();
    event.preventDefault();
    this.selectElement(index);
    this.isInteracting = true;
    this.interactionType = 'move';
    this.startPointer = { x: event.clientX, y: event.clientY };
    this.containerRect = container.getBoundingClientRect();
    const ctrl = this.templateElementsArray.at(index);
    this.startElement = {
      x: Number(ctrl.get('x')?.value) || 0,
      y: Number(ctrl.get('y')?.value) || 0,
      width: Number(ctrl.get('width')?.value) || 20,
      height: Number(ctrl.get('height')?.value) || 20,
      rotation: Number(ctrl.get('rotation')?.value) || 0
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  startResize(event: PointerEvent, index: number, handle: string, container: HTMLElement): void {
    event.stopPropagation();
    event.preventDefault();
    this.selectElement(index);
    this.isInteracting = true;
    this.interactionType = 'resize';
    this.resizeHandle = handle;
    this.startPointer = { x: event.clientX, y: event.clientY };
    this.containerRect = container.getBoundingClientRect();
    const ctrl = this.templateElementsArray.at(index);
    this.startElement = {
      x: Number(ctrl.get('x')?.value) || 0,
      y: Number(ctrl.get('y')?.value) || 0,
      width: Number(ctrl.get('width')?.value) || 20,
      height: Number(ctrl.get('height')?.value) || 20,
      rotation: Number(ctrl.get('rotation')?.value) || 0
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  startRotate(event: PointerEvent, index: number, container: HTMLElement): void {
    event.stopPropagation();
    event.preventDefault();
    this.selectElement(index);
    this.isInteracting = true;
    this.interactionType = 'rotate';
    this.startPointer = { x: event.clientX, y: event.clientY };
    this.containerRect = container.getBoundingClientRect();
    const ctrl = this.templateElementsArray.at(index);
    this.startElement = {
      x: Number(ctrl.get('x')?.value) || 0,
      y: Number(ctrl.get('y')?.value) || 0,
      width: Number(ctrl.get('width')?.value) || 20,
      height: Number(ctrl.get('height')?.value) || 20,
      rotation: Number(ctrl.get('rotation')?.value) || 0
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  onPointerMove(event: PointerEvent, container: HTMLElement): void {
    if (!this.isInteracting || this.selectedElementIndex === null) return;
    if (!this.containerRect) {
      this.containerRect = container.getBoundingClientRect();
    }
    const cw = this.containerRect.width;
    const ch = this.containerRect.height;
    if (cw <= 0 || ch <= 0) return;

    const dxPx = event.clientX - this.startPointer.x;
    const dyPx = event.clientY - this.startPointer.y;
    const dxPct = (dxPx / cw) * 100;
    const dyPct = (dyPx / ch) * 100;

    const ctrl = this.templateElementsArray.at(this.selectedElementIndex);
    if (!ctrl) return;

    if (this.interactionType === 'move') {
      let newX = Math.round((this.startElement.x + dxPct) * 10) / 10;
      let newY = Math.round((this.startElement.y + dyPct) * 10) / 10;
      newX = Math.max(0, Math.min(100 - (this.startElement.width || 5), newX));
      newY = Math.max(0, Math.min(100 - (this.startElement.height || 5), newY));
      ctrl.patchValue({ x: newX, y: newY }, { emitEvent: false });
      this.updateDesignerPreview();
    } else if (this.interactionType === 'resize') {
      let newX = this.startElement.x;
      let newY = this.startElement.y;
      let newW = this.startElement.width;
      let newH = this.startElement.height;

      if (this.resizeHandle.includes('e')) {
        newW = Math.max(4, Math.min(100 - newX, this.startElement.width + dxPct));
      }
      if (this.resizeHandle.includes('s')) {
        newH = Math.max(4, Math.min(100 - newY, this.startElement.height + dyPct));
      }
      if (this.resizeHandle.includes('w')) {
        const potentialW = this.startElement.width - dxPct;
        if (potentialW >= 4 && (this.startElement.x + dxPct) >= 0) {
          newX = this.startElement.x + dxPct;
          newW = potentialW;
        }
      }
      if (this.resizeHandle.includes('n')) {
        const potentialH = this.startElement.height - dyPct;
        if (potentialH >= 4 && (this.startElement.y + dyPct) >= 0) {
          newY = this.startElement.y + dyPct;
          newH = potentialH;
        }
      }
      newX = Math.round(newX * 10) / 10;
      newY = Math.round(newY * 10) / 10;
      newW = Math.round(newW * 10) / 10;
      newH = Math.round(newH * 10) / 10;
      ctrl.patchValue({ x: newX, y: newY, width: newW, height: newH }, { emitEvent: false });
      this.updateDesignerPreview();
    } else if (this.interactionType === 'rotate') {
      const elCenterXPx = this.containerRect.left + ((this.startElement.x + this.startElement.width / 2) / 100) * cw;
      const elCenterYPx = this.containerRect.top + ((this.startElement.y + this.startElement.height / 2) / 100) * ch;
      const angleRad = Math.atan2(event.clientY - elCenterYPx, event.clientX - elCenterXPx);
      let angleDeg = Math.round((angleRad * 180) / Math.PI + 90);
      if (angleDeg < 0) angleDeg += 360;
      angleDeg = angleDeg % 360;

      // Smart snapping to 0, 90, 180, 270 degrees within 6 deg threshold
      if (Math.abs(angleDeg - 0) < 6 || Math.abs(angleDeg - 360) < 6) angleDeg = 0;
      else if (Math.abs(angleDeg - 90) < 6) angleDeg = 90;
      else if (Math.abs(angleDeg - 180) < 6) angleDeg = 180;
      else if (Math.abs(angleDeg - 270) < 6) angleDeg = 270;

      ctrl.patchValue({ rotation: angleDeg }, { emitEvent: false });
      this.updateDesignerPreview();
    }
  }

  onPointerUp(event: PointerEvent): void {
    if (this.isInteracting) {
      this.isInteracting = false;
      this.updateDesignerPreview();
      try {
        (event.target as HTMLElement).releasePointerCapture(event.pointerId);
      } catch (e) { }
    }
  }

  rotateElementBy(degrees: number): void {
    if (this.selectedElementIndex === null) return;
    const ctrl = this.templateElementsArray.at(this.selectedElementIndex);
    if (!ctrl) return;
    let curr = (Number(ctrl.get('rotation')?.value) || 0) + degrees;
    curr = ((curr % 360) + 360) % 360;
    ctrl.patchValue({ rotation: curr });
    this.updateDesignerPreview();
  }

  setElementRotation(degrees: number): void {
    if (this.selectedElementIndex === null) return;
    const ctrl = this.templateElementsArray.at(this.selectedElementIndex);
    if (!ctrl) return;
    ctrl.patchValue({ rotation: degrees % 360 });
    this.updateDesignerPreview();
  }

  alignElement(alignType: 'centerH' | 'centerV' | 'left' | 'top'): void {
    if (this.selectedElementIndex === null) return;
    const ctrl = this.templateElementsArray.at(this.selectedElementIndex);
    if (!ctrl) return;
    const w = Number(ctrl.get('width')?.value) || 20;
    const h = Number(ctrl.get('height')?.value) || 20;
    if (alignType === 'centerH') {
      ctrl.patchValue({ x: Math.round(((100 - w) / 2) * 10) / 10 });
    } else if (alignType === 'centerV') {
      ctrl.patchValue({ y: Math.round(((100 - h) / 2) * 10) / 10 });
    } else if (alignType === 'left') {
      ctrl.patchValue({ x: 4 });
    } else if (alignType === 'top') {
      ctrl.patchValue({ y: 8 });
    }
    this.updateDesignerPreview();
  }

  changeFontSize(delta: number): void {
    if (this.selectedElementIndex === null) return;
    const ctrl = this.templateElementsArray.at(this.selectedElementIndex);
    if (!ctrl) return;
    const curr = parseInt(ctrl.get('fontSize')?.value) || 12;
    const updated = Math.max(5, Math.min(72, curr + delta));
    ctrl.patchValue({ fontSize: updated });
    this.updateDesignerPreview();
  }

  setFontSize(val: any): void {
    if (this.selectedElementIndex === null) return;
    const ctrl = this.templateElementsArray.at(this.selectedElementIndex);
    if (!ctrl) return;
    const parsed = parseInt(val) || 12;
    ctrl.patchValue({ fontSize: Math.max(5, Math.min(72, parsed)) });
    this.updateDesignerPreview();
  }

  duplicateSelectedElement(): void {
    if (this.selectedElementIndex === null) return;
    const src = this.templateElementsArray.at(this.selectedElementIndex).value;
    const cloned = {
      ...src,
      id: `el_${Math.random().toString(36).substring(2, 9)}`,
      x: Math.min(80, (Number(src.x) || 0) + 4),
      y: Math.min(80, (Number(src.y) || 0) + 4)
    };
    this.templateElementsArray.push(this.fb.group({
      id: [cloned.id],
      type: [cloned.type, Validators.required],
      x: [cloned.x, [Validators.required, Validators.min(0), Validators.max(100)]],
      y: [cloned.y, [Validators.required, Validators.min(0), Validators.max(100)]],
      width: [cloned.width || 50],
      height: [cloned.height || 20],
      size: [cloned.size || 50],
      text: [cloned.text || ''],
      icon: [cloned.icon || ''],
      data: [cloned.data || ''],
      src: [cloned.src || ''],
      fontSize: [cloned.fontSize || 20],
      fontWeight: [cloned.fontWeight || 'normal'],
      textAlign: [cloned.textAlign || 'left'],
      lineHeight: [cloned.lineHeight || 1.1],
      autoWrap: [cloned.autoWrap ?? true],
      ecc: [cloned.ecc || 'M'],
      rotation: [cloned.rotation || 0]
    }));
    this.selectedElementIndex = this.templateElementsArray.length - 1;
    this.updateDesignerPreview();
  }

  deleteSelectedElement(): void {
    if (this.selectedElementIndex === null) return;
    this.removeElement(this.selectedElementIndex);
  }

  bringForward(): void {
    if (this.selectedElementIndex === null || this.selectedElementIndex >= this.templateElementsArray.length - 1) return;
    const idx = this.selectedElementIndex;
    const current = this.templateElementsArray.at(idx);
    this.templateElementsArray.removeAt(idx);
    this.templateElementsArray.insert(idx + 1, current);
    this.selectedElementIndex = idx + 1;
    this.updateDesignerPreview();
  }

  sendBackward(): void {
    if (this.selectedElementIndex === null || this.selectedElementIndex <= 0) return;
    const idx = this.selectedElementIndex;
    const current = this.templateElementsArray.at(idx);
    this.templateElementsArray.removeAt(idx);
    this.templateElementsArray.insert(idx - 1, current);
    this.selectedElementIndex = idx - 1;
    this.updateDesignerPreview();
  }

  // --- Element Addition Helpers ---
  addTextElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`text_${Date.now()}`],
        type: ['text'],
        x: [26],
        y: [30],
        width: [65],
        height: [30],
        size: [50],
        text: ['{PLANT_NAME}'],
        icon: [''],
        data: [''],
        src: [''],
        fontSize: [22],
        fontWeight: ['bold'],
        textAlign: ['left'],
        lineHeight: [1.1],
        autoWrap: [true],
        ecc: ['M'],
        rotation: [0]
      })
    );
    this.selectedElementIndex = this.templateElementsArray.length - 1;
    this.updateDesignerPreview();
  }

  addIconElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`icon_${Date.now()}`],
        type: ['icon'],
        x: [4],
        y: [20],
        width: [18],
        height: [60],
        size: [50],
        text: [''],
        icon: ['eco'],
        data: [''],
        src: [''],
        fontSize: [26],
        fontWeight: ['normal'],
        textAlign: ['center'],
        lineHeight: [1.0],
        autoWrap: [false],
        ecc: ['M'],
        rotation: [0]
      })
    );
    this.selectedElementIndex = this.templateElementsArray.length - 1;
    this.updateDesignerPreview();
  }

  setIconForElement(index: number, iconName: string): void {
    const ctrl = this.templateElementsArray.at(index);
    if (ctrl) {
      ctrl.patchValue({ icon: iconName });
      this.updateDesignerPreview();
    }
  }

  addQrCodeElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`qr_${Date.now()}`],
        type: ['qrcode'],
        x: [75],
        y: [10],
        width: [22],
        height: [80],
        size: [80],
        text: [''],
        icon: [''],
        data: ['{URL}'],
        src: [''],
        fontSize: [20],
        fontWeight: ['normal'],
        textAlign: ['left'],
        lineHeight: [1.0],
        autoWrap: [false],
        ecc: ['M'],
        rotation: [0]
      })
    );
    this.selectedElementIndex = this.templateElementsArray.length - 1;
    this.updateDesignerPreview();
  }

  addImageElement(): void {
    this.templateElementsArray.push(
      this.fb.group({
        id: [`img_${Date.now()}`],
        type: ['image'],
        x: [3],
        y: [8],
        width: [20],
        height: [84],
        size: [50],
        text: [''],
        icon: [''],
        data: [''],
        src: ['assets/backgroundless_logo.png'],
        fontSize: [20],
        fontWeight: ['normal'],
        textAlign: ['left'],
        lineHeight: [1.0],
        autoWrap: [false],
        ecc: ['M'],
        rotation: [0]
      })
    );
    this.selectedElementIndex = this.templateElementsArray.length - 1;
    this.updateDesignerPreview();
  }

  onImageFileSelected(event: Event, index: number): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        if (dataUrl) {
          const ctrl = this.templateElementsArray.at(index);
          ctrl?.patchValue({ src: dataUrl });
          this.updateDesignerPreview();
        }
      };
      reader.readAsDataURL(file);
    }
  }

  removeElement(index: number): void {
    this.templateElementsArray.removeAt(index);
    if (this.selectedElementIndex === index) {
      this.selectedElementIndex = this.templateElementsArray.length > 0 ? 0 : null;
    } else if (this.selectedElementIndex !== null && this.selectedElementIndex > index) {
      this.selectedElementIndex--;
    }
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
          icon: [el.icon || ''],
          data: [el.data || ''],
          src: [el.src || ''],
          fontSize: [el.fontSize || 20],
          fontWeight: [el.fontWeight || 'normal'],
          textAlign: [el.textAlign || 'left'],
          lineHeight: [el.lineHeight || 1.1],
          autoWrap: [el.autoWrap ?? true],
          ecc: [el.ecc || 'M'],
          rotation: [el.rotation || 0]
        })
      );
    });
    this.selectedElementIndex = 0;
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
      this.addVariableMapping('URL', urlCol, 'mikescarnivores.com');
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
      hostPrinterName: currentForm.hostPrinterName,
      mediaType: currentForm.mediaType || 'mark',
      printMethod: currentForm.printMethod || 'transfer',
      markHeight: parseFloat(currentForm.markHeight) ?? 0.12,
      markOffset: parseFloat(currentForm.markOffset) ?? 0.00,
      postPrintAction: currentForm.postPrintAction || 'tear',
      invertColors: !!currentForm.invertColors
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

      mediaType: val.mediaType || 'mark',
      printMethod: val.printMethod || 'transfer',
      markHeight: parseFloat(val.markHeight) ?? 0.12,
      markOffset: parseFloat(val.markOffset) ?? 0.00,
      postPrintAction: val.postPrintAction || 'tear',
      invertColors: !!val.invertColors,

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
