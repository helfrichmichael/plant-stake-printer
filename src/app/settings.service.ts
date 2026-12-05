import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, tap, catchError, of } from 'rxjs';

export interface VariableMapping {
  variableName: string;
  sheetColumn: string;
  fallback?: string;
}

export interface LabelElement {
  id: string;
  type: 'text' | 'qrcode' | 'image' | 'icon' | 'barcode' | 'line';
  x: number;          // percentage 0-100
  y: number;          // percentage 0-100
  width?: number;     // percentage 0-100
  height?: number;    // percentage 0-100
  size?: number;      // for qr code
  text?: string;      // dynamic text / template string e.g. '{PLANT_NAME}' or 'Planted: {DATE}'
  icon?: string;      // Material icon name e.g. 'eco', 'local_florist'
  data?: string;      // dynamic data e.g. '{URL}'
  src?: string;       // image url / data uri
  fontSize?: number;  // in pt / px
  fontWeight?: string; // 'normal' | 'bold'
  fontFamily?: string;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  autoWrap?: boolean;
  ecc?: 'L' | 'M' | 'Q' | 'H';
  rotation?: number;  // 0 - 360 degrees
  valueMode?: 'dynamic' | 'static'; // 'dynamic' uses variable resolution, 'static' uses fixed staticValue
  staticValue?: string; // direct static value for text, url, or barcode
}

export interface LabelTemplate {
  id: string;
  name: string;
  widthInches: number;        // e.g. 4.0
  heightInches: number;       // e.g. 1.0
  dpi: number;                // e.g. 300
  shape?: 'stake' | 'rectangle'; // 'stake' (with pointed insertion tip) or 'rectangle'
  stakeCutoffPercent?: number; // percentage where pointed stake tip begins (e.g. 72, or 100 for no cutoff)
  elements: LabelElement[];
}

export interface AppSettings {
  organizationName?: string;
  printerModel?: string;
  dataSourceType?: 'googleApi' | 'csvUrl' | 'json';
  spreadsheetUrl?: string;
  spreadsheetId?: string;
  apiKey?: string;
  sheetName?: string;
  searchColumn?: string;

  // Printer settings
  printerType: 'network' | 'host' | 'browser';
  hostIp: string;
  hostPort: number;
  printerLanguage: 'tspl' | 'zpl' | 'raster' | 'escpos';
  hostPrinterName?: string;

  // Label physical specs
  labelWidth: number;
  labelHeight: number;
  dpi: number;
  gap: number;
  direction: number;
  darkness: number;
  speed: number;

  // Media & Stock Settings (TSC TX310)
  mediaType?: 'mark' | 'gap' | 'continuous';
  printMethod?: 'transfer' | 'direct';
  markHeight?: number;
  markOffset?: number;
  postPrintAction?: 'tear' | 'peel' | 'cut' | 'none';
  invertColors?: boolean;

  variableMappings: VariableMapping[];
  activeTemplateId?: string;
  templates?: LabelTemplate[];
  labelTemplate: LabelTemplate;
}

export const DEFAULT_TEMPLATE: LabelTemplate = {
  id: 'default_4x1',
  name: 'Default 4x1 Stake Label',
  widthInches: 4.0,
  heightInches: 1.0,
  dpi: 300,
  shape: 'stake',
  stakeCutoffPercent: 72,
  elements: [
    {
      id: 'brand_icon',
      type: 'icon',
      x: 3,
      y: 18,
      width: 16,
      height: 64,
      icon: 'eco',
      fontSize: 32,
      textAlign: 'center',
      rotation: 0,
      valueMode: 'static',
      staticValue: 'eco'
    },
    {
      id: 'plant_name_text',
      type: 'text',
      x: 22,
      y: 8,
      width: 49,
      height: 46,
      text: '{PLANT_NAME}',
      fontSize: 9,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.1,
      autoWrap: true,
      valueMode: 'dynamic'
    },
    {
      id: 'website_text',
      type: 'text',
      x: 22,
      y: 58,
      width: 49,
      height: 26,
      text: '{URL}',
      fontSize: 8,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.0,
      autoWrap: false,
      valueMode: 'dynamic'
    }
  ]
};

