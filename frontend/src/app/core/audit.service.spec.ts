import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuditQuery } from './audit.models';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  it('sends only the filters that are set', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const httpMock = TestBed.inject(HttpTestingController);

    const query: AuditQuery = { actor: 'alice', category: '', status: undefined };
    const list = TestBed.inject(AuditService).list(query);

    const req = httpMock.expectOne((r) => r.url === '/api/audit');
    expect(req.request.params.keys()).toEqual(['actor']);
    expect(req.request.params.get('actor')).toBe('alice');
    req.flush({ items: [], total: 0 });
    await list;
    httpMock.verify();
  });
});
