import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Rspamd } from './rspamd';

const OVERRIDES = {
  commands: [{ kind: 'enable-module', target: 'dkim_signing', option: '', value: '' }],
  rspamd_enabled: true,
  restart_required: false,
  override_files: [{ name: 'options.inc', content: 'a = 1;' }],
};

async function render() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Rspamd);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/rspamd').flush(OVERRIDES);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, httpMock, el, page: fixture.componentInstance as unknown as PageApi };
}

interface PageApi {
  hasCommands: () => boolean;
  addCommand: () => void;
  onSave: () => Promise<void>;
  newFileName: { set: (v: string) => void };
  createFile: () => Promise<void>;
  overrideFiles: () => { name: string }[];
}

describe('Rspamd', () => {
  it('loads the commands and the override files', async () => {
    const { el, page } = await render();

    expect(page.hasCommands()).toBe(true);
    expect(el.textContent).toContain('options.inc');
  });

  it('refuses to save a command missing its arguments, without calling the API', async () => {
    const { fixture, httpMock, el, page } = await render();
    page.addCommand();
    await page.onSave();
    fixture.detectChanges();

    expect(el.querySelector('.alert-danger')).not.toBeNull();
    httpMock.expectNone(r => r.method === 'PUT');
  });

  it('saves valid commands and confirms', async () => {
    const { fixture, httpMock, el, page } = await render();

    const saving = page.onSave();
    const req = httpMock.expectOne(r => r.method === 'PUT' && r.url === '/api/mailserver/rspamd');
    expect(req.request.body).toEqual({
      commands: [{ kind: 'enable-module', target: 'dkim_signing', option: '', value: '' }],
    });
    req.flush(OVERRIDES);
    await saving;
    fixture.detectChanges();

    expect(el.querySelector('.alert-success')).not.toBeNull();
  });

  it('rejects an invalid or duplicate override file name', async () => {
    const { fixture, httpMock, el, page } = await render();

    page.newFileName.set('no extension');
    await page.createFile();
    fixture.detectChanges();
    expect(el.querySelector('.alert-danger')?.textContent).toContain('Invalid');

    page.newFileName.set('options.inc');
    await page.createFile();
    fixture.detectChanges();
    expect(el.querySelector('.alert-danger')?.textContent).toContain('options.inc');
    httpMock.expectNone(r => r.method === 'PUT');
  });
});