export const SEEDLING_TEMPLATE: LabelTemplate = {
  id: 'seedling_4x1',
  name: 'Seedling 4x1 Stake Label',
  widthInches: 4.0,
  heightInches: 1.0,
  dpi: 300,
  shape: 'stake',
  stakeCutoffPercent: 72,
  elements: [
    {
      id: 'brand_icon',
      type: 'icon',
      x: 3,
      y: 18,
      width: 16,
      height: 64,
      icon: 'eco',
      fontSize: 32,
      textAlign: 'center',
      rotation: 0,
      valueMode: 'static',
      staticValue: 'eco'
    },
    {
      id: 'plant_name_text',
      type: 'text',
      x: 22,
      y: 5,
      width: 49,
      height: 38,
      text: '{PLANT_NAME}',
      fontSize: 8.5,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.1,
      autoWrap: true,
      valueMode: 'dynamic'
    },
    {
      id: 'website_text',
      type: 'text',
      x: 22,
      y: 46,
      width: 49,
      height: 20,
      text: '{URL}',
      fontSize: 7.5,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.0,
      autoWrap: false,
      valueMode: 'dynamic'
    },
    {
      id: 'planted_date_text',
      type: 'text',
      x: 22,
      y: 68,
      width: 49,
      height: 20,
      text: 'Planted: {DATE}',
      fontSize: 7.5,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.0,
      autoWrap: false,
      valueMode: 'dynamic'
    }
  ]
};

export const DEFAULT_SETTINGS: AppSettings = {
  organizationName: 'My Greenhouse',
  printerModel: 'Thermal Label Printer',
  dataSourceType: 'googleApi',
  spreadsheetUrl: '',
  spreadsheetId: '',
  apiKey: '',
  sheetName: 'Sheet1',
  searchColumn: 'Name',
  printerType: 'network',
  hostIp: '192.168.1.100',
  hostPort: 9100,
  printerLanguage: 'tspl',
  hostPrinterName: '',
  labelWidth: 4.0,
  labelHeight: 1.0,
  dpi: 300,
  gap: 0.12,
  direction: 1,
  darkness: 10,
  speed: 4,
  mediaType: 'mark',
  printMethod: 'transfer',
  markHeight: 0.12,
  markOffset: 0.00,
  postPrintAction: 'tear',
  invertColors: true,
  variableMappings: [
    { variableName: 'PLANT_NAME', sheetColumn: 'Name', fallback: "Monstera Deliciosa 'Thai Constellation'" },
    { variableName: 'URL', sheetColumn: 'URL', fallback: 'example.com' },
    { variableName: 'DATE', sheetColumn: 'Date', fallback: 'Today' }
  ],
  activeTemplateId: 'default_4x1',
  templates: [DEFAULT_TEMPLATE, SEEDLING_TEMPLATE],
  labelTemplate: DEFAULT_TEMPLATE
};

const STORAGE_KEY = 'plant_stake_printer_settings';

