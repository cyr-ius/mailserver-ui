import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { ProfilePassword } from './profile-password';
import { ProfileTokens } from './profile-tokens';

function setup<T>(component: new () => T, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  return fixture;
}

describe('Profile forms', () => {
  it('shows the error under the empty new password and links it to the field', async () => {
    const fixture = setup(ProfilePassword, { isLocalAccount: true });
    (fixture.componentInstance as unknown as { onSubmit(): void }).onSubmit();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#profile-password-error')?.textContent).toContain('required');
    const field = root.querySelector('#newPassword');
    expect(field?.getAttribute('aria-describedby')).toBe(
      'profile-password-error newPasswordPolicy'
    );
    expect(field?.classList).toContain('is-invalid');
  });

  it('shows the error under the empty token name', async () => {
    const fixture = setup(ProfileTokens, { role: 'guest' });
    const page = fixture.componentInstance as unknown as {
      startCreatePat(): void;
      createPat(): void;
    };
    page.startCreatePat();
    fixture.detectChanges();
    page.createPat();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#profile-pat-name-error')?.textContent).toContain('required');
    expect(root.querySelector('#patName')?.getAttribute('aria-describedby')).toBe(
      'profile-pat-name-error'
    );
  });
});
