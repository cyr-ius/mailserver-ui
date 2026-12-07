import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { THEME_OPTIONS, ThemeMode, ThemeService } from '../../core/theme.service';

/** Dropdown to pick the colour scheme, used on the login page. */
@Component({
  selector: 'app-theme-toggle',
  imports: [TranslatePipe],
  templateUrl: './theme-toggle.html',
  styleUrl: './theme-toggle.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeToggle {
  private readonly theme = inject(ThemeService);
  private readonly i18n = inject(I18nService);

  protected readonly options = THEME_OPTIONS;
  protected readonly mode = this.theme.themeMode;

  /** In `auto` the trigger mirrors the resolved theme, so it always shows what is on screen. */
  protected readonly triggerIcon = computed(() => {
    const mode = this.mode();
    if (mode === 'auto') {
      return this.theme.isDarkMode() ? 'bi-moon-stars-fill' : 'bi-sun-fill';
    }
    return mode === 'dark' ? 'bi-moon-stars-fill' : 'bi-sun-fill';
  });

  protected readonly triggerLabel = computed(() => {
    const active = this.options.find(option => option.mode === this.mode());
    return this.i18n.translate('layout.themeTrigger', {
      mode: this.i18n.translate(active?.label ?? 'layout.themeSystem'),
    });
  });

  protected select(mode: ThemeMode): void {
    this.theme.setThemeMode(mode);
  }
}
