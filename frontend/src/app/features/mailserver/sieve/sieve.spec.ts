import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Sieve } from './sieve';

async function render() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Sieve);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock
    .expectOne('/api/mailserver/sieve/before')
    .flush({ scope: 'before', content: 'keep;', restart_required: false });
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const textarea = () => el.querySelector('textarea') as HTMLTextAreaElement;
  return { fixture, httpMock, el, textarea };
}

describe('Sieve', () => {
  it('loads the other script when the scope changes', async () => {
    const { fixture, httpMock, el, textarea } = await render();
    expect(textarea().value).toBe('keep;');

    (el.querySelectorAll('[role="group"] button')[1] as HTMLButtonElement).click();
    httpMock
      .expectOne('/api/mailserver/sieve/after')
      .flush({ scope: 'after', content: 'discard;', restart_required: false });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(textarea().value).toBe('discard;');
    httpMock.verify();
  });

  it('saves the edited script and confirms it', async () => {
    const { fixture, httpMock, el, textarea } = await render();
    textarea().value = 'stop;';
    textarea().dispatchEvent(new Event('input'));

    (el.querySelector('.btn-primary.btn-sm') as HTMLButtonElement).click();
    const req = httpMock.expectOne('/api/mailserver/sieve/before');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ content: 'stop;' });
    req.flush({ scope: 'before', content: 'stop;', restart_required: true });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.alert-success')).not.toBeNull();
  });

  it('shows an alert when saving fails', async () => {
    const { fixture, httpMock, el } = await render();
    (el.querySelector('.btn-primary.btn-sm') as HTMLButtonElement).click();
    httpMock
      .expectOne('/api/mailserver/sieve/before')
      .flush({ detail: 'bad' }, { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.alert-danger')).not.toBeNull();
  });
});
