import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { PendingAction } from './pending-action.models';
import { PendingActionsService } from './pending-actions.service';

const item = (key: string) => ({ key }) as PendingAction;

describe('PendingActionsService', () => {
  let service: PendingActionsService;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PendingActionsService);
    httpMock = TestBed.inject(HttpTestingController);

    const refresh = service.refresh();
    httpMock.expectOne('/api/pending-actions').flush({ items: [item('a/b'), item('c')] });
    await refresh;
  });

  afterEach(() => httpMock.verify());

  it('dismisses one action by its encoded key and drops it from the list', async () => {
    const dismiss = service.dismiss('a/b');
    const req = httpMock.expectOne('/api/pending-actions/a%2Fb');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    await dismiss;

    expect(service.items().map((i) => i.key)).toEqual(['c']);
  });

  it('keeps the list unchanged when the dismissal fails', async () => {
    const dismiss = service.dismiss('c');
    httpMock.expectOne('/api/pending-actions/c').flush(null, { status: 500, statusText: 'Error' });
    await expect(dismiss).rejects.toBeTruthy();

    expect(service.items()).toHaveLength(2);
  });

  it('takes the list returned by a restart', async () => {
    const restart = service.restart();
    httpMock.expectOne('/api/mailserver/restart').flush({ items: [] });
    await restart;

    expect(service.items()).toEqual([]);
  });
});
