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
  x: number;          // percentage 0-100 or dots
  y: number;          // percentage 0-100 or dots
  width?: number;     // percentage 0-100
  height?: number;    // percentage 0-100
  size?: number;      // for qr code
  text?: string;      // e.g. '{PLANT_NAME}'
  icon?: string;      // Material icon name e.g. 'eco', 'local_florist'
  data?: string;      // e.g. '{URL}'
  src?: string;       // image url / data uri
  fontSize?: number;  // in pt / px
  fontWeight?: string; // 'normal' | 'bold'
  fontFamily?: string;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  autoWrap?: boolean;
  ecc?: 'L' | 'M' | 'Q' | 'H';
  rotation?: number;  // 0 - 360 degrees
}

export interface LabelTemplate {
  id: string;
  name: string;
  widthInches: number;   // e.g. 4.0
  heightInches: number;  // e.g. 1.0
  dpi: number;           // e.g. 300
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
  labelTemplate: LabelTemplate;
}

export const DEFAULT_TEMPLATE: LabelTemplate = {
  id: 'default_4x1',
  name: 'Default 4x1 Stake Label',
  widthInches: 4.0,
  heightInches: 1.0,
  dpi: 300,
  elements: [
    {
      id: 'logo_img',
      type: 'image',
      x: 3,
      y: 1,
      width: 19,
      height: 84,
      src: 'assets/mikes_carnivores_stamp.svg',
      rotation: 270
    },
    {
      id: 'plant_name_text',
      type: 'text',
      x: 24,
      y: 5.2,
      width: 48.1,
      height: 46,
      text: '{PLANT_NAME}',
      fontSize: 9,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.1,
      autoWrap: true
    },
    {
      id: 'website_text',
      type: 'text',
      x: 23.9,
      y: 56.1,
      width: 48.1,
      height: 26,
      text: '{URL}',
      fontSize: 8,
      fontWeight: 'bold',
      textAlign: 'left',
      lineHeight: 1.0,
      autoWrap: false
    }
  ]
};

export const DEFAULT_SETTINGS: AppSettings = {
  organizationName: "Mike's Carnivores",
  printerModel: 'Thermal TX310',
  dataSourceType: 'googleApi',
  spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/1-DotBm-dcIWeq0gp8zIL8aejQ1NZqaJ7sQOWZKh7EN4/edit?gid=0#gid=0',
  spreadsheetId: '1-DotBm-dcIWeq0gp8zIL8aejQ1NZqaJ7sQOWZKh7EN4',
  apiKey: '',
  sheetName: 'Sheet1',
  searchColumn: 'Name',
  printerType: 'network',
  hostIp: '10.0.0.20',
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
    { variableName: 'URL', sheetColumn: 'URL', fallback: 'mikescarnivores.com' }
  ],
  labelTemplate: DEFAULT_TEMPLATE
};

const STORAGE_KEY = 'plant_stake_printer_settings';

@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private http = inject(HttpClient);
  private settingsSubject = new BehaviorSubject<AppSettings>(this.loadInitialSettings());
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
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          labelTemplate: parsed.labelTemplate || DEFAULT_TEMPLATE,
          variableMappings: parsed.variableMappings || DEFAULT_SETTINGS.variableMappings
        };
      } catch (e) {
        console.warn('Failed to parse localStorage settings, using defaults', e);
      }
    }
    return DEFAULT_SETTINGS;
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
    this.http.get<AppSettings>('/api/config').pipe(
      catchError(err => {
        console.warn('Could not fetch /api/config from server, keeping local settings:', err);
        return of(null);
      })
    ).subscribe(serverConfig => {
      if (serverConfig && Object.keys(serverConfig).length > 0) {
        const merged: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...this.currentSettings,
          ...serverConfig,
          labelTemplate: serverConfig.labelTemplate || this.currentSettings.labelTemplate || DEFAULT_TEMPLATE,
          variableMappings: serverConfig.variableMappings || this.currentSettings.variableMappings || DEFAULT_SETTINGS.variableMappings
        };
        this.saveLocal(merged);
        this.settingsSubject.next(merged);
      }
    });
  }

  updateSettings(newSettings: Partial<AppSettings>): Observable<any> {
    const updated: AppSettings = {
      ...this.currentSettings,
      ...newSettings
    };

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
    this.saveLocal(settings);
    this.settingsSubject.next(settings);
    if (syncRemote) {
      this.http.post('/api/config', settings).subscribe();
    }
  }

  resetDefaults(): void {
    this.updateSettings(DEFAULT_SETTINGS).subscribe();
  }

  saveTemplate(template: LabelTemplate): Observable<any> {
    return this.updateSettings({ labelTemplate: template });
  }

  private saveLocal(settings: AppSettings): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      console.warn('Failed to save settings to localStorage', e);
    }
  }
}
