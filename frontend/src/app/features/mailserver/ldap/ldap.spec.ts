import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Ldap } from './ldap';

const CONFIG = {
  scope: 'users',
  content: 'search_base = ou=people',
  configured: true,
  provisioner: 'LDAP',
  ldap_enabled: true,
  overridden_keys: [] as string[],
};

async function render(config = CONFIG) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Ldap);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/ldap/users').flush(config);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const textarea = () => el.querySelector('textarea') as HTMLTextAreaElement;
  const save = () => Array.from(el.querySelectorAll('button')).at(-1) as HTMLButtonElement;
  return { fixture, httpMock, el, textarea, save };
}

describe('Ldap', () => {
  it('warns when LDAP is not the account provisioner and lists overridden keys', async () => {
    const { el } = await render({
      ...CONFIG,
      ldap_enabled: false,
      overridden_keys: ['bind_dn', 'bind_pw'],
    });

    expect(el.querySelectorAll('[role="alert"]').length).toBeGreaterThanOrEqual(2);
    expect(el.textContent).toContain('bind_dn, bind_pw');
  });

  it('loads the map of another scope', async () => {
    const { fixture, httpMock, el, textarea } = await render();

    (el.querySelectorAll('[role="group"] button')[1] as HTMLButtonElement).click();
    httpMock
      .expectOne('/api/mailserver/ldap/groups')
      .flush({ ...CONFIG, scope: 'groups', content: 'search_base = ou=groups' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(textarea().value).toBe('search_base = ou=groups');
  });

  it('saves the edited map and confirms with its file name', async () => {
    const { fixture, httpMock, el, textarea, save } = await render();
    textarea().value = 'version = 3';
    textarea().dispatchEvent(new Event('input'));

    save().click();
    const req = httpMock.expectOne('/api/mailserver/ldap/users');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ content: 'version = 3' });
    req.flush({ ...CONFIG, content: 'version = 3' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.alert-success')?.textContent).toContain('ldap-users.cf');
  });
});
