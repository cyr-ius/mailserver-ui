import { TestBed } from '@angular/core/testing';

import { I18nService } from '../../core/i18n/i18n.service';
import { LanguageSelect } from './language-select';

describe('LanguageSelect', () => {
  beforeEach(() => localStorage.clear());

  it('switches the interface language and remembers it', () => {
    const fixture = TestBed.createComponent(LanguageSelect);
    fixture.detectChanges();
    const select = (fixture.nativeElement as HTMLElement).querySelector('select')!;

    select.value = 'fr';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const i18n = TestBed.inject(I18nService);
    expect(i18n.language()).toBe('fr');
    expect(i18n.translate('nav.dashboard')).toBe('Tableau de bord');
    TestBed.tick();
    expect(localStorage.getItem('mailserver-ui-language')).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
    i18n.setLanguage('en');
  });

  it('ignores a value that is not a language of the interface', () => {
    const fixture = TestBed.createComponent(LanguageSelect);
    fixture.detectChanges();
    const select = (fixture.nativeElement as HTMLElement).querySelector('select')!;
    const option = document.createElement('option');
    option.value = 'xx';
    select.append(option);

    select.value = 'xx';
    select.dispatchEvent(new Event('change'));

    expect(TestBed.inject(I18nService).language()).toBe('en');
  });
});
