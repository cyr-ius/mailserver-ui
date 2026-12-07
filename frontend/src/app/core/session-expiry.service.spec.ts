import { TestBed } from '@angular/core/testing';

import { SessionExpiryService } from './session-expiry.service';

describe('SessionExpiryService', () => {
  it('raises the flag once, however many requests report it, and lowers it on clear', () => {
    const service = TestBed.inject(SessionExpiryService);
    expect(service.expired()).toBe(false);

    service.notifyExpired();
    service.notifyExpired();
    expect(service.expired()).toBe(true);

    service.clear();
    expect(service.expired()).toBe(false);
  });
});
