import { Component, OnInit, OnDestroy, inject, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormGroup, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatGridListModule } from '@angular/material/grid-list';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, startWith, map, Subscription, debounceTime } from 'rxjs';

import { GoogleSheetsService } from '../google-sheets.service';
import { SettingsService, AppSettings, VariableMapping } from '../settings.service';
import { PrintHistoryService, PrintHistoryItem } from '../print-history.service';
import { PrinterService, PrintResponse } from '../printer.service';
import { LabelRendererService, RenderResult } from '../label-renderer.service';
import { SettingsDialogComponent } from '../settings-dialog/settings-dialog.component';

@Component({
  selector: 'app-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatGridListModule,
    MatSelectModule,
    MatInputModule,
    MatFormFieldModule,
    MatButtonModule,
    MatAutocompleteModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule
  ],
  templateUrl: './form.component.html',
  styleUrl: './form.component.scss'
})
export class FormComponent implements OnInit, OnDestroy {
  readonly dialog = inject(MatDialog);
  readonly googleSheets = inject(GoogleSheetsService);
  readonly settingsService = inject(SettingsService);
  readonly historyService = inject(PrintHistoryService);
  readonly printerService = inject(PrinterService);
  readonly labelRenderer = inject(LabelRendererService);

  plantList?: Record<string, string>[];
  plantLabelForm: FormGroup = new FormGroup({
    copies: new FormControl(1, [Validators.required, Validators.pattern('^[0-9]*$')]),
    plantName: new FormControl("Monstera Deliciosa 'Thai Constellation'", [Validators.required]),
    url: new FormControl('mikescarnivores.com', [Validators.required])
  });

  autocompleteFormControl = new FormControl();
  filteredOptions?: Observable<Record<string, string>[]>;

  currentSettings: AppSettings = this.settingsService.currentSettings;
  detectedHeaders: string[] = [];
  
  previewDataUrl: string = '';
  isPreviewLoading = false;
  previewError: string | null = null;
  recentPrints: PrintHistoryItem[] = [];

  isPrinting = false;
  printStatusMessage: string | null = null;
  printStatusType: 'success' | 'error' | null = null;

  activeDynamicFields: Array<{
    controlName: string;
    variableName: string;
    label: string;
    icon: string;
    isDate?: boolean;
    placeholder?: string;
  }> = [];

  private settingsSub?: Subscription;
  private formSub?: Subscription;
  private historySub?: Subscription;

  get searchColumn(): string {
    const configured = this.currentSettings.searchColumn || 'Plant Name';
    if (this.detectedHeaders.length > 0 && !this.detectedHeaders.includes(configured)) {
      const match = this.detectedHeaders.find(h => h.toLowerCase() === configured.toLowerCase());
      return match || this.detectedHeaders[0];
    }
    return configured;
  }

  get variableMappings(): VariableMapping[] {
    return this.currentSettings.variableMappings || [];
  }

  get templates(): any[] {
    return this.currentSettings.templates && this.currentSettings.templates.length > 0
      ? this.currentSettings.templates
      : [this.activeTemplate];
  }

  get activeTemplateId(): string {
    return this.currentSettings.activeTemplateId || this.activeTemplate.id || 'default_4x1';
  }

  get activeTemplate() {
    return this.settingsService.getActiveTemplate(this.currentSettings);
  }

  get templateShape(): string {
    return this.activeTemplate.shape || 'stake';
  }

  get stakeCutoffPercent(): number {
    return this.activeTemplate.stakeCutoffPercent !== undefined ? this.activeTemplate.stakeCutoffPercent : 72;
  }

  ngOnInit(): void {
    this.settingsSub = this.settingsService.settings$.subscribe(settings => {
      this.currentSettings = settings;
      this.rebuildForm();
      this.loadPlantList();
      this.updateLivePreview();
    });

    this.historySub = this.historyService.history$.subscribe(history => {
      this.recentPrints = history;
    });
  }

  ngOnDestroy(): void {
    this.settingsSub?.unsubscribe();
    this.formSub?.unsubscribe();
    this.historySub?.unsubscribe();
  }

  switchTemplate(templateId: string): void {
    this.settingsService.switchActiveTemplate(templateId).subscribe();
  }

  setTodayDate(controlName: string): void {
    const today = this.labelRenderer.getFormattedTodayDate();
    this.plantLabelForm.get(controlName)?.setValue(today);
  }

