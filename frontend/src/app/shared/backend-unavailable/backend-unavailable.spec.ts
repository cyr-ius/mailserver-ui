import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { BackendHealthService } from '../../core/backend-health.service';
import { BackendUnavailable } from './backend-unavailable';

describe('BackendUnavailable', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('shows nothing while the backend answers', () => {
    const fixture = TestBed.createComponent(BackendUnavailable);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="backend-unavailable"]')
    ).toBeNull();
  });

  it('shows the notice and retries at once on the button', async () => {
    const health = TestBed.inject(BackendHealthService);
    const httpMock = TestBed.inject(HttpTestingController);
    health.reportUnreachable();
    const fixture = TestBed.createComponent(BackendUnavailable);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="backend-unavailable"]')).not.toBeNull();
    el.querySelector('button')!.click();
    fixture.detectChanges();
    expect(el.querySelector('button')!.disabled).toBe(true);

    httpMock.expectOne('/api/health').error(new ProgressEvent('error'));
    await vi.waitFor(() => expect(health.attempts()).toBe(1));
    fixture.detectChanges();
    expect(el.querySelector('button')!.disabled).toBe(false);
  });
});
