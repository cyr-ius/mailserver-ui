import { TestBed } from '@angular/core/testing';

import { serverDetail } from '../../../core/i18n/i18n.service';
import { ServiceStatus } from '../../../core/mailserver.models';
import { ServicesCard } from './services-card';

const service = (name: string, running: boolean, failed: boolean): ServiceStatus => ({
  name,
  state: running ? 'RUNNING' : failed ? 'FATAL' : 'STOPPED',
  running,
  failed,
  detail: '',
});

describe('ServicesCard', () => {
  it('lists running services first, then failed, then disabled, and counts failures', async () => {
    const fixture = TestBed.createComponent(ServicesCard);
    fixture.componentRef.setInput('tile', {
      loading: false,
      error: null,
      data: [
        service('clamav', false, false),
        service('rspamd', false, true),
        service('postfix', true, false),
        service('dovecot', true, false),
      ],
    });
    await fixture.whenStable();

    const badges = [...fixture.nativeElement.querySelectorAll('.badge')].map(b =>
      b.textContent.trim()
    );
    expect(badges).toEqual(['dovecot', 'postfix', 'rspamd', 'clamav']);
    expect(fixture.nativeElement.textContent).toContain('1 service failed');
  });

  it('shows the error of a tile that could not load', async () => {
    const fixture = TestBed.createComponent(ServicesCard);
    fixture.componentRef.setInput('tile', {
      loading: false,
      error: serverDetail('Unreachable'),
      data: null,
    });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.text-danger')?.textContent).toContain(
      'Unreachable'
    );
  });
});
