import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SettingsService, AppSettings, DEFAULT_SETTINGS, DEFAULT_TEMPLATE } from './settings.service';

describe('SettingsService', () => {
  let service: SettingsService;
  let httpTestingController: HttpTestingController;

  const mockCustomSettings: AppSettings = {
    dataSourceType: 'csvUrl',
    spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/abc123xyz/edit',
    spreadsheetId: 'abc123xyz',
    apiKey: '',
    sheetName: 'Plants',
    searchColumn: 'Common Name',
    printerType: 'network',
    hostIp: '10.0.0.25',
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
    variableMappings: [
      { variableName: 'PLANT_NAME', sheetColumn: 'Common Name', fallback: 'Default Plant' },
      { variableName: 'URL', sheetColumn: 'Link', fallback: 'https://example.com' }
    ],
    labelTemplate: DEFAULT_TEMPLATE
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        SettingsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(SettingsService);
    httpTestingController = TestBed.inject(HttpTestingController);

    // Handle the initial syncFromBackend GET call from constructor
    const initialReq = httpTestingController.expectOne('/api/config');
    initialReq.flush(DEFAULT_SETTINGS);
  });

  afterEach(() => {
    httpTestingController.verify();
    localStorage.clear();
  });

  it('should be created and return initial settings', () => {
    expect(service).toBeTruthy();
    expect(service.currentSettings).toBeTruthy();
    expect(service.currentSettings.hostPort).toBe(9100);
  });

  it('should save settings locally and notify subscribers', () => {
    service.saveSettings(mockCustomSettings, false);

    expect(service.currentSettings.hostIp).toBe('10.0.0.25');
    expect(service.currentSettings.sheetName).toBe('Plants');
    expect(service.currentSettings.variableMappings.length).toBe(2);
  });

  it('should sync settings to backend when syncRemote is true', () => {
    service.saveSettings(mockCustomSettings, true);

    const req = httpTestingController.expectOne('/api/config');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(mockCustomSettings);
    req.flush({ success: true });
  });

  it('should sync settings from server on syncFromServer()', () => {
    service.syncFromServer();

    const req = httpTestingController.expectOne('/api/config');
    expect(req.request.method).toBe('GET');
    req.flush(mockCustomSettings);

    expect(service.currentSettings.hostIp).toBe('10.0.0.25');
  });

  it('should extract spreadsheet ID correctly from URL or raw ID', () => {
    expect(service.extractSpreadsheetId('https://docs.google.com/spreadsheets/d/12345abc/edit#gid=0')).toBe('12345abc');
    expect(service.extractSpreadsheetId('rawId987')).toBe('rawId987');
  });
});
