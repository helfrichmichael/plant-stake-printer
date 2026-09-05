import { Component, OnInit, HostListener, inject } from '@angular/core';
import { HeaderComponent } from './header/header.component';
import { FormComponent } from './form/form.component';
import { SettingsService } from './settings.service';
import { PrintHistoryService } from './print-history.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [HeaderComponent, FormComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit {
  private readonly settingsService = inject(SettingsService);
  private readonly historyService = inject(PrintHistoryService);

  ngOnInit(): void {
    this.settingsService.syncFromServer();
    this.historyService.syncFromServer();
  }

  /**
   * Reset any lateral scroll offset introduced by virtual keyboard on mobile browsers
   */
  @HostListener('window:focusout')
  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  resetHorizontalScroll(): void {
    if (typeof window !== 'undefined') {
      if (window.scrollX !== 0) {
        window.scrollTo({ left: 0, top: window.scrollY });
      }
      if (document.documentElement.scrollLeft !== 0) {
        document.documentElement.scrollLeft = 0;
      }
      if (document.body.scrollLeft !== 0) {
        document.body.scrollLeft = 0;
      }
    }
  }
}
