import { TestBed } from '@angular/core/testing';

import { LANGUAGES } from './catalog';
import { I18nService, interpolate, msg, serverDetail } from './i18n.service';
import { MESSAGES } from './messages';
import { LocalDatePipe } from './translate.pipe';

describe('I18nService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('starts with the stored language', () => {
    localStorage.setItem('mailserver-ui-language', 'fr');
    expect(TestBed.inject(I18nService).language()).toBe('fr');
  });

  it('follows the browser languages on the first visit, else English', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE', 'fr-CA']);
    expect(TestBed.inject(I18nService).language()).toBe('fr');

    TestBed.resetTestingModule();
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
    expect(TestBed.inject(I18nService).language()).toBe('en');
  });

  it('translates a key or a Message, with parameters', () => {
    const i18n = TestBed.inject(I18nService);
    i18n.setLanguage('fr');

    expect(i18n.translate('nav.users')).toBe('Utilisateurs');
    expect(i18n.translate(msg('layout.removeUser', { name: 'alice' }))).toBe('Retirer alice');
    // An API detail is shown as sent.
    expect(i18n.translate(serverDetail('User already exists'))).toBe('User already exists');
    i18n.setLanguage('en');
  });

  it('keeps an unknown placeholder as is', () => {
    expect(interpolate('{a} and {b}', { a: 1 })).toBe('1 and {b}');
    expect(interpolate('{constructor}', {})).toBe('{constructor}');
  });

  it('has the same placeholders in every language', () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, english] of Object.entries(MESSAGES.en)) {
      for (const language of LANGUAGES) {
        const text = MESSAGES[language][key as keyof typeof MESSAGES.en];
        expect(placeholders(text), `${language} ${key}`).toEqual(placeholders(english));
      }
    }
  });
});

describe('LocalDatePipe', () => {
  it('formats a date in the language of the interface', () => {
    const i18n = TestBed.inject(I18nService);
    const pipe = TestBed.runInInjectionContext(() => new LocalDatePipe());
    const when = '2026-03-05T14:07:00Z';

    i18n.setLanguage('fr');
    expect(pipe.transform(when, 'd MMMM y', 'UTC')).toBe('5 mars 2026');
    i18n.setLanguage('en');
    expect(pipe.transform(when, 'd MMMM y', 'UTC')).toBe('5 March 2026');
    expect(pipe.transform(null)).toBeNull();
  });
});