  rebuildForm(): void {
    const template = this.activeTemplate;
    const group: Record<string, FormControl> = {
      copies: new FormControl(1, [Validators.required, Validators.pattern('^[0-9]*$')])
    };

    const foundVariables = new Set<string>();

    // 1. Scan dynamic elements in the active template
    (template.elements || []).forEach(el => {
      if (el.valueMode !== 'static') {
        const textToScan = (el.text || '') + ' ' + (el.data || '');
        const matches = textToScan.matchAll(/\{([A-Za-z0-9_]+)\}/g);
        for (const match of matches) {
          foundVariables.add(match[1]);
        }
      }
    });

    // 2. Also incorporate configured variableMappings
    this.variableMappings.forEach(m => {
      if (m.variableName) {
        foundVariables.add(m.variableName);
      }
    });

    // Always guarantee PLANT_NAME and URL exist
    foundVariables.add('PLANT_NAME');
    foundVariables.add('URL');

    this.activeDynamicFields = [];

    foundVariables.forEach(varName => {
      const mapping = this.variableMappings.find(m => m.variableName === varName);
      const fallbackVal = mapping?.fallback || '';

      if (varName === 'PLANT_NAME') {
        const defaultName = fallbackVal || "Monstera Deliciosa 'Thai Constellation'";
        group['plantName'] = new FormControl(defaultName, [Validators.required]);
        this.activeDynamicFields.push({
          controlName: 'plantName',
          variableName: 'PLANT_NAME',
          label: mapping?.sheetColumn || 'Plant Name',
          icon: 'badge',
          placeholder: "e.g. Dionaea Muscipula 'Akai Ryu'"
        });
      } else if (varName === 'URL') {
        const defaultUrl = fallbackVal || 'mikescarnivores.com';
        group['url'] = new FormControl(defaultUrl, [Validators.required]);
        this.activeDynamicFields.push({
          controlName: 'url',
          variableName: 'URL',
          label: mapping?.sheetColumn || 'URL / QR Link',
          icon: 'qr_code',
          placeholder: 'https://mikescarnivores.com'
        });
      } else if (varName === 'DATE' || varName === 'TODAY' || varName.includes('DATE') || varName.includes('PLANTED')) {
        const todayStr = this.labelRenderer.getFormattedTodayDate();
        const defaultDate = fallbackVal && fallbackVal !== 'Today' ? fallbackVal : todayStr;
        group[varName] = new FormControl(defaultDate, [Validators.required]);
        this.activeDynamicFields.push({
          controlName: varName,
          variableName: varName,
          label: mapping?.sheetColumn || 'Planted / Potting Date',
          icon: 'calendar_today',
          isDate: true,
          placeholder: todayStr
        });
      } else {
        group[varName] = new FormControl(fallbackVal, [Validators.required]);
        this.activeDynamicFields.push({
          controlName: varName,
          variableName: varName,
          label: mapping?.sheetColumn || varName,
          icon: 'edit_note',
          placeholder: fallbackVal || `Enter ${varName}`
        });
      }
    });

    this.formSub?.unsubscribe();
    this.plantLabelForm = new FormGroup(group);

    this.formSub = this.plantLabelForm.valueChanges.pipe(debounceTime(150)).subscribe(() => {
      this.updateLivePreview();
    });

    this.updateLivePreview();
  }

  loadPlantList(): void {
    this.googleSheets.fetchSheetData(this.currentSettings).subscribe({
      next: (data) => {
        this.detectedHeaders = data.headers;
        this.plantList = data.rows;
        this.setupAutocomplete();
      },
      error: (err) => {
        console.warn('Failed to load plant list from sheet:', err);
        this.detectedHeaders = [];
        this.plantList = [];
        this.setupAutocomplete();
      }
    });
  }

  setupAutocomplete(): void {
    this.filteredOptions = this.autocompleteFormControl.valueChanges.pipe(
      startWith(''),
      map(value => this.filterValues(value || ''))
    );
  }

  private filterValues(value: string): Record<string, string>[] {
    const filterValue = value.toLowerCase();
    if (!this.plantList || this.plantList.length === 0) {
      return [];
    }

    const searchCol = this.searchColumn;
    const filtered = this.plantList.filter(row => {
      const cellVal = this.resolveRowValue(row, searchCol, 'PLANT_NAME', Object.values(row)[0] || '');
      return cellVal.toLowerCase().includes(filterValue);
    });

    return filtered.sort((a, b) => {
      const valA = this.resolveRowValue(a, searchCol, 'PLANT_NAME', Object.values(a)[0] || '');
      const valB = this.resolveRowValue(b, searchCol, 'PLANT_NAME', Object.values(b)[0] || '');
      return valA.localeCompare(valB);
    });
  }

