import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { PendingActionsBell } from './pending-actions-bell';

const ITEM = {
  id: 1,
  key: 'postfix',
  title: 'Postfix overrides changed',
  detail: '',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

async function render(items = [ITEM]) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(PendingActionsBell);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/pending-actions').flush({ items });
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('PendingActionsBell', () => {
  it('shows the number of pending actions on the bell', async () => {
    const { el } = await render();

    expect(el.querySelector('.pending-actions-badge')?.textContent).toContain('1');
    expect(el.textContent).toContain('Postfix overrides changed');
  });

  it('says nothing is pending when the list is empty', async () => {
    const { el } = await render([]);

    expect(el.querySelector('.pending-actions-badge')).toBeNull();
    expect(el.textContent).toContain('No pending action');
  });

  it('dismisses an action through the API and drops it from the list', async () => {
    const { fixture, httpMock, el } = await render();

    (el.querySelector('.pending-actions-item button') as HTMLButtonElement).click();
    const req = httpMock.expectOne('/api/pending-actions/postfix');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.pending-actions-item')).toBeNull();
  });

  it('explains when the mailserver container cannot be reached on restart', async () => {
    const { fixture, httpMock, el } = await render();

    (el.querySelector('.btn-warning') as HTMLButtonElement).click();
    httpMock
      .expectOne('/api/mailserver/restart')
      .flush({ detail: 'down' }, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.text-danger')?.textContent).toContain(
      'mailserver container could not be reached'
    );
  });
});
