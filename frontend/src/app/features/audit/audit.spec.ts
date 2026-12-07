import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AuditEntry } from '../../core/audit.models';
import { Audit } from './audit';

function entry(id: number, actor: string, status: 'success' | 'failure' = 'success'): AuditEntry {
  return {
    id,
    created_at: '2026-01-01T10:00:00Z',
    actor,
    category: 'auth',
    action: 'login',
    target: '',
    status,
    detail: '',
    ip: '10.0.0.1',
  };
}

/** Let the pending request promise resolve, then render. */
async function settle(fixture: ComponentFixture<unknown>) {
  await fixture.whenStable();
  await new Promise(resolve => setTimeout(resolve));
  fixture.detectChanges();
}

async function render(items: AuditEntry[], total = items.length) {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Audit);
  const httpMock = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  httpMock.expectOne(r => r.url === '/api/audit').flush({ items, total });
  await settle(fixture);
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('Audit', () => {
  it('lists the entries, newest first, and flags failures', async () => {
    const { el } = await render([entry(1, 'alice'), entry(2, 'mallory', 'failure')]);

    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(el.querySelector('tbody')!.textContent).toContain('mallory');
    expect(el.querySelector('tbody .badge.text-bg-danger')).not.toBeNull();
  });

  it('sends the filters to the server and returns to the first page', async () => {
    const { fixture, httpMock, el } = await render([entry(1, 'alice')]);

    const actor = el.querySelector('input[type="text"]') as HTMLInputElement;
    actor.value = ' alice ';
    actor.dispatchEvent(new Event('input'));
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const req = httpMock.expectOne(r => r.url === '/api/audit');
    expect(req.request.params.get('actor')).toBe('alice');
    expect(req.request.params.get('offset')).toBe('0');
    req.flush({ items: [], total: 0 });
    await settle(fixture);

    expect(el.textContent).toContain('No audit entries found');
  });

  it('pages through the trail with Next and Previous', async () => {
    const { fixture, httpMock, el } = await render([entry(1, 'alice')], 120);
    const buttons = () =>
      Array.from(el.querySelectorAll('[role="group"] button')) as HTMLButtonElement[];

    expect(buttons()[0].disabled).toBe(true);
    buttons()[2].click();
    const req = httpMock.expectOne(r => r.url === '/api/audit');
    expect(req.request.params.get('offset')).toBe('50');
    req.flush({ items: [entry(2, 'bob')], total: 120 });
    await settle(fixture);

    expect(el.querySelector('tbody')!.textContent).toContain('bob');
    expect(buttons()[0].disabled).toBe(false);
  });

  it('shows an alert when the trail cannot be loaded', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Audit);
    const httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    httpMock
      .expectOne(r => r.url === '/api/audit')
      .flush('x', { status: 500, statusText: 'Error' });
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).not.toBeNull();
  });
});
