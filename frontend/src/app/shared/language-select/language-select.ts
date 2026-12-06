import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { LANGUAGES, LANGUAGE_NAMES } from '../../core/i18n/catalog';
import { I18nService, isLanguage } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** Select to pick the language of the interface, used on the login page. */
@Component({
  selector: 'app-language-select',
  imports: [TranslatePipe],
  templateUrl: './language-select.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageSelect {
  private readonly i18n = inject(I18nService);

  protected readonly languages = LANGUAGES;
  protected readonly names = LANGUAGE_NAMES;
  protected readonly language = this.i18n.language;

  protected onChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (isLanguage(value)) {
      this.i18n.setLanguage(value);
    }
  }
}
