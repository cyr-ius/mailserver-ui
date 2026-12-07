import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { TlsCard } from './tls-card';

function tlsClass(days: number | null): unknown {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(TlsCard);
  fixture.componentRef.setInput('tile', {
    loading: false,
    error: null,
    data: {
      ssl_type: 'manual',
      configured: true,
      subject: '',
      issuer: '',
      not_before: null,
      not_after: null,
      days_remaining: days,
      domains: [],
    },
  });
  fixture.detectChanges();
  return (fixture.componentInstance as unknown as Record<string, () => unknown>)['tlsClass']();
}

describe('TlsCard', () => {
  it('turns from green to orange to red as the certificate nears expiry', () => {
    expect(tlsClass(90)).toBe('text-success');
    expect(tlsClass(20)).toBe('text-warning');
    expect(tlsClass(5)).toBe('text-danger');
  });

  it('stays neutral when the expiry is unknown', () => {
    expect(tlsClass(null)).toBe('text-body-secondary');
  });
});
