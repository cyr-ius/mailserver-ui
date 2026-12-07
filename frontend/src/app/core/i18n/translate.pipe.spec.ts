import { TestBed } from '@angular/core/testing';

import { I18nService } from './i18n.service';
import { LocalDatePipe, TranslateFieldPipe, TranslatePipe } from './translate.pipe';

describe('Translate pipes', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    TestBed.inject(I18nService).setLanguage('en');
    TestBed.tick();
  });

  it('translates a key and follows the language', () => {
    const pipe = TestBed.runInInjectionContext(() => new TranslatePipe());
    expect(pipe.transform('nav.users')).toBe('Users');

    TestBed.inject(I18nService).setLanguage('fr');
    expect(pipe.transform('nav.users')).toBe('Utilisateurs');
  });

  it('translates a validation error message, and gives nothing without one', () => {
    const pipe = TestBed.runInInjectionContext(() => new TranslateFieldPipe());
    expect(pipe.transform('login.usernameRequired')).toBe('Username is required');
    expect(pipe.transform(undefined)).toBe('');
  });

  it('formats a date in the language of the interface and ignores an empty one', () => {
    const pipe = TestBed.runInInjectionContext(() => new LocalDatePipe());
    expect(pipe.transform('2026-03-05T12:00:00Z', 'mediumDate', 'UTC')).toBe('Mar 5, 2026');

    TestBed.inject(I18nService).setLanguage('fr');
    expect(pipe.transform('2026-03-05T12:00:00Z', 'mediumDate', 'UTC')).toBe('5 mars 2026');
    expect(pipe.transform(null)).toBeNull();
    expect(pipe.transform('')).toBeNull();
  });
});
