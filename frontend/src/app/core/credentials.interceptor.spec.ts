import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { credentialsInterceptor } from './credentials.interceptor';

describe('credentialsInterceptor', () => {
  it('sends the session cookie with every request', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([credentialsInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);

    TestBed.inject(HttpClient).get('/api/users').subscribe();

    const req = httpMock.expectOne('/api/users');
    expect(req.request.withCredentials).toBe(true);
    req.flush([]);
    httpMock.verify();
  });
});