  getDisplayValue(row: Record<string, string>): string {
    return this.resolveRowValue(row, this.searchColumn, 'PLANT_NAME', Object.values(row)[0] || '');
  }

  resolveRowValue(row: Record<string, string>, sheetColumnName: string, variableName: string, fallback: string = ''): string {
    if (!row) return fallback;

    if (row[sheetColumnName] !== undefined && row[sheetColumnName] !== '') {
      return row[sheetColumnName];
    }

    const normalizedTarget = (sheetColumnName || '').trim().toLowerCase();
    for (const key of Object.keys(row)) {
      if (key.trim().toLowerCase() === normalizedTarget && row[key] !== '') {
        return row[key];
      }
    }

    if (variableName === 'PLANT_NAME' || variableName.includes('NAME') || variableName.includes('TITLE')) {
      const searchCol = this.searchColumn;
      if (row[searchCol] !== undefined && row[searchCol] !== '') {
        return row[searchCol];
      }
      for (const candidate of ['Name', 'Plant Name', 'Plant', 'Title', 'Item', 'Item Name']) {
        for (const k of Object.keys(row)) {
          if (k.trim().toLowerCase() === candidate.toLowerCase() && row[k] !== '') {
            return row[k];
          }
        }
      }
    }

    if (variableName === 'URL' || variableName.includes('URL') || variableName.includes('LINK')) {
      for (const candidate of ['URL', 'Link', 'QR', 'Website', 'Web', 'Link URL']) {
        for (const k of Object.keys(row)) {
          if (k.trim().toLowerCase() === candidate.toLowerCase() && row[k] !== '') {
            return row[k];
          }
        }
      }
      for (const val of Object.values(row)) {
        if (typeof val === 'string' && (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('www.'))) {
          return val;
        }
      }
    }

    if (variableName === 'DATE' || variableName === 'TODAY' || variableName.includes('DATE') || variableName.includes('PLANTED')) {
      for (const candidate of ['Date', 'Planted', 'Planted Date', 'Potting Date', 'Potted', 'Sow Date']) {
        for (const k of Object.keys(row)) {
          if (k.trim().toLowerCase() === candidate.toLowerCase() && row[k] !== '') {
            return row[k];
          }
        }
      }
      return this.labelRenderer.getFormattedTodayDate();
    }

    for (const k of Object.keys(row)) {
      if (k.trim().toLowerCase() === variableName.trim().toLowerCase() && row[k] !== '') {
        return row[k];
      }
    }

    return fallback;
  }

  getVariablesPayload(): Record<string, string> {
    const variables: Record<string, string> = {};

    this.activeDynamicFields.forEach(field => {
      const ctrl = this.plantLabelForm.get(field.controlName);
      let val = ctrl ? ctrl.value : '';
      if (field.isDate && (!val || val === 'Today')) {
        val = this.labelRenderer.getFormattedTodayDate();
      }
      variables[field.variableName] = val !== null && val !== undefined ? String(val) : '';
    });

    if (!variables['PLANT_NAME']) {
      variables['PLANT_NAME'] = `${this.plantLabelForm.get('plantName')?.value || 'Plant Name'}`;
    }
    if (!variables['URL']) {
      variables['URL'] = `${this.plantLabelForm.get('url')?.value || 'https://mikescarnivores.com'}`;
    }
    if (!variables['DATE']) {
      variables['DATE'] = this.labelRenderer.getFormattedTodayDate();
    }

    return variables;
  }

  updateLivePreview(): void {
    if (!this.plantLabelForm) return;
    this.isPreviewLoading = true;
    this.previewError = null;

    const template = this.activeTemplate;
    const variables = this.getVariablesPayload();

    this.labelRenderer.renderLabel(template, variables).then(result => {
      this.previewDataUrl = result.dataUrl;
      this.isPreviewLoading = false;
    }).catch(err => {
      console.warn('Label render error:', err);
      this.previewError = 'Could not render label preview';
      this.isPreviewLoading = false;
    });
  }

  onOptionSelected(event: MatAutocompleteSelectedEvent): void {
    const selectedTitle = event.option.value;
    const matchedRow = this.plantList?.find(row => this.getDisplayValue(row) === selectedTitle);

    if (matchedRow) {
      const patchObj: Record<string, any> = {};

      this.variableMappings.forEach(mapping => {
        const rowVal = this.resolveRowValue(matchedRow, mapping.sheetColumn, mapping.variableName, mapping.fallback || '');
        if (mapping.variableName === 'PLANT_NAME' && this.plantLabelForm.get('plantName')) {
          patchObj['plantName'] = rowVal;
        } else if (mapping.variableName === 'URL' && this.plantLabelForm.get('url')) {
          patchObj['url'] = rowVal;
        } else if (this.plantLabelForm.get(mapping.variableName)) {
          patchObj[mapping.variableName] = rowVal;
        }
      });

      if (this.variableMappings.length === 0) {
        patchObj['plantName'] = this.resolveRowValue(matchedRow, 'Plant Name', 'PLANT_NAME', selectedTitle);
        patchObj['url'] = this.resolveRowValue(matchedRow, 'URL', 'URL', '');
      }

      this.plantLabelForm.patchValue(patchObj);
      this.updateLivePreview();
    }
  }

