import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { backendHealthInterceptor } from './backend-health.interceptor';
import { BackendHealthService } from './backend-health.service';

describe('BackendHealthService', () => {
  let health: BackendHealthService;
  let http: HttpClient;
  let httpMock: HttpTestingController;

  /** Answer the pending health probe, or fail it as a refused connection would. */
  const answerProbe = (up: boolean) => {
    const req = httpMock.expectOne('/api/health');
    if (up) {
      req.flush({ status: 'healthy' });
    } else {
      req.error(new ProgressEvent('error'));
    }
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([backendHealthInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    health = TestBed.inject(BackendHealthService);
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('stays available when the startup probe succeeds', async () => {
    const check = health.checkAtStartup();
    answerProbe(true);
    await check;

    expect(health.available()).toBe(true);
  });

  it('shows the page and schedules a retry when the startup probe fails', async () => {
    const check = health.checkAtStartup();
    answerProbe(false);
    await check;

    expect(health.available()).toBe(false);
    expect(health.secondsToRetry()).toBeGreaterThan(0);
  });

  it('turns an unreachable API call into an outage, and recovers on a good probe', async () => {
    http.get('/api/mailboxes').subscribe({ error: () => undefined });
    httpMock.expectOne('/api/mailboxes').error(new ProgressEvent('error'));
    expect(health.available()).toBe(false);

    const failed = health.retryNow();
    answerProbe(false);
    await failed;
    expect(health.available()).toBe(false);
    expect(health.attempts()).toBe(1);

    const retry = health.retryNow();
    answerProbe(true);
    await retry;
    expect(health.available()).toBe(true);
  });

  it('ignores errors the backend itself sends', () => {
    http.get('/api/mailboxes').subscribe({ error: () => undefined });
    httpMock.expectOne('/api/mailboxes').flush(null, { status: 502, statusText: 'Bad Gateway' });

    expect(health.available()).toBe(true);
  });
});
