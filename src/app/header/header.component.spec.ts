import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HeaderComponent } from './header.component';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { SettingsDialogComponent } from '../settings-dialog/settings-dialog.component';

describe('HeaderComponent', () => {
  let component: HeaderComponent;
  let fixture: ComponentFixture<HeaderComponent>;
  let mockMatDialog: jasmine.SpyObj<MatDialog>;

  beforeEach(async () => {
    mockMatDialog = jasmine.createSpyObj('MatDialog', ['open']);
    mockMatDialog.open.and.returnValue({} as any);

    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: MatDialog, useValue: mockMatDialog }
      ]
    })
    .overrideComponent(HeaderComponent, {
      set: {
        providers: [
          { provide: MatDialog, useValue: mockMatDialog }
        ]
      }
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render the brand title and subtitle', () => {
    const headingEl = fixture.debugElement.query(By.css('h1.brand-title'));
    expect(headingEl).toBeTruthy();
    expect(headingEl.nativeElement.textContent).toContain('Plant Stake Labeler');

    const subtitleEl = fixture.debugElement.query(By.css('.brand-subtitle'));
    expect(subtitleEl).toBeTruthy();
    expect(subtitleEl.nativeElement.textContent).toContain('Mike\'s Carnivores');
  });

  it('should render the printer status indicator pill', () => {
    const pillEl = fixture.debugElement.query(By.css('.printer-status-pill'));
    expect(pillEl).toBeTruthy();
  });

  it('should open settings dialog when openSettings() is called', () => {
    component.openSettings();

    expect(mockMatDialog.open).toHaveBeenCalledWith(SettingsDialogComponent, {
      width: '740px',
      maxWidth: '96vw',
      disableClose: false
    });
  });
});
