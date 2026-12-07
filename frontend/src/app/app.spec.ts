import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';

import { App } from './app';
import { AuthService } from './core/auth.service';
import { SessionUser } from './core/auth.models';

const ADMIN: SessionUser = {
  username: 'admin',
  display_name: 'Admin',
  role: 'admin',
  provider: 'local',
  must_change_password: false,
  theme: 'auto',
};

/** Stubs the session so the authenticated shell (sidebar + header) renders. */
class AuthServiceStub {
  readonly user = signal<SessionUser | null>(ADMIN);
  readonly isAdmin = signal(true);
  readonly canManageMailboxes = signal(true);
  async logout(): Promise<void> {}
}

/** Counts its instances, to tell a page kept by the outlet from one built again. */
@Component({ template: '' })
class Page {
  static created = 0;
  constructor() {
    Page.created++;
  }
}

describe('App', () => {
  let fixture: ComponentFixture<App>;

  const el = () => fixture.nativeElement as HTMLElement;
  const sidebar = () => el().querySelector('#app-sidebar') as HTMLElement;
  const collapseButton = () =>
    el().querySelector('[aria-controls="app-sidebar"]') as HTMLButtonElement;
  const sectionButtons = () => Array.from(el().querySelectorAll('.btn-toggle')) as HTMLElement[];
  const mailboxButton = () => sectionButtons()[0] as HTMLButtonElement;
  const mailserverButton = () => sectionButtons()[1] as HTMLButtonElement;

  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: 'login', component: Page },
          { path: 'dashboard', component: Page },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useClass: AuthServiceStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
  });

  it('starts expanded on a desktop viewport', () => {
    expect(sidebar().classList.contains('collapsed')).toBe(false);
  });

  it('collapses the sidebar and remembers it', () => {
    collapseButton().click();
    fixture.detectChanges();

    expect(sidebar().classList.contains('collapsed')).toBe(true);
    expect(localStorage.getItem('mailserver-ui-sidebar-collapsed')).toBe('true');
    expect(collapseButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps every section icon in the DOM once collapsed', () => {
    collapseButton().click();
    fixture.detectChanges();

    // Labels are hidden by CSS, so the icons must survive the collapse untouched.
    const icons = sectionButtons().map(button => button.querySelector('i')?.className);
    expect(icons).toEqual(['bi bi-inbox', 'bi bi-hdd-network', 'bi bi-shield-lock', 'bi bi-gear']);
    expect(sectionButtons()[0].querySelector('.sidebar-label')?.textContent?.trim()).toBe(
      'Mailbox'
    );
  });

  it('names each section button, since the rail hides its label', () => {
    // `display: none` drops the label from the accessibility tree.
    const names = sectionButtons().map(button => button.getAttribute('aria-label'));
    expect(names).toEqual(['Mailbox', 'Mailserver', 'Fail2ban', 'Settings']);
  });

  it('opens Mailbox only, so the rest of the rail stays quiet', () => {
    const expanded = sectionButtons().map(button => button.getAttribute('aria-expanded'));
    expect(expanded).toEqual(['true', 'false', 'false', 'false']);
  });

  it('expands onto the picked section when a rail icon is clicked', () => {
    collapseButton().click();
    fixture.detectChanges();

    mailserverButton().click();
    fixture.detectChanges();

    expect(sidebar().classList.contains('collapsed')).toBe(false);
    expect(mailserverButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('toggles the section in place when expanded', () => {
    expect(mailboxButton().getAttribute('aria-expanded')).toBe('true');

    mailboxButton().click();
    fixture.detectChanges();

    expect(mailboxButton().getAttribute('aria-expanded')).toBe('false');
    expect(sidebar().classList.contains('collapsed')).toBe(false);
  });

  it('restores the collapsed state from storage', () => {
    localStorage.setItem('mailserver-ui-sidebar-collapsed', 'true');

    const restored = TestBed.createComponent(App);
    restored.detectChanges();

    const aside = (restored.nativeElement as HTMLElement).querySelector('#app-sidebar');
    expect(aside?.classList.contains('collapsed')).toBe(true);
  });

  it('keeps the chrome off the login page', async () => {
    await TestBed.inject(Router).navigateByUrl('/login');
    fixture.detectChanges();

    expect(sidebar()).toBeNull();
    expect(el().querySelector('.login-main')).not.toBeNull();
  });

  it('frames the next page without building the login page again', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/login');
    fixture.detectChanges();
    const outlet = el().querySelector('router-outlet');
    Page.created = 0;

    // The session is already set, as after a sign-in, when the dashboard loads.
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();

    expect(sidebar()).not.toBeNull();
    expect(el().querySelector('router-outlet')).toBe(outlet);
    expect(Page.created).toBe(1);
  });
});
