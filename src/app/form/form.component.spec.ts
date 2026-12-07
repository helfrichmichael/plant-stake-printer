import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormComponent, ConfirmationDialog, PrintConfirmationDialog } from './form.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { GoogleSheetsService } from '../google-sheets.service';
import { SettingsService, AppSettings, DEFAULT_SETTINGS, DEFAULT_TEMPLATE } from '../settings.service';
import { PrinterService } from '../printer.service';
import { LabelRendererService } from '../label-renderer.service';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { of } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

describe('FormComponent', () => {
  let component: FormComponent;
  let fixture: ComponentFixture<FormComponent>;
  let mockGoogleSheetsService: jasmine.SpyObj<GoogleSheetsService>;
  let mockPrinterService: jasmine.SpyObj<PrinterService>;
  let mockLabelRendererService: jasmine.SpyObj<LabelRendererService>;
  let mockMatDialog: jasmine.SpyObj<MatDialog>;
  let mockMatDialogRef: jasmine.SpyObj<MatDialogRef<ConfirmationDialog>>;
  let settingsService: SettingsService;
  let httpTestingController: HttpTestingController;

  const mockSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    printerType: 'network',
    hostIp: '10.0.0.20',
    hostPort: 9100,
    searchColumn: 'Plant Name',
    variableMappings: [
      { variableName: 'PLANT_NAME', sheetColumn: 'Plant Name', fallback: "Monstera Deliciosa 'Thai Constellation'" },
      { variableName: 'URL', sheetColumn: 'URL', fallback: 'https://mikescarnivores.com' }
    ],
    labelTemplate: DEFAULT_TEMPLATE
  };

  const mockSheetData = {
    headers: ['Plant Name', 'URL', 'Care'],
    rows: [
      { 'Plant Name': 'Monstera Deliciosa', 'URL': 'https://monstera.com', 'Care': 'Medium' },
      { 'Plant Name': 'Pothos', 'URL': 'https://pothos.com', 'Care': 'Low' },
      { 'Plant Name': 'Snake Plant', 'URL': 'https://snake.com', 'Care': 'Low' }
    ]
  };

  beforeEach(async () => {
    mockGoogleSheetsService = jasmine.createSpyObj('GoogleSheetsService', ['fetchSheetData']);
    mockGoogleSheetsService.fetchSheetData.and.returnValue(of(mockSheetData));

    mockPrinterService = jasmine.createSpyObj('PrinterService', ['printLabel', 'testPrint', 'getHostPrinters']);
    mockPrinterService.printLabel.and.returnValue(of({ success: true, message: 'Printed 1 label' }));

    mockLabelRendererService = jasmine.createSpyObj('LabelRendererService', ['renderLabel', 'getFormattedTodayDate']);
    mockLabelRendererService.getFormattedTodayDate.and.returnValue('Sep 5, 2026');
    mockLabelRendererService.renderLabel.and.returnValue(Promise.resolve({
      svgMarkup: '',
      dataUrl: 'data:image/png;base64,mock',
      widthDots: 1200,
      heightDots: 300,
      widthBytes: 150,
      bitmapBase64: 'mockbase64'
    }));

    mockMatDialog = jasmine.createSpyObj('MatDialog', ['open']);
    mockMatDialogRef = jasmine.createSpyObj('MatDialogRef', ['afterClosed', 'close']);

    await TestBed.configureTestingModule({
      imports: [FormComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GoogleSheetsService, useValue: mockGoogleSheetsService },
        { provide: PrinterService, useValue: mockPrinterService },
        { provide: LabelRendererService, useValue: mockLabelRendererService },
        { provide: MatDialog, useValue: mockMatDialog }
      ]
    }).compileComponents();

    httpTestingController = TestBed.inject(HttpTestingController);
    settingsService = TestBed.inject(SettingsService);
    settingsService.saveSettings(mockSettings, false);

    fixture = TestBed.createComponent(FormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    const configReqs = httpTestingController.match('/api/config');
    configReqs.forEach(r => r.flush(mockSettings));
    const historyReqs = httpTestingController.match('/api/history');
    historyReqs.forEach(r => r.flush([]));
    httpTestingController.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('Form Initialization and Default Values', () => {
    it('should initialize the form with controls from variable mappings', () => {
      expect(component.plantLabelForm.get('copies')?.value).toBe(1);
      expect(component.plantLabelForm.get('plantName')?.value).toBe("Monstera Deliciosa 'Thai Constellation'");
      expect(component.plantLabelForm.get('url')?.value).toBe('https://mikescarnivores.com');
    });

    it('should validate form controls', () => {
      const copiesControl = component.plantLabelForm.get('copies');
      const plantNameControl = component.plantLabelForm.get('plantName');
      const urlControl = component.plantLabelForm.get('url');

      copiesControl?.setValue(null);
      plantNameControl?.setValue('');
      urlControl?.setValue('');
      expect(copiesControl?.valid).toBeFalse();
      expect(plantNameControl?.valid).toBeFalse();
      expect(urlControl?.valid).toBeFalse();

      copiesControl?.setValue(0);
      expect(copiesControl?.valid).toBeFalse();

      copiesControl?.setValue(5);
      expect(copiesControl?.valid).toBeTrue();
    });

    it('should fetch plant rows on init', () => {
      expect(mockGoogleSheetsService.fetchSheetData).toHaveBeenCalled();
      expect(component.plantList?.length).toBe(3);
    });
  });

  describe('Autocomplete Filtering', () => {
    it('should filter plant list based on search term', (done: DoneFn) => {
      fixture.detectChanges();

      let emissionCount = 0;
      component.filteredOptions?.subscribe(filtered => {
        emissionCount++;
        if (emissionCount === 1) {
          expect(filtered.length).toBe(3);
        } else if (emissionCount === 2) {
          expect(filtered.length).toBe(1);
          expect(filtered[0]['Plant Name']).toBe('Pothos');
          done();
        }
      });

      component.autocompleteFormControl.setValue('th');
    });
  });

  describe('Option Selection', () => {
    it('should patch form values when onOptionSelected is triggered', () => {
      fixture.detectChanges();
      const mockEvent = {
        option: {
          value: 'Pothos'
        }
      } as MatAutocompleteSelectedEvent;

      component.onOptionSelected(mockEvent);

      expect(component.plantLabelForm.get('plantName')?.value).toBe('Pothos');
      expect(component.plantLabelForm.get('url')?.value).toBe('https://pothos.com');
    });
  });

  describe('Printing Labels', () => {
    it('should call printerService.printLabel when printLabel is called', () => {
      fixture.detectChanges();
      component.plantLabelForm.patchValue({
        copies: 3,
        plantName: 'Orchid',
        url: 'https://orchid.org'
      });

      component.printLabel();

      expect(mockPrinterService.printLabel).toHaveBeenCalledWith(
        component.currentSettings.labelTemplate,
        jasmine.objectContaining({ PLANT_NAME: 'Orchid', URL: 'https://orchid.org' }),
        3,
        component.currentSettings
      );
    });
  });

  describe('Dialog Interaction', () => {
    it('should open confirmation dialog and print if user confirms', () => {
      fixture.detectChanges();
      spyOn(component, 'printLabel');
      mockMatDialogRef.afterClosed.and.returnValue(of('print'));
      mockMatDialog.open.and.returnValue(mockMatDialogRef);

      component.openDialog();

      expect(mockMatDialog.open).toHaveBeenCalledWith(ConfirmationDialog, {
        width: '480px',
        data: {
          previewImage: component.previewDataUrl,
          copies: component.plantLabelForm.get('copies')?.value,
          plantName: component.plantLabelForm.get('plantName')?.value,
          url: component.plantLabelForm.get('url')?.value,
          variables: jasmine.any(Object),
          settings: component.currentSettings
        }
      });
      expect(component.printLabel).toHaveBeenCalled();
    });
  });

  describe('Recent Prints History', () => {
    it('should apply a recent print item to the form', () => {
      fixture.detectChanges();
      const mockItem = {
        id: '123',
        timestamp: new Date().toISOString(),
        plantName: 'Nepenthes Rajah',
        url: 'https://carnivores.org',
        copies: 3,
        variables: {
          PLANT_NAME: 'Nepenthes Rajah',
          URL: 'https://carnivores.org'
        }
      };

      component.applyRecentPrint(mockItem);

      expect(component.plantLabelForm.get('plantName')?.value).toBe('Nepenthes Rajah');
      expect(component.plantLabelForm.get('url')?.value).toBe('https://carnivores.org');
      expect(component.plantLabelForm.get('copies')?.value).toBe(3);
    });

    it('should open confirmation dialog template and clear history when confirmed', () => {
      fixture.detectChanges();
      spyOn(component.historyService, 'clearHistory');
      mockMatDialogRef.afterClosed.and.returnValue(of(true));
      mockMatDialog.open.and.returnValue(mockMatDialogRef);

      component.clearHistory();

      expect(mockMatDialog.open).toHaveBeenCalledWith(component.clearHistoryDialog, {
        width: '400px',
        maxWidth: '92vw'
      });
      expect(component.historyService.clearHistory).toHaveBeenCalled();
    });

    it('should open confirmation dialog template and NOT clear history when cancelled', () => {
      fixture.detectChanges();
      spyOn(component.historyService, 'clearHistory');
      mockMatDialogRef.afterClosed.and.returnValue(of(false));
      mockMatDialog.open.and.returnValue(mockMatDialogRef);

      component.clearHistory();

      expect(mockMatDialog.open).toHaveBeenCalledWith(component.clearHistoryDialog, {
        width: '400px',
        maxWidth: '92vw'
      });
      expect(component.historyService.clearHistory).not.toHaveBeenCalled();
    });
  });

  describe('Template Switching and Dynamic Fields', () => {
    it('should switch templates, preserve entered plant values, and not re-fetch sheet', () => {
      fixture.detectChanges();
      mockGoogleSheetsService.fetchSheetData.calls.reset();
      spyOn(settingsService, 'switchActiveTemplate').and.callThrough();

      component.plantLabelForm.patchValue({
        plantName: 'Nepenthes Villosa',
        url: 'https://example.com/villosa',
        copies: 4
      });

      component.switchTemplate('seedling_4x1');
      expect(settingsService.switchActiveTemplate).toHaveBeenCalledWith('seedling_4x1');

      // Entered values should be preserved across template switches
      expect(component.plantLabelForm.get('plantName')?.value).toBe('Nepenthes Villosa');
      expect(component.plantLabelForm.get('url')?.value).toBe('https://example.com/villosa');
      expect(component.plantLabelForm.get('copies')?.value).toBe(4);

      // Should not trigger an unnecessary Google Sheet refetch when only template changed
      expect(mockGoogleSheetsService.fetchSheetData).not.toHaveBeenCalled();

      // Check that DATE field is generated for seedling template
      const dateField = component.activeDynamicFields.find(f => f.variableName === 'DATE');
      expect(dateField).toBeTruthy();
      expect(dateField?.isDate).toBeTrue();
      expect(component.plantLabelForm.get('DATE')).toBeTruthy();
    });

    it('should set today date when setTodayDate is called', () => {
      fixture.detectChanges();
      component.switchTemplate('seedling_4x1');

      component.setTodayDate('DATE');
      const dateVal = component.plantLabelForm.get('DATE')?.value;
      expect(dateVal).toBeTruthy();
      expect(typeof dateVal).toBe('string');
    });

    it('should report correct shape and cutoff percentage', () => {
      expect(component.templateShape).toBe('stake');
      expect(component.stakeCutoffPercent).toBe(72);
    });

    it('should only render form fields for variables used in the active template', () => {
      settingsService.saveSettings({
        ...mockSettings,
        activeTemplateId: 'default_4x1',
        variableMappings: [
          { variableName: 'PLANT_NAME', sheetColumn: 'Name', fallback: "Monstera Deliciosa 'Thai Constellation'" },
          { variableName: 'URL', sheetColumn: 'URL', fallback: 'example.com' },
          { variableName: 'DATE', sheetColumn: 'Date', fallback: 'Today' },
          { variableName: 'BATCH', sheetColumn: 'Batch', fallback: 'B-01' }
        ]
      }, false);

      // Default 4x1 template does not use {DATE} or {BATCH}
      expect(component.activeDynamicFields.map(f => f.variableName)).toEqual(['PLANT_NAME', 'URL']);
      expect(component.plantLabelForm.get('DATE')).toBeNull();
      expect(component.plantLabelForm.get('BATCH')).toBeNull();

      // Switching to Seedling 4x1 adds {DATE} using the configured mapping label, while keeping unused {BATCH} hidden
      component.switchTemplate('seedling_4x1');
      const dateField = component.activeDynamicFields.find(f => f.variableName === 'DATE');
      expect(dateField).toBeTruthy();
      expect(dateField?.label).toBe('Date');
      expect(component.plantLabelForm.get('DATE')).toBeTruthy();
      expect(component.plantLabelForm.get('BATCH')).toBeNull();

      // Switching back to Default 4x1 removes {DATE} again
      component.switchTemplate('default_4x1');
      expect(component.activeDynamicFields.map(f => f.variableName)).toEqual(['PLANT_NAME', 'URL']);
      expect(component.plantLabelForm.get('DATE')).toBeNull();
    });
  });
});

describe('ConfirmationDialog', () => {
  let component: ConfirmationDialog;
  let fixture: ComponentFixture<ConfirmationDialog>;
  let mockMatDialogRef: jasmine.SpyObj<MatDialogRef<ConfirmationDialog>>;

  const mockDialogData = {
    previewImage: 'data:image/png;base64,mock',
    copies: 5,
    plantName: 'Fern',
    url: 'https://fern.com',
    variables: {
      PLANT_NAME: 'Fern',
      URL: 'https://fern.com',
      PRICE: '$12'
    },
    settings: DEFAULT_SETTINGS
  };

  beforeEach(async () => {
    mockMatDialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [ConfirmationDialog],
      providers: [
        { provide: MatDialogRef, useValue: mockMatDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: mockDialogData }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ConfirmationDialog);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and assign data properties and variable entries', () => {
    expect(component).toBeTruthy();
    expect(component.copies).toBe(5);
    expect(component.previewImage).toBe('data:image/png;base64,mock');
    expect(component.variableEntries.length).toBe(3);
    expect(component.variableEntries[0]).toEqual({ key: 'PLANT_NAME', value: 'Fern' });
  });

  it('should close dialog with "print" when print() is called', () => {
    component.print();
    expect(mockMatDialogRef.close).toHaveBeenCalledWith('print');
  });
});
