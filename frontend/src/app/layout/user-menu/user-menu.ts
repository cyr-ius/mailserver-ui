import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '../../core/auth.service';
import { roleLabel } from '../../core/auth.models';
import { LANGUAGES, LANGUAGE_NAMES, Language } from '../../core/i18n/catalog';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { THEME_OPTIONS, ThemeMode, ThemeService } from '../../core/theme.service';

/** Header dropdown carrying the session identity, the colour scheme and sign-out. */
@Component({
  selector: 'app-user-menu',
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  templateUrl: './user-menu.html',
  styleUrl: './user-menu.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserMenu {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);
  private readonly i18n = inject(I18nService);

  protected readonly user = this.auth.user;
  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly mode = this.theme.themeMode;
  protected readonly roleLabel = roleLabel;
  protected readonly languages = LANGUAGES;
  protected readonly languageNames = LANGUAGE_NAMES;
  protected readonly currentLanguage = this.i18n.language;

  protected selectTheme(mode: ThemeMode): void {
    this.theme.setThemeMode(mode);
  }

  protected selectLanguage(language: Language): void {
    this.i18n.setLanguage(language);
  }

  protected async onLogout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigate(['/login']);
  }
}
