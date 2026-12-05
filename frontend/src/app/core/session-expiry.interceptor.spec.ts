import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';

import { sessionExpiryInterceptor } from './session-expiry.interceptor';
import { SessionExpiryService } from './session-expiry.service';

describe('sessionExpiryInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let expiry: SessionExpiryService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([sessionExpiryInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    expiry = TestBed.inject(SessionExpiryService);
  });

  afterEach(() => httpMock.verify());

  /** Fail a GET on `url` with `status`; the error must still reach the caller. */
  async function fail(url: string, status: number): Promise<void> {
    const call = firstValueFrom(http.get(url));
    httpMock.expectOne(url).flush(null, { status, statusText: 'Error' });
    await expect(call).rejects.toMatchObject({ status });
  }

  it('flags the session as expired on a 401 from an API call', async () => {
    await fail('/api/users', 401);
    expect(expiry.expired()).toBe(true);
    expiry.clear();
    expect(expiry.expired()).toBe(false);
  });

  it.each(['/api/auth/login', '/api/auth/me'])('ignores the expected 401 of %s', async (url) => {
    await fail(url, 401);
    expect(expiry.expired()).toBe(false);
  });

  it('ignores errors other than 401', async () => {
    await fail('/api/users', 403);
    expect(expiry.expired()).toBe(false);
  });
});