@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private http = inject(HttpClient);
  private settingsSubject = new BehaviorSubject<AppSettings>(this.loadInitialSettings());
  private isSyncing = false;
  settings$ = this.settingsSubject.asObservable();

  constructor() {
    this.syncFromBackend();
  }

  get currentSettings(): AppSettings {
    return this.settingsSubject.value;
  }

  private loadInitialSettings(): AppSettings {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return this.normalizeSettings({
          ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
          ...parsed
        });
      } catch (e) {
        console.warn('Failed to parse localStorage settings, using defaults', e);
      }
    }
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }

  private normalizeSettings(settings: AppSettings): AppSettings {
    const templates = (settings.templates && settings.templates.length > 0)
      ? settings.templates.map(t => ({
          ...t,
          shape: t.shape || 'stake',
          stakeCutoffPercent: t.stakeCutoffPercent !== undefined ? t.stakeCutoffPercent : 72
        }))
      : [DEFAULT_TEMPLATE, SEEDLING_TEMPLATE];

    const activeTemplateId = settings.activeTemplateId || templates[0]?.id || DEFAULT_TEMPLATE.id;
    const activeTemplate = templates.find(t => t.id === activeTemplateId) || settings.labelTemplate || templates[0] || DEFAULT_TEMPLATE;

    return {
      ...settings,
      templates,
      activeTemplateId,
      labelTemplate: activeTemplate,
      labelWidth: activeTemplate.widthInches || settings.labelWidth || 4.0,
      labelHeight: activeTemplate.heightInches || settings.labelHeight || 1.0,
      dpi: activeTemplate.dpi || settings.dpi || 300,
      variableMappings: settings.variableMappings || DEFAULT_SETTINGS.variableMappings
    };
  }

  getActiveTemplate(settings?: AppSettings): LabelTemplate {
    const s = settings || this.currentSettings;
    if (s.templates && s.templates.length > 0) {
      const found = s.templates.find(t => t.id === s.activeTemplateId);
      if (found) return found;
    }
    return s.labelTemplate || DEFAULT_TEMPLATE;
  }

  switchActiveTemplate(templateId: string): Observable<any> {
    const templates = this.currentSettings.templates || [DEFAULT_TEMPLATE, SEEDLING_TEMPLATE];
    const target = templates.find(t => t.id === templateId);
    if (!target) return of({ success: false });

    const updated: AppSettings = {
      ...this.currentSettings,
      activeTemplateId: templateId,
      labelTemplate: target,
      labelWidth: target.widthInches,
      labelHeight: target.heightInches,
      dpi: target.dpi || 300
    };

    return this.updateSettings(updated);
  }

  saveOrUpdateTemplate(template: LabelTemplate): Observable<any> {
    let templates = [...(this.currentSettings.templates || [DEFAULT_TEMPLATE, SEEDLING_TEMPLATE])];
    const index = templates.findIndex(t => t.id === template.id);
    if (index >= 0) {
      templates[index] = template;
    } else {
      templates.push(template);
    }

    const updated: AppSettings = {
      ...this.currentSettings,
      templates,
      activeTemplateId: template.id,
      labelTemplate: template,
      labelWidth: template.widthInches,
      labelHeight: template.heightInches,
      dpi: template.dpi || 300
    };

    return this.updateSettings(updated);
  }

  duplicateTemplate(templateId: string): LabelTemplate {
    const current = this.currentSettings;
    const templates = current.templates || [DEFAULT_TEMPLATE, SEEDLING_TEMPLATE];
    const source = templates.find(t => t.id === templateId) || current.labelTemplate || DEFAULT_TEMPLATE;

    const newId = 'template_' + Date.now();
    const cloned: LabelTemplate = {
      ...JSON.parse(JSON.stringify(source)),
      id: newId,
      name: `${source.name} (Copy)`
    };

    this.saveOrUpdateTemplate(cloned).subscribe();
    return cloned;
  }

  deleteTemplate(templateId: string): Observable<any> {
    let templates = [...(this.currentSettings.templates || [DEFAULT_TEMPLATE, SEEDLING_TEMPLATE])];
    if (templates.length <= 1) {
      return of({ success: false, message: 'Cannot delete the last remaining template.' });
    }

    templates = templates.filter(t => t.id !== templateId);
    const newActive = templates[0];

    const updated: AppSettings = {
      ...this.currentSettings,
      templates,
      activeTemplateId: newActive.id,
      labelTemplate: newActive,
      labelWidth: newActive.widthInches,
      labelHeight: newActive.heightInches,
      dpi: newActive.dpi || 300
    };

    return this.updateSettings(updated);
  }

  syncFromServer(): void {
    this.syncFromBackend();
  }

  extractSpreadsheetId(urlOrId?: string): string {
    if (!urlOrId) return '';
    const trimmed = urlOrId.trim();
    const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (match) {
      return match[1];
    }
    return trimmed;
  }

  syncFromBackend(): void {
    if (this.isSyncing) return;
    this.isSyncing = true;
    this.http.get<AppSettings>('/api/config').pipe(
      catchError(err => {
        console.warn('Could not fetch /api/config from server, keeping local settings:', err);
        return of(null);
      })
    ).subscribe(serverConfig => {
      this.isSyncing = false;
      if (serverConfig && Object.keys(serverConfig).length > 0) {
        const merged = this.normalizeSettings({
          ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
          ...this.currentSettings,
          ...serverConfig
        });
        this.saveLocal(merged);
        this.settingsSubject.next(merged);
      }
    });
  }

  updateSettings(newSettings: Partial<AppSettings>): Observable<any> {
    const updated = this.normalizeSettings({
      ...this.currentSettings,
      ...newSettings
    });

    this.saveLocal(updated);
    this.settingsSubject.next(updated);

    return this.http.post('/api/config', updated).pipe(
      tap(() => console.info('Synchronized configuration with backend')),
      catchError(err => {
        console.warn('Failed to persist config to backend:', err);
        return of({ success: false, error: err });
      })
    );
  }

  saveSettings(settings: AppSettings, syncRemote: boolean = true): void {
    const normalized = this.normalizeSettings(settings);
    this.saveLocal(normalized);
    this.settingsSubject.next(normalized);
    if (syncRemote) {
      this.http.post('/api/config', normalized).pipe(
        catchError(err => {
          console.warn('Failed to persist config to backend:', err);
          return of({ success: false, error: err });
        })
      ).subscribe();
    }
  }

  resetDefaults(): void {
    this.updateSettings(JSON.parse(JSON.stringify(DEFAULT_SETTINGS))).subscribe();
  }

  saveTemplate(template: LabelTemplate): Observable<any> {
    return this.saveOrUpdateTemplate(template);
  }

  private saveLocal(settings: AppSettings): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      console.warn('Failed to save settings to localStorage', e);
    }
  }
}
