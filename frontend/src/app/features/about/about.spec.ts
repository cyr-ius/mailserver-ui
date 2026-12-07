import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect } from 'vitest';

import { AuthService } from '../../core/auth.service';
import { About } from './about';

describe('About', () => {
  it('loads the installed version from /api/health without throwing', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(About);

    expect(() => fixture.detectChanges()).not.toThrow();

    const httpMock = TestBed.inject(HttpTestingController);
    const req = httpMock.expectOne('/api/health');
    req.flush({ status: 'healthy', app: 'Mailserver UI', version: '1.2.2' });
    await fixture.whenStable();

    expect(fixture.componentInstance['appVersion']()).toBe('1.2.2');
    httpMock.verify();
  });

  it('reads the latest release from the backend, never from GitHub', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { updateCheckEnabled: () => true, swaggerEnabled: () => false },
        },
      ],
    });
    const fixture = TestBed.createComponent(About);
    fixture.detectChanges();
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne('/api/health').flush({ status: 'healthy', app: 'x', version: '1.0.0' });
    await fixture.whenStable();

    const done = fixture.componentInstance['checkForUpdate']();
    httpMock.expectOne('/api/about/update').flush({
      checked: true,
      tag_name: 'v1.4.0',
      html_url: 'https://github.com/cyr-ius/mailserver-ui/releases/tag/v1.4.0',
    });
    await done;

    expect(fixture.componentInstance['latestRelease']()?.tag_name).toBe('v1.4.0');
    expect(fixture.componentInstance['updateAvailable']()).toBe(true);
    httpMock.verify();
  });

  it('shows an error when the backend could not check the release', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { updateCheckEnabled: () => true, swaggerEnabled: () => false },
        },
      ],
    });
    const fixture = TestBed.createComponent(About);
    fixture.detectChanges();
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne('/api/health').flush({ status: 'healthy', app: 'x', version: '1.0.0' });
    await fixture.whenStable();

    const done = fixture.componentInstance['checkForUpdate']();
    httpMock
      .expectOne('/api/about/update')
      .flush({ checked: false, tag_name: null, html_url: null });
    await done;

    expect(fixture.componentInstance['latestRelease']()).toBeNull();
    expect(fixture.componentInstance['error']()).not.toBeNull();
  });
});
