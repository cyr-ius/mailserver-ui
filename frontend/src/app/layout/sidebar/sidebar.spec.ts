import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { AuthService } from '../../core/auth.service';
import { MailserverService } from '../../core/mailserver.service';
import { Sidebar } from './sidebar';

class AuthStub {
  readonly isAdmin = signal(true);
  readonly canManageMailboxes = signal(true);
}

describe('Sidebar', () => {
  let fixture: ComponentFixture<Sidebar>;
  let auth: AuthStub;
  const getEnvironment = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const section = (name: string) =>
    el().querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
  const hasLink = (path: string) => el().querySelector(`a[href="${path}"]`) !== null;

  async function render(collapsed = false) {
    fixture = TestBed.createComponent(Sidebar);
    fixture.componentRef.setInput('collapsed', collapsed);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    getEnvironment.mockReset().mockResolvedValue({ account_provisioner: 'FILE' });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useClass: AuthStub },
        { provide: MailserverService, useValue: { getEnvironment } },
      ],
    });
    auth = TestBed.inject(AuthService) as unknown as AuthStub;
  });

  it('hides the administration sections from a user who is not an administrator', async () => {
    auth.isAdmin.set(false);
    auth.canManageMailboxes.set(false);
    await render();

    expect(hasLink('/dashboard')).toBe(true);
    expect(section('Mailserver')).toBeNull();
    expect(getEnvironment).not.toHaveBeenCalled();
  });

  it('opens and closes a section on click', async () => {
    await render();
    const button = section('Mailserver');

    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('asks to expand the rail instead of toggling when it is collapsed', async () => {
    await render(true);
    const toggled = vi.fn();
    fixture.componentInstance.collapseToggled.subscribe(toggled);

    section('Mailserver').click();
    fixture.detectChanges();

    expect(toggled).toHaveBeenCalledTimes(1);
    expect(section('Mailserver').getAttribute('aria-expanded')).toBe('true');
  });

  it('offers the LDAP maps only when accounts come from a directory', async () => {
    await render();
    expect(hasLink('/mailserver/ldap')).toBe(false);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useClass: AuthStub },
        { provide: MailserverService, useValue: { getEnvironment } },
      ],
    });
    getEnvironment.mockResolvedValue({ account_provisioner: 'ldap' });
    await render();

    expect(hasLink('/mailserver/ldap')).toBe(true);
  });
});