  applyRecentPrint(item: PrintHistoryItem): void {
    const patchObj: Record<string, any> = {
      copies: item.copies || 1
    };

    if (this.plantLabelForm.get('plantName')) {
      patchObj['plantName'] = item.variables['PLANT_NAME'] || item.plantName;
    }
    if (this.plantLabelForm.get('url')) {
      patchObj['url'] = item.variables['URL'] || item.url;
    }

    if (item.variables) {
      Object.entries(item.variables).forEach(([k, v]) => {
        if (this.plantLabelForm.get(k)) {
          patchObj[k] = v;
        }
      });
    }

    this.plantLabelForm.patchValue(patchObj);
    this.updateLivePreview();
  }

  clearHistory(): void {
    this.historyService.clearHistory();
  }

  formatTime(isoString: string): string {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);

      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  }

  openSettings(): void {
    this.dialog.open(SettingsDialogComponent, {
      width: '740px',
      maxWidth: '96vw'
    });
  }

  openDialog(): void {
    const variables = this.getVariablesPayload();
    const copies = this.plantLabelForm.get('copies')?.value || 1;
    const primaryTitle = variables['PLANT_NAME'] || Object.values(variables)[0] || 'Plant Label';
    const primaryUrl = variables['URL'] || '';

    const dialogRef = this.dialog.open(ConfirmationDialog, {
      width: '480px',
      data: {
        previewImage: this.previewDataUrl,
        copies,
        plantName: primaryTitle,
        url: primaryUrl,
        variables,
        settings: this.currentSettings
      }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result === 'print') {
        this.printLabel();
      }
    });
  }

  printLabel(): void {
    const copies = this.plantLabelForm.get('copies')?.value || 1;
    const variables = this.getVariablesPayload();
    const primaryTitle = variables['PLANT_NAME'] || Object.values(variables)[0] || 'Plant Label';
    const primaryUrl = variables['URL'] || '';

    this.isPrinting = true;
    this.printStatusMessage = null;
    this.printStatusType = null;

    // Record in print history
    this.historyService.addEntry({
      plantName: primaryTitle,
      url: primaryUrl,
      copies,
      variables
    });

    const template = this.activeTemplate;
    this.printerService.printLabel(template, variables, copies, this.currentSettings).subscribe({
      next: (res: PrintResponse) => {
        this.isPrinting = false;
        if (res.success) {
          this.printStatusType = 'success';
          this.printStatusMessage = res.message || `Printed ${copies} stake label(s) successfully!`;
        } else {
          this.printStatusType = 'error';
          this.printStatusMessage = res.error || 'Print failed. Check printer IP / connection.';
        }
      },
      error: (err) => {
        this.isPrinting = false;
        this.printStatusType = 'error';
        this.printStatusMessage = err.message || 'Network error communicating with printer.';
      }
    });
  }
}

@Component({
  selector: 'confirmation-dialog',
  templateUrl: 'confirmation-dialog.html',
  styleUrl: './confirmation-dialog.scss',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatDialogModule, MatIconModule, MatProgressSpinnerModule]
})
export class ConfirmationDialog {
  copies: number;
  previewImage?: string;
  plantName: string;
  url: string;
  variables: Record<string, string>;
  settings: AppSettings;
  readonly dialogRef = inject(MatDialogRef<ConfirmationDialog>);

  constructor(@Inject(MAT_DIALOG_DATA) public data: {
    previewImage: string;
    copies: number;
    plantName: string;
    url: string;
    variables?: Record<string, string>;
    settings: AppSettings;
  }) {
    this.copies = data.copies;
    this.previewImage = data.previewImage;
    this.plantName = data.plantName;
    this.url = data.url;
    this.variables = data.variables || {};
    this.settings = data.settings;
  }

  get variableEntries(): Array<{ key: string; value: string }> {
    return Object.entries(this.variables).map(([key, value]) => ({ key, value }));
  }

  print(): void {
    this.dialogRef.close('print');
  }
}
