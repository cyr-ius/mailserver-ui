import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';

import { backendHealthInterceptor } from './backend-health.interceptor';
import { BackendHealthService } from './backend-health.service';

describe('backendHealthInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  const health = { reportUnreachable: vi.fn() };

  beforeEach(() => {
    health.reportUnreachable.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([backendHealthInterceptor])),
        provideHttpClientTesting(),
        { provide: BackendHealthService, useValue: health },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reports an API call that never reached the server, and still fails it', async () => {
    const call = firstValueFrom(http.get('/api/users'));
    httpMock.expectOne('/api/users').error(new ProgressEvent('error'), { status: 0 });

    await expect(call).rejects.toMatchObject({ status: 0 });
    expect(health.reportUnreachable).toHaveBeenCalledOnce();
  });

  it.each([
    ['/api/users', 502],
    ['/api/users', 500],
  ])(
    'treats an HTTP error sent by the backend (%s → %i) as the backend being up',
    async (url, status) => {
      const call = firstValueFrom(http.get(url));
      httpMock.expectOne(url).flush(null, { status, statusText: 'Error' });

      await expect(call).rejects.toMatchObject({ status });
      expect(health.reportUnreachable).not.toHaveBeenCalled();
    }
  );

  it('ignores a network failure outside the API', async () => {
    const call = firstValueFrom(http.get('/assets/logo.svg'));
    httpMock.expectOne('/assets/logo.svg').error(new ProgressEvent('error'), { status: 0 });

    await expect(call).rejects.toMatchObject({ status: 0 });
    expect(health.reportUnreachable).not.toHaveBeenCalled();
  });
});
