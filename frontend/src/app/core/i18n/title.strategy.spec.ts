import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';

import { I18nService } from './i18n.service';
import { I18nTitleStrategy } from './title.strategy';

@Component({ template: '' })
class Page {}

describe('I18nTitleStrategy', () => {
  it('translates the route title and follows the language', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'users', title: 'nav.users', component: Page }]),
        { provide: TitleStrategy, useClass: I18nTitleStrategy },
      ],
    });
    const title = TestBed.inject(Title);

    await TestBed.inject(Router).navigateByUrl('/users');
    TestBed.tick();
    expect(title.getTitle()).toBe('Users · Mailserver UI');

    TestBed.inject(I18nService).setLanguage('fr');
    TestBed.tick();
    expect(title.getTitle()).toBe('Utilisateurs · Mailserver UI');
    TestBed.inject(I18nService).setLanguage('en');
  });
});
